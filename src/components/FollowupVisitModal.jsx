import React, { useMemo, useState } from 'react';
import { X, CalendarPlus, CheckCircle2, Banknote, Smartphone } from 'lucide-react';
import { api } from '../api/client';
import { computeFees, formatINR, todayISO } from '../utils/format';
import { PaymentStatusBadge } from './StatusBadge';
import FollowupDateField from './FollowupDateField';

export default function FollowupVisitModal({ patient, onClose, onSuccess }) {
  const [visitDate, setVisitDate] = useState(todayISO());
  const [consultationFees, setConsultationFees] = useState('');
  const [medicineFees, setMedicineFees] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [nextFollowupDate, setNextFollowupDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const calc = useMemo(
    () => computeFees(consultationFees, medicineFees, amountPaid),
    [consultationFees, medicineFees, amountPaid]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (calc.overpaid) {
      setError('Amount paid cannot be greater than total fees.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.createVisit({
        case_number: patient.case_number,
        patient_name: patient.patient_name,
        mobile: patient.mobile,
        visit_date: visitDate,
        visit_type: 'Follow-up Patient',
        reference: '',
        next_followup_date: nextFollowupDate || null,
        consultation_fees: Number(consultationFees) || 0,
        medicine_fees: Number(medicineFees) || 0,
        amount_paid: Number(amountPaid) || 0,
        payment_method: paymentMethod,
        notes: notes.trim(),
      });
      onSuccess(res.visit);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden">
        <div className="px-6 py-4 bg-emerald-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CalendarPlus className="w-5 h-5 text-emerald-200" />
            <div>
              <p className="text-xs uppercase tracking-wider text-emerald-200 font-semibold">
                Quick Follow-up Visit
              </p>
              <h3 className="text-lg font-bold">
                {patient.patient_name}{' '}
                <span className="text-emerald-200 font-medium text-sm">
                  • Case #{patient.case_number}
                </span>
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-emerald-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Patient Summary Pill */}
          <div className="grid grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
            <div>
              <span className="text-slate-500 block">Case Number</span>
              <span className="font-bold text-slate-900 text-sm">{patient.case_number}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Mobile Number</span>
              <span className="font-bold text-slate-900 text-sm">{patient.mobile}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Visit Type</span>
              <span className="font-bold text-sky-700 text-sm">Follow-up Patient</span>
            </div>
          </div>

          {patient.previous_pending_amount > 0 && (
            <div className="px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
              Note: This patient also has{' '}
              <strong className="font-bold">{formatINR(patient.previous_pending_amount)}</strong>{' '}
              pending from earlier visit(s) in Pending Payments.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Visit Date
              </label>
              <input
                type="date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>
            <FollowupDateField
              label="Next Follow-up Date (Optional)"
              baseDate={visitDate}
              value={nextFollowupDate}
              onChange={setNextFollowupDate}
              compact
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Consultation Fees (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                autoFocus
                value={consultationFees}
                onChange={(e) => setConsultationFees(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 text-sm font-semibold border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Medicine Fees (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={medicineFees}
                onChange={(e) => setMedicineFees(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 text-sm font-semibold border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600 tabular-nums"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Amount Paid (₹)
                </label>
                {calc.totalFees > 0 && (
                  <button
                    type="button"
                    onClick={() => setAmountPaid(String(calc.totalFees))}
                    className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Full
                  </button>
                )}
              </div>
              <input
                type="number"
                min="0"
                step="0.01"
                value={amountPaid}
                onChange={(e) => setAmountPaid(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-2 text-sm font-semibold border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600 tabular-nums"
              />
            </div>
          </div>

          {/* Payment Mode: Cash or UPI */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Payment Mode (Cash / UPI)
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { id: 'Cash', label: 'Cash', Icon: Banknote },
                { id: 'UPI', label: 'UPI', Icon: Smartphone },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPaymentMethod(id)}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                    paymentMethod === id
                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Auto Calculation Summary */}
          <div className="grid grid-cols-3 gap-3 bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 items-center">
            <div>
              <div className="text-[11px] text-slate-600 font-medium">Total Fees</div>
              <div className="text-base font-bold text-slate-900 tabular-nums">
                {formatINR(calc.totalFees)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-600 font-medium">Pending Amount</div>
              <div
                className={`text-base font-bold tabular-nums ${
                  calc.pendingAmount > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {formatINR(calc.pendingAmount)}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-slate-600 font-medium mb-0.5">Status</div>
              <PaymentStatusBadge status={calc.paymentStatus} />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Short Notes (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., 15 days medicine given"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl shadow-sm cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Follow-up Visit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
