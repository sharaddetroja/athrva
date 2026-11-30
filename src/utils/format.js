export function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(baseIso, days) {
  const src = /^\d{4}-\d{2}-\d{2}$/.test(baseIso) ? baseIso : todayISO();
  const [y, m, d] = src.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function addMonthsISO(baseIso, months) {
  const src = /^\d{4}-\d{2}-\d{2}$/.test(baseIso) ? baseIso : todayISO();
  const [y, m, d] = src.split('-').map(Number);
  const targetMonth = new Date(y, m - 1 + months, 1);
  const maxDay = new Date(
    targetMonth.getFullYear(),
    targetMonth.getMonth() + 1,
    0
  ).getDate();
  const clampedDay = Math.min(d, maxDay);
  const yy = targetMonth.getFullYear();
  const mm = String(targetMonth.getMonth() + 1).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function currentMonthISO() {
  return todayISO().slice(0, 7);
}

export function round2(val) {
  const num = Number(val) || 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function formatINR(amount) {
  const num = round2(amount);
  const hasDecimals = Math.abs(num % 1) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDateDisplay(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatMonthDisplay(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '';
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

export function computeFees(consultation, medicine, paid) {
  const c = Math.max(0, round2(consultation));
  const m = Math.max(0, round2(medicine));
  const total = round2(c + m);
  const rawPaid = Math.max(0, round2(paid));
  const clampedPaid = Math.min(total, rawPaid);
  const pending = Math.max(0, round2(total - clampedPaid));

  let status = 'Pending';
  if (pending === 0) {
    status = 'Paid';
  } else if (clampedPaid > 0) {
    status = 'Partially Paid';
  }

  return {
    totalFees: total,
    amountPaid: clampedPaid,
    pendingAmount: pending,
    paymentStatus: status,
    overpaid: rawPaid > total,
  };
}
