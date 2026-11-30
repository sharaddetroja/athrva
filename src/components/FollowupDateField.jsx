import React from 'react';
import { addDaysISO, addMonthsISO, todayISO } from '../utils/format';

const PRESETS = [
  { id: '8d', label: '8 Days', getDate: (base) => addDaysISO(base, 8) },
  { id: '15d', label: '15 Days', getDate: (base) => addDaysISO(base, 15) },
  { id: '21d', label: '21 Days', getDate: (base) => addDaysISO(base, 21) },
  { id: '1m', label: '1 Month', getDate: (base) => addMonthsISO(base, 1) },
];

export default function FollowupDateField({
  label = 'Next Follow-up Date (Optional)',
  baseDate,
  value,
  onChange,
  compact = false,
}) {
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(baseDate) ? baseDate : todayISO();

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label className="block text-xs font-semibold text-slate-700">{label}</label>
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 mb-2">
        {PRESETS.map((preset) => {
          const targetDate = preset.getDate(anchor);
          const selected = value === targetDate;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange(targetDate)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                selected
                  ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                  : 'bg-emerald-50/80 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      <input
        type="date"
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full px-3.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600 ${
          compact ? 'py-2' : 'py-2.5'
        }`}
      />
    </div>
  );
}
