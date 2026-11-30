import React, { useEffect, useState } from 'react';
import { Receipt, PlusCircle, Trash2, Search } from 'lucide-react';
import { api } from '../api/client';
import {
  currentMonthISO,
  formatDateDisplay,
  formatINR,
  formatMonthDisplay,
  todayISO,
} from '../utils/format';

const EXPENSE_CATEGORIES = [
  'Homeopathy Medicines',
  'Clinic Supplies',
  'Rent & Electricity',
  'Staff Salary',
  'Cleaning & Maintenance',
  'Tea / Refreshments',
  'Other',
];

export default function Expenses({ onDataChanged, refreshKey }) {
  const [selectedMonth, setSelectedMonth] = useState(currentMonthISO());
  const [search, setSearch] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayISO());
  const [category, setCategory] = useState('Homeopathy Medicines');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [expenses, setExpenses] = useState([]);
  const [monthTotal, setMonthTotal] = useState(0);
  const [todayTotal, setTodayTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadExpenses = async () => {
    setLoading(true);
    try {
      const res = await api.getExpenses(selectedMonth, todayISO(), search);
      setExpenses(res.expenses || []);
      setMonthTotal(res.monthTotal || 0);
      setTodayTotal(res.todayTotal || 0);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExpenses();
  }, [selectedMonth, search, refreshKey]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!(Number(amount) > 0)) {
      setError('Please enter an expense amount greater than ₹0.');
      return;
    }
    setSaving(true);
    try {
      await api.createExpense({
        expense_date: expenseDate,
        category,
        description: description.trim(),
        amount: Number(amount),
      });
      setAmount('');
      setDescription('');
      if (expenseDate.slice(0, 7) !== selectedMonth) {
        setSelectedMonth(expenseDate.slice(0, 7));
      } else {
        await loadExpenses();
      }
      onDataChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (exp) => {
    if (!window.confirm(`Delete expense "${exp.category}" (${formatINR(exp.amount)})?`)) {
      return;
    }
    try {
      await api.deleteExpense(exp.id);
      await loadExpenses();
      onDataChanged();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Today&apos;s Expenses ({formatDateDisplay(todayISO())})
            </p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {formatINR(todayTotal)}
            </p>
          </div>
          <div className="p-3 rounded-2xl bg-slate-100 text-slate-700">
            <Receipt className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-5 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-rose-700">
              Total Expenses — {formatMonthDisplay(selectedMonth)}
            </p>
            <p className="text-2xl font-extrabold text-rose-950 mt-1 tabular-nums">
              {formatINR(monthTotal)}
            </p>
          </div>
          <div className="bg-white border border-rose-200 rounded-xl px-3 py-1.5">
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value || currentMonthISO())}
              className="text-sm font-bold text-slate-900 focus:outline-none cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* Add Daily Expense Form */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-emerald-100 text-emerald-800">
            <PlusCircle className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Add Daily Expense</h2>
            <p className="text-xs text-slate-500">
              Automatically updates monthly expenses and net income on Dashboard
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Expense Date
              </label>
              <input
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-emerald-600"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Description / Note (Optional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g., Dilutions, globules, electricity bill..."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Amount (₹) <span className="text-rose-600">*</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0"
                  required
                  className="w-full px-3.5 py-2.5 text-sm font-bold border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600 tabular-nums"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold shrink-0 shadow-xs transition cursor-pointer disabled:opacity-60"
                >
                  {saving ? '...' : 'Add'}
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
              {error}
            </div>
          )}
        </form>
      </div>

      {/* Expense List */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900">
            Expenses in {formatMonthDisplay(selectedMonth)} ({expenses.length})
          </h3>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search expenses..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    Loading expenses...
                  </td>
                </tr>
              ) : expenses.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    No expenses recorded for {formatMonthDisplay(selectedMonth)}.
                  </td>
                </tr>
              ) : (
                expenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4 whitespace-nowrap text-slate-700 font-medium">
                      {formatDateDisplay(exp.expense_date)}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-800 border border-slate-200">
                        {exp.category}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {exp.description || <span className="text-slate-400">—</span>}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-rose-700 tabular-nums">
                      {formatINR(exp.amount)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(exp)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                        title="Delete Expense"
                      >
                        <Trash2 className="w-4 h-4" />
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
