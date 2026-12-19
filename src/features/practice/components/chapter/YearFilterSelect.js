'use client';

import { formatYearFilterLabel } from '@/features/practice/lib/chapterPracticeUtils';

/**
 * Year / paper filter for chapter practice.
 * value is the raw examtracker.year string (or '').
 */
export default function YearFilterSelect({
  value = '',
  options = [],
  onChange,
  disabled = false,
  compact = false,
}) {
  if (!options.length && !value) return null;

  const selected = value || '';
  const known = new Set(options.map(String));
  const extra = selected && !known.has(selected) ? [selected] : [];
  const list = [...extra, ...options.map(String)];

  return (
    <label
      className={`inline-flex items-center gap-2 min-w-0 ${
        compact ? '' : 'w-full'
      }`}
    >
      <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 shrink-0">
        Year
      </span>
      <select
        value={selected}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.value || null)}
        title={selected ? formatYearFilterLabel(selected) : 'All years'}
        className={`
          min-w-0 max-w-full rounded-xl border border-neutral-200 bg-white
          text-xs font-semibold text-neutral-800
          focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-300
          disabled:opacity-50 disabled:cursor-not-allowed
          ${compact ? 'px-2.5 py-1.5' : 'w-full px-3 py-2'}
        `}
      >
        <option value="">All years</option>
        {list.map((year) => (
          <option key={year} value={year}>
            {formatYearFilterLabel(year)}
          </option>
        ))}
      </select>
    </label>
  );
}
