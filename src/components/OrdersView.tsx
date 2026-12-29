import { useEffect, useMemo, useState } from 'react';
import { Bell, Search, Trash2, Volume2 } from 'lucide-react';
import { EaMethod, EvidenceStatus, ORDER_FLOW, OrderStatus, RequestType, StockOrder } from '../types';
import { LoanResolutionType, useWarehouse } from '../context/WarehouseContext';
import {
  clearUnreadOrdersCount,
  getUnreadOrdersCount,
  isOrderSoundLoud,
  playOrderAlertSound,
  requestOrderNotificationPermission,
  setOrderSoundLoud,
  subscribeUnreadOrdersCount,
  syncDocumentTitleUnread,
} from '../utils/desktopNotifications';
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
type TypeFilter = 'All' | RequestType;
type EvidenceFilter = 'All' | EvidenceStatus | 'Missing';

type OrderWithResolution = StockOrder & {
  loanResolution?: LoanResolutionType;
};

const FILTER_TABS: StatusFilter[] = [
  'All',
  'Pending',
  'Checking',
  'Ready Stock',
  'Not Ready',
  'Manager Approval',
  'Delivered',
  'Declined',
  'Cancelled',
];

const EA_FLOW: Exclude<OrderStatus, 'Cancelled' | 'Declined'>[] = [
  'Pending',
  'Checking',
  'Ready Stock',
  'Delivered',
];

function getRequestTypeLabel(type?: RequestType | string): RequestType {
  const normalized = String(type || '').trim().toUpperCase();
  if (normalized === 'RETUR') return 'RETUR';
  if (normalized === 'PEMINJAMAN' || normalized === 'LOAN') return 'PEMINJAMAN';
  return 'EA';
}

function isLoanOrder(order: Pick<StockOrder, 'requestType'>): boolean {
  return getRequestTypeLabel(order.requestType) === 'PEMINJAMAN';
}

function getEaMethodLabel(order: StockOrder): EaMethod | null {
  if (getRequestTypeLabel(order.requestType) !== 'EA') return null;
  if (order.eaMethod === 'EA Pickup') return 'EA Pickup';
  if (order.eaMethod === 'EA Delivery') return 'EA Delivery';
  return null;
}

function getRequestTypeBadgeClass(type?: RequestType | string): string {
  const label = getRequestTypeLabel(type);
  if (label === 'RETUR') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (label === 'PEMINJAMAN') return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  return 'bg-amber-50 text-amber-800 border-amber-200';
}

function getLoanResolutionBadgeClass(resolution?: LoanResolutionType): string {
  if (resolution === 'EA') return 'bg-indigo-700 text-white border-indigo-700';
  if (resolution === 'STO') return 'bg-amber-700 text-white border-amber-700';
  return 'bg-slate-100 text-slate-600 border-slate-300';
}

