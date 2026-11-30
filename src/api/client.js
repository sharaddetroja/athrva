import { localStore } from './localStore';

let modePromise = null;
let detectedMode = null; // 'sqlite' | 'browser'

export async function getStorageMode() {
  if (detectedMode) return detectedMode;
  if (!modePromise) {
    modePromise = (async () => {
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const data = await res.json();
          if (data && data.ok) {
            detectedMode = 'sqlite';
            return detectedMode;
          }
        }
      } catch {
        // No backend server reachable -> use browser storage
      }
      detectedMode = 'browser';
      return detectedMode;
    })();
  }
  return modePromise;
}

async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

async function withStore(remoteFn, localFn) {
  const mode = await getStorageMode();
  if (mode === 'sqlite') {
    return remoteFn();
  }
  return Promise.resolve().then(localFn);
}

export const api = {
  health: () =>
    withStore(
      () => request('/api/health'),
      () => ({ ok: true, mode: 'browser' })
    ),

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
};
