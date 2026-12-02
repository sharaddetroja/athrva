import {
  hasDatabaseConfig,
  getPool,
  ensureSchema,
  round2,
  computeVisitFinancials,
  normalizePaymentMethod,
  localToday,
} from './db.js';

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-clinic-pin');
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return req.body ? JSON.parse(req.body) : {};
    }
    if (Buffer.isBuffer(req.body)) {
      const s = req.body.toString('utf8');
      return s ? JSON.parse(s) : {};
    }
    return req.body;
  }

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

async function getLatestPatientFollowups(pool, today) {
  const { rows } = await pool.query(
    `SELECT id, case_number, patient_name, mobile, visit_date, visit_type,
            next_followup_date, pending_amount, followup_completed, notes
     FROM visits
     ORDER BY visit_date DESC, id DESC`
  );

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

  dueToday.sort((a, b) => a.patient_name.localeCompare(b.patient_name));
  overdue.sort((a, b) => a.next_followup_date.localeCompare(b.next_followup_date));
  upcoming.sort((a, b) => a.next_followup_date.localeCompare(b.next_followup_date));
  withoutDate.sort((a, b) => b.last_visit_date.localeCompare(a.last_visit_date));
  completed.sort((a, b) => b.last_visit_date.localeCompare(a.last_visit_date));

  return { dueToday, overdue, upcoming, withoutDate, completed };
}

