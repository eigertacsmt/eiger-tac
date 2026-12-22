import { useMemo, useState } from 'react';
import { ArrowRight, FileSpreadsheet, Upload } from 'lucide-react';
import { NavSection, ORDER_FLOW, OrderStatus, RequestType, StockOrder } from '../types';
import { useWarehouse } from '../context/WarehouseContext';
import {
  formatCurrency,
  formatNumber,
  formatRelativeTime,
  getOrderStatusTextColor,
  getStockStatus,
} from '../utils/format';
import { DeclineOrderModal } from './DeclineOrderModal';
import { OverviewAnalyticsCharts } from './OverviewAnalyticsCharts';

interface OverviewViewProps {
  onNavigate: (section: NavSection) => void;
  onSelectOrder: (orderId: string) => void;
}

const EA_FLOW: Exclude<OrderStatus, 'Cancelled' | 'Declined'>[] = [
  'Pending',
  'Checking',
  'Delivered',
];

function getRequestTypeLabel(type?: RequestType): RequestType {
  return type === 'RETUR' ? 'RETUR' : 'EA';
}

function getRequestTypeBadgeClass(type?: RequestType): string {
  return getRequestTypeLabel(type) === 'RETUR'
    ? 'bg-rose-50 text-rose-700 border-rose-200'
    : 'bg-amber-50 text-amber-800 border-amber-200';
}

