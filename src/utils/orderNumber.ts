import { StockOrder, WarehouseSettings } from '../types';

export function getCurrentYearMonth(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function normalizeOrderPrefix(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  return cleaned || 'ORD';
}

export function formatOrderNumber(
  settings: Pick<
    WarehouseSettings,
    'orderNumberPrefix' | 'orderNumberPadding' | 'orderNumberIncludeYearMonth'
  >,
  seq: number,
  yearMonth: string
): string {
  const prefix = normalizeOrderPrefix(settings.orderNumberPrefix || 'ORD');
  const padding = Math.max(1, Math.min(8, Math.round(settings.orderNumberPadding || 4)));
  const safeSeq = Math.max(1, Math.floor(seq));
  const padded = String(safeSeq).padStart(padding, '0');
  if (settings.orderNumberIncludeYearMonth) {
    const compactYm = yearMonth.replace('-', '');
    return `${prefix}-${compactYm}-${padded}`;
  }
  return `${prefix}-${padded}`;
}

export function resolveNextOrderNumber(
  settings: WarehouseSettings,
  existingOrders: Pick<StockOrder, 'orderNumber'>[],
  now = new Date()
): {
  orderNumber: string;
  nextSeq: number;
  lastMonth: string;
  wasReset: boolean;
} {
  const currentMonth = getCurrentYearMonth(now);
  const shouldReset =
    settings.orderNumberResetMonthly &&
    Boolean(settings.orderNumberLastMonth) &&
    settings.orderNumberLastMonth !== currentMonth;

  let seq = shouldReset ? 1 : Math.max(1, Math.floor(settings.orderNumberNextSeq || 1));
  const used = new Set(existingOrders.map((o) => o.orderNumber.trim().toUpperCase()));

  let candidate = formatOrderNumber(settings, seq, currentMonth);
  let guard = 0;
  while (used.has(candidate.toUpperCase()) && guard < 10000) {
    seq += 1;
    candidate = formatOrderNumber(settings, seq, currentMonth);
    guard += 1;
  }

  return {
    orderNumber: candidate,
    nextSeq: seq + 1,
    lastMonth: currentMonth,
    wasReset: shouldReset,
  };
}
