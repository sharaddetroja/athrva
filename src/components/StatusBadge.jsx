import React from 'react';

export function PaymentStatusBadge({ status }) {
  const styles = {
    Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'Partially Paid': 'bg-amber-50 text-amber-800 border-amber-200',
    Pending: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
        styles[status] || 'bg-slate-100 text-slate-700 border-slate-200'
      }`}
    >
      {status}
    </span>
  );
}

export function VisitTypeBadge({ type }) {
  const isNew = type === 'New Patient';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
        isNew
          ? 'bg-teal-50 text-teal-800 border-teal-200'
          : 'bg-sky-50 text-sky-800 border-sky-200'
      }`}
    >
      {type}
    </span>
  );
}
