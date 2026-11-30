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

export const api = {
  health: () => request('/api/health'),
  getDashboard: (month, today) =>
    request(`/api/dashboard?month=${encodeURIComponent(month)}&today=${encodeURIComponent(today)}`),

  lookupPatients: (q = '') =>
    request(`/api/patients/lookup?q=${encodeURIComponent(q)}`),

  getVisits: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, v);
    });
    return request(`/api/visits?${qs.toString()}`);
  },
  createVisit: (payload) =>
    request('/api/visits', { method: 'POST', body: JSON.stringify(payload) }),
  updateVisit: (id, payload) =>
    request(`/api/visits/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteVisit: (id) =>
    request(`/api/visits/${id}`, { method: 'DELETE' }),

  getFollowups: (today) =>
    request(`/api/followups?today=${encodeURIComponent(today)}`),
  completeFollowup: (visitId) =>
    request(`/api/followups/${visitId}/complete`, { method: 'POST' }),
  reopenFollowup: (visitId) =>
    request(`/api/followups/${visitId}/reopen`, { method: 'POST' }),

  getPendingPayments: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, v);
    });
    return request(`/api/pending-payments?${qs.toString()}`);
  },
  getVisitPayments: (visitId) =>
    request(`/api/visits/${visitId}/payments`),
  collectPayment: (visitId, payload) =>
    request(`/api/visits/${visitId}/collect-payment`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getExpenses: (month, today, search = '') =>
    request(
      `/api/expenses?month=${encodeURIComponent(month)}&today=${encodeURIComponent(today)}&search=${encodeURIComponent(search)}`
    ),
  createExpense: (payload) =>
    request('/api/expenses', { method: 'POST', body: JSON.stringify(payload) }),
  deleteExpense: (id) =>
    request(`/api/expenses/${id}`, { method: 'DELETE' }),

  downloadBackup: () => request('/api/backup'),
  restoreBackup: (payload) =>
    request('/api/restore', { method: 'POST', body: JSON.stringify(payload) }),
};
