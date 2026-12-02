import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  db,
  getDbPath,
  computeVisitFinancials,
  normalizePaymentMethod,
  localToday,
  localMonth,
  round2,
} from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT) || 3456;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 10 * 1024 * 1024) {
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function normalizeDate(val, fallback) {
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function normalizeMonth(val, fallback) {
  if (typeof val === 'string' && /^\d{4}-\d{2}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function getLatestPatientFollowups(today) {
  // Fetch all visits ordered by visit_date DESC, id DESC so the first seen per case_number is the latest visit.
  const rows = db
    .prepare(
      `SELECT id, case_number, patient_name, mobile, visit_date, visit_type,
              next_followup_date, pending_amount, followup_completed, notes
       FROM visits
       ORDER BY visit_date DESC, id DESC`
    )
    .all();

  const patientMap = new Map();
  for (const row of rows) {
    const key = row.case_number.trim().toLowerCase() || `id:${row.id}`;
    if (!patientMap.has(key)) {
      patientMap.set(key, {
        ...row,
        previous_pending_amount: round2(row.pending_amount),
      });
    } else {
      const existing = patientMap.get(key);
      existing.previous_pending_amount = round2(
        existing.previous_pending_amount + (Number(row.pending_amount) || 0)
      );
    }
  }

  const dueToday = [];
  const overdue = [];
  const upcoming = [];
  const withoutDate = [];
  const completed = [];

  for (const p of patientMap.values()) {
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

  // Sort lists cleanly for clinical convenience
  dueToday.sort((a, b) => a.patient_name.localeCompare(b.patient_name));
  overdue.sort((a, b) => a.next_followup_date.localeCompare(b.next_followup_date));
  upcoming.sort((a, b) => a.next_followup_date.localeCompare(b.next_followup_date));
  withoutDate.sort((a, b) => b.last_visit_date.localeCompare(a.last_visit_date));
  completed.sort((a, b) => b.last_visit_date.localeCompare(a.last_visit_date));

  return { dueToday, overdue, upcoming, withoutDate, completed };
}

function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method;

  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  // Health
  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(res, 200, { ok: true, dbPath: getDbPath(), today: localToday() });
  }

  // Dashboard
  if (pathname === '/api/dashboard' && method === 'GET') {
    const today = normalizeDate(url.searchParams.get('today'), localToday());
    const month = normalizeMonth(url.searchParams.get('month'), today.slice(0, 7));
    const monthPrefix = `${month}-%`;

    const todayStats = db
      .prepare(
        `SELECT
           COUNT(*) AS total_patients,
           SUM(CASE WHEN visit_type = 'New Patient' THEN 1 ELSE 0 END) AS new_patients,
           SUM(CASE WHEN visit_type = 'Follow-up Patient' THEN 1 ELSE 0 END) AS followup_patients
         FROM visits
         WHERE visit_date = ?`
      )
      .get(today);

    const monthVisits = db
      .prepare(
        `SELECT
           COUNT(*) AS total_patients,
           SUM(CASE WHEN visit_type = 'New Patient' THEN 1 ELSE 0 END) AS new_patients,
           SUM(CASE WHEN visit_type = 'Follow-up Patient' THEN 1 ELSE 0 END) AS followup_patients,
           COALESCE(SUM(consultation_fees), 0) AS consultation_fees,
           COALESCE(SUM(medicine_fees), 0) AS medicine_fees,
           COALESCE(SUM(total_fees), 0) AS total_billed,
           COALESCE(SUM(pending_amount), 0) AS month_pending
         FROM visits
         WHERE visit_date LIKE ?`
      )
      .get(monthPrefix);

    const monthCollectedRow = db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS total_collected
         FROM payments
         WHERE payment_date LIKE ?`
      )
      .get(monthPrefix);

    const todayCollectedRow = db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS today_collected
         FROM payments
         WHERE payment_date = ?`
      )
      .get(today);

    const totalPendingRow = db
      .prepare(
        `SELECT
           COALESCE(SUM(pending_amount), 0) AS total_pending,
           COUNT(*) AS pending_entries,
           COUNT(DISTINCT LOWER(TRIM(case_number))) AS pending_patients
         FROM visits
         WHERE pending_amount > 0`
      )
      .get();

    const monthExpensesRow = db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS total_expenses
         FROM expenses
         WHERE expense_date LIKE ?`
      )
      .get(monthPrefix);

    const followups = getLatestPatientFollowups(today);

    const monthFeesCollected = round2(monthCollectedRow.total_collected);
    const monthExpenses = round2(monthExpensesRow.total_expenses);
    const monthNetIncome = round2(monthFeesCollected - monthExpenses);

    const recentVisits = db
      .prepare(
        `SELECT id, case_number, patient_name, mobile, visit_date, visit_type,
                total_fees, amount_paid, pending_amount, payment_status
         FROM visits
         ORDER BY visit_date DESC, id DESC
         LIMIT 6`
      )
      .all();

    return sendJson(res, 200, {
      today,
      month,
      cards: {
        todayTotalPatients: Number(todayStats.total_patients) || 0,
        todayNewPatients: Number(todayStats.new_patients) || 0,
        todayFollowupPatients: Number(todayStats.followup_patients) || 0,
        monthNewPatients: Number(monthVisits.new_patients) || 0,
        monthFollowupPatients: Number(monthVisits.followup_patients) || 0,
        monthFeesCollected,
        totalPendingPayments: round2(totalPendingRow.total_pending),
        totalPendingPatients: Number(totalPendingRow.pending_patients) || 0,
        monthExpenses,
        monthNetIncome,
        followupsDueToday: followups.dueToday.length,
        upcomingFollowups: followups.upcoming.length,
        overdueFollowups: followups.overdue.length,
        todayCollected: round2(todayCollectedRow.today_collected),
      },
      monthlySummary: {
        month,
        totalVisits: Number(monthVisits.total_patients) || 0,
        newPatients: Number(monthVisits.new_patients) || 0,
        followupPatients: Number(monthVisits.followup_patients) || 0,
        consultationFees: round2(monthVisits.consultation_fees),
        medicineFees: round2(monthVisits.medicine_fees),
        totalBilled: round2(monthVisits.total_billed),
        feesCollected: monthFeesCollected,
        monthPendingFromVisits: round2(monthVisits.month_pending),
        expenses: monthExpenses,
        netIncome: monthNetIncome,
      },
      dueTodayPreview: followups.dueToday.slice(0, 5),
      overduePreview: followups.overdue.slice(0, 5),
      recentVisits,
    });
  }

  // Patient quick lookup for autocomplete
  if (pathname === '/api/patients/lookup' && method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const rows = db
      .prepare(
        `SELECT id, case_number, patient_name, mobile, reference, visit_date, pending_amount
         FROM visits
         ORDER BY visit_date DESC, id DESC`
      )
      .all();

    const map = new Map();
    for (const r of rows) {
      const key = r.case_number.trim().toLowerCase() || `id:${r.id}`;
      if (!map.has(key)) {
        map.set(key, {
          case_number: r.case_number,
          patient_name: r.patient_name,
          mobile: r.mobile,
          reference: r.reference,
          last_visit_date: r.visit_date,
          pending_amount: round2(r.pending_amount),
        });
      } else {
        const cur = map.get(key);
        cur.pending_amount = round2(cur.pending_amount + (Number(r.pending_amount) || 0));
      }
    }

    let list = Array.from(map.values());
    if (q) {
      list = list.filter(
        (p) =>
          p.case_number.toLowerCase().includes(q) ||
          p.patient_name.toLowerCase().includes(q) ||
          p.mobile.toLowerCase().includes(q)
      );
    }
    return sendJson(res, 200, { patients: list.slice(0, 12) });
  }

  // Visits list
  if (pathname === '/api/visits' && method === 'GET') {
    const search = (url.searchParams.get('search') || '').trim();
    const visitType = (url.searchParams.get('visit_type') || '').trim();
    const paymentStatus = (url.searchParams.get('payment_status') || '').trim();
    const from = (url.searchParams.get('from') || '').trim();
    const to = (url.searchParams.get('to') || '').trim();

    const conditions = [];
    const params = [];

    if (search) {
      conditions.push('(case_number LIKE ? OR patient_name LIKE ? OR mobile LIKE ? OR reference LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }
    if (visitType && visitType !== 'all') {
      conditions.push('visit_type = ?');
      params.push(visitType);
    }
    if (paymentStatus && paymentStatus !== 'all') {
      conditions.push('payment_status = ?');
      params.push(paymentStatus);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
      conditions.push('visit_date >= ?');
      params.push(from);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      conditions.push('visit_date <= ?');
      params.push(to);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const visits = db
      .prepare(`SELECT * FROM visits ${where} ORDER BY visit_date DESC, id DESC`)
      .all(...params);

    return sendJson(res, 200, { visits });
  }

  // Create visit
  if (pathname === '/api/visits' && method === 'POST') {
    return readBody(req)
      .then((body) => {
        const caseNumber = String(body.case_number ?? '').trim();
        const patientName = String(body.patient_name ?? '').trim();
        const mobile = String(body.mobile ?? '').trim();
        const visitDate = normalizeDate(body.visit_date, localToday());
        const visitType =
          body.visit_type === 'Follow-up Patient' ? 'Follow-up Patient' : 'New Patient';
        const reference = String(body.reference ?? '').trim();
        const nextFollowupDate = body.next_followup_date
          ? normalizeDate(body.next_followup_date, null)
          : null;
        const notes = String(body.notes ?? '').trim();

        if (!caseNumber) return sendJson(res, 400, { error: 'Case Number is required.' });
        if (!patientName) return sendJson(res, 400, { error: 'Patient Name is required.' });
        if (!/^\d{10}$/.test(mobile)) {
          return sendJson(res, 400, { error: 'Mobile Number must be exactly 10 digits.' });
        }

        const fin = computeVisitFinancials(
          body.consultation_fees,
          body.medicine_fees,
          body.amount_paid
        );
        const paymentMethod = normalizePaymentMethod(body.payment_method);

        db.exec('BEGIN');
        try {
          const result = db
            .prepare(
              `INSERT INTO visits (
                case_number, patient_name, mobile, visit_date, visit_type,
                reference, next_followup_date,
                consultation_fees, medicine_fees, total_fees,
                amount_paid, pending_amount, payment_status, payment_method, notes, followup_completed
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
            )
            .run(
              caseNumber,
              patientName,
              mobile,
              visitDate,
              visitType,
              reference,
              nextFollowupDate,
              fin.consultation_fees,
              fin.medicine_fees,
              fin.total_fees,
              fin.amount_paid,
              fin.pending_amount,
              fin.payment_status,
              paymentMethod,
              notes
            );

          const visitId = Number(result.lastInsertRowid);
          if (fin.amount_paid > 0) {
            db.prepare(
              `INSERT INTO payments (visit_id, amount, payment_date, payment_method, note)
               VALUES (?, ?, ?, ?, ?)`
            ).run(
              visitId,
              fin.amount_paid,
              visitDate,
              paymentMethod,
              'Initial visit payment'
            );
          }

          db.exec('COMMIT');
          const created = db.prepare('SELECT * FROM visits WHERE id = ?').get(visitId);
          return sendJson(res, 201, { visit: created });
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
      })
      .catch((err) => sendJson(res, 400, { error: err.message }));
  }

  // Visit update / delete / collect-payment / payments history
  const visitMatch = pathname.match(/^\/api\/visits\/(\d+)(?:\/(collect-payment|payments))?$/);
  if (visitMatch) {
    const visitId = Number(visitMatch[1]);
    const subAction = visitMatch[2];

    if (!subAction && method === 'PUT') {
      return readBody(req)
        .then((body) => {
          const existing = db.prepare('SELECT * FROM visits WHERE id = ?').get(visitId);
          if (!existing) return sendJson(res, 404, { error: 'Visit not found.' });

          const caseNumber = String(body.case_number ?? existing.case_number).trim();
          const patientName = String(body.patient_name ?? existing.patient_name).trim();
          const mobile = String(body.mobile ?? existing.mobile).trim();
          const visitDate = normalizeDate(body.visit_date, existing.visit_date);
          const visitType =
            body.visit_type === 'Follow-up Patient' ? 'Follow-up Patient' : 'New Patient';
          const reference = String(body.reference ?? existing.reference).trim();
          const nextFollowupDate =
            body.next_followup_date === '' || body.next_followup_date === null
              ? null
              : normalizeDate(body.next_followup_date, existing.next_followup_date);
          const notes = String(body.notes ?? existing.notes).trim();

          if (!caseNumber || !patientName || !mobile) {
            return sendJson(res, 400, { error: 'Case Number, Patient Name, and Mobile are required.' });
          }
          if (!/^\d{10}$/.test(mobile)) {
            return sendJson(res, 400, { error: 'Mobile Number must be exactly 10 digits.' });
          }

          const fin = computeVisitFinancials(
            body.consultation_fees ?? existing.consultation_fees,
            body.medicine_fees ?? existing.medicine_fees,
            body.amount_paid ?? existing.amount_paid
          );
          const paymentMethod = normalizePaymentMethod(
            body.payment_method ?? existing.payment_method
          );

          db.exec('BEGIN');
          try {
            db.prepare(
              `UPDATE visits SET
                case_number = ?, patient_name = ?, mobile = ?, visit_date = ?, visit_type = ?,
                reference = ?, next_followup_date = ?,
                consultation_fees = ?, medicine_fees = ?, total_fees = ?,
                amount_paid = ?, pending_amount = ?, payment_status = ?, payment_method = ?, notes = ?,
                updated_at = datetime('now', 'localtime')
               WHERE id = ?`
            ).run(
              caseNumber,
              patientName,
              mobile,
              visitDate,
              visitType,
              reference,
              nextFollowupDate,
              fin.consultation_fees,
              fin.medicine_fees,
              fin.total_fees,
              fin.amount_paid,
              fin.pending_amount,
              fin.payment_status,
              paymentMethod,
              notes,
              visitId
            );

            // Sync payment ledger if amount_paid or payment_method changed during edit
            const paidSumRow = db
              .prepare('SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE visit_id = ?')
              .get(visitId);
            const currentLedgerSum = round2(paidSumRow.s);
            const diff = round2(fin.amount_paid - currentLedgerSum);
            const paymentCount = db
              .prepare('SELECT COUNT(*) AS c FROM payments WHERE visit_id = ?')
              .get(visitId).c;

            if (Math.abs(diff) >= 0.01) {
              if (paymentCount <= 1 && fin.amount_paid >= 0) {
                db.prepare('DELETE FROM payments WHERE visit_id = ?').run(visitId);
                if (fin.amount_paid > 0) {
                  db.prepare(
                    `INSERT INTO payments (visit_id, amount, payment_date, payment_method, note)
                     VALUES (?, ?, ?, ?, 'Visit payment')`
                  ).run(visitId, fin.amount_paid, visitDate, paymentMethod);
                }
              } else {
                db.prepare(
                  `INSERT INTO payments (visit_id, amount, payment_date, payment_method, note)
                   VALUES (?, ?, ?, ?, 'Edited visit adjustment')`
                ).run(visitId, diff, localToday(), paymentMethod);
              }
            } else if (paymentCount === 1 && body.payment_method) {
              db.prepare('UPDATE payments SET payment_method = ? WHERE visit_id = ?').run(
                paymentMethod,
                visitId
              );
            }

            db.exec('COMMIT');
            const updated = db.prepare('SELECT * FROM visits WHERE id = ?').get(visitId);
            return sendJson(res, 200, { visit: updated });
          } catch (err) {
            db.exec('ROLLBACK');
            throw err;
          }
        })
        .catch((err) => sendJson(res, 400, { error: err.message }));
    }

    if (!subAction && method === 'DELETE') {
      const info = db.prepare('DELETE FROM visits WHERE id = ?').run(visitId);
      if (info.changes === 0) return sendJson(res, 404, { error: 'Visit not found.' });
      return sendJson(res, 200, { ok: true });
    }

    if (subAction === 'payments' && method === 'GET') {
      const payments = db
        .prepare('SELECT * FROM payments WHERE visit_id = ? ORDER BY payment_date DESC, id DESC')
        .all(visitId);
      return sendJson(res, 200, { payments });
    }

    if (subAction === 'collect-payment' && method === 'POST') {
      return readBody(req)
        .then((body) => {
          const visit = db.prepare('SELECT * FROM visits WHERE id = ?').get(visitId);
          if (!visit) return sendJson(res, 404, { error: 'Visit not found.' });

          const collectAmount = round2(body.amount);
          if (!(collectAmount > 0)) {
            return sendJson(res, 400, { error: 'Payment amount must be greater than ₹0.' });
          }
          if (collectAmount > round2(visit.pending_amount) + 0.001) {
            return sendJson(res, 400, {
              error: `Amount exceeds pending balance (₹${visit.pending_amount}).`,
            });
          }

          const paymentDate = normalizeDate(body.payment_date, localToday());
          const paymentMethod = normalizePaymentMethod(body.payment_method);
          const note = String(body.note || 'Pending payment collected').trim();

          const newPaid = round2(visit.amount_paid + collectAmount);
          const fin = computeVisitFinancials(
            visit.consultation_fees,
            visit.medicine_fees,
            newPaid
          );

          db.exec('BEGIN');
          try {
            db.prepare(
              `INSERT INTO payments (visit_id, amount, payment_date, payment_method, note)
               VALUES (?, ?, ?, ?, ?)`
            ).run(visitId, collectAmount, paymentDate, paymentMethod, note);

            const methodRows = db
              .prepare('SELECT DISTINCT payment_method FROM payments WHERE visit_id = ? AND amount > 0')
              .all(visitId);
            const methods = [...new Set(methodRows.map((r) => r.payment_method).filter(Boolean))];
            const visitMethod =
              methods.length > 1 ? methods.join(' + ') : methods[0] || paymentMethod;

            db.prepare(
              `UPDATE visits SET
                amount_paid = ?, pending_amount = ?, payment_status = ?, payment_method = ?,
                updated_at = datetime('now', 'localtime')
               WHERE id = ?`
            ).run(fin.amount_paid, fin.pending_amount, fin.payment_status, visitMethod, visitId);

            db.exec('COMMIT');
            const updated = db.prepare('SELECT * FROM visits WHERE id = ?').get(visitId);
            return sendJson(res, 200, { visit: updated });
          } catch (err) {
            db.exec('ROLLBACK');
            throw err;
          }
        })
        .catch((err) => sendJson(res, 400, { error: err.message }));
    }
  }

  // Follow-ups
  if (pathname === '/api/followups' && method === 'GET') {
    const today = normalizeDate(url.searchParams.get('today'), localToday());
    const data = getLatestPatientFollowups(today);
    return sendJson(res, 200, { today, ...data });
  }

  const followupActionMatch = pathname.match(/^\/api\/followups\/(\d+)\/(complete|reopen)$/);
  if (followupActionMatch && method === 'POST') {
    const visitId = Number(followupActionMatch[1]);
    const action = followupActionMatch[2];
    const visit = db.prepare('SELECT * FROM visits WHERE id = ?').get(visitId);
    if (!visit) return sendJson(res, 404, { error: 'Visit not found.' });

    const flag = action === 'complete' ? 1 : 0;
    db.prepare(
      `UPDATE visits SET followup_completed = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`
    ).run(flag, visitId);

    return sendJson(res, 200, { ok: true });
  }

  // Pending Payments
  if (pathname === '/api/pending-payments' && method === 'GET') {
    const today = normalizeDate(url.searchParams.get('today'), localToday());
    const filter = (url.searchParams.get('filter') || 'all').trim();
    const from = (url.searchParams.get('from') || '').trim();
    const to = (url.searchParams.get('to') || '').trim();
    const search = (url.searchParams.get('search') || '').trim();

    const conditions = ['pending_amount > 0'];
    const params = [];

    if (filter === 'partially_paid') {
      conditions.push("payment_status = 'Partially Paid'");
    } else if (filter === 'unpaid') {
      conditions.push("payment_status = 'Pending'");
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
      conditions.push('visit_date >= ?');
      params.push(from);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      conditions.push('visit_date <= ?');
      params.push(to);
    }
    if (search) {
      conditions.push('(case_number LIKE ? OR patient_name LIKE ? OR mobile LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    const items = db
      .prepare(
        `SELECT * FROM visits
         WHERE ${conditions.join(' AND ')}
         ORDER BY visit_date DESC, id DESC`
      )
      .all(...params);

    const overallRow = db
      .prepare(
        `SELECT
           COALESCE(SUM(pending_amount), 0) AS total_outstanding,
           COUNT(DISTINCT LOWER(TRIM(case_number))) AS total_patients,
           COUNT(*) AS total_entries
         FROM visits
         WHERE pending_amount > 0`
      )
      .get();

    const collectedTodayRow = db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS collected_today
         FROM payments
         WHERE payment_date = ?`
      )
      .get(today);

    return sendJson(res, 200, {
      today,
      summary: {
        totalOutstandingAmount: round2(overallRow.total_outstanding),
        totalPatientsWithPending: Number(overallRow.total_patients) || 0,
        totalPendingEntries: Number(overallRow.total_entries) || 0,
        totalCollectedToday: round2(collectedTodayRow.collected_today),
      },
      items,
    });
  }

  // Expenses
  if (pathname === '/api/expenses' && method === 'GET') {
    const today = normalizeDate(url.searchParams.get('today'), localToday());
    const month = normalizeMonth(url.searchParams.get('month'), today.slice(0, 7));
    const search = (url.searchParams.get('search') || '').trim();
    const monthPrefix = `${month}-%`;

    const conditions = ['expense_date LIKE ?'];
    const params = [monthPrefix];
    if (search) {
      conditions.push('(category LIKE ? OR description LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like);
    }

    const expenses = db
      .prepare(
        `SELECT * FROM expenses
         WHERE ${conditions.join(' AND ')}
         ORDER BY expense_date DESC, id DESC`
      )
      .all(...params);

    const monthRow = db
      .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE expense_date LIKE ?')
      .get(monthPrefix);

    const todayRow = db
      .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE expense_date = ?')
      .get(today);

    return sendJson(res, 200, {
      month,
      today,
      monthTotal: round2(monthRow.total),
      todayTotal: round2(todayRow.total),
      expenses,
    });
  }

  if (pathname === '/api/expenses' && method === 'POST') {
    return readBody(req)
      .then((body) => {
        const expenseDate = normalizeDate(body.expense_date, localToday());
        const category = String(body.category || 'Clinic Supplies').trim() || 'Clinic Supplies';
        const description = String(body.description || '').trim();
        const amount = round2(body.amount);

        if (!(amount > 0)) {
          return sendJson(res, 400, { error: 'Expense amount must be greater than ₹0.' });
        }

        const result = db
          .prepare(
            `INSERT INTO expenses (expense_date, category, description, amount)
             VALUES (?, ?, ?, ?)`
          )
          .run(expenseDate, category, description, amount);

        const created = db
          .prepare('SELECT * FROM expenses WHERE id = ?')
          .get(Number(result.lastInsertRowid));
        return sendJson(res, 201, { expense: created });
      })
      .catch((err) => sendJson(res, 400, { error: err.message }));
  }

  const expenseMatch = pathname.match(/^\/api\/expenses\/(\d+)$/);
  if (expenseMatch && method === 'DELETE') {
    const id = Number(expenseMatch[1]);
    const info = db.prepare('DELETE FROM expenses WHERE id = ?').run(id);
    if (info.changes === 0) return sendJson(res, 404, { error: 'Expense not found.' });
    return sendJson(res, 200, { ok: true });
  }

  // Backup & Restore for lifetime safety
  if (pathname === '/api/backup' && method === 'GET') {
    const visits = db.prepare('SELECT * FROM visits ORDER BY id ASC').all();
    const payments = db.prepare('SELECT * FROM payments ORDER BY id ASC').all();
    const expenses = db.prepare('SELECT * FROM expenses ORDER BY id ASC').all();
    return sendJson(res, 200, {
      app: 'Atharva Homeopathy Clinic Management',
      exported_at: new Date().toISOString(),
      visits,
      payments,
      expenses,
    });
  }

  if (pathname === '/api/restore' && method === 'POST') {
    return readBody(req)
      .then((body) => {
        if (!Array.isArray(body.visits) || !Array.isArray(body.expenses)) {
          return sendJson(res, 400, { error: 'Invalid backup file format.' });
        }

        const payments = Array.isArray(body.payments) ? body.payments : [];

        db.exec('BEGIN');
        try {
          db.exec('DELETE FROM payments; DELETE FROM visits; DELETE FROM expenses;');

          const insertVisit = db.prepare(
            `INSERT INTO visits (
              id, case_number, patient_name, mobile, visit_date, visit_type,
              reference, next_followup_date,
              consultation_fees, medicine_fees, total_fees,
              amount_paid, pending_amount, payment_status, payment_method, notes, followup_completed,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          );

          for (const v of body.visits) {
            const fin = computeVisitFinancials(v.consultation_fees, v.medicine_fees, v.amount_paid);
            insertVisit.run(
              v.id,
              String(v.case_number || ''),
              String(v.patient_name || ''),
              String(v.mobile || ''),
              normalizeDate(v.visit_date, localToday()),
              v.visit_type === 'Follow-up Patient' ? 'Follow-up Patient' : 'New Patient',
              String(v.reference || ''),
              v.next_followup_date || null,
              fin.consultation_fees,
              fin.medicine_fees,
              fin.total_fees,
              fin.amount_paid,
              fin.pending_amount,
              fin.payment_status,
              normalizePaymentMethod(v.payment_method),
              String(v.notes || ''),
              v.followup_completed ? 1 : 0,
              v.created_at || localToday(),
              v.updated_at || localToday()
            );
          }

          const insertPayment = db.prepare(
            `INSERT INTO payments (id, visit_id, amount, payment_date, payment_method, note, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          );
          for (const p of payments) {
            insertPayment.run(
              p.id,
              p.visit_id,
              round2(p.amount),
              normalizeDate(p.payment_date, localToday()),
              String(p.payment_method || 'Cash'),
              String(p.note || ''),
              p.created_at || localToday()
            );
          }

          const insertExpense = db.prepare(
            `INSERT INTO expenses (id, expense_date, category, description, amount, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          );
          for (const e of body.expenses) {
            insertExpense.run(
              e.id,
              normalizeDate(e.expense_date, localToday()),
              String(e.category || 'Clinic Supplies'),
              String(e.description || ''),
              round2(e.amount),
              e.created_at || localToday()
            );
          }

          db.exec('COMMIT');
          return sendJson(res, 200, {
            ok: true,
            counts: {
              visits: body.visits.length,
              payments: payments.length,
              expenses: body.expenses.length,
            },
          });
        } catch (err) {
          db.exec('ROLLBACK');
          throw err;
        }
      })
      .catch((err) => sendJson(res, 400, { error: err.message }));
  }

  return sendJson(res, 404, { error: 'API endpoint not found.' });
}

function serveStatic(req, res, url) {
  let reqPath = decodeURIComponent(url.pathname);
  if (reqPath === '/') reqPath = '/index.html';

  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath);

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback
    filePath = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Frontend build not found. Run npm.cmd run build first.');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      return handleApi(req, res, url);
    }
    return serveStatic(req, res, url);
  } catch (err) {
    console.error('Unhandled server error:', err);
    return sendJson(res, 500, { error: 'Internal server error' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Atharva Homeopathy Clinic Server running at http://localhost:${PORT}`);
  console.log(`Database stored permanently at: ${getDbPath()}`);
});
