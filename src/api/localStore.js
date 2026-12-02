import { computeFees, round2, todayISO } from '../utils/format.js';

const STORAGE_KEY = 'atharva_homeopathy_clinic_v1';

function loadDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        nextId: Number(parsed.nextId) || 1,
        visits: Array.isArray(parsed.visits) ? parsed.visits : [],
        payments: Array.isArray(parsed.payments) ? parsed.payments : [],
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      };
    }
  } catch {
    // ignore corrupted storage
  }
  return { nextId: 1, visits: [], payments: [], expenses: [] };
}

function saveDb(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function allocId(state) {
  const id = state.nextId;
  state.nextId += 1;
  return id;
}

function normalizeDate(val, fallback) {
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function normalizePaymentMethod(val) {
  const s = String(val ?? '').trim().toUpperCase();
  if (s === 'UPI') return 'UPI';
  if (s === 'CASH + UPI' || s === 'CASH+UPI') return 'Cash + UPI';
  return 'Cash';
}

function computeLatestFollowups(visits, today) {
  const sorted = [...visits].sort((a, b) => {
    if (b.visit_date !== a.visit_date) return b.visit_date.localeCompare(a.visit_date);
    return b.id - a.id;
  });

  const map = new Map();
  for (const v of sorted) {
    const key = v.case_number.trim().toLowerCase() || `id:${v.id}`;
    if (!map.has(key)) {
      map.set(key, {
        ...v,
        previous_pending_amount: round2(v.pending_amount),
      });
    } else {
      const cur = map.get(key);
      cur.previous_pending_amount = round2(
        cur.previous_pending_amount + (Number(v.pending_amount) || 0)
      );
    }
  }

  const dueToday = [];
  const overdue = [];
  const upcoming = [];
  const withoutDate = [];
  const completed = [];

  for (const p of map.values()) {
    const item = {
      visit_id: p.id,
      case_number: p.case_number,
      patient_name: p.patient_name,
      mobile: p.mobile,
      last_visit_date: p.visit_date,
      next_followup_date: p.next_followup_date || null,
      previous_pending_amount: p.previous_pending_amount,
      followup_completed: Boolean(p.followup_completed),
      notes: p.notes || '',
    };

    if (p.followup_completed) {
      completed.push(item);
    } else if (!p.next_followup_date) {
      withoutDate.push(item);
    } else if (p.next_followup_date === today) {
      dueToday.push(item);
    } else if (p.next_followup_date < today) {
      overdue.push(item);
    } else {
      upcoming.push(item);
    }
  }

  dueToday.sort((a, b) => a.patient_name.localeCompare(b.patient_name));
  overdue.sort((a, b) => a.next_followup_date.localeCompare(b.next_followup_date));
  upcoming.sort((a, b) => a.next_followup_date.localeCompare(b.next_followup_date));
  withoutDate.sort((a, b) => b.last_visit_date.localeCompare(a.last_visit_date));
  completed.sort((a, b) => b.last_visit_date.localeCompare(a.last_visit_date));

  return { dueToday, overdue, upcoming, withoutDate, completed };
}

export const localStore = {
  getDashboard(month, today = todayISO()) {
    const state = loadDb();
    const ym = /^\d{4}-\d{2}$/.test(month) ? month : today.slice(0, 7);

    const todayVisits = state.visits.filter((v) => v.visit_date === today);
    const monthVisits = state.visits.filter((v) => v.visit_date.startsWith(`${ym}-`));
    const monthPayments = state.payments.filter((p) => p.payment_date.startsWith(`${ym}-`));
    const todayPayments = state.payments.filter((p) => p.payment_date === today);
    const monthExpensesList = state.expenses.filter((e) => e.expense_date.startsWith(`${ym}-`));
    const pendingVisits = state.visits.filter((v) => v.pending_amount > 0);
    const pendingCases = new Set(
      pendingVisits.map((v) => v.case_number.trim().toLowerCase() || `id:${v.id}`)
    );

    const followups = computeLatestFollowups(state.visits, today);
    const monthFeesCollected = round2(
      monthPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    );
    const monthExpenses = round2(
      monthExpensesList.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
    );
    const monthNetIncome = round2(monthFeesCollected - monthExpenses);

    const recentVisits = [...state.visits]
      .sort((a, b) => b.visit_date.localeCompare(a.visit_date) || b.id - a.id)
      .slice(0, 6);

    return {
      today,
      month: ym,
      cards: {
        todayTotalPatients: todayVisits.length,
        todayNewPatients: todayVisits.filter((v) => v.visit_type === 'New Patient').length,
        todayFollowupPatients: todayVisits.filter((v) => v.visit_type === 'Follow-up Patient')
          .length,
        monthNewPatients: monthVisits.filter((v) => v.visit_type === 'New Patient').length,
        monthFollowupPatients: monthVisits.filter((v) => v.visit_type === 'Follow-up Patient')
          .length,
        monthFeesCollected,
        totalPendingPayments: round2(
          pendingVisits.reduce((sum, v) => sum + (Number(v.pending_amount) || 0), 0)
        ),
        totalPendingPatients: pendingCases.size,
        monthExpenses,
        monthNetIncome,
        followupsDueToday: followups.dueToday.length,
        upcomingFollowups: followups.upcoming.length,
        overdueFollowups: followups.overdue.length,
        todayCollected: round2(
          todayPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
        ),
      },
      monthlySummary: {
        month: ym,
        totalVisits: monthVisits.length,
        newPatients: monthVisits.filter((v) => v.visit_type === 'New Patient').length,
        followupPatients: monthVisits.filter((v) => v.visit_type === 'Follow-up Patient').length,
        consultationFees: round2(
          monthVisits.reduce((sum, v) => sum + (Number(v.consultation_fees) || 0), 0)
        ),
        medicineFees: round2(
          monthVisits.reduce((sum, v) => sum + (Number(v.medicine_fees) || 0), 0)
        ),
        totalBilled: round2(
          monthVisits.reduce((sum, v) => sum + (Number(v.total_fees) || 0), 0)
        ),
        feesCollected: monthFeesCollected,
        monthPendingFromVisits: round2(
          monthVisits.reduce((sum, v) => sum + (Number(v.pending_amount) || 0), 0)
        ),
        expenses: monthExpenses,
        netIncome: monthNetIncome,
      },
      dueTodayPreview: followups.dueToday.slice(0, 5),
      overduePreview: followups.overdue.slice(0, 5),
      recentVisits,
    };
  },

  lookupPatients(q = '') {
    const state = loadDb();
    const sorted = [...state.visits].sort(
      (a, b) => b.visit_date.localeCompare(a.visit_date) || b.id - a.id
    );
    const map = new Map();
    for (const r of sorted) {
      const key = r.case_number.trim().toLowerCase() || `id:${r.id}`;
      if (!map.has(key)) {
        map.set(key, {
          case_number: r.case_number,
          patient_name: r.patient_name,
          mobile: r.mobile,
          reference: r.reference || '',
          last_visit_date: r.visit_date,
          pending_amount: round2(r.pending_amount),
        });
      } else {
        const cur = map.get(key);
        cur.pending_amount = round2(cur.pending_amount + (Number(r.pending_amount) || 0));
      }
    }
    let list = Array.from(map.values());
    const needle = q.trim().toLowerCase();
    if (needle) {
      list = list.filter(
        (p) =>
          p.case_number.toLowerCase().includes(needle) ||
          p.patient_name.toLowerCase().includes(needle) ||
          p.mobile.toLowerCase().includes(needle)
      );
    }
    return { patients: list.slice(0, 12) };
  },

  getVisits(params = {}) {
    const state = loadDb();
    const search = (params.search || '').trim().toLowerCase();
    const visitType = params.visit_type || '';
    const paymentStatus = params.payment_status || '';
    const from = params.from || '';
    const to = params.to || '';

    const visits = state.visits
      .filter((v) => {
        if (search) {
          const hay = `${v.case_number} ${v.patient_name} ${v.mobile} ${v.reference || ''}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        if (visitType && visitType !== 'all' && v.visit_type !== visitType) return false;
        if (paymentStatus && paymentStatus !== 'all' && v.payment_status !== paymentStatus)
          return false;
        if (/^\d{4}-\d{2}-\d{2}$/.test(from) && v.visit_date < from) return false;
        if (/^\d{4}-\d{2}-\d{2}$/.test(to) && v.visit_date > to) return false;
        return true;
      })
      .sort((a, b) => b.visit_date.localeCompare(a.visit_date) || b.id - a.id);

    return { visits };
  },

  createVisit(body) {
    const state = loadDb();
    const caseNumber = String(body.case_number ?? '').trim();
    const patientName = String(body.patient_name ?? '').trim();
    const mobile = String(body.mobile ?? '').trim();
    if (!caseNumber) throw new Error('Case Number is required.');
    if (!patientName) throw new Error('Patient Name is required.');
    if (!/^\d{10}$/.test(mobile)) {
      throw new Error('Mobile Number must be exactly 10 digits.');
    }

    const visitDate = normalizeDate(body.visit_date, todayISO());
    const visitType =
      body.visit_type === 'Follow-up Patient' ? 'Follow-up Patient' : 'New Patient';
    const fin = computeFees(body.consultation_fees, body.medicine_fees, body.amount_paid);
    const paymentMethod = normalizePaymentMethod(body.payment_method);
    const now = new Date().toISOString();

    const visit = {
      id: allocId(state),
      case_number: caseNumber,
      patient_name: patientName,
      mobile,
      visit_date: visitDate,
      visit_type: visitType,
      reference: String(body.reference ?? '').trim(),
      next_followup_date: body.next_followup_date
        ? normalizeDate(body.next_followup_date, null)
        : null,
      consultation_fees: round2(body.consultation_fees),
      medicine_fees: round2(body.medicine_fees),
      total_fees: fin.totalFees,
      amount_paid: fin.amountPaid,
      pending_amount: fin.pendingAmount,
      payment_status: fin.paymentStatus,
      payment_method: paymentMethod,
      notes: String(body.notes ?? '').trim(),
      followup_completed: 0,
      created_at: now,
      updated_at: now,
    };

    state.visits.push(visit);
    if (fin.amountPaid > 0) {
      state.payments.push({
        id: allocId(state),
        visit_id: visit.id,
        amount: fin.amountPaid,
        payment_date: visitDate,
        payment_method: paymentMethod,
        note: 'Initial visit payment',
        created_at: now,
      });
    }
    saveDb(state);
    return { visit };
  },

  updateVisit(id, body) {
    const state = loadDb();
    const idx = state.visits.findIndex((v) => v.id === Number(id));
    if (idx === -1) throw new Error('Visit not found.');
    const existing = state.visits[idx];

    const caseNumber = String(body.case_number ?? existing.case_number).trim();
    const patientName = String(body.patient_name ?? existing.patient_name).trim();
    const mobile = String(body.mobile ?? existing.mobile).trim();
    if (!caseNumber || !patientName || !mobile) {
      throw new Error('Case Number, Patient Name, and Mobile are required.');
    }
    if (!/^\d{10}$/.test(mobile)) {
      throw new Error('Mobile Number must be exactly 10 digits.');
    }

    const visitDate = normalizeDate(body.visit_date, existing.visit_date);
    const fin = computeFees(
      body.consultation_fees ?? existing.consultation_fees,
      body.medicine_fees ?? existing.medicine_fees,
      body.amount_paid ?? existing.amount_paid
    );
    const paymentMethod = normalizePaymentMethod(
      body.payment_method ?? existing.payment_method
    );

    const updated = {
      ...existing,
      case_number: caseNumber,
      patient_name: patientName,
      mobile,
      visit_date: visitDate,
      visit_type: body.visit_type === 'Follow-up Patient' ? 'Follow-up Patient' : 'New Patient',
      reference: String(body.reference ?? existing.reference).trim(),
      next_followup_date:
        body.next_followup_date === '' || body.next_followup_date === null
          ? null
          : normalizeDate(body.next_followup_date, existing.next_followup_date),
      consultation_fees: round2(body.consultation_fees ?? existing.consultation_fees),
      medicine_fees: round2(body.medicine_fees ?? existing.medicine_fees),
      total_fees: fin.totalFees,
      amount_paid: fin.amountPaid,
      pending_amount: fin.pendingAmount,
      payment_status: fin.paymentStatus,
      payment_method: paymentMethod,
      notes: String(body.notes ?? existing.notes).trim(),
      updated_at: new Date().toISOString(),
    };
    state.visits[idx] = updated;

    const visitPayments = state.payments.filter((p) => p.visit_id === updated.id);
    const ledgerSum = round2(visitPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0));
    const diff = round2(fin.amountPaid - ledgerSum);
    if (Math.abs(diff) >= 0.01) {
      if (visitPayments.length <= 1) {
        state.payments = state.payments.filter((p) => p.visit_id !== updated.id);
        if (fin.amountPaid > 0) {
          state.payments.push({
            id: allocId(state),
            visit_id: updated.id,
            amount: fin.amountPaid,
            payment_date: visitDate,
            payment_method: paymentMethod,
            note: 'Visit payment',
            created_at: new Date().toISOString(),
          });
        }
      } else {
        state.payments.push({
          id: allocId(state),
          visit_id: updated.id,
          amount: diff,
          payment_date: todayISO(),
          payment_method: paymentMethod,
          note: 'Edited visit adjustment',
          created_at: new Date().toISOString(),
        });
      }
    } else if (visitPayments.length === 1 && body.payment_method) {
      visitPayments[0].payment_method = paymentMethod;
    }

    saveDb(state);
    return { visit: updated };
  },

  deleteVisit(id) {
    const state = loadDb();
    const numId = Number(id);
    const before = state.visits.length;
    state.visits = state.visits.filter((v) => v.id !== numId);
    if (state.visits.length === before) throw new Error('Visit not found.');
    state.payments = state.payments.filter((p) => p.visit_id !== numId);
    saveDb(state);
    return { ok: true };
  },

  getFollowups(today = todayISO()) {
    const state = loadDb();
    return { today, ...computeLatestFollowups(state.visits, today) };
  },

  setFollowupCompleted(visitId, flag) {
    const state = loadDb();
    const visit = state.visits.find((v) => v.id === Number(visitId));
    if (!visit) throw new Error('Visit not found.');
    visit.followup_completed = flag ? 1 : 0;
    visit.updated_at = new Date().toISOString();
    saveDb(state);
    return { ok: true };
  },

  getPendingPayments(params = {}) {
    const state = loadDb();
    const today = normalizeDate(params.today, todayISO());
    const filter = params.filter || 'all';
    const from = params.from || '';
    const to = params.to || '';
    const search = (params.search || '').trim().toLowerCase();

    const allPending = state.visits.filter((v) => v.pending_amount > 0);
    const items = allPending
      .filter((v) => {
        if (filter === 'partially_paid' && v.payment_status !== 'Partially Paid') return false;
        if (filter === 'unpaid' && v.payment_status !== 'Pending') return false;
        if (/^\d{4}-\d{2}-\d{2}$/.test(from) && v.visit_date < from) return false;
        if (/^\d{4}-\d{2}-\d{2}$/.test(to) && v.visit_date > to) return false;
        if (search) {
          const hay = `${v.case_number} ${v.patient_name} ${v.mobile}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => b.visit_date.localeCompare(a.visit_date) || b.id - a.id);

    const uniqueCases = new Set(
      allPending.map((v) => v.case_number.trim().toLowerCase() || `id:${v.id}`)
    );
    const collectedToday = round2(
      state.payments
        .filter((p) => p.payment_date === today)
        .reduce((s, p) => s + (Number(p.amount) || 0), 0)
    );

    return {
      today,
      summary: {
        totalOutstandingAmount: round2(
          allPending.reduce((s, v) => s + (Number(v.pending_amount) || 0), 0)
        ),
        totalPatientsWithPending: uniqueCases.size,
        totalPendingEntries: allPending.length,
        totalCollectedToday: collectedToday,
      },
      items,
    };
  },

  getVisitPayments(visitId) {
    const state = loadDb();
    const payments = state.payments
      .filter((p) => p.visit_id === Number(visitId))
      .sort((a, b) => b.payment_date.localeCompare(a.payment_date) || b.id - a.id);
    return { payments };
  },

  collectPayment(visitId, body) {
    const state = loadDb();
    const visit = state.visits.find((v) => v.id === Number(visitId));
    if (!visit) throw new Error('Visit not found.');

    const collectAmount = round2(body.amount);
    if (!(collectAmount > 0)) throw new Error('Payment amount must be greater than ₹0.');
    if (collectAmount > round2(visit.pending_amount) + 0.001) {
      throw new Error(`Amount exceeds pending balance (₹${visit.pending_amount}).`);
    }

    const paymentDate = normalizeDate(body.payment_date, todayISO());
    const paymentMethod = normalizePaymentMethod(body.payment_method);
    const fin = computeFees(
      visit.consultation_fees,
      visit.medicine_fees,
      round2(visit.amount_paid + collectAmount)
    );

    state.payments.push({
      id: allocId(state),
      visit_id: visit.id,
      amount: collectAmount,
      payment_date: paymentDate,
      payment_method: paymentMethod,
      note: String(body.note || 'Pending payment collected').trim(),
      created_at: new Date().toISOString(),
    });

    const methods = [
      ...new Set(
        state.payments
          .filter((p) => p.visit_id === visit.id && Number(p.amount) > 0)
          .map((p) => p.payment_method)
          .filter(Boolean)
      ),
    ];

    visit.amount_paid = fin.amountPaid;
    visit.pending_amount = fin.pendingAmount;
    visit.payment_status = fin.paymentStatus;
    visit.payment_method = methods.length > 1 ? methods.join(' + ') : methods[0] || paymentMethod;
    visit.updated_at = new Date().toISOString();

    saveDb(state);
    return { visit };
  },

  getExpenses(month, today = todayISO(), search = '') {
    const state = loadDb();
    const ym = /^\d{4}-\d{2}$/.test(month) ? month : today.slice(0, 7);
    const needle = search.trim().toLowerCase();
    const monthExpenses = state.expenses.filter((e) => e.expense_date.startsWith(`${ym}-`));
    const filtered = monthExpenses
      .filter((e) => {
        if (!needle) return true;
        return `${e.category} ${e.description}`.toLowerCase().includes(needle);
      })
      .sort((a, b) => b.expense_date.localeCompare(a.expense_date) || b.id - a.id);

    return {
      month: ym,
      today,
      monthTotal: round2(monthExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0)),
      todayTotal: round2(
        state.expenses
          .filter((e) => e.expense_date === today)
          .reduce((s, e) => s + (Number(e.amount) || 0), 0)
      ),
      expenses: filtered,
    };
  },

  createExpense(body) {
    const state = loadDb();
    const amount = round2(body.amount);
    if (!(amount > 0)) throw new Error('Expense amount must be greater than ₹0.');

    const expense = {
      id: allocId(state),
      expense_date: normalizeDate(body.expense_date, todayISO()),
      category: String(body.category || 'Clinic Supplies').trim() || 'Clinic Supplies',
      description: String(body.description || '').trim(),
      amount,
      created_at: new Date().toISOString(),
    };
    state.expenses.push(expense);
    saveDb(state);
    return { expense };
  },

  deleteExpense(id) {
    const state = loadDb();
    const before = state.expenses.length;
    state.expenses = state.expenses.filter((e) => e.id !== Number(id));
    if (state.expenses.length === before) throw new Error('Expense not found.');
    saveDb(state);
    return { ok: true };
  },

  downloadBackup() {
    const state = loadDb();
    return {
      app: 'Atharva Homeopathy Clinic Management',
      exported_at: new Date().toISOString(),
      visits: state.visits,
      payments: state.payments,
      expenses: state.expenses,
    };
  },

  restoreBackup(body) {
    if (!Array.isArray(body.visits) || !Array.isArray(body.expenses)) {
      throw new Error('Invalid backup file format.');
    }
    const payments = Array.isArray(body.payments) ? body.payments : [];
    const maxId = Math.max(
      0,
      ...body.visits.map((v) => Number(v.id) || 0),
      ...payments.map((p) => Number(p.id) || 0),
      ...body.expenses.map((e) => Number(e.id) || 0)
    );
    const visits = body.visits.map((v) => ({
      ...v,
      payment_method: normalizePaymentMethod(v.payment_method),
    }));
    saveDb({
      nextId: maxId + 1,
      visits,
      payments,
      expenses: body.expenses,
    });
    return {
      ok: true,
      counts: {
        visits: body.visits.length,
        payments: payments.length,
        expenses: body.expenses.length,
      },
    };
  },
};