export default async function handler(req, res) {
  const method = req.method || 'GET';

  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-clinic-pin');
    res.end();
    return;
  }

  const url = new URL(req.url || '/api/health', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const requiredPin = (process.env.CLINIC_PIN || '').trim();

  // Health endpoint
  if (pathname === '/api/health' && method === 'GET') {
    if (!hasDatabaseConfig()) {
      return sendJson(res, 200, {
        ok: false,
        needsDatabase: true,
        mode: 'unconfigured',
        today: localToday(),
      });
    }
    try {
      await ensureSchema();
      return sendJson(res, 200, {
        ok: true,
        mode: 'postgres',
        pinRequired: Boolean(requiredPin),
        today: localToday(),
      });
    } catch (err) {
      return sendJson(res, 500, {
        ok: false,
        needsDatabase: true,
        error: err.message,
      });
    }
  }

  // PIN verification
  if (pathname === '/api/auth/verify' && method === 'POST') {
    const body = await readBody(req).catch(() => ({}));
    if (!requiredPin || String(body.pin || '').trim() === requiredPin) {
      return sendJson(res, 200, { ok: true });
    }
    return sendJson(res, 401, { error: 'Incorrect Clinic PIN.' });
  }

  if (requiredPin) {
    const supplied = String(req.headers['x-clinic-pin'] || '').trim();
    if (supplied !== requiredPin) {
      return sendJson(res, 401, { error: 'Clinic PIN required.', pinRequired: true });
    }
  }

  if (!hasDatabaseConfig()) {
    return sendJson(res, 503, {
      error:
        'Cloud database is not connected yet. Add DATABASE_URL (Neon or Supabase Postgres) in Vercel Environment Variables.',
      needsDatabase: true,
    });
  }

  try {
    await ensureSchema();
    const pool = getPool();

    // Dashboard
    if (pathname === '/api/dashboard' && method === 'GET') {
      const today = normalizeDate(url.searchParams.get('today'), localToday());
      const month = normalizeMonth(url.searchParams.get('month'), today.slice(0, 7));
      const monthPrefix = `${month}-%`;

      const todayStatsRes = await pool.query(
        `SELECT
           COUNT(*)::int AS total_patients,
           COALESCE(SUM(CASE WHEN visit_type = 'New Patient' THEN 1 ELSE 0 END), 0)::int AS new_patients,
           COALESCE(SUM(CASE WHEN visit_type = 'Follow-up Patient' THEN 1 ELSE 0 END), 0)::int AS followup_patients
         FROM visits
         WHERE visit_date = $1`,
        [today]
      );
      const todayStats = todayStatsRes.rows[0];

      const monthVisitsRes = await pool.query(
        `SELECT
           COUNT(*)::int AS total_patients,
           COALESCE(SUM(CASE WHEN visit_type = 'New Patient' THEN 1 ELSE 0 END), 0)::int AS new_patients,
           COALESCE(SUM(CASE WHEN visit_type = 'Follow-up Patient' THEN 1 ELSE 0 END), 0)::int AS followup_patients,
           COALESCE(SUM(consultation_fees), 0) AS consultation_fees,
           COALESCE(SUM(medicine_fees), 0) AS medicine_fees,
           COALESCE(SUM(total_fees), 0) AS total_billed,
           COALESCE(SUM(pending_amount), 0) AS month_pending
         FROM visits
         WHERE visit_date LIKE $1`,
        [monthPrefix]
      );
      const monthVisits = monthVisitsRes.rows[0];

      const monthCollectedRes = await pool.query(
        `SELECT COALESCE(SUM(amount), 0) AS total_collected
         FROM payments
         WHERE payment_date LIKE $1`,
        [monthPrefix]
      );

      const todayCollectedRes = await pool.query(
        `SELECT COALESCE(SUM(amount), 0) AS today_collected
         FROM payments
         WHERE payment_date = $1`,
        [today]
      );

      const totalPendingRes = await pool.query(
        `SELECT
           COALESCE(SUM(pending_amount), 0) AS total_pending,
           COUNT(*)::int AS pending_entries,
           COUNT(DISTINCT LOWER(TRIM(case_number)))::int AS pending_patients
         FROM visits
         WHERE pending_amount > 0`
      );
      const totalPendingRow = totalPendingRes.rows[0];

      const monthExpensesRes = await pool.query(
        `SELECT COALESCE(SUM(amount), 0) AS total_expenses
         FROM expenses
         WHERE expense_date LIKE $1`,
        [monthPrefix]
      );

      const followups = await getLatestPatientFollowups(pool, today);
      const monthFeesCollected = round2(monthCollectedRes.rows[0].total_collected);
      const monthExpenses = round2(monthExpensesRes.rows[0].total_expenses);
      const monthNetIncome = round2(monthFeesCollected - monthExpenses);

      const recentRes = await pool.query(
        `SELECT id, case_number, patient_name, mobile, visit_date, visit_type,
                total_fees, amount_paid, pending_amount, payment_status
         FROM visits
         ORDER BY visit_date DESC, id DESC
         LIMIT 6`
      );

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
          todayCollected: round2(todayCollectedRes.rows[0].today_collected),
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
        recentVisits: recentRes.rows,
      });
    }

    // Patient quick lookup
    if (pathname === '/api/patients/lookup' && method === 'GET') {
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const { rows } = await pool.query(
        `SELECT id, case_number, patient_name, mobile, reference, visit_date, pending_amount
         FROM visits
         ORDER BY visit_date DESC, id DESC`
      );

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
        params.push(`%${search}%`);
        const p = `$${params.length}`;
        conditions.push(
          `(case_number ILIKE ${p} OR patient_name ILIKE ${p} OR mobile ILIKE ${p} OR reference ILIKE ${p})`
        );
      }
      if (visitType && visitType !== 'all') {
        params.push(visitType);
        conditions.push(`visit_type = $${params.length}`);
      }
      if (paymentStatus && paymentStatus !== 'all') {
        params.push(paymentStatus);
        conditions.push(`payment_status = $${params.length}`);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
        params.push(from);
        conditions.push(`visit_date >= $${params.length}`);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
        params.push(to);
        conditions.push(`visit_date <= $${params.length}`);
      }

      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const { rows } = await pool.query(
        `SELECT * FROM visits ${where} ORDER BY visit_date DESC, id DESC`,
        params
      );
      return sendJson(res, 200, { visits: rows });
    }

    // Create visit
    if (pathname === '/api/visits' && method === 'POST') {
      const body = await readBody(req);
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

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const insertRes = await client.query(
          `INSERT INTO visits (
            case_number, patient_name, mobile, visit_date, visit_type,
            reference, next_followup_date,
            consultation_fees, medicine_fees, total_fees,
            amount_paid, pending_amount, payment_status, payment_method, notes, followup_completed
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,0)
          RETURNING *`,
          [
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
          ]
        );
        const created = insertRes.rows[0];

        if (fin.amount_paid > 0) {
          await client.query(
            `INSERT INTO payments (visit_id, amount, payment_date, payment_method, note)
             VALUES ($1, $2, $3, $4, $5)`,
            [
              created.id,
              fin.amount_paid,
              visitDate,
              paymentMethod,
              'Initial visit payment',
            ]
          );
        }

        await client.query('COMMIT');
        return sendJson(res, 201, { visit: created });
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    // Visit update / delete / payments / collect-payment
    const visitMatch = pathname.match(/^\/api\/visits\/(\d+)(?:\/(collect-payment|payments))?$/);
    if (visitMatch) {
      const visitId = Number(visitMatch[1]);
      const subAction = visitMatch[2];

      if (!subAction && method === 'PUT') {
        const body = await readBody(req);
        const existingRes = await pool.query('SELECT * FROM visits WHERE id = $1', [visitId]);
        const existing = existingRes.rows[0];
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
          return sendJson(res, 400, {
            error: 'Case Number, Patient Name, and Mobile are required.',
          });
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

        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const updRes = await client.query(
            `UPDATE visits SET
              case_number = $1, patient_name = $2, mobile = $3, visit_date = $4, visit_type = $5,
              reference = $6, next_followup_date = $7,
              consultation_fees = $8, medicine_fees = $9, total_fees = $10,
              amount_paid = $11, pending_amount = $12, payment_status = $13, payment_method = $14, notes = $15,
              updated_at = NOW()
             WHERE id = $16
             RETURNING *`,
            [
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
              visitId,
            ]
          );

          const sumRes = await client.query(
            'SELECT COALESCE(SUM(amount), 0) AS s, COUNT(*)::int AS c FROM payments WHERE visit_id = $1',
            [visitId]
          );
          const currentLedgerSum = round2(sumRes.rows[0].s);
          const paymentCount = Number(sumRes.rows[0].c);
          const diff = round2(fin.amount_paid - currentLedgerSum);

          if (Math.abs(diff) >= 0.01) {
            if (paymentCount <= 1 && fin.amount_paid >= 0) {
              await client.query('DELETE FROM payments WHERE visit_id = $1', [visitId]);
              if (fin.amount_paid > 0) {
                await client.query(
                  `INSERT INTO payments (visit_id, amount, payment_date, payment_method, note)
                   VALUES ($1, $2, $3, $4, 'Visit payment')`,
                  [visitId, fin.amount_paid, visitDate, paymentMethod]
                );
              }
            } else {
              await client.query(
                `INSERT INTO payments (visit_id, amount, payment_date, payment_method, note)
                 VALUES ($1, $2, $3, $4, 'Edited visit adjustment')`,
                [visitId, diff, localToday(), paymentMethod]
              );
            }
          } else if (paymentCount === 1 && body.payment_method) {
            await client.query('UPDATE payments SET payment_method = $1 WHERE visit_id = $2', [
              paymentMethod,
              visitId,
            ]);
          }

          await client.query('COMMIT');
          return sendJson(res, 200, { visit: updRes.rows[0] });
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }
      }

      if (!subAction && method === 'DELETE') {
        const delRes = await pool.query('DELETE FROM visits WHERE id = $1', [visitId]);
        if (delRes.rowCount === 0) return sendJson(res, 404, { error: 'Visit not found.' });
        return sendJson(res, 200, { ok: true });
      }

      if (subAction === 'payments' && method === 'GET') {
        const { rows } = await pool.query(
          'SELECT * FROM payments WHERE visit_id = $1 ORDER BY payment_date DESC, id DESC',
          [visitId]
        );
        return sendJson(res, 200, { payments: rows });
      }

      if (subAction === 'collect-payment' && method === 'POST') {
        const body = await readBody(req);
        const visitRes = await pool.query('SELECT * FROM visits WHERE id = $1', [visitId]);
        const visit = visitRes.rows[0];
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
        const fin = computeVisitFinancials(visit.consultation_fees, visit.medicine_fees, newPaid);

        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            `INSERT INTO payments (visit_id, amount, payment_date, payment_method, note)
             VALUES ($1, $2, $3, $4, $5)`,
            [visitId, collectAmount, paymentDate, paymentMethod, note]
          );
          const methodRes = await client.query(
            'SELECT DISTINCT payment_method FROM payments WHERE visit_id = $1 AND amount > 0',
            [visitId]
          );
          const methods = [...new Set(methodRes.rows.map((r) => r.payment_method).filter(Boolean))];
          const visitMethod =
            methods.length > 1 ? methods.join(' + ') : methods[0] || paymentMethod;

          const updRes = await client.query(
            `UPDATE visits SET
              amount_paid = $1, pending_amount = $2, payment_status = $3, payment_method = $4, updated_at = NOW()
             WHERE id = $5
             RETURNING *`,
            [fin.amount_paid, fin.pending_amount, fin.payment_status, visitMethod, visitId]
          );
          await client.query('COMMIT');
          return sendJson(res, 200, { visit: updRes.rows[0] });
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }
      }
    }

    // Follow-ups
    if (pathname === '/api/followups' && method === 'GET') {
      const today = normalizeDate(url.searchParams.get('today'), localToday());
      const data = await getLatestPatientFollowups(pool, today);
      return sendJson(res, 200, { today, ...data });
    }

    const followupActionMatch = pathname.match(/^\/api\/followups\/(\d+)\/(complete|reopen)$/);
    if (followupActionMatch && method === 'POST') {
      const visitId = Number(followupActionMatch[1]);
      const action = followupActionMatch[2];
      const flag = action === 'complete' ? 1 : 0;
      const upd = await pool.query(
        'UPDATE visits SET followup_completed = $1, updated_at = NOW() WHERE id = $2',
        [flag, visitId]
      );
      if (upd.rowCount === 0) return sendJson(res, 404, { error: 'Visit not found.' });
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
        params.push(from);
        conditions.push(`visit_date >= $${params.length}`);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
        params.push(to);
        conditions.push(`visit_date <= $${params.length}`);
      }
      if (search) {
        params.push(`%${search}%`);
        const p = `$${params.length}`;
        conditions.push(`(case_number ILIKE ${p} OR patient_name ILIKE ${p} OR mobile ILIKE ${p})`);
      }

      const itemsRes = await pool.query(
        `SELECT * FROM visits WHERE ${conditions.join(' AND ')} ORDER BY visit_date DESC, id DESC`,
        params
      );

      const overallRes = await pool.query(
        `SELECT
           COALESCE(SUM(pending_amount), 0) AS total_outstanding,
           COUNT(DISTINCT LOWER(TRIM(case_number)))::int AS total_patients,
           COUNT(*)::int AS total_entries
         FROM visits
         WHERE pending_amount > 0`
      );
      const overallRow = overallRes.rows[0];

      const collectedRes = await pool.query(
        'SELECT COALESCE(SUM(amount), 0) AS collected_today FROM payments WHERE payment_date = $1',
        [today]
      );

      return sendJson(res, 200, {
        today,
        summary: {
          totalOutstandingAmount: round2(overallRow.total_outstanding),
          totalPatientsWithPending: Number(overallRow.total_patients) || 0,
          totalPendingEntries: Number(overallRow.total_entries) || 0,
          totalCollectedToday: round2(collectedRes.rows[0].collected_today),
        },
        items: itemsRes.rows,
      });
    }

    // Expenses
    if (pathname === '/api/expenses' && method === 'GET') {
      const today = normalizeDate(url.searchParams.get('today'), localToday());
      const month = normalizeMonth(url.searchParams.get('month'), today.slice(0, 7));
      const search = (url.searchParams.get('search') || '').trim();
      const monthPrefix = `${month}-%`;

      const conditions = ['expense_date LIKE $1'];
      const params = [monthPrefix];
      if (search) {
        params.push(`%${search}%`);
        const p = `$${params.length}`;
        conditions.push(`(category ILIKE ${p} OR description ILIKE ${p})`);
      }

      const expRes = await pool.query(
        `SELECT * FROM expenses WHERE ${conditions.join(' AND ')} ORDER BY expense_date DESC, id DESC`,
        params
      );
      const monthRes = await pool.query(
        'SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE expense_date LIKE $1',
        [monthPrefix]
      );
      const todayRes = await pool.query(
        'SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE expense_date = $1',
        [today]
      );

      return sendJson(res, 200, {
        month,
        today,
        monthTotal: round2(monthRes.rows[0].total),
        todayTotal: round2(todayRes.rows[0].total),
        expenses: expRes.rows,
      });
    }

    if (pathname === '/api/expenses' && method === 'POST') {
      const body = await readBody(req);
      const expenseDate = normalizeDate(body.expense_date, localToday());
      const category = String(body.category || 'Clinic Supplies').trim() || 'Clinic Supplies';
      const description = String(body.description || '').trim();
      const amount = round2(body.amount);

      if (!(amount > 0)) {
        return sendJson(res, 400, { error: 'Expense amount must be greater than ₹0.' });
      }

      const insRes = await pool.query(
        `INSERT INTO expenses (expense_date, category, description, amount)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [expenseDate, category, description, amount]
      );
      return sendJson(res, 201, { expense: insRes.rows[0] });
    }

    const expenseMatch = pathname.match(/^\/api\/expenses\/(\d+)$/);
    if (expenseMatch && method === 'DELETE') {
      const id = Number(expenseMatch[1]);
      const delRes = await pool.query('DELETE FROM expenses WHERE id = $1', [id]);
      if (delRes.rowCount === 0) return sendJson(res, 404, { error: 'Expense not found.' });
      return sendJson(res, 200, { ok: true });
    }

    // Backup
    if (pathname === '/api/backup' && method === 'GET') {
      const [vRes, pRes, eRes] = await Promise.all([
        pool.query('SELECT * FROM visits ORDER BY id ASC'),
        pool.query('SELECT * FROM payments ORDER BY id ASC'),
        pool.query('SELECT * FROM expenses ORDER BY id ASC'),
      ]);
      return sendJson(res, 200, {
        app: 'Atharva Homeopathy Clinic Management',
        exported_at: new Date().toISOString(),
        visits: vRes.rows,
        payments: pRes.rows,
        expenses: eRes.rows,
      });
    }

    // Restore
    if (pathname === '/api/restore' && method === 'POST') {
      const body = await readBody(req);
      if (!Array.isArray(body.visits) || !Array.isArray(body.expenses)) {
        return sendJson(res, 400, { error: 'Invalid backup file format.' });
      }
      const payments = Array.isArray(body.payments) ? body.payments : [];

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM payments; DELETE FROM visits; DELETE FROM expenses;');

        for (const v of body.visits) {
          const fin = computeVisitFinancials(v.consultation_fees, v.medicine_fees, v.amount_paid);
          await client.query(
            `INSERT INTO visits (
              id, case_number, patient_name, mobile, visit_date, visit_type,
              reference, next_followup_date,
              consultation_fees, medicine_fees, total_fees,
              amount_paid, pending_amount, payment_status, payment_method, notes, followup_completed
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
            [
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
            ]
          );
        }

        for (const p of payments) {
          await client.query(
            `INSERT INTO payments (id, visit_id, amount, payment_date, payment_method, note)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              p.id,
              p.visit_id,
              round2(p.amount),
              normalizeDate(p.payment_date, localToday()),
              String(p.payment_method || 'Cash'),
              String(p.note || ''),
            ]
          );
        }

        for (const e of body.expenses) {
          await client.query(
            `INSERT INTO expenses (id, expense_date, category, description, amount)
             VALUES ($1, $2, $3, $4, $5)`,
            [
              e.id,
              normalizeDate(e.expense_date, localToday()),
              String(e.category || 'Clinic Supplies'),
              String(e.description || ''),
              round2(e.amount),
            ]
          );
        }

        // Sync Postgres serial sequences after explicit ID inserts
        await client.query(`
          SELECT setval(pg_get_serial_sequence('visits', 'id'), COALESCE((SELECT MAX(id) FROM visits), 1), (SELECT COUNT(*) > 0 FROM visits));
          SELECT setval(pg_get_serial_sequence('payments', 'id'), COALESCE((SELECT MAX(id) FROM payments), 1), (SELECT COUNT(*) > 0 FROM payments));
          SELECT setval(pg_get_serial_sequence('expenses', 'id'), COALESCE((SELECT MAX(id) FROM expenses), 1), (SELECT COUNT(*) > 0 FROM expenses));
        `);

        await client.query('COMMIT');
        return sendJson(res, 200, {
          ok: true,
          counts: {
            visits: body.visits.length,
            payments: payments.length,
            expenses: body.expenses.length,
          },
        });
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    return sendJson(res, 404, { error: 'API endpoint not found.' });
  } catch (err) {
    console.error('Vercel API error:', err);
    return sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
}
