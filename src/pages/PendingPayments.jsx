import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Users,
  IndianRupee,
  Search,
  CheckCircle2,
  Phone,
  Download,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import { api } from '../api/client';
import { formatDateDisplay, formatINR, todayISO } from '../utils/format';
import { downloadVisitsExcel, downloadVisitsNotepad } from '../utils/exportFiles';
import { PaymentStatusBadge } from '../components/StatusBadge';

const FILTER_OPTIONS = [
  { id: 'all', label: 'All Pending Payments' },
  { id: 'partially_paid', label: 'Partially Paid' },
  { id: 'unpaid', label: 'Fully Unpaid' },
];

export default function PendingPayments({ onCollectPayment, refreshKey }) {
  const [filter, setFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({
    totalOutstandingAmount: 0,
    totalPatientsWithPending: 0,
    totalPendingEntries: 0,
    totalCollectedToday: 0,
  });
  const [items, setItems] = useState([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getPendingPayments({
        filter,
        from: fromDate,
        to: toDate,
        search,
        today: todayISO(),
      })
      .then((res) => {
        if (!active) return;
        setSummary(res.summary || {});
        setItems(res.items || []);
      })
      .catch(console.error)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter, fromDate, toDate, search, refreshKey]);

  return (
    <div className="space-y-6">
      {/* Top 3 Summary KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-rose-50/90 border border-rose-200 rounded-2xl p-5 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-rose-700">
              Total Outstanding Amount
            </p>
            <p className="text-3xl font-extrabold text-rose-950 mt-1 tabular-nums">
              {formatINR(summary.totalOutstandingAmount)}
            </p>
            <p className="text-xs text-rose-700/80 mt-1">
              Across {summary.totalPendingEntries} unpaid visit(s)
            </p>
          </div>
          <div className="p-3 rounded-2xl bg-rose-100 text-rose-700">
            <AlertCircle className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Total Patients with Pending Payments
            </p>
            <p className="text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {summary.totalPatientsWithPending}
            </p>
            <p className="text-xs text-slate-500 mt-1">Unique patient cases with balance</p>
          </div>
          <div className="p-3 rounded-2xl bg-amber-100 text-amber-700">
            <Users className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-5 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Total Amount Collected Today
            </p>
            <p className="text-3xl font-extrabold text-emerald-950 mt-1 tabular-nums">
              {formatINR(summary.totalCollectedToday)}
            </p>
            <p className="text-xs text-emerald-700/80 mt-1">
              Includes today&apos;s visits & due collections
            </p>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-100 text-emerald-700">
            <IndianRupee className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  filter === opt.id
                    ? 'bg-emerald-800 text-white border-emerald-800 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search case, name, mobile..."
                className="pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600 w-56"
              />
            </div>

            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <span className="font-semibold">From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl"
              />
              <span className="font-semibold ml-1">To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-xl"
              />
              {(fromDate || toDate || search || filter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setFilter('all');
                    setFromDate('');
                    setToDate('');
                    setSearch('');
                  }}
                  className="ml-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
            <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl p-1">
              <span className="inline-flex items-center gap-1 pl-2 pr-1 text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                <Download className="w-3.5 h-3.5" />
                Download:
              </span>
              <button
                type="button"
                disabled={items.length === 0}
                onClick={() => downloadVisitsExcel(items, 'atharva-pending-payments')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-bold transition cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel (.xlsx)
              </button>
              <button
                type="button"
                disabled={items.length === 0}
                onClick={() =>
                  downloadVisitsNotepad(items, {
                    title: 'PENDING PAYMENTS REPORT',
                    filenamePrefix: 'atharva-pending-payments',
                  })
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-800 border border-slate-300 text-xs font-bold transition cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                Notepad (.txt)
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Pending Payments Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">Case Number</th>
                <th className="py-3.5 px-4">Patient Name</th>
                <th className="py-3.5 px-4">Mobile Number</th>
                <th className="py-3.5 px-4">Visit Date</th>
                <th className="py-3.5 px-4 text-right">Total Fees</th>
                <th className="py-3.5 px-4 text-right">Amount Paid</th>
                <th className="py-3.5 px-4 text-right">Pending Amount</th>
                <th className="py-3.5 px-4">Payment Status</th>
                <th className="py-3.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    Loading pending payments...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-14 text-center">
                    <div className="flex flex-col items-center text-slate-400">
                      <CheckCircle2 className="w-10 h-10 text-emerald-500 mb-2" />
                      <p className="font-semibold text-slate-700">No pending payments found!</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        All matching patient balances are cleared.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                items.map((v) => (
                  <tr key={v.id} className="hover:bg-rose-50/30 transition">
                    <td className="py-3.5 px-4 font-bold text-slate-900">#{v.case_number}</td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{v.patient_name}</div>
                      {v.notes && (
                        <div className="text-xs text-slate-500 truncate max-w-xs">{v.notes}</div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <a
                        href={`tel:${v.mobile}`}
                        className="inline-flex items-center gap-1.5 text-slate-700 hover:text-emerald-700 font-medium tabular-nums"
                      >
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        {v.mobile}
                      </a>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                      {formatDateDisplay(v.visit_date)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-slate-800">
                      {formatINR(v.total_fees)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-emerald-700">
                      {formatINR(v.amount_paid)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-extrabold tabular-nums text-rose-700 text-base">
                      {formatINR(v.pending_amount)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <PaymentStatusBadge status={v.payment_status} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onCollectPayment(v)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition cursor-pointer"
                      >
                        <IndianRupee className="w-3.5 h-3.5" />
                        Collect Payment
                      </button>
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
