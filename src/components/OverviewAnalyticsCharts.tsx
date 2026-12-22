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
    const storeMap = new Map(stores.map((store) => [store.id, store]));
    const totals = new Map<
      string,
      { storeId: string; label: string; qty: number; orders: number }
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
    const itemMap = new Map<
      string,
      { sku: string; name: string; category: string; qty: number }
