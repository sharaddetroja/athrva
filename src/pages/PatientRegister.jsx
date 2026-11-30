import React, { useEffect, useMemo, useState } from 'react';
import {
  UserPlus,
  Search,
  Edit3,
  Trash2,
  CheckCircle2,
  IndianRupee,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';
import { computeFees, formatDateDisplay, formatINR, todayISO } from '../utils/format';
import { PaymentStatusBadge, VisitTypeBadge } from '../components/StatusBadge';

function emptyForm() {
  return {
    case_number: '',
    patient_name: '',
    mobile: '',
    visit_date: todayISO(),
    visit_type: 'New Patient',
    reference: '',
    next_followup_date: '',
    consultation_fees: '',
    medicine_fees: '',
    amount_paid: '',
    notes: '',
  };
}

export default function PatientRegister({ onDataChanged, onCollectPayment, refreshKey }) {
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Quick-fill lookup for returning patients
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupResults, setLookupResults] = useState([]);
  const [showLookup, setShowLookup] = useState(false);

  // Register list & filters
  const [visits, setVisits] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const calc = useMemo(
    () => computeFees(form.consultation_fees, form.medicine_fees, form.amount_paid),
    [form.consultation_fees, form.medicine_fees, form.amount_paid]
  );

  const loadVisits = async () => {
    setLoadingList(true);
    try {
      const res = await api.getVisits({
        search,
        visit_type: filterType,
        payment_status: filterStatus,
        from: fromDate,
        to: toDate,
      });
      setVisits(res.visits || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    loadVisits();
  }, [search, filterType, filterStatus, fromDate, toDate, refreshKey]);

  useEffect(() => {
    const q = lookupQuery.trim();
    if (!q) {
      setLookupResults([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .lookupPatients(q)
        .then((res) => setLookupResults(res.patients || []))
        .catch(() => setLookupResults([]));
    }, 150);
    return () => clearTimeout(timer);
  }, [lookupQuery]);

  const handleSelectReturning = (p) => {
    setForm((prev) => ({
      ...prev,
      case_number: p.case_number,
      patient_name: p.patient_name,
      mobile: p.mobile,
      reference: p.reference || prev.reference,
      visit_type: 'Follow-up Patient',
      visit_date: todayISO(),
    }));
    setLookupQuery('');
    setShowLookup(false);
    setSuccessMsg(`Loaded returning patient ${p.patient_name} (Case #${p.case_number}).`);
    setTimeout(() => setSuccessMsg(''), 3000);
  };

  const handleReset = () => {
    setForm(emptyForm());
    setEditingId(null);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!form.case_number.trim()) {
      setError('Please enter a Case Number.');
      return;
    }
    if (!form.patient_name.trim()) {
      setError('Please enter Patient Name.');
      return;
    }
    if (!form.mobile.trim()) {
      setError('Please enter Mobile Number.');
      return;
    }
    if (calc.overpaid) {
      setError('Amount Paid cannot exceed Total Fees.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        case_number: form.case_number.trim(),
        patient_name: form.patient_name.trim(),
        mobile: form.mobile.trim(),
        visit_date: form.visit_date || todayISO(),
        visit_type: form.visit_type,
        reference: form.reference.trim(),
        next_followup_date: form.next_followup_date || null,
        consultation_fees: Number(form.consultation_fees) || 0,
        medicine_fees: Number(form.medicine_fees) || 0,
        amount_paid: Number(form.amount_paid) || 0,
        notes: form.notes.trim(),
      };

      if (editingId) {
        await api.updateVisit(editingId, payload);
        setSuccessMsg('Visit updated successfully.');
      } else {
        await api.createVisit(payload);
        setSuccessMsg('Patient visit saved successfully.');
      }

      setForm(emptyForm());
      setEditingId(null);
      await loadVisits();
      onDataChanged();
      setTimeout(() => setSuccessMsg(''), 3500);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (v) => {
    setEditingId(v.id);
    setForm({
      case_number: v.case_number,
      patient_name: v.patient_name,
      mobile: v.mobile,
      visit_date: v.visit_date,
      visit_type: v.visit_type,
      reference: v.reference || '',
      next_followup_date: v.next_followup_date || '',
      consultation_fees: String(v.consultation_fees ?? 0),
      medicine_fees: String(v.medicine_fees ?? 0),
      amount_paid: String(v.amount_paid ?? 0),
      notes: v.notes || '',
    });
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (v) => {
    if (!window.confirm(`Delete visit for ${v.patient_name} (Case #${v.case_number})?`)) {
      return;
    }
    try {
      await api.deleteVisit(v.id);
      if (editingId === v.id) handleReset();
      await loadVisits();
      onDataChanged();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Patient Entry Form Card */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-100 text-emerald-800">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {editingId ? 'Edit Patient Visit' : 'Patient Entry / Visit Form'}
              </h2>
              <p className="text-xs text-slate-500">
                Case number is manually entered by the doctor • Fees & status calculate automatically
              </p>
            </div>
          </div>

          {/* Returning Patient Quick Fill */}
          {!editingId && (
            <div className="relative w-full sm:w-80">
              <Sparkles className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={lookupQuery}
                onFocus={() => setShowLookup(true)}
                onBlur={() => setTimeout(() => setShowLookup(false), 180)}
                onChange={(e) => {
                  setLookupQuery(e.target.value);
                  setShowLookup(true);
                }}
                placeholder="Quick fill existing patient (name / case / mobile)"
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
              />
              {showLookup && lookupResults.length > 0 && (
                <div className="absolute right-0 left-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-30 max-h-60 overflow-y-auto divide-y divide-slate-100">
                  {lookupResults.map((p) => (
                    <button
                      key={p.case_number}
                      type="button"
                      onMouseDown={() => handleSelectReturning(p)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50 transition flex items-center justify-between cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          {p.patient_name}{' '}
                          <span className="text-emerald-700">(#{p.case_number})</span>
                        </div>
                        <div className="text-[11px] text-slate-500">{p.mobile}</div>
                      </div>
                      {p.pending_amount > 0 && (
                        <span className="text-[11px] font-bold text-rose-600">
                          Due {formatINR(p.pending_amount)}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Row 1: Case No, Name, Mobile, Visit Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                1. Case Number <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={form.case_number}
                onChange={(e) => setForm({ ...form, case_number: e.target.value })}
                placeholder="Enter case no. (e.g. 101)"
                required
                className="w-full px-3.5 py-2.5 text-sm font-semibold border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                2. Patient Name <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={form.patient_name}
                onChange={(e) => setForm({ ...form, patient_name: e.target.value })}
                placeholder="Full name"
                required
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                3. Mobile Number <span className="text-rose-600">*</span>
              </label>
              <input
                type="tel"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                placeholder="10-digit mobile"
                required
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                4. Visit Date <span className="text-rose-600">*</span>
              </label>
              <input
                type="date"
                value={form.visit_date}
                onChange={(e) => setForm({ ...form, visit_date: e.target.value })}
                required
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          {/* Row 2: Visit Type, Reference, Next Follow-up Date */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                5. Visit Type <span className="text-rose-600">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {['New Patient', 'Follow-up Patient'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setForm({ ...form, visit_type: type })}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      form.visit_type === type
                        ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                6. Reference (Optional)
              </label>
              <input
                type="text"
                value={form.reference}
                onChange={(e) => setForm({ ...form, reference: e.target.value })}
                placeholder="Who referred the patient?"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                7. Next Follow-up Date (Optional)
              </label>
              <input
                type="date"
                value={form.next_followup_date}
                onChange={(e) => setForm({ ...form, next_followup_date: e.target.value })}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          {/* Row 3: Fees & Auto Calculations */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 bg-slate-50 border border-slate-200 rounded-2xl p-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                8. Consultation Fees (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.consultation_fees}
                onChange={(e) => setForm({ ...form, consultation_fees: e.target.value })}
                placeholder="0"
                className="w-full px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                9. Medicine Fees (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.medicine_fees}
                onChange={(e) => setForm({ ...form, medicine_fees: e.target.value })}
                placeholder="0"
                className="w-full px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                10. Total Fees (Auto)
              </label>
              <div className="px-3 py-2 text-sm font-extrabold text-slate-900 bg-slate-100 border border-slate-200 rounded-xl tabular-nums">
                {formatINR(calc.totalFees)}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  11. Amount Paid (₹)
                </label>
                {calc.totalFees > 0 && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, amount_paid: String(calc.totalFees) })}
                    className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Full
                  </button>
                )}
              </div>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.amount_paid}
                onChange={(e) => setForm({ ...form, amount_paid: e.target.value })}
                placeholder="0"
                className="w-full px-3 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                12. Pending Amount (Auto)
              </label>
              <div
                className={`px-3 py-2 text-sm font-extrabold rounded-xl border tabular-nums ${
                  calc.pendingAmount > 0
                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
              >
                {formatINR(calc.pendingAmount)}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                13. Payment Status (Auto)
              </label>
              <div className="h-[38px] flex items-center">
                <PaymentStatusBadge status={calc.paymentStatus} />
              </div>
            </div>
          </div>

          {/* Row 4: Notes & Submit */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-4">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                14. Notes (Optional, short note)
              </label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Short visit note (e.g., 15 days medicine)"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                {editingId ? 'Cancel Edit' : 'Clear'}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-xl shadow-sm transition cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {saving ? 'Saving...' : editingId ? 'Update Visit' : 'Save Patient Visit'}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium">
              {successMsg}
            </div>
          )}
        </form>
      </div>

      {/* Visit Register Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Patient Visit Register ({visits.length})
            </h3>
            <p className="text-xs text-slate-500">All recorded visits, fees, and balances</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search case, name, mobile..."
                className="pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600 w-56"
              />
            </div>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-emerald-600"
            >
              <option value="all">All Visit Types</option>
              <option value="New Patient">New Patient</option>
              <option value="Follow-up Patient">Follow-up Patient</option>
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-emerald-600"
            >
              <option value="all">All Payment Status</option>
              <option value="Paid">Paid</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Pending">Pending</option>
            </select>

            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              title="From Date"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              title="To Date"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl"
            />
            {(search || filterType !== 'all' || filterStatus !== 'all' || fromDate || toDate) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setFilterType('all');
                  setFilterStatus('all');
                  setFromDate('');
                  setToDate('');
                }}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 px-2 py-1 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Case No.</th>
                <th className="py-3 px-4">Patient</th>
                <th className="py-3 px-4">Visit Date</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Next Follow-up</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 text-right">Paid</th>
                <th className="py-3 px-4 text-right">Pending</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingList ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400">
                    Loading patient register...
                  </td>
                </tr>
              ) : visits.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-400">
                    No matching patient visits found.
                  </td>
                </tr>
              ) : (
                visits.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4 font-bold text-slate-900">#{v.case_number}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{v.patient_name}</div>
                      <div className="text-xs text-slate-500">
                        {v.mobile}
                        {v.reference ? ` • Ref: ${v.reference}` : ''}
                      </div>
                      {v.notes && (
                        <div className="text-[11px] text-slate-500 italic mt-0.5 truncate max-w-xs">
                          {v.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                      {formatDateDisplay(v.visit_date)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <VisitTypeBadge type={v.visit_type} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-slate-600">
                      {v.next_followup_date ? formatDateDisplay(v.next_followup_date) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums text-slate-900">
                      {formatINR(v.total_fees)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold tabular-nums text-emerald-700">
                      {formatINR(v.amount_paid)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums">
                      <span className={v.pending_amount > 0 ? 'text-rose-700' : 'text-slate-400'}>
                        {formatINR(v.pending_amount)}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <PaymentStatusBadge status={v.payment_status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {v.pending_amount > 0 && (
                          <button
                            type="button"
                            onClick={() => onCollectPayment(v)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold cursor-pointer"
                            title="Collect Payment"
                          >
                            <IndianRupee className="w-3 h-3" />
                            Collect
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleEdit(v)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                          title="Edit Visit"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(v)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                          title="Delete Visit"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
