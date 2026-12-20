import { useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { EvidenceStatus, ORDER_FLOW, OrderStatus, StockOrder } from '../types';
import { useWarehouse } from '../context/WarehouseContext';
import {
  formatCurrency,
  formatTimestamp,
  getOrderStatusTextColor,
} from '../utils/format';
import { DeclineOrderModal } from './DeclineOrderModal';
import { EraseOrdersModal } from './EraseOrdersModal';
import { Pagination } from './Pagination';
import {
  DateRangeFilter,
  DateRangeValue,
  DEFAULT_DATE_RANGE,
  isDateFilterActive,
  matchesDateRange,
} from './DateRangeFilter';

interface OrdersViewProps {
  onSelectOrder: (orderId: string) => void;
}

type StatusFilter = 'All' | OrderStatus;
type EvidenceFilter = 'All' | EvidenceStatus | 'Missing';

const FILTER_TABS: StatusFilter[] = [
  'All',
  'Pending',
  'Checking',
  'Manager Approval',
  'Delivered',
  'Declined',
  'Cancelled',
];

export function OrdersView({ onSelectOrder }: OrdersViewProps) {
  const { orders, stores, settings, updateOrderStatus, eraseOrder, eraseAllOrders } =
    useWarehouse();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [storeFilter, setStoreFilter] = useState<string>('All');
  const [evidenceFilter, setEvidenceFilter] = useState<EvidenceFilter>('All');
  const [query, setQuery] = useState('');
  const [dateRange, setDateRange] = useState<DateRangeValue>(DEFAULT_DATE_RANGE);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [decliningOrder, setDecliningOrder] = useState<StockOrder | null>(null);
  const [erasingOrder, setErasingOrder] = useState<StockOrder | null>(null);
  const [erasingAll, setErasingAll] = useState(false);

  const anyOrderHasDeductedStock = useMemo(
    () =>
      orders.some(
        (o) => o.stockDeducted && o.status !== 'Declined' && o.status !== 'Cancelled'
      ),
    [orders]
  );

  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((ord) => {
      if (statusFilter !== 'All' && ord.status !== statusFilter) return false;
      if (storeFilter !== 'All' && ord.storeId !== storeFilter) return false;
      if (evidenceFilter !== 'All') {
        if (evidenceFilter === 'Missing') {
          if (ord.approvalEvidenceImageUrl) return false;
        } else if ((ord.evidenceStatus || (ord.approvalEvidenceImageUrl ? 'Pending Review' : '')) !== evidenceFilter) {
          return false;
        }
      }
      if (!matchesDateRange(ord.createdAt, dateRange)) return false;
      if (!q) return true;
      return (
        ord.orderNumber.toLowerCase().includes(q) ||
        ord.storeName.toLowerCase().includes(q) ||
        ord.storeCode.toLowerCase().includes(q) ||
        ord.items.some(
          (i) => i.sku.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)
        )
      );
    });
  }, [orders, statusFilter, storeFilter, evidenceFilter, query, dateRange]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const visibleOrders = filteredOrders.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const countByStatus = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      All: orders.length,
      Pending: 0,
      Checking: 0,
      'Manager Approval': 0,
      Delivered: 0,
      Declined: 0,
      Cancelled: 0,
    };
    for (const o of orders) counts[o.status] += 1;
    return counts;
  }, [orders]);

  const getNextStatus = (status: OrderStatus): OrderStatus | null => {
    const idx = ORDER_FLOW.indexOf(status as Exclude<OrderStatus, 'Cancelled' | 'Declined'>);
    if (idx === -1 || idx >= ORDER_FLOW.length - 1) return null;
    return ORDER_FLOW[idx + 1];
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Orders & Real-Time Fulfillment</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Status updates sync immediately across browser tabs and store tracking views.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search order, store, SKU..."
              aria-label="Search orders"
              className="pl-9 pr-3 py-2 w-60 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            value={storeFilter}
            onChange={(e) => {
              setStoreFilter(e.target.value);
              setCurrentPage(1);
            }}
            aria-label="Filter by partner store"
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="All">All Stores</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>

          <select
            value={evidenceFilter}
            onChange={(e) => {
              setEvidenceFilter(e.target.value as EvidenceFilter);
              setCurrentPage(1);
            }}
            aria-label="Filter by approval evidence status"
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="All">All Evidence</option>
            <option value="Pending Review">Evidence Pending</option>
            <option value="Valid">Evidence Valid</option>
            <option value="Invalid">Evidence Invalid</option>
            <option value="Missing">No Photo</option>
          </select>

          <DateRangeFilter
            value={dateRange}
            onChange={(next) => {
              setDateRange(next);
              setCurrentPage(1);
            }}
            ariaLabel="Filter orders by date"
          />

          {orders.length > 0 && (
            <button
              type="button"
              onClick={() => setErasingAll(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Erase History
            </button>
          )}
        </div>
      </div>

      {/* Segmented Status Filter */}
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {FILTER_TABS.map((tab) => {
            const active = statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setStatusFilter(tab);
                  setCurrentPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}{' '}
                <span className="font-mono tabular-nums text-slate-400 ml-1">
                  {countByStatus[tab]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filteredOrders.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-900">No matching orders</p>
            <p className="text-xs text-slate-500 mt-1">
              Try clearing your filters or search query.
            </p>
            {(statusFilter !== 'All' || storeFilter !== 'All' || query || isDateFilterActive(dateRange)) && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('All');
                  setStoreFilter('All');
                  setQuery('');
                  setDateRange(DEFAULT_DATE_RANGE);
                  setCurrentPage(1);
                }}
                className="mt-4 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-6 whitespace-nowrap">Order</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Store</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Items</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">Units</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">Value</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Evidence</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Last Update</th>
                  <th className="py-2.5 px-6 whitespace-nowrap text-right">Fulfillment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleOrders.map((order) => {
                  const next = getNextStatus(order.status);
                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-6 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectOrder(order.id)}
                          className="font-mono text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          {order.orderNumber}
                        </button>
                        {order.priority === 'Urgent' && (
                          <div className="text-[11px] font-medium text-red-700">Urgent</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 truncate max-w-[200px]">
                          {order.storeName}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {order.storeCode} · {order.storeRegion}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <span className="tabular-nums font-medium">{order.items.length}</span> SKUs
                        <div className="text-slate-400 truncate max-w-[180px]">
                          {order.items.map((i) => i.sku).join(', ')}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap">
                        {order.totalUnits}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap">
                        {formatCurrency(order.totalValue, settings.currencySymbol)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        {order.approvalEvidenceImageUrl ? (
                          <button
                            type="button"
                            onClick={() => onSelectOrder(order.id)}
                            className={`font-semibold hover:underline cursor-pointer ${
                              order.evidenceStatus === 'Valid'
                                ? 'text-emerald-700'
                                : order.evidenceStatus === 'Invalid'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {order.evidenceStatus || 'Pending Review'}
                          </button>
                        ) : (
                          <span className="text-slate-400">No photo</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`text-xs font-semibold ${getOrderStatusTextColor(order.status)}`}>
                          {order.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatTimestamp(order.updatedAt)}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {next && (
                            <button
                              type="button"
                              onClick={() => updateOrderStatus(order.id, next)}
                              className="px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              {next}
                            </button>
                          )}
                          {(order.status === 'Pending' ||
                            order.status === 'Checking' ||
                            order.status === 'Manager Approval') && (
                            <button
                              type="button"
                              onClick={() => setDecliningOrder(order)}
                              className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              Decline
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSelectOrder(order.id)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            Track
                          </button>
                          <button
                            type="button"
                            onClick={() => setErasingOrder(order)}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                            aria-label={`Erase ${order.orderNumber}`}
                            title="Erase order"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pagination
              currentPage={safePage}
              totalItems={filteredOrders.length}
              pageSize={pageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              itemLabel="orders"
              onPageChange={setCurrentPage}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setCurrentPage(1);
              }}
            />
          </div>
        )}
      </div>

      {decliningOrder && (
        <DeclineOrderModal
          order={decliningOrder}
          onConfirm={(reason) => {
            updateOrderStatus(decliningOrder.id, 'Declined', reason);
            setDecliningOrder(null);
          }}
          onClose={() => setDecliningOrder(null)}
        />
      )}

      {erasingOrder && (
        <EraseOrdersModal
          mode="single"
          order={erasingOrder}
          hasDeductedStock={
            erasingOrder.stockDeducted &&
            erasingOrder.status !== 'Declined' &&
            erasingOrder.status !== 'Cancelled'
          }
          currencySymbol={settings.currencySymbol}
          onConfirm={(reason, restoreStock) => {
            const ok = eraseOrder(erasingOrder.id, reason, restoreStock);
            if (ok) setErasingOrder(null);
          }}
          onClose={() => setErasingOrder(null)}
        />
      )}

      {erasingAll && (
        <EraseOrdersModal
          mode="all"
          totalOrdersCount={orders.length}
          hasDeductedStock={anyOrderHasDeductedStock}
          currencySymbol={settings.currencySymbol}
          onConfirm={(reason, restoreStock) => {
            const erasedCount = eraseAllOrders(reason, restoreStock);
            if (erasedCount > 0) {
              setErasingAll(false);
              setCurrentPage(1);
            }
          }}
          onClose={() => setErasingAll(false)}
        />
      )}
    </div>
  );
}
