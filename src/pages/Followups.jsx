import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  AlertTriangle,
  CalendarClock,
  CalendarX2,
  CheckCircle2,
  CalendarPlus,
  Search,
  RotateCcw,
  Phone,
} from 'lucide-react';
import { api } from '../api/client';
import { formatDateDisplay, formatINR, todayISO } from '../utils/format';

const TABS = [
  { id: 'dueToday', label: 'Follow-up Due Today', icon: CalendarCheck, tone: 'amber' },
  { id: 'overdue', label: 'Overdue Follow-ups', icon: AlertTriangle, tone: 'rose' },
  { id: 'upcoming', label: 'Upcoming Follow-ups', icon: CalendarClock, tone: 'sky' },
  { id: 'withoutDate', label: 'Follow-up Without Date', icon: CalendarX2, tone: 'slate' },
  { id: 'completed', label: 'Completed', icon: CheckCircle2, tone: 'emerald' },
];

export default function Followups({
  initialTab = 'dueToday',
  onAddFollowupVisit,
  onDataChanged,
  refreshKey,
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [data, setData] = useState({
    dueToday: [],
    overdue: [],
    upcoming: [],
    withoutDate: [],
    completed: [],
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  const loadFollowups = async () => {
    setLoading(true);
    try {
      const res = await api.getFollowups(todayISO());
      setData({
        dueToday: res.dueToday || [],
        overdue: res.overdue || [],
        upcoming: res.upcoming || [],
        withoutDate: res.withoutDate || [],
        completed: res.completed || [],
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFollowups();
  }, [refreshKey]);

  const handleMarkCompleted = async (item) => {
    setBusyId(item.visit_id);
    try {
      await api.completeFollowup(item.visit_id);
      await loadFollowups();
      onDataChanged();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleReopen = async (item) => {
    setBusyId(item.visit_id);
    try {
      await api.reopenFollowup(item.visit_id);
      await loadFollowups();
      onDataChanged();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const rows = useMemo(() => {
    const list = data[activeTab] || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.patient_name.toLowerCase().includes(q) ||
        p.case_number.toLowerCase().includes(q) ||
        p.mobile.toLowerCase().includes(q)
    );
  }, [data, activeTab, search]);

  return (
    <div className="space-y-5">
      {/* Header & Search */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Patient Follow-up Management</h2>
          <p className="text-xs text-slate-500">
            Track scheduled follow-ups and log returning visits in one click
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search patient, case no., mobile..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
          />
        </div>
      </div>

      {/* Category Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const count = (data[tab.id] || []).length;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                active
                  ? 'bg-emerald-900 text-white border-emerald-900 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon
                  className={`w-4 h-4 ${
                    active
                      ? 'text-emerald-200'
                      : tab.tone === 'rose'
                      ? 'text-rose-600'
                      : tab.tone === 'amber'
                      ? 'text-amber-600'
                      : tab.tone === 'sky'
                      ? 'text-sky-600'
                      : 'text-slate-500'
                  }`}
                />
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-extrabold tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  {count}
                </span>
              </div>
              <div className="mt-2 text-xs font-bold leading-snug">{tab.label}</div>
            </button>
          );
        })}
      </div>

      {/* Follow-up Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">Case Number</th>
                <th className="py-3.5 px-4">Patient Name</th>
                <th className="py-3.5 px-4">Mobile Number</th>
                <th className="py-3.5 px-4">Last Visit Date</th>
                <th className="py-3.5 px-4">Next Follow-up Date</th>
                <th className="py-3.5 px-4 text-right">Previous Pending Amount</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    Loading follow-ups...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    No patients in this follow-up category.
                  </td>
                </tr>
              ) : (
                rows.map((item) => (
                  <tr key={item.visit_id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4 font-bold text-slate-900">
                      #{item.case_number}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{item.patient_name}</div>
                      {item.notes && (
                        <div className="text-xs text-slate-500 truncate max-w-xs">
                          {item.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <a
                        href={`tel:${item.mobile}`}
                        className="inline-flex items-center gap-1.5 text-slate-700 hover:text-emerald-700 font-medium tabular-nums"
                      >
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        {item.mobile}
                      </a>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                      {formatDateDisplay(item.last_visit_date)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {item.next_followup_date ? (
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold ${
                            activeTab === 'overdue'
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : activeTab === 'dueToday'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {formatDateDisplay(item.next_followup_date)}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs">Not set</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold tabular-nums">
                      {item.previous_pending_amount > 0 ? (
                        <span className="text-rose-700">
                          {formatINR(item.previous_pending_amount)}
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-medium">₹0</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onAddFollowupVisit(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-2xs transition cursor-pointer"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          Add Follow-up Visit
                        </button>

                        {activeTab !== 'completed' ? (
                          <button
                            type="button"
                            disabled={busyId === item.visit_id}
                            onClick={() => handleMarkCompleted(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                            Mark Follow-up Completed
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === item.visit_id}
                            onClick={() => handleReopen(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Reopen
                          </button>
                        )}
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
