import { Pool } from 'pg';

const CONNECTION_STRING =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.POSTGRES_PRISMA_URL ||
  process.env.SUPABASE_DB_URL ||
  '';

export function hasDatabaseConfig() {
  return Boolean(CONNECTION_STRING);
}

export function getPool() {
  if (!CONNECTION_STRING) {
    throw new Error('Cloud database URL (DATABASE_URL) is not configured.');
  }
  if (!globalThis.__atharvaPgPool) {
    const isLocal =
      CONNECTION_STRING.includes('localhost') || CONNECTION_STRING.includes('127.0.0.1');
    globalThis.__atharvaPgPool = new Pool({
      connectionString: CONNECTION_STRING,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 5,
    });
  }
  return globalThis.__atharvaPgPool;
}

export async function ensureSchema() {
  if (globalThis.__atharvaSchemaReady) return;
  const pool = getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS visits (
      id SERIAL PRIMARY KEY,
      case_number TEXT NOT NULL,
      patient_name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      visit_date TEXT NOT NULL,
      visit_type TEXT NOT NULL CHECK (visit_type IN ('New Patient', 'Follow-up Patient')),
      reference TEXT NOT NULL DEFAULT '',
      next_followup_date TEXT DEFAULT NULL,
      consultation_fees DOUBLE PRECISION NOT NULL DEFAULT 0,
      medicine_fees DOUBLE PRECISION NOT NULL DEFAULT 0,
      total_fees DOUBLE PRECISION NOT NULL DEFAULT 0,
      amount_paid DOUBLE PRECISION NOT NULL DEFAULT 0,
      pending_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL CHECK (payment_status IN ('Paid', 'Partially Paid', 'Pending')),
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      notes TEXT NOT NULL DEFAULT '',
      followup_completed INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_visits_case_number ON visits(case_number);
    CREATE INDEX IF NOT EXISTS idx_visits_visit_date ON visits(visit_date);
    CREATE INDEX IF NOT EXISTS idx_visits_next_followup ON visits(next_followup_date);
    CREATE INDEX IF NOT EXISTS idx_visits_pending ON visits(pending_amount);

    CREATE TABLE IF NOT EXISTS payments (
      id SERIAL PRIMARY KEY,
      visit_id INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
      amount DOUBLE PRECISION NOT NULL,
      payment_date TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'Cash',
      note TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(payment_date);
    CREATE INDEX IF NOT EXISTS idx_payments_visit_id ON payments(visit_id);

    CREATE TABLE IF NOT EXISTS expenses (
      id SERIAL PRIMARY KEY,
      expense_date TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Clinic Supplies',
      description TEXT NOT NULL DEFAULT '',
      amount DOUBLE PRECISION NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);

    ALTER TABLE visits ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'Cash';
  `);
  globalThis.__atharvaSchemaReady = true;
}

export function normalizePaymentMethod(val) {
  const s = String(val ?? '').trim().toUpperCase();
  if (s === 'UPI') return 'UPI';
  if (s === 'CASH + UPI' || s === 'CASH+UPI') return 'Cash + UPI';
  return 'Cash';
}

export function round2(n) {
  const num = Number(n) || 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function computeVisitFinancials(consultationFees, medicineFees, amountPaid) {
  const consult = Math.max(0, round2(consultationFees));
  const medicine = Math.max(0, round2(medicineFees));
  const totalFees = round2(consult + medicine);
  const paid = Math.min(totalFees, Math.max(0, round2(amountPaid)));
  const pendingAmount = Math.max(0, round2(totalFees - paid));

  let paymentStatus = 'Pending';
  if (pendingAmount === 0) {
    paymentStatus = 'Paid';
  } else if (paid > 0) {
    paymentStatus = 'Partially Paid';
  }

  return {
    consultation_fees: consult,
    medicine_fees: medicine,
    total_fees: totalFees,
    amount_paid: paid,
    pending_amount: pendingAmount,
    payment_status: paymentStatus,
  };
}

export function localToday() {
  // Always default to IST (India Standard Time) on cloud servers
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