export function OrdersView({ onSelectOrder }: OrdersViewProps) {
  const {
    orders,
    stores,
    settings,
    updateOrderStatus,
    setOrderLoanResolution,
    eraseOrder,
    eraseAllOrders,
  } = useWarehouse();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('All');
  const [storeFilter, setStoreFilter] = useState<string>('All');
  const [evidenceFilter, setEvidenceFilter] = useState<EvidenceFilter>('All');
  const [query, setQuery] = useState('');
  const [dateRange, setDateRange] = useState<DateRangeValue>(DEFAULT_DATE_RANGE);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [decliningOrder, setDecliningOrder] = useState<StockOrder | null>(null);
  const [erasingOrder, setErasingOrder] = useState<StockOrder | null>(null);
  const [erasingAll, setErasingAll] = useState(false);
  const [unreadCount, setUnreadCount] = useState<number>(() => getUnreadOrdersCount());
  const [soundLoud, setSoundLoud] = useState<boolean>(() => isOrderSoundLoud());

  useEffect(() => {
    syncDocumentTitleUnread(unreadCount);
    return subscribeUnreadOrdersCount((next) => {
      setUnreadCount(next);
    });
  }, [unreadCount]);

  const handleOpenOrder = (orderId: string) => {
    clearUnreadOrdersCount();
    setUnreadCount(0);
    onSelectOrder(orderId);
  };

  const anyOrderHasDeductedStock = useMemo(
    () =>
      orders.some(
        (o) => o.stockDeducted && o.status !== 'Declined' && o.status !== 'Cancelled'
      ),
    [orders]
  );

  const countByType = useMemo(() => {
    let ea = 0;
    let retur = 0;
    let peminjaman = 0;
    for (const o of orders) {
      const label = getRequestTypeLabel(o.requestType);
      if (label === 'RETUR') retur += 1;
      else if (label === 'PEMINJAMAN') peminjaman += 1;
      else ea += 1;
    }
    return { All: orders.length, EA: ea, RETUR: retur, PEMINJAMAN: peminjaman };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((ord) => {
      const ordWithRes = ord as OrderWithResolution;
      const ordType = getRequestTypeLabel(ord.requestType);
      const ordEaMethod = getEaMethodLabel(ord) || '';
      if (typeFilter !== 'All' && ordType !== getRequestTypeLabel(typeFilter)) return false;
      if (statusFilter !== 'All' && ord.status !== statusFilter) return false;
      if (storeFilter !== 'All' && ord.storeId !== storeFilter) return false;
      if (evidenceFilter !== 'All') {
        if (evidenceFilter === 'Missing') {
          if (ord.approvalEvidenceImageUrl) return false;
        } else if (
          (ord.evidenceStatus || (ord.approvalEvidenceImageUrl ? 'Pending Review' : '')) !==
          evidenceFilter
        ) {
          return false;
        }
      }
      if (!matchesDateRange(ord.createdAt, dateRange)) return false;
      if (!q) return true;
      return (
        ord.orderNumber.toLowerCase().includes(q) ||
        ordType.toLowerCase().includes(q) ||
        ordEaMethod.toLowerCase().includes(q) ||
        (ordWithRes.loanResolution || '').toLowerCase().includes(q) ||
        ord.storeName.toLowerCase().includes(q) ||
        ord.storeCode.toLowerCase().includes(q) ||
        ord.items.some(
          (i) => i.sku.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)
        )
      );
    });
  }, [orders, typeFilter, statusFilter, storeFilter, evidenceFilter, query, dateRange]);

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
      'Ready Stock': 0,
      'Not Ready': 0,
      'Manager Approval': 0,
      Delivered: 0,
      Declined: 0,
      Cancelled: 0,
    };
    for (const o of orders) counts[o.status] = (counts[o.status] || 0) + 1;
    return counts;
  }, [orders]);

  const getNextStatus = (order: StockOrder): OrderStatus | null => {
    const type = getRequestTypeLabel(order.requestType);
    if (type === 'RETUR') {
      const idx = ORDER_FLOW.indexOf(
        order.status as Exclude<OrderStatus, 'Cancelled' | 'Declined' | 'Ready Stock' | 'Not Ready'>
      );
      if (idx === -1 || idx >= ORDER_FLOW.length - 1) return null;
      return ORDER_FLOW[idx + 1];
    }
    if (type === 'EA') {
      if (order.status === 'Pending') return 'Checking';
      if (order.status === 'Ready Stock') return 'Delivered';
      return null;
    }
    const idx = EA_FLOW.indexOf(order.status as Exclude<OrderStatus, 'Cancelled' | 'Declined'>);
    if (idx === -1 || idx >= EA_FLOW.length - 1) return null;
    return EA_FLOW[idx + 1];
  };

  const hasActiveFilters =
    typeFilter !== 'All' ||
    statusFilter !== 'All' ||
    storeFilter !== 'All' ||
    evidenceFilter !== 'All' ||
    Boolean(query.trim()) ||
    isDateFilterActive(dateRange);

  const resetFilters = () => {
    setTypeFilter('All');
    setStatusFilter('All');
    setStoreFilter('All');
    setEvidenceFilter('All');
    setQuery('');
    setDateRange(DEFAULT_DATE_RANGE);
    setCurrentPage(1);
  };

  const hideManagerApprovalTab =
    typeFilter === 'EA' || getRequestTypeLabel(typeFilter) === 'PEMINJAMAN';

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
              placeholder="Search order, type, store, SKU..."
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

          <button
            type="button"
            onClick={() => {
              const next = !soundLoud;
              setSoundLoud(next);
              setOrderSoundLoud(next);
              playOrderAlertSound({ loud: next });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Ubah volume alarm order baru"
          >
            <Volume2 className="w-3.5 h-3.5" />
            Suara: {soundLoud ? 'Keras' : 'Normal'}
          </button>

          <button
            type="button"
            onClick={() => playOrderAlertSound({ loud: soundLoud })}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Test Suara
          </button>

          <button
            type="button"
            onClick={async () => {
              clearUnreadOrdersCount();
              setUnreadCount(0);
              const res = await requestOrderNotificationPermission();
              if (res === 'granted') {
                alert('Notifikasi komputer aktif!');
              } else if (res === 'denied') {
                alert('Izin notifikasi diblokir. Aktifkan di Settings situs browser.');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            Aktifkan Notifikasi
            {unreadCount > 0 && (
              <span className="ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold text-white bg-red-600 rounded-full tabular-nums">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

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

      {/* Segmented Type & Status Filter */}
      <div className="overflow-x-auto pb-1">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg shrink-0">
            {(
              [
                { id: 'All', label: 'All Types', count: countByType.All },
                { id: 'EA', label: 'EA', count: countByType.EA },
                { id: 'RETUR', label: 'RETUR', count: countByType.RETUR },
                {
                  id: 'PEMINJAMAN' as RequestType,
                  label: 'Peminjaman',
                  count: countByType.PEMINJAMAN,
                },
              ] as { id: TypeFilter; label: string; count: number }[]
            ).map((t) => {
              const active = typeFilter === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTypeFilter(t.id);
                    if (
                      (t.id === 'EA' || getRequestTypeLabel(t.id) === 'PEMINJAMAN') &&
                      statusFilter === 'Manager Approval'
                    ) {
                      setStatusFilter('All');
                    }
                    setCurrentPage(1);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}{' '}
                  <span className="font-mono tabular-nums text-slate-400 ml-1">
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg shrink-0">
            {FILTER_TABS.filter((tab) => !(hideManagerApprovalTab && tab === 'Manager Approval')).map(
              (tab) => {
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
              }
            )}
          </div>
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
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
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
                  const ordWithRes = order as OrderWithResolution;
                  const ordType = getRequestTypeLabel(order.requestType);
                  const eaMethodLabel = getEaMethodLabel(order);
                  const isLoan = isLoanOrder(order);
                  const isEa = ordType === 'EA';
                  const loanResolution = ordWithRes.loanResolution;
                  const next = getNextStatus(order);
                  const isLoanChecking = isLoan && order.status === 'Checking';
                  const canDeliverLoan = loanResolution === 'EA' || loanResolution === 'STO';

                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-6 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleOpenOrder(order.id)}
                            className="font-mono text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                          >
                            {order.orderNumber}
                          </button>
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${getRequestTypeBadgeClass(
                              order.requestType
                            )}`}
                          >
                            {ordType}
                          </span>
                          {eaMethodLabel && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded border bg-sky-50 text-sky-700 border-sky-200">
                              {eaMethodLabel}
                            </span>
                          )}
                          {isLoan && loanResolution && (
                            <span
                              className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${getLoanResolutionBadgeClass(
                                loanResolution
                              )}`}
                            >
                              {loanResolution}
                            </span>
                          )}
                        </div>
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
                            onClick={() => handleOpenOrder(order.id)}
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
                          <span className="text-slate-400">
                            {ordType === 'EA' || isLoan ? 'Not required' : 'No photo'}
                          </span>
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
                        <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                          {isLoanChecking ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setOrderLoanResolution(order.id, 'EA')}
                                className={`px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                                  loanResolution === 'EA'
                                    ? 'bg-indigo-700 text-white border-indigo-700'
                                    : 'bg-white text-indigo-700 border-indigo-300 hover:bg-indigo-50'
                                }`}
                              >
                                EA
                              </button>
                              <button
                                type="button"
                                onClick={() => setOrderLoanResolution(order.id, 'STO')}
                                className={`px-2 py-1 text-[11px] font-semibold rounded border cursor-pointer ${
                                  loanResolution === 'STO'
                                    ? 'bg-amber-700 text-white border-amber-700'
                                    : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-50'
                                }`}
                              >
                                STO
                              </button>
                              <button
                                type="button"
                                disabled={!canDeliverLoan}
                                onClick={() => updateOrderStatus(order.id, 'Delivered')}
                                title={
                                  canDeliverLoan
                                    ? 'Selesaikan sebagai Delivered'
                                    : 'Pilih EA atau STO terlebih dahulu'
                                }
                                className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
                              >
                                Delivered
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateOrderStatus(
                                    order.id,
                                    'Cancelled',
                                    'Peminjaman dibatalkan saat tahap Checking.'
                                  )
                                }
                                className="px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-white border border-rose-200 rounded-md hover:bg-rose-50 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : isEa && order.status === 'Checking' ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  updateOrderStatus(
                                    order.id,
                                    'Ready Stock',
                                    'Stok terkonfirmasi Ready Stock.'
                                  )
                                }
                                className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                Ready Stock
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateOrderStatus(
                                    order.id,
                                    'Not Ready',
                                    'Stok belum tersedia (Not Ready).'
                                  )
                                }
                                className="px-2.5 py-1.5 text-xs font-medium text-amber-900 bg-amber-100 border border-amber-300 rounded-md hover:bg-amber-200 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                Not Ready
                              </button>
                            </>
                          ) : isEa && order.status === 'Not Ready' ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  updateOrderStatus(
                                    order.id,
                                    'Ready Stock',
                                    'Stok terkonfirmasi Ready Stock.'
                                  )
                                }
                                className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                Ready Stock
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateOrderStatus(
                                    order.id,
                                    'Checking',
                                    'Dikembalikan ke Checking.'
                                  )
                                }
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                Checking
                              </button>
                            </>
                          ) : (
                            <>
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
                                order.status === 'Ready Stock' ||
                                order.status === 'Not Ready' ||
                                order.status === 'Manager Approval') && (
                                <button
                                  type="button"
                                  onClick={() => setDecliningOrder(order)}
                                  className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  Decline
                                </button>
                              )}
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenOrder(order.id)}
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