export function OverviewView({ onNavigate, onSelectOrder }: OverviewViewProps) {
  const { inventory, orders, stores, exportLogs, settings, updateOrderStatus } = useWarehouse();
  const [decliningOrder, setDecliningOrder] = useState<StockOrder | null>(null);

  const activeOrders = orders.filter(
    (o) => o.status !== 'Delivered' && o.status !== 'Cancelled' && o.status !== 'Declined'
  );
  const totalUnitsInStock = inventory.reduce((sum, item) => sum + item.stockQty, 0);
  const inventoryValue = inventory.reduce((sum, item) => sum + item.stockQty * item.unitPrice, 0);
  const lowStockItems = inventory.filter((item) => item.stockQty <= item.reorderLevel);
  const activeStoresCount = stores.filter((s) => s.status === 'Active').length;

  const activeTypeCounts = useMemo(() => {
    let ea = 0;
    let retur = 0;
    for (const ord of activeOrders) {
      if (getRequestTypeLabel(ord.requestType) === 'RETUR') retur += 1;
      else ea += 1;
    }
    return { ea, retur };
  }, [activeOrders]);

  const statusCounts: Record<OrderStatus, number> = {
    Pending: 0,
    Checking: 0,
    'Manager Approval': 0,
    Delivered: 0,
    Declined: 0,
    Cancelled: 0,
  };
  for (const ord of orders) {
    statusCounts[ord.status] += 1;
  }

  const getNextStatus = (order: StockOrder): OrderStatus | null => {
    const flow = getRequestTypeLabel(order.requestType) === 'RETUR' ? ORDER_FLOW : EA_FLOW;
    const idx = flow.indexOf(order.status as Exclude<OrderStatus, 'Cancelled' | 'Declined'>);
    if (idx === -1 || idx >= flow.length - 1) return null;
    return flow[idx + 1];
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section
        aria-label="Warehouse metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="px-6 py-5">
          <p className="text-xs font-medium text-slate-500">Active Orders</p>
          <p className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums tracking-tight">
            {formatNumber(activeOrders.length)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {statusCounts.Pending} pending · {statusCounts.Checking} checking · {statusCounts['Manager Approval']} approval
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
            EA {activeTypeCounts.ea} · RETUR {activeTypeCounts.retur}
          </p>
        </div>

        <div className="px-6 py-5">
          <p className="text-xs font-medium text-slate-500">Units In Stock</p>
          <p className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums tracking-tight">
            {formatNumber(totalUnitsInStock)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {inventory.length} SKUs · {formatCurrency(inventoryValue, settings.currencySymbol)} value
          </p>
        </div>

        <div className="px-6 py-5">
          <p className="text-xs font-medium text-slate-500">Low / Out of Stock</p>
          <p
            className={`mt-2 text-3xl font-semibold tabular-nums tracking-tight ${
              lowStockItems.length > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {formatNumber(lowStockItems.length)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {inventory.filter((i) => i.stockQty <= 0).length} out of stock
          </p>
        </div>

        <div className="px-6 py-5">
          <p className="text-xs font-medium text-slate-500">Partner Stores</p>
          <p className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums tracking-tight">
            {formatNumber(activeStoresCount)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {stores.length} total registered
          </p>
        </div>
      </section>

      {/* Pipeline Summary Bar */}
      <section className="bg-white border border-slate-200 rounded-lg px-6 py-5">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <h2 className="text-sm font-semibold text-slate-900">Fulfillment Pipeline</h2>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="text-xs font-medium text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            View all orders
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {ORDER_FLOW.map((stage) => (
            <div key={stage} className="pt-3 border-t border-slate-200">
              <p className="text-xs text-slate-500">{stage}</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">
                {statusCounts[stage]}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Stock Outflow & Store Demand Charts */}
      <OverviewAnalyticsCharts
        orders={orders}
        inventory={inventory}
        stores={stores}
        initialCategoryLimit={8}
        initialStoreLimit={10}
        initialItemLimit={10}
      />

      {/* Primary Operational Split */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Active Fulfillment Queue */}
        <section className="xl:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-slate-900">Active Fulfillment Queue</h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {activeOrders.length} open orders
            </span>
          </div>

          {activeOrders.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">All orders are fulfilled</p>
              <p className="text-xs text-slate-500 mt-1">
                New restock requests submitted from the Store Order Portal will appear here live.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('portal')}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors cursor-pointer"
              >
                Open Store Order Portal
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500 bg-slate-50/70">
                    <th className="py-2.5 px-6 whitespace-nowrap">Order</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Store</th>
                    <th className="py-2.5 px-4 whitespace-nowrap text-right">Units</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Updated</th>
                    <th className="py-2.5 px-6 whitespace-nowrap text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeOrders.slice(0, 8).map((order) => {
                    const ordType = getRequestTypeLabel(order.requestType);
                    const nextStatus = getNextStatus(order);
                    return (
                      <tr
                        key={order.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="py-3 px-6 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSelectOrder(order.id)}
                              className="font-mono text-xs font-medium text-blue-700 hover:underline cursor-pointer"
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
                          </div>
                          {order.priority === 'Urgent' && (
                            <div className="text-[11px] text-red-700 font-medium">Urgent</div>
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
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                          {order.totalUnits}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className={`text-xs font-medium ${getOrderStatusTextColor(order.status)}`}>
                            {order.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {formatRelativeTime(order.updatedAt)}
                        </td>
                        <td className="py-3 px-6 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {nextStatus ? (
                              <button
                                type="button"
                                onClick={() => updateOrderStatus(order.id, nextStatus)}
                                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Mark {nextStatus}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onSelectOrder(order.id)}
                                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                              >
                                Inspect
                              </button>
                            )}
                            {(order.status === 'Pending' ||
                              order.status === 'Checking' ||
                              order.status === 'Manager Approval') && (
                              <button
                                type="button"
                                onClick={() => setDecliningOrder(order)}
                                className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Decline
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right Column: Low Stock Watchlist + Recent Exports */}
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <h2 className="text-sm font-semibold text-slate-900">Reorder Watchlist</h2>
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Manage
              </button>
            </div>
            {lowStockItems.length === 0 ? (
              <p className="px-6 py-8 text-xs text-slate-500">
                Every SKU is currently above its reorder threshold.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {lowStockItems.slice(0, 6).map((item) => {
                  const st = getStockStatus(item.stockQty, item.reorderLevel);
                  return (
                    <li key={item.id} className="px-6 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                        <p className="text-xs text-slate-500 font-mono truncate">
                          {item.sku} · Min {item.reorderLevel}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {item.stockQty}
                        </p>
                        <p className={`text-xs font-medium ${st.colorClass}`}>{st.label}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-lg px-6 py-5">
            <h2 className="text-sm font-semibold text-slate-900">Spreadsheet Operations</h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Auto-CSV export is{' '}
              <span className="font-medium text-slate-900">
                {settings.autoExportCsvEnabled ? 'enabled' : 'disabled'}
              </span>
              . {exportLogs.length > 0 ? `Last snapshot ${formatRelativeTime(exportLogs[0].timestamp)}.` : ''}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Inventory XLS
              </button>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Import Store List via XLS
              </button>
            </div>
          </section>
        </div>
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
    </div>
  );
}
