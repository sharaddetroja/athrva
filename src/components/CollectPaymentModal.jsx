import React, { useEffect, useState } from 'react';
import { X, IndianRupee, CheckCircle2, History, Banknote, Smartphone } from 'lucide-react';
import { api } from '../api/client';
import { formatDateDisplay, formatINR, round2, todayISO } from '../utils/format';
import { PaymentStatusBadge } from './StatusBadge';

export default function CollectPaymentModal({ visit, onClose, onSuccess }) {
  const [amount, setAmount] = useState(String(round2(visit.pending_amount)));
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [note, setNote] = useState('');
  const [history, setHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setAmount(String(round2(visit.pending_amount)));
    setPaymentDate(todayISO());
    setPaymentMethod('Cash');
    setNote('');
    setError('');
    api
      .getVisitPayments(visit.id)
      .then((res) => setHistory(res.payments || []))
      .catch(() => setHistory([]));
  }, [visit]);

  const entered = round2(amount);
  const pendingNow = round2(visit.pending_amount);
  const afterRemaining = Math.max(0, round2(pendingNow - (entered > 0 ? entered : 0)));
  const afterPaid = round2(visit.amount_paid + (entered > 0 ? Math.min(entered, pendingNow) : 0));
  const afterStatus =
    afterRemaining === 0 ? 'Paid' : afterPaid > 0 ? 'Partially Paid' : 'Pending';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!(entered > 0)) {
      setError('Please enter an amount greater than ₹0.');
      return;
    }
    if (entered > pendingNow + 0.001) {
      setError(`Amount cannot exceed pending balance of ${formatINR(pendingNow)}.`);
      return;
    }
    setSaving(true);
    try {
      const res = await api.collectPayment(visit.id, {
        amount: entered,
        payment_date: paymentDate,
        payment_method: paymentMethod,
        note: note.trim() || 'Pending payment collected',
      });
      onSuccess(res.visit, entered);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 bg-emerald-900 text-white flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-wider text-emerald-200 font-semibold">
              Collect Pending Payment
            </p>
            <h3 className="text-lg font-bold mt-0.5">
              {visit.patient_name}{' '}
              <span className="text-emerald-200 font-medium text-sm">
                (Case #{visit.case_number})
              </span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-emerald-100 transition cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Current Balance Strip */}
          <div className="grid grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-center">
            <div>
              <div className="text-xs text-slate-500 font-medium">Total Fees</div>
              <div className="text-base font-bold text-slate-800 tabular-nums mt-0.5">
                {formatINR(visit.total_fees)}
              </div>
            </div>
            <div className="border-x border-slate-200">
              <div className="text-xs text-slate-500 font-medium">Already Paid</div>
              <div className="text-base font-bold text-emerald-700 tabular-nums mt-0.5">
                {formatINR(visit.amount_paid)}
              </div>
            </div>
            <div>
              <div className="text-xs text-rose-600 font-semibold">Pending Balance</div>
              <div className="text-base font-extrabold text-rose-700 tabular-nums mt-0.5">
                {formatINR(pendingNow)}
              </div>
            </div>
          </div>

          {/* Amount Input + Quick Full Pay */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-sm font-semibold text-slate-700">
                Amount Collecting Now (₹)
              </label>
              <button
                type="button"
                onClick={() => setAmount(String(pendingNow))}
                className="text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-lg transition cursor-pointer"
              >
                Pay Full {formatINR(pendingNow)}
              </button>
            </div>
            <div className="relative">
              <IndianRupee className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={pendingNow}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                autoFocus
                required
                className="w-full pl-10 pr-4 py-3 text-xl font-bold text-slate-900 bg-white border-2 border-emerald-500 rounded-xl focus:outline-none focus:ring-4 focus:ring-emerald-500/15 tabular-nums"
                placeholder="0"
              />
            </div>
          </div>

          {/* Payment Method & Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Payment Mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'Cash', label: 'Cash', Icon: Banknote },
                  { id: 'UPI', label: 'UPI', Icon: Smartphone },
                ].map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPaymentMethod(id)}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold border transition cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                      paymentMethod === id
                        ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Payment Date
              </label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          {/* Optional Note */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Note (Optional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., Paid at reception via GPay"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>

          {/* Live Preview After Payment */}
          <div className="flex items-center justify-between bg-emerald-50/70 border border-emerald-200 rounded-xl px-4 py-3 text-sm">
            <div>
              <span className="text-slate-600">After payment remaining: </span>
              <span className="font-bold text-slate-900 tabular-nums">
                {formatINR(afterRemaining)}
              </span>
            </div>
            <PaymentStatusBadge status={afterStatus} />
          </div>

          {history.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <History className="w-3.5 h-3.5" />
                {showHistory ? 'Hide' : 'View'} Payment History ({history.length})
              </button>
              {showHistory && (
                <div className="mt-2 max-h-32 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
                  {history.map((p) => (
                    <div key={p.id} className="px-3 py-2 flex items-center justify-between">
                      <div>
                        <span className="font-semibold text-slate-800">
                          {formatDateDisplay(p.payment_date)}
                        </span>
                        <span className="text-slate-500 ml-2">
                          • {p.payment_method}
                          {p.note ? ` (${p.note})` : ''}
                        </span>
                      </div>
                      <span className="font-bold text-emerald-700 tabular-nums">
                        +{formatINR(p.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl shadow-sm transition cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Saving...' : `Save Payment (${formatINR(entered > 0 ? entered : 0)})`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
