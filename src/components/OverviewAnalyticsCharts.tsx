import { useMemo, useState } from 'react';
import { Calendar, PieChart, Store } from 'lucide-react';
import { InventoryItem, OrderStatus, RequestType, StockOrder, StoreBranch } from '../types';

interface OverviewAnalyticsChartsProps {
  orders: StockOrder[];
  inventory: InventoryItem[];
  stores: StoreBranch[];
  initialCategoryLimit?: number;
  initialStoreLimit?: number;
}

type RangePreset = '1M' | '1W' | '1D' | 'CUSTOM' | 'ALL';

interface CategoryBreakdownRow {
  category: string;
  qty: number;
  pct: number;
}

interface StoreOutflowRow {
  storeId: string;
  label: string;
  qty: number;
  orders: number;
  categories: CategoryBreakdownRow[];
}

const ACTIVE_OR_DELIVERED_STATUSES = new Set<OrderStatus>([
  'Pending',
  'Checking',
  'Manager Approval',
  'Delivered',
]);

const PIE_COLORS = [
  '#1d4ed8', // blue-700
  '#059669', // emerald-600
  '#d97706', // amber-600
  '#e11d48', // rose-600
  '#7c3aed', // violet-600
  '#0891b2', // cyan-600
  '#4f46e5', // indigo-600
  '#475569', // slate-600
];

function parseOrderDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => unknown }).toDate === 'function'
  ) {
    const d = (value as { toDate: () => Date }).toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  return null;
}

function getOrderDate(order: StockOrder): Date | null {
  return parseOrderDate(order.createdAt || order.updatedAt);
}

function toInputDateValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateInputStart(value: string): Date | null {
  if (!value) return null;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d, 0, 0, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function parseDateInputEnd(value: string): Date | null {
  if (!value) return null;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d, 23, 59, 59, 999);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatShortDate(value: string): string {
  const dt = parseDateInputStart(value);
  if (!dt) return value;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function OverviewAnalyticsCharts({
  orders,
  inventory,
  stores,
  initialCategoryLimit = 8,
  initialStoreLimit = 10,
}: OverviewAnalyticsChartsProps) {
  const todayInput = useMemo(() => toInputDateValue(new Date()), []);
  const monthAgoInput = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return toInputDateValue(d);
  }, []);

  const [typeFilter, setTypeFilter] = useState<'ALL' | RequestType>('ALL');
  const [rangePreset, setRangePreset] = useState<RangePreset>('1M');
  const [customStartDate, setCustomStartDate] = useState<string>(monthAgoInput);
  const [customEndDate, setCustomEndDate] = useState<string>(todayInput);
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [storeQuery, setStoreQuery] = useState('');
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [showAllStores, setShowAllStores] = useState(false);

  const skuCategoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of inventory) {
      map.set(item.sku, item.category || 'Uncategorized');
    }
    return map;
  }, [inventory]);

  const statusFilteredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (!ACTIVE_OR_DELIVERED_STATUSES.has(order.status)) return false;
      if (typeFilter === 'ALL') return true;
      return (order.requestType || 'EA') === typeFilter;
    });
  }, [orders, typeFilter]);

  const activeOrDeliveredOrders = useMemo(() => {
    if (rangePreset === 'ALL') return statusFilteredOrders;

    const now = new Date();
    let start: Date | null = null;
    let end: Date | null = now;

    if (rangePreset === '1D') {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    } else if (rangePreset === '1W') {
      start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (rangePreset === '1M') {
      start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    } else if (rangePreset === 'CUSTOM') {
      start = parseDateInputStart(customStartDate);
      end = parseDateInputEnd(customEndDate);
      if (start && end && start > end) {
        const tmp = start;
        start = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 0, 0, 0, 0);
        end = new Date(tmp.getFullYear(), tmp.getMonth(), tmp.getDate(), 23, 59, 59, 999);
      }
    }

    return statusFilteredOrders.filter((order) => {
      const dt = getOrderDate(order);
      if (!dt) return false;
      if (start && dt < start) return false;
      if (end && dt > end) return false;
      return true;
    });
  }, [statusFilteredOrders, rangePreset, customStartDate, customEndDate]);

  const categoryOutflow = useMemo(() => {
    const totals = new Map<string, number>();
    for (const order of activeOrDeliveredOrders) {
      for (const line of order.items) {
        const category = skuCategoryMap.get(line.sku) || 'Uncategorized';
        totals.set(category, (totals.get(category) || 0) + line.qty);
      }
    }
    return Array.from(totals.entries())
      .map(([category, qty]) => ({ category, qty }))
      .sort((a, b) => b.qty - a.qty);
  }, [activeOrDeliveredOrders, skuCategoryMap]);

  const storeOutflow = useMemo(() => {
    const storeMap = new Map<string, StoreBranch>();
    for (const store of stores) {
      storeMap.set(store.id, store);
    }

    const totals = new Map<
      string,
      {
        storeId: string;
        label: string;
        qty: number;
        orders: number;
        categoryMap: Map<string, number>;
      }
    >();

    for (const order of activeOrDeliveredOrders) {
      const store = storeMap.get(order.storeId);
      const label = store
        ? `${store.code?.trim() || '-'} · ${store.name}`
        : order.storeId;

      const current = totals.get(order.storeId) || {
        storeId: order.storeId,
        label,
        qty: 0,
        orders: 0,
        categoryMap: new Map<string, number>(),
      };

      current.qty += order.totalUnits;
      current.orders += 1;

      for (const line of order.items) {
        const category = skuCategoryMap.get(line.sku) || 'Uncategorized';
        current.categoryMap.set(
          category,
          (current.categoryMap.get(category) || 0) + line.qty
        );
      }

      totals.set(order.storeId, current);
    }

    const rows: StoreOutflowRow[] = Array.from(totals.values()).map((entry) => {
      const categoryTotalUnits = Array.from(entry.categoryMap.values()).reduce(
        (sum, q) => sum + q,
        0
      );
      const denom = categoryTotalUnits > 0 ? categoryTotalUnits : entry.qty;

      const categories: CategoryBreakdownRow[] = Array.from(entry.categoryMap.entries())
        .map(([category, qty]) => ({
          category,
          qty,
          pct: denom > 0 ? Math.round((qty / denom) * 100) : 0,
        }))
        .sort((a, b) => b.qty - a.qty);

      return {
        storeId: entry.storeId,
        label: entry.label,
        qty: entry.qty,
        orders: entry.orders,
        categories,
      };
    });

    return rows.sort((a, b) => b.qty - a.qty);
  }, [activeOrDeliveredOrders, stores, skuCategoryMap]);

  const filteredStores = useMemo(() => {
    const q = storeQuery.trim().toLowerCase();
    if (!q) return storeOutflow;
    return storeOutflow.filter((st) => st.label.toLowerCase().includes(q));
  }, [storeOutflow, storeQuery]);

  const visibleCategories = showAllCategories
    ? categoryOutflow
    : categoryOutflow.slice(0, initialCategoryLimit);
  const visibleStores = showAllStores
    ? filteredStores
    : filteredStores.slice(0, initialStoreLimit);

  const totalOutflowUnits = categoryOutflow.reduce((sum, row) => sum + row.qty, 0);
  const maxStoreQty = Math.max(1, ...visibleStores.map((row) => row.qty));

  const pieSlices = useMemo(() => {
    if (totalOutflowUnits <= 0 || visibleCategories.length === 0) return [];
    let cumulative = 0;
    return visibleCategories.map((row, index) => {
      const start = cumulative;
      const pct = (row.qty / totalOutflowUnits) * 100;
      cumulative += pct;
      return {
        ...row,
        color: PIE_COLORS[index % PIE_COLORS.length],
        pct: Math.round(pct),
        start,
        end: cumulative,
      };
    });
  }, [visibleCategories, totalOutflowUnits]);

  const pieBackground = useMemo(() => {
    if (pieSlices.length === 0) return '#e2e8f0';
    if (pieSlices.length === 1) return pieSlices[0].color;
    const stops = pieSlices.map(
      (slice) => `${slice.color} ${slice.start.toFixed(2)}% ${slice.end.toFixed(2)}%`
    );
    return `conic-gradient(${stops.join(', ')})`;
  }, [pieSlices]);

  const selectedStore = useMemo(
    () => storeOutflow.find((st) => st.storeId === selectedStoreId) || null,
    [storeOutflow, selectedStoreId]
  );

  const rangeLabel = useMemo(() => {
    if (rangePreset === '1M') return '1 bulan';
    if (rangePreset === '1W') return '1 minggu';
    if (rangePreset === '1D') return '1 hari';
    if (rangePreset === 'ALL') return 'Semua waktu';
    if (customStartDate && customEndDate) {
      return `${formatShortDate(customStartDate)} – ${formatShortDate(customEndDate)}`;
    }
    return 'Custom';
  }, [rangePreset, customStartDate, customEndDate]);

  return (
    <section className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Stock Outflow & Store Demand
          </h2>
          <p className="text-xs text-slate-500">
            Hanya dari order aktif & terkirim (Pending, Checking, Manager Approval, Delivered) · {rangeLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5">
            <select
              value={rangePreset}
              onChange={(e) => {
                setRangePreset(e.target.value as RangePreset);
                setSelectedStoreId('');
                setShowAllCategories(false);
                setShowAllStores(false);
              }}
              aria-label="Pilih rentang waktu diagram"
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
            >
              <option value="1M">1 bulan</option>
              <option value="1W">1 minggu</option>
              <option value="1D">1 hari</option>
              <option value="CUSTOM">Custom</option>
              <option value="ALL">Semua waktu</option>
            </select>

            {rangePreset === 'CUSTOM' && (
              <div className="inline-flex flex-wrap items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2 py-1">
                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="date"
                  value={customStartDate}
                  max={customEndDate || todayInput}
                  onChange={(e) => {
                    setCustomStartDate(e.target.value);
                    setSelectedStoreId('');
                  }}
                  aria-label="Tanggal mulai"
                  className="text-xs text-slate-700 focus:outline-none cursor-pointer"
                />
                <span className="text-xs text-slate-400">–</span>
                <input
                  type="date"
                  value={customEndDate}
                  min={customStartDate || undefined}
                  max={todayInput}
                  onChange={(e) => {
                    setCustomEndDate(e.target.value);
                    setSelectedStoreId('');
                  }}
                  aria-label="Tanggal akhir"
                  className="text-xs text-slate-700 focus:outline-none cursor-pointer"
                />
              </div>
            )}
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'EA', 'RETUR'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setTypeFilter(type);
                  setShowAllCategories(false);
                  setShowAllStores(false);
                }}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  typeFilter === type
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {type === 'ALL' ? 'All' : type}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Diagram 1: Barang keluar per kategori (diagram bulat / donut) */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PieChart className="w-4 h-4 text-blue-700" />
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Barang Keluar per Kategori · {rangeLabel}
              </h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {totalOutflowUnits} pcs
            </span>
          </div>

          {pieSlices.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              Belum ada data barang keluar pada rentang {rangeLabel.toLowerCase()}.
            </p>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row items-center gap-6 py-1">
                <div
                  className="relative w-36 h-36 rounded-full shrink-0 flex items-center justify-center"
                  style={{ background: pieBackground }}
                  aria-label="Diagram bulat barang keluar per kategori"
                >
                  <div className="w-20 h-20 rounded-full bg-white flex flex-col items-center justify-center border border-slate-100">
                    <span className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                      {totalOutflowUnits}
                    </span>
                    <span className="text-[10px] text-slate-400">pcs</span>
                  </div>
                </div>

                <ul className="w-full space-y-2 min-w-0">
                  {pieSlices.map((slice) => (
                    <li
                      key={slice.category}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: slice.color }}
                        />
                        <span className="font-medium text-slate-800 truncate">
                          {slice.category}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-600 shrink-0">
                        {slice.qty} pcs ({slice.pct}%)
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {categoryOutflow.length > initialCategoryLimit && (
                <button
                  type="button"
                  onClick={() => setShowAllCategories((prev) => !prev)}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  {showAllCategories
                    ? 'Tampilkan ringkas'
                    : `Lihat semua (${categoryOutflow.length} kategori)`}
                </button>
              )}
            </>
          )}
        </div>

        {/* Diagram 2: Permintaan per site store + kategori (%) */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Store className="w-4 h-4 text-emerald-700" />
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Permintaan per Site Store · {rangeLabel}
              </h3>
            </div>
            <span className="text-xs text-slate-400">
              {storeOutflow.length} store
            </span>
          </div>

          {storeOutflow.length > 0 && (
            <input
              type="text"
              value={storeQuery}
              onChange={(e) => {
                setStoreQuery(e.target.value);
                setShowAllStores(false);
              }}
              placeholder="Cari kode site atau nama store..."
              aria-label="Cari site store pada diagram"
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          )}

          {visibleStores.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              Belum ada permintaan store pada rentang {rangeLabel.toLowerCase()}.
            </p>
          ) : (
            <>
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {visibleStores.map((st) => {
                  const isSelected = st.storeId === selectedStoreId;
                  const topCats = st.categories.slice(0, 3);
                  const extraCats = st.categories.length - topCats.length;

                  return (
                    <button
                      key={st.storeId}
                      type="button"
                      onClick={() =>
                        setSelectedStoreId((prev) => (prev === st.storeId ? '' : st.storeId))
                      }
                      className={`w-full text-left p-2.5 rounded-md border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-blue-50/80 border-blue-200'
                          : 'bg-white border-transparent hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs mb-1 gap-2">
                        <span className="font-medium text-slate-800 truncate">{st.label}</span>
                        <span className="font-mono tabular-nums text-slate-600 shrink-0">
                          {st.qty} pcs · {st.orders}x
                        </span>
                      </div>

                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden mb-1.5">
                        <div
                          className="h-full bg-emerald-600 rounded-full transition-all"
                          style={{ width: `${(st.qty / maxStoreQty) * 100}%` }}
                        />
                      </div>

                      {st.categories.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {topCats.map((cat) => (
                            <span
                              key={cat.category}
                              className="px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-700 rounded tabular-nums"
                            >
                              {cat.category} {cat.qty} ({cat.pct}%)
                            </span>
                          ))}
                          {extraCats > 0 && (
                            <span className="px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-500 rounded">
                              +{extraCats}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedStore && (
                <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600 flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-slate-800">Kategori {selectedStore.label}:</span>
                  {selectedStore.categories.map((cat) => (
                    <span
                      key={cat.category}
                      className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 font-mono tabular-nums"
                    >
                      {cat.category} {cat.qty} ({cat.pct}%)
                    </span>
                  ))}
                </div>
              )}

              {filteredStores.length > initialStoreLimit && (
                <button
                  type="button"
                  onClick={() => setShowAllStores((prev) => !prev)}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  {showAllStores
                    ? 'Tampilkan ringkas'
                    :
