import React, { useEffect, useState } from 'react';
import {
  Users,
  UserPlus,
  RefreshCw,
  IndianRupee,
  AlertCircle,
  Receipt,
  TrendingUp,
  CalendarCheck,
  CalendarClock,
  ArrowRight,
  PlusCircle,
} from 'lucide-react';
import { api } from '../api/client';
import {
  currentMonthISO,
  formatDateDisplay,
  formatINR,
  formatMonthDisplay,
  todayISO,
} from '../utils/format';
import { PaymentStatusBadge, VisitTypeBadge } from '../components/StatusBadge';

function StatCard({ label, value, sub, icon: Icon, tone = 'default', onClick }) {
  const tones = {
    default: 'bg-white border-slate-200 text-slate-900',
    emerald: 'bg-emerald-50/70 border-emerald-200 text-emerald-950',
    rose: 'bg-rose-50/80 border-rose-200 text-rose-950',
    amber: 'bg-amber-50/80 border-amber-200 text-amber-950',
    sky: 'bg-sky-50/70 border-sky-200 text-sky-950',
  };
  const iconTones = {
    default: 'bg-slate-100 text-slate-700',
    emerald: 'bg-emerald-100 text-emerald-700',
    rose: 'bg-rose-100 text-rose-700',
    amber: 'bg-amber-100 text-amber-700',
    sky: 'bg-sky-100 text-sky-700',
  };

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => e.key === 'Enter' && onClick() : undefined}
      className={`rounded-2xl border p-4 shadow-2xs transition ${tones[tone]} ${
        onClick ? 'cursor-pointer hover:shadow-md hover:-translate-y-0.5' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            {label}
          </p>
          <p className="text-2xl font-extrabold mt-1.5 tabular-nums truncate">{value}</p>
          {sub && <p className="text-xs text-slate-500 mt-1 truncate">{sub}</p>}
        </div>
        {Icon && (
          <div className={`p-2.5 rounded-xl shrink-0 ${iconTones[tone]}`}>
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
      {onClick && (
        <div className="mt-2.5 pt-2 border-t border-black/5 flex items-center justify-between text-xs font-semibold text-emerald-800">
          <span>Open</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </div>
      )}
    </div>
  );
}

export default function Dashboard({
  onNavigate,
  onQuickFollowup,
  refreshKey,
}) {
  const [selectedMonth, setSelectedMonth] = useState(currentMonthISO());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getDashboard(selectedMonth, todayISO())
      .then((res) => {
        if (active) setData(res);
      })
      .catch(console.error)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedMonth, refreshKey]);

  const cards = data?.cards || {};
  const summary = data?.monthlySummary || {};

  return (
    <div className="space-y-6">
      {/* Quick Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Clinic Overview</h2>
          <p className="text-xs text-slate-500">
            Today: <span className="font-semibold text-slate-700">{formatDateDisplay(todayISO())}</span>
            {' • '}Collected Today:{' '}
            <span className="font-bold text-emerald-700 tabular-nums">
              {formatINR(cards.todayCollected || 0)}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('register')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold shadow-xs transition cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            New Patient / Visit
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pending')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-sm font-bold transition cursor-pointer"
          >
            <AlertCircle className="w-4 h-4" />
            Pending Payments ({formatINR(cards.totalPendingPayments || 0)})
          </button>
          <button
            type="button"
            onClick={() => onNavigate('expenses')}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-semibold transition cursor-pointer"
          >
            <Receipt className="w-4 h-4" />
            Add Expense
          </button>
        </div>
      </div>

      {/* Section 1: Today's Snapshot & Follow-ups */}
      <section className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">
          Today & Follow-ups
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <StatCard
            label="Today's Total Patients"
            value={loading ? '...' : cards.todayTotalPatients ?? 0}
            sub="All visits today"
            icon={Users}
          />
          <StatCard
            label="Today's New Patients"
            value={loading ? '...' : cards.todayNewPatients ?? 0}
            sub="First-time visits"
            icon={UserPlus}
            tone="emerald"
          />
          <StatCard
            label="Today's Follow-up Patients"
            value={loading ? '...' : cards.todayFollowupPatients ?? 0}
            sub="Returning visits today"
            icon={RefreshCw}
            tone="sky"
          />
          <StatCard
            label="Follow-ups Due Today"
            value={loading ? '...' : cards.followupsDueToday ?? 0}
            sub={
              cards.overdueFollowups
                ? `+ ${cards.overdueFollowups} overdue`
                : 'Scheduled for today'
            }
            icon={CalendarCheck}
            tone={cards.followupsDueToday > 0 ? 'amber' : 'default'}
            onClick={() => onNavigate('followups', { tab: 'dueToday' })}
          />
          <StatCard
            label="Upcoming Follow-ups"
            value={loading ? '...' : cards.upcomingFollowups ?? 0}
            sub="Future scheduled dates"
            icon={CalendarClock}
            onClick={() => onNavigate('followups', { tab: 'upcoming' })}
          />
        </div>
      </section>

      {/* Section 2: Monthly Performance + Month Selector */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Monthly Performance — {formatMonthDisplay(selectedMonth)}
            </h3>
          </div>
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1.5 shadow-2xs">
            <label htmlFor="dashboard-month" className="text-xs font-semibold text-slate-600">
              Select Month:
            </label>
            <input
              id="dashboard-month"
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value || currentMonthISO())}
              className="text-sm font-bold text-slate-900 focus:outline-none cursor-pointer"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <StatCard
            label="Total New Patients This Month"
            value={loading ? '...' : cards.monthNewPatients ?? 0}
            sub={formatMonthDisplay(selectedMonth)}
            icon={UserPlus}
          />
          <StatCard
            label="Total Follow-up Patients This Month"
            value={loading ? '...' : cards.monthFollowupPatients ?? 0}
            sub={formatMonthDisplay(selectedMonth)}
            icon={RefreshCw}
          />
          <StatCard
            label="Total Fees Collected This Month"
            value={loading ? '...' : formatINR(cards.monthFeesCollected ?? 0)}
            sub={`Billed in month: ${formatINR(summary.totalBilled ?? 0)}`}
            icon={IndianRupee}
            tone="emerald"
          />
          <StatCard
            label="Total Pending Payments"
            value={loading ? '...' : formatINR(cards.totalPendingPayments ?? 0)}
            sub={`${cards.totalPendingPatients ?? 0} patient(s) with balance`}
            icon={AlertCircle}
            tone={cards.totalPendingPayments > 0 ? 'rose' : 'default'}
            onClick={() => onNavigate('pending')}
          />
          <StatCard
            label="Total Expenses This Month"
            value={loading ? '...' : formatINR(cards.monthExpenses ?? 0)}
            sub={formatMonthDisplay(selectedMonth)}
            icon={Receipt}
            onClick={() => onNavigate('expenses')}
          />
          <StatCard
            label="Monthly Net Income"
            value={loading ? '...' : formatINR(cards.monthNetIncome ?? 0)}
            sub="Fees Collected − Expenses"
            icon={TrendingUp}
            tone={(cards.monthNetIncome ?? 0) >= 0 ? 'emerald' : 'rose'}
          />
        </div>
      </section>

      {/* Section 3: Monthly Summary Breakdown + Quick Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Monthly Summary Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Monthly Summary</h3>
              <p className="text-xs text-slate-500">{formatMonthDisplay(selectedMonth)}</p>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 text-xs font-bold">
              {summary.totalVisits ?? 0} Visits
            </span>
          </div>

          <div className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">New Patients</span>
              <span className="font-bold text-slate-900 tabular-nums">
                {summary.newPatients ?? 0}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Follow-up Patients</span>
              <span className="font-bold text-slate-900 tabular-nums">
                {summary.followupPatients ?? 0}
              </span>
            </div>
            <div className="border-t border-slate-100 pt-2.5 flex justify-between">
              <span className="text-slate-600">Consultation Fees Billed</span>
              <span className="font-semibold text-slate-800 tabular-nums">
                {formatINR(summary.consultationFees ?? 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Medicine Fees Billed</span>
              <span className="font-semibold text-slate-800 tabular-nums">
                {formatINR(summary.medicineFees ?? 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Total Billed</span>
              <span className="font-bold text-slate-900 tabular-nums">
                {formatINR(summary.totalBilled ?? 0)}
              </span>
            </div>
            <div className="border-t border-slate-100 pt-2.5 flex justify-between">
              <span className="text-emerald-700 font-medium">Total Fees Collected</span>
              <span className="font-bold text-emerald-700 tabular-nums">
                +{formatINR(summary.feesCollected ?? 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-rose-700 font-medium">Total Expenses</span>
              <span className="font-bold text-rose-700 tabular-nums">
                −{formatINR(summary.expenses ?? 0)}
              </span>
            </div>
            <div className="border-t border-slate-200 pt-3 flex justify-between items-center bg-slate-50 -mx-2 px-3 py-2.5 rounded-xl">
              <span className="font-bold text-slate-900">Net Income</span>
              <span
                className={`text-lg font-extrabold tabular-nums ${
                  (summary.netIncome ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatINR(summary.netIncome ?? 0)}
              </span>
            </div>
          </div>
        </div>

        {/* Follow-ups Due Today */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">Follow-ups Due Today</h3>
              <p className="text-xs text-slate-500">Quick patient follow-up actions</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('followups', { tab: 'dueToday' })}
              className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              View All →
            </button>
          </div>

          {!data?.dueTodayPreview?.length ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center text-slate-400 text-sm">
              <CalendarCheck className="w-8 h-8 mb-2 text-slate-300" />
              No follow-ups scheduled for today.
              {cards.overdueFollowups > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('followups', { tab: 'overdue' })}
                  className="mt-2 text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  {cards.overdueFollowups} overdue follow-up(s) pending →
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.dueTodayPreview.map((p) => (
                <div key={p.visit_id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-slate-900 truncate">
                      {p.patient_name}{' '}
                      <span className="text-xs text-slate-500 font-normal">
                        (#{p.case_number})
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {p.mobile}
                      {p.previous_pending_amount > 0 && (
                        <span className="ml-2 text-rose-600 font-semibold">
                          Due: {formatINR(p.previous_pending_amount)}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onQuickFollowup(p)}
                    className="shrink-0 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold cursor-pointer"
                  >
                    + Visit
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Visits */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">Recent Visits</h3>
              <p className="text-xs text-slate-500">Latest clinic entries</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              Register →
            </button>
          </div>

          {!data?.recentVisits?.length ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center text-slate-400 text-sm">
              <Users className="w-8 h-8 mb-2 text-slate-300" />
              No patient visits recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentVisits.map((v) => (
                <div key={v.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-slate-900 truncate">
                        {v.patient_name}
                      </span>
                      <VisitTypeBadge type={v.visit_type} />
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Case #{v.case_number} • {formatDateDisplay(v.visit_date)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-bold text-slate-900 tabular-nums">
                      {formatINR(v.total_fees)}
                    </div>
                    <div className="mt-0.5">
                      <PaymentStatusBadge status={v.payment_status} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
