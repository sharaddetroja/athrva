import { localStore } from './localStore';

let healthPromise = null;
let healthState = null; // { mode: 'sqlite' | 'postgres' | 'browser' | 'unconfigured', needsDatabase?: boolean, pinRequired?: boolean, error?: string }

const PIN_SESSION_KEY = 'atharva_clinic_pin';

export function getSavedPin() {
  try {
    return sessionStorage.getItem(PIN_SESSION_KEY) || '';
  } catch {
    return '';
  }
}

export function setSavedPin(pin) {
  try {
    if (pin) sessionStorage.setItem(PIN_SESSION_KEY, pin);
    else sessionStorage.removeItem(PIN_SESSION_KEY);
  } catch {
    // ignore
  }
}

export async function getBackendStatus(force = false) {
  if (healthState && !force) return healthState;
  if (!healthPromise || force) {
    healthPromise = (async () => {
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = await res.json();
          if (data.ok) {
            healthState = {
              mode: data.mode || 'sqlite',
              needsDatabase: false,
              pinRequired: Boolean(data.pinRequired),
            };
            return healthState;
          }
          if (data.needsDatabase) {
            healthState = {
              mode: 'unconfigured',
              needsDatabase: true,
              pinRequired: false,
              error: data.error || 'Cloud database not connected yet.',
            };
            return healthState;
          }
        }
      } catch {
        // No backend reachable
      }
      healthState = { mode: 'browser', needsDatabase: false, pinRequired: false };
      return healthState;
    })();
  }
  return healthPromise;
}

export async function getStorageMode() {
  const st = await getBackendStatus();
  return st.mode;
}

async function request(url, options = {}) {
  const pin = getSavedPin();
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(pin ? { 'x-clinic-pin': pin } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.pinRequired = Boolean(data.pinRequired);
    throw err;
  }
  return data;
}

async function withStore(remoteFn, localFn) {
  const status = await getBackendStatus();
  if (status.mode === 'sqlite' || status.mode === 'postgres') {
    return remoteFn();
  }
  if (status.mode === 'unconfigured') {
    throw new Error(
      'Cloud database is not connected yet. Connect Neon Postgres in Vercel Storage and redeploy.'
    );
  }
  return Promise.resolve().then(localFn);
}

export const api = {
  health: () => getBackendStatus(true),

  verifyPin: async (pin) => {
    const res = await fetch('/api/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Incorrect Clinic PIN.');
    setSavedPin(pin);
    return data;
  },

  getDashboard: (month, today) =>
    withStore(
      () =>
        request(
          `/api/dashboard?month=${encodeURIComponent(month)}&today=${encodeURIComponent(today)}`
        ),
      () => localStore.getDashboard(month, today)
    ),

  lookupPatients: (q = '') =>
    withStore(
      () => request(`/api/patients/lookup?q=${encodeURIComponent(q)}`),
      () => localStore.lookupPatients(q)
    ),

  getVisits: (params = {}) =>
    withStore(
      () => {
        const qs = new URLSearchParams();
        Object.entries(params).forEach(([k, v]) => {
          if (v !== undefined && v !== null && v !== '') qs.set(k, v);
        });
        return request(`/api/visits?${qs.toString()}`);
      },
      () => localStore.getVisits(params)
    ),

  createVisit: (payload) =>
    withStore(
      () => request('/api/visits', { method: 'POST', body: JSON.stringify(payload) }),
      () => localStore.createVisit(payload)
    ),

  updateVisit: (id, payload) =>
    withStore(
      () => request(`/api/visits/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
      () => localStore.updateVisit(id, payload)
    ),

  deleteVisit: (id) =>
    withStore(
      () => request(`/api/visits/${id}`, { method: 'DELETE' }),
      () => localStore.deleteVisit(id)
    ),

  getFollowups: (today) =>
    withStore(
      () => request(`/api/followups?today=${encodeURIComponent(today)}`),
      () => localStore.getFollowups(today)
    ),

  completeFollowup: (visitId) =>
    withStore(
      () => request(`/api/followups/${visitId}/complete`, { method: 'POST' }),
      () => localStore.setFollowupCompleted(visitId, true)
    ),

  reopenFollowup: (visitId) =>
    withStore(
      () => request(`/api/followups/${visitId}/reopen`, { method: 'POST' }),
      () => localStore.setFollowupCompleted(visitId, false)
    ),

  getPendingPayments: (params = {}) =>
    withStore(
      () => {
        const qs = new URLSearchParams();
        Object.entries(params).forEach(([k, v]) => {
          if (v !== undefined && v !== null && v !== '') qs.set(k, v);
        });
        return request(`/api/pending-payments?${qs.toString()}`);
      },
      () => localStore.getPendingPayments(params)
    ),

  getVisitPayments: (visitId) =>
    withStore(
      () => request(`/api/visits/${visitId}/payments`),
      () => localStore.getVisitPayments(visitId)
    ),

  collectPayment: (visitId, payload) =>
    withStore(
      () =>
        request(`/api/visits/${visitId}/collect-payment`, {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => localStore.collectPayment(visitId, payload)
    ),

  getExpenses: (month, today, search = '') =>
    withStore(
      () =>
        request(
          `/api/expenses?month=${encodeURIComponent(month)}&today=${encodeURIComponent(today)}&search=${encodeURIComponent(search)}`
        ),
      () => localStore.getExpenses(month, today, search)
    ),

  createExpense: (payload) =>
    withStore(
      () => request('/api/expenses', { method: 'POST', body: JSON.stringify(payload) }),
      () => localStore.createExpense(payload)
    ),

  deleteExpense: (id) =>
    withStore(
      () => request(`/api/expenses/${id}`, { method: 'DELETE' }),
      () => localStore.deleteExpense(id)
    ),

  downloadBackup: () =>
    withStore(
      () => request('/api/backup'),
      () => localStore.downloadBackup()
    ),

  restoreBackup: (payload) =>
    withStore(
      () => request('/api/restore', { method: 'POST', body: JSON.stringify(payload) }),
      () => localStore.restoreBackup(payload)
    ),

  getLocalBrowserBackupCount: () => {
    try {
      const b = localStore.downloadBackup();
      return (b.visits?.length || 0) + (b.expenses?.length || 0);
    } catch {
      return 0;
    }
  },

  getLocalBrowserBackupData: () => localStore.downloadBackup(),
};
