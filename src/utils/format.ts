import { OrderStatus } from '../types';

export const LOW_STOCK_THRESHOLD = 3;

export function isLowStockQty(
  qty: number,
  threshold: number = LOW_STOCK_THRESHOLD
): boolean {
  return qty > 0 && qty < threshold;
}

export function isIdrSymbol(symbol = 'Rp'): boolean {
  const s = symbol.trim().toUpperCase();
  return s === 'RP' || s === 'IDR';
}

export function formatCurrency(value: number, symbol = 'Rp'): string {
  const cleanSymbol = symbol.trim() || 'Rp';
  if (isIdrSymbol(cleanSymbol)) {
    const label = cleanSymbol.toUpperCase() === 'IDR' ? 'IDR' : 'Rp';
    return `${label} ${Math.round(value).toLocaleString('id-ID', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })}`;
  }
  return `${cleanSymbol}${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs)) return '—';
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return 'Just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getOrderStatusTextColor(status: OrderStatus): string {
  switch (status) {
    case 'Delivered':
      return 'text-emerald-700';
    case 'Manager Approval':
      return 'text-blue-700';
    case 'Checking':
      return 'text-indigo-700';
    case 'Pending':
      return 'text-amber-700';
    case 'Declined':
    case 'Cancelled':
      return 'text-red-700';
  }
}

export function getStockStatus(
  qty: number,
  reorderLevel: number = LOW_STOCK_THRESHOLD
): {
  label: 'In Stock' | 'Low Stock' | 'Out of Stock';
  colorClass: string;
} {
  if (qty <= 0) {
    return { label: 'Out of Stock', colorClass: 'text-red-700' };
  }
  const threshold = Math.min(reorderLevel, LOW_STOCK_THRESHOLD);
  if (qty < threshold) {
    return { label: 'Low Stock', colorClass: 'text-amber-700' };
  }
  return { label: 'In Stock', colorClass: 'text-emerald-700' };
}
