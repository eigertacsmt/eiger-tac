import { useMemo, useState } from 'react';
import { BarChart3, Store, PackageSearch } from 'lucide-react';
import { InventoryItem, OrderStatus, RequestType, StockOrder, StoreBranch } from '../types';

interface OverviewAnalyticsChartsProps {
  orders: StockOrder[];
  inventory: InventoryItem[];
  stores: StoreBranch[];
  initialCategoryLimit?: number;
  initialStoreLimit?: number;
  initialItemLimit?: number;
}

interface StoreOutflowRow {
  storeId: string;
  label: string;
  qty: number;
  orders: number;
}

interface StoreRequestedItemRow {
  sku: string;
  name: string;
  category: string;
  qty: number;
}

const ACTIVE_OR_DELIVERED_STATUSES = new Set<OrderStatus>([
  'Pending',
  'Checking',
  'Manager Approval',
  'Delivered',
]);

export function OverviewAnalyticsCharts({
  orders,
  inventory,
  stores,
  initialCategoryLimit = 8,
  initialStoreLimit = 10,
  initialItemLimit = 10,
}: OverviewAnalyticsChartsProps) {
  const [typeFilter, setTypeFilter] = useState<'ALL' | RequestType>('ALL');
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');
  const [storeQuery, setStoreQuery] = useState('');
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [showAllStores, setShowAllStores] = useState(false);
  const [showAllItems, setShowAllItems] = useState(false);

  const skuCategoryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of inventory) {
      map.set(item.sku, item.category || 'Uncategorized');
    }
    return map;
  }, [inventory]);

  const activeOrDeliveredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (!ACTIVE_OR_DELIVERED_STATUSES.has(order.status)) return false;
      if (typeFilter === 'ALL') return true;
      return (order.requestType || 'EA') === typeFilter;
    });
  }, [orders, typeFilter]);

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

    const totals = new Map<string, StoreOutflowRow>();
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
      };
      current.qty += order.totalUnits;
      current.orders += 1;
      totals.set(order.storeId, current);
    }

    return Array.from(totals.values()).sort((a, b) => b.qty - a.qty);
  }, [activeOrDeliveredOrders, stores]);

  const filteredStores = useMemo(() => {
    const q = storeQuery.trim().toLowerCase();
    if (!q) return storeOutflow;
    return storeOutflow.filter((st) => st.label.toLowerCase().includes(q));
  }, [storeOutflow, storeQuery]);

  const resolvedStoreId =
    selectedStoreId && storeOutflow.some((st) => st.storeId === selectedStoreId)
      ? selectedStoreId
      : filteredStores[0]?.storeId || storeOutflow[0]?.storeId || '';

  const storeRequestedItems = useMemo(() => {
    if (!resolvedStoreId) return [];
    const itemMap = new Map<string, StoreRequestedItemRow>();

    for (const order of activeOrDeliveredOrders) {
      if (order.storeId !== resolvedStoreId) continue;
      for (const line of order.items) {
        const existing = itemMap.get(line.sku);
        if (existing) {
          existing.qty += line.qty;
        } else {
          itemMap.set(line.sku, {
            sku: line.sku,
            name: line.name,
            category: skuCategoryMap.get(line.sku) || 'Uncategorized',
            qty: line.qty,
          });
        }
      }
    }

    return Array.from(itemMap.values()).sort((a, b) => b.qty - a.qty);
  }, [activeOrDeliveredOrders, resolvedStoreId, skuCategoryMap]);

  const visibleCategories = showAllCategories
    ? categoryOutflow
    : categoryOutflow.slice(0, initialCategoryLimit);
  const visibleStores = showAllStores
    ? filteredStores
    : filteredStores.slice(0, initialStoreLimit);
  const visibleItems = showAllItems
    ? storeRequestedItems
    : storeRequestedItems.slice(0, initialItemLimit);

  const totalOutflowUnits = categoryOutflow.reduce((sum, row) => sum + row.qty, 0);
  const maxCategoryQty = Math.max(1, ...visibleCategories.map((row) => row.qty));
  const maxStoreQty = Math.max(1, ...visibleStores.map((row) => row.qty));
  const maxItemQty = Math.max(1, ...visibleItems.map((row) => row.qty));

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Stock Outflow & Store Demand
          </h2>
          <p className="text-xs text-slate-500">
            Hanya dari order aktif & terkirim (Pending, Checking, Manager Approval, Delivered)
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
          {(['ALL', 'EA', 'RETUR'] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => {
                setTypeFilter(type);
                setShowAllCategories(false);
                setShowAllStores(false);
                setShowAllItems(false);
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

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Diagram 1: Barang keluar per kategori */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-blue-700" />
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Barang Keluar per Kategori
              </h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {totalOutflowUnits} pcs
            </span>
          </div>

          {visibleCategories.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              Belum ada data barang keluar pada order aktif/terkirim.
            </p>
          ) : (
            <>
              <div className="space-y-2.5">
                {visibleCategories.map((row) => {
                  const pct =
                    totalOutflowUnits > 0
                      ? Math.round((row.qty / totalOutflowUnits) * 100)
                      : 0;
                  return (
                    <div key={row.category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-medium text-slate-800 truncate">{row.category}</span>
                        <span className="font-mono tabular-nums text-slate-600 shrink-0">
                          {row.qty} pcs ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-700 rounded-full transition-all"
                          style={{ width: `${(row.qty / maxCategoryQty) * 100}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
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

        {/* Diagram 2: Permintaan per site store */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Store className="w-4 h-4 text-emerald-700" />
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Permintaan per Site Store
              </h3>
            </div>
            <span className="text-xs text-slate-400">Klik store untuk detail</span>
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
              Belum ada permintaan store pada order aktif/terkirim.
            </p>
          ) : (
            <>
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {visibleStores.map((st) => {
                  const isSelected = st.storeId === resolvedStoreId;
                  return (
                    <button
                      key={st.storeId}
                      type="button"
                      onClick={() => {
                        setSelectedStoreId(st.storeId);
                        setShowAllItems(false);
                      }}
                      className={`w-full text-left p-2 rounded-md border transition-colors cursor-pointer ${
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
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 rounded-full transition-all"
                          style={{ width: `${(st.qty / maxStoreQty) * 100}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              {filteredStores.length > initialStoreLimit && (
                <button
                  type="button"
                  onClick={() => setShowAllStores((prev) => !prev)}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  {showAllStores
                    ? 'Tampilkan ringkas'
                    : `Lihat semua (${filteredStores.length} store)`}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Breakdown barang yang diminta site store terpilih */}
      {resolvedStoreId && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PackageSearch className="w-4 h-4 text-amber-700" />
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Rincian Barang Diminta Site Store
              </h3>
            </div>
            <select
              value={resolvedStoreId}
              onChange={(e) => {
                setSelectedStoreId(e.target.value);
                setShowAllItems(false);
              }}
              aria-label="Pilih site store untuk rincian barang"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {storeOutflow.map((st) => (
                <option key={st.storeId} value={st.storeId}>
                  {st.label}
                </option>
              ))}
            </select>
          </div>

          {visibleItems.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              Tidak ada rincian barang pada filter ini.
            </p>
          ) : (
            <>
              <div className="space-y-2">
                {visibleItems.map((item) => (
                  <div key={item.sku} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <div className="min-w-0">
                        <span className="font-medium text-slate-900">{item.name}</span>
                        <span className="text-slate-400 font-mono ml-2">
                          {item.sku} · {item.category}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-slate-700 shrink-0">
                        {item.qty} pcs
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-amber-600 rounded-full transition-all"
                        style={{ width: `${(item.qty / maxItemQty) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {storeRequestedItems.length > initialItemLimit && (
                <button
                  type="button"
                  onClick={() => setShowAllItems((prev) => !prev)}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  {showAllItems
                    ? 'Tampilkan ringkas'
                    : `Lihat semua (${storeRequestedItems.length} item)`}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
