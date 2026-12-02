import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'atharva-clinic.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const db = new DatabaseSync(DB_PATH);

// Ensure durable lifetime persistence on disk
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = FULL;
  PRAGMA foreign_keys = ON;
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_number TEXT NOT NULL,
    patient_name TEXT NOT NULL,
    mobile TEXT NOT NULL,
    visit_date TEXT NOT NULL,
    visit_type TEXT NOT NULL CHECK (visit_type IN ('New Patient', 'Follow-up Patient')),
    reference TEXT NOT NULL DEFAULT '',
    next_followup_date TEXT DEFAULT NULL,
    consultation_fees REAL NOT NULL DEFAULT 0,
    medicine_fees REAL NOT NULL DEFAULT 0,
    total_fees REAL NOT NULL DEFAULT 0,
    amount_paid REAL NOT NULL DEFAULT 0,
    pending_amount REAL NOT NULL DEFAULT 0,
    payment_status TEXT NOT NULL CHECK (payment_status IN ('Paid', 'Partially Paid', 'Pending')),
    payment_method TEXT NOT NULL DEFAULT 'Cash',
    notes TEXT NOT NULL DEFAULT '',
    followup_completed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE INDEX IF NOT EXISTS idx_visits_case_number ON visits(case_number);
  CREATE INDEX IF NOT EXISTS idx_visits_visit_date ON visits(visit_date);
  CREATE INDEX IF NOT EXISTS idx_visits_next_followup ON visits(next_followup_date);
  CREATE INDEX IF NOT EXISTS idx_visits_pending ON visits(pending_amount);

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visit_id INTEGER NOT NULL,
    amount REAL NOT NULL,
    payment_date TEXT NOT NULL,
    payment_method TEXT NOT NULL DEFAULT 'Cash',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (visit_id) REFERENCES visits(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(payment_date);
  CREATE INDEX IF NOT EXISTS idx_payments_visit_id ON payments(visit_id);

  CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    expense_date TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Clinic Supplies',
    description TEXT NOT NULL DEFAULT '',
    amount REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
`);

// Migrate existing databases to store payment_method directly on visits
const visitCols = db.prepare('PRAGMA table_info(visits)').all();
if (!visitCols.some((c) => c.name === 'payment_method')) {
  db.exec(`ALTER TABLE visits ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'Cash';`);
  db.exec(`
    UPDATE visits
    SET payment_method = COALESCE(
      (
        SELECT CASE
          WHEN COUNT(DISTINCT payment_method) > 1 THEN 'Cash + UPI'
          ELSE MAX(payment_method)
        END
        FROM payments
        WHERE payments.visit_id = visits.id
      ),
      'Cash'
    );
  `);
}

export function normalizePaymentMethod(val) {
  const s = String(val ?? '').trim().toUpperCase();
  if (s === 'UPI') return 'UPI';
  if (s === 'CASH + UPI' || s === 'CASH+UPI') return 'Cash + UPI';
  return 'Cash';
}

export function getDbPath() {
  return DB_PATH;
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
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function localMonth() {
  return localToday().slice(0, 7);
}
