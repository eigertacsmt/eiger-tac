import { Calendar, X } from 'lucide-react';

export type DatePreset = 'all' | 'today' | 'last7' | 'last30' | 'custom';

export interface DateRangeValue {
  preset: DatePreset;
  from: string; // YYYY-MM-DD
  to: string;   // YYYY-MM-DD
}

export const DEFAULT_DATE_RANGE: DateRangeValue = {
  preset: 'all',
  from: '',
  to: '',
};

export function isDateFilterActive(range: DateRangeValue): boolean {
  if (range.preset === 'all') return false;
  if (range.preset === 'custom') return Boolean(range.from || range.to);
  return true;
}

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0).getTime();
}

function endOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999).getTime();
}

function parseInputDateStart(ymd: string): number | null {
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0).getTime();
}

function parseInputDateEnd(ymd: string): number | null {
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999).getTime();
}

export function matchesDateRange(isoTimestamp: string, range: DateRangeValue): boolean {
  if (!isDateFilterActive(range)) return true;
  const ts = new Date(isoTimestamp).getTime();
  if (!Number.isFinite(ts)) return false;

  const now = new Date();
  const todayStart = startOfLocalDay(now);
  const todayEnd = endOfLocalDay(now);

  switch (range.preset) {
    case 'today':
      return ts >= todayStart && ts <= todayEnd;
    case 'last7': {
      const start = todayStart - 6 * 24 * 60 * 60 * 1000;
      return ts >= start && ts <= todayEnd;
    }
    case 'last30': {
      const start = todayStart - 29 * 24 * 60 * 60 * 1000;
      return ts >= start && ts <= todayEnd;
    }
    case 'custom': {
      const min = range.from ? parseInputDateStart(range.from) : null;
      const max = range.to ? parseInputDateEnd(range.to) : null;
      if (min !== null && max !== null && min > max) {
        return ts >= parseInputDateStart(range.to)! && ts <= parseInputDateEnd(range.from)!;
      }
      if (min !== null && ts < min) return false;
      if (max !== null && ts > max) return false;
      return true;
    }
    case 'all':
    default:
      return true;
  }
}

interface DateRangeFilterProps {
  value: DateRangeValue;
  onChange: (next: DateRangeValue) => void;
  ariaLabel?: string;
  compact?: boolean;
}

export function DateRangeFilter({
  value,
  onChange,
  ariaLabel = 'Filter by date',
  compact = false,
}: DateRangeFilterProps) {
  const inputSize = compact ? 'py-1.5 text-xs' : 'py-2 text-sm';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative inline-flex items-center">
        <Calendar
          className={`${compact ? 'w-3.5 h-3.5 left-2.5' : 'w-4 h-4 left-3'} text-slate-400 absolute pointer-events-none`}
        />
        <select
          value={value.preset}
          onChange={(e) => {
            const preset = e.target.value as DatePreset;
            if (preset === 'custom') {
              onChange({ ...value, preset });
            } else {
              onChange({ preset, from: '', to: '' });
            }
          }}
          aria-label={ariaLabel}
          className={`${compact ? 'pl-8 pr-2.5' : 'pl-9 pr-3'} ${inputSize} bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-800 cursor-pointer`}
        >
          <option value="all">All Dates</option>
          <option value="today">Today</option>
          <option value="last7">Last 7 Days</option>
          <option value="last30">Last 30 Days</option>
          <option value="custom">Custom Range</option>
        </select>
      </div>

      {value.preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="date"
            value={value.from}
            onChange={(e) => onChange({ ...value, from: e.target.value })}
            aria-label={`${ariaLabel} from date`}
            className={`px-2.5 ${inputSize} font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-800`}
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={value.to}
            onChange={(e) => onChange({ ...value, to: e.target.value })}
            aria-label={`${ariaLabel} to date`}
            className={`px-2.5 ${inputSize} font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-800`}
          />
          {(value.from || value.to) && (
            <button
              type="button"
              onClick={() => onChange(DEFAULT_DATE_RANGE)}
              aria-label="Clear date range"
              className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
