import { useMemo, useState } from 'react';
import {
  MessageSquare,
  ExternalLink,
  Copy,
  Check,
  Trash2,
  Send,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { NavSection, RequestType, WhatsAppNotificationKind } from '../types';
import { useWarehouse } from '../context/WarehouseContext';
import {
  buildWhatsAppUrl,
  copyTextToClipboard,
  formatNewOrderWhatsAppMessage,
  formatOrderStatusWhatsAppMessage,
  formatQtyAdjustmentWhatsAppMessage,
  formatStockAvailabilityMessage,
  normalizeWhatsAppNumber,
} from '../utils/whatsapp';
import { formatTimestamp, getStockStatus } from '../utils/format';
import { Pagination } from './Pagination';
import {
  DateRangeFilter,
  DateRangeValue,
  DEFAULT_DATE_RANGE,
  matchesDateRange,
} from './DateRangeFilter';

interface WhatsAppAlertsViewProps {
  initialTab?: 'queue' | 'broadcast';
  onNavigate: (section: NavSection) => void;
}

const KIND_LABELS: Record<WhatsAppNotificationKind, string> = {
  new_order: 'New Order (Warehouse)',
  order_status: 'Order Status (Store)',
  qty_adjusted: 'Qty Adjusted (Store)',
  stock_availability: 'Stock Availability (Store)',
};

function detectOrderType(
  subject: string,
  message: string,
  explicitType?: RequestType
): RequestType | null {
  if (explicitType === 'RETUR' || explicitType === 'EA') return explicitType;
  const hay = `${subject}\n${message}`.toUpperCase();
  if (hay.includes('[RETUR]') || hay.includes('REQUEST TYPE: RETUR') || hay.includes('RETURN ORDER')) {
    return 'RETUR';
  }
  if (hay.includes('[EA]') || hay.includes('REQUEST TYPE: EA') || hay.includes('STOCK ORDER')) {
    return 'EA';
  }
  return null;
}

function getRequestBadgeClass(type: RequestType): string {
  return type === 'RETUR'
    ? 'bg-rose-50 text-rose-700 border-rose-200'
    : 'bg-amber-50 text-amber-800 border-amber-200';
}

export function WhatsAppAlertsView({
  initialTab = 'queue',
  onNavigate,
}: WhatsAppAlertsViewProps) {
  const {
    notifications,
    orders,
    stores,
    inventory,
    settings,
    queueStockBroadcast,
    updateNotificationMessage,
    markNotificationSent,
    deleteNotification,
    clearAllNotifications,
    notify,
  } = useWarehouse();

  const [tab, setTab] = useState<'queue' | 'broadcast'>(initialTab);
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Sent'>('All');
  const [kindFilter, setKindFilter] = useState<'All' | WhatsAppNotificationKind>('All');
  const [requestTypeFilter, setRequestTypeFilter] = useState<'All' | RequestType>('All');
  const [queueDateRange, setQueueDateRange] = useState<DateRangeValue>(DEFAULT_DATE_RANGE);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [queuePage, setQueuePage] = useState(1);
  const [queuePageSize, setQueuePageSize] = useState(10);

  // Broadcast builder state
  const activeStores = useMemo(() => stores.filter((s) => s.status === 'Active'), [stores]);
  const [selectedStoreIds, setSelectedStoreIds] = useState<string[]>(() =>
    activeStores.map((s) => s.id)
  );
  const [selectedSkus, setSelectedSkus] = useState<string[]>(() =>
    inventory.filter((i) => i.stockQty > 0).map((i) => i.sku)
  );
  const [broadcastHeading, setBroadcastHeading] = useState('Warehouse Stock Availability Update');

  const getAlertRequestType = (alert: (typeof notifications)[number]): RequestType | null => {
    const explicit = (alert as { requestType?: RequestType }).requestType;
    const detected = detectOrderType(alert.subject, alert.message, explicit);
    if (detected) return detected;

    const matchedOrder = orders.find(
      (o) => alert.subject.includes(o.orderNumber) || alert.message.includes(o.orderNumber)
    );
    return matchedOrder ? (matchedOrder.requestType === 'RETUR' ? 'RETUR' : 'EA') : null;
  };

  const findMatchingOrder = (alert: (typeof notifications)[number]) =>
    orders.find(
      (o) => alert.subject.includes(o.orderNumber) || alert.message.includes(o.orderNumber)
    );

  const handleRefreshAlertTemplate = (alert: (typeof notifications)[number]) => {
    const matchedOrder = findMatchingOrder(alert);
    if (!matchedOrder) {
      notify('Order not found', 'Could not match order number for this alert.', 'warning');
      return;
    }

    let nextMessage = alert.message;
    if (alert.kind === 'new_order') {
      nextMessage = formatNewOrderWhatsAppMessage(matchedOrder, settings);
    } else if (alert.kind === 'order_status') {
      nextMessage = formatOrderStatusWhatsAppMessage(matchedOrder, settings);
    } else if (alert.kind === 'qty_adjusted') {
      const adjusted = matchedOrder.items
        .filter((i) => i.originalQty !== undefined && i.originalQty !== i.qty)
        .map((i) => ({
          sku: i.sku,
          name: i.name,
          previousQty: i.originalQty ?? i.qty,
          newQty: i.qty,
        }));
      nextMessage = formatQtyAdjustmentWhatsAppMessage(
        matchedOrder,
        adjusted,
        matchedOrder.qtyChangeReason || 'Adjusted by warehouse',
        settings
      );
    } else {
      return;
    }

    updateNotificationMessage(alert.id, nextMessage);
    notify(
      'Alert refreshed',
      `Updated to ${matchedOrder.requestType === 'RETUR' ? 'RETUR' : 'EA'} format.`,
      'success'
    );
  };

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (statusFilter !== 'All' && n.status !== statusFilter) return false;
      if (kindFilter !== 'All' && n.kind !== kindFilter) return false;
      if (requestTypeFilter !== 'All' && getAlertRequestType(n) !== requestTypeFilter) {
        return false;
      }
      if (!matchesDateRange(n.createdAt, queueDateRange)) return false;
      return true;
    });
  }, [notifications, statusFilter, kindFilter, requestTypeFilter, queueDateRange, orders]);

  const totalQueuePages = Math.max(1, Math.ceil(filteredNotifications.length / queuePageSize));
  const safeQueuePage = Math.min(queuePage, totalQueuePages);
  const visibleNotifications = filteredNotifications.slice(
    (safeQueuePage - 1) * queuePageSize,
    safeQueuePage * queuePageSize
  );

  const pendingCount = notifications.filter((n) => n.status === 'Pending').length;

  const previewItems = useMemo(
    () => inventory.filter((i) => selectedSkus.includes(i.sku)),
    [inventory, selectedSkus]
  );

  const previewMessage = useMemo(() => {
    const sampleStore = stores.find((s) => selectedStoreIds.includes(s.id));
    if (previewItems.length === 0) return 'Select at least one SKU to preview the stock message.';
    return formatStockAvailabilityMessage(
      previewItems,
      settings,
      sampleStore?.name,
      broadcastHeading.trim() || 'Warehouse Stock Availability Update'
    );
  }, [previewItems, settings, stores, selectedStoreIds, broadcastHeading]);

  const handleCopy = async (id: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedId(id);
      notify('Message copied', 'Ready to paste into WhatsApp.', 'success');
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } else {
      notify('Copy failed', 'Select the message text and copy manually.', 'warning');
    }
  };

  const toggleStore = (id: string) => {
    setSelectedStoreIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSku = (sku: string) => {
    setSelectedSkus((prev) =>
      prev.includes(sku) ? prev.filter((x) => x !== sku) : [...prev, sku]
    );
  };

  const handleGenerateBroadcast = () => {
    const created = queueStockBroadcast(
      selectedStoreIds,
      selectedSkus,
      broadcastHeading.trim() || 'Warehouse Stock Availability Update'
    );
    if (created > 0) {
      setTab('queue');
      setStatusFilter('Pending');
      setKindFilter('stock_availability');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">WhatsApp Alerts</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Pre-filled WhatsApp alerts for EA and RETUR warehouse orders and partner store stock availability.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start md:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setTab('queue')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'queue'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Alert Queue
            <span className="font-mono tabular-nums text-slate-400 ml-1.5">
              {pendingCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('broadcast')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'broadcast'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Stock Availability Broadcast
          </button>
        </div>
      </div>

      {/* Helpful Config Notice when warehouse WhatsApp is not set */}
      {!normalizeWhatsAppNumber(settings.warehouseWhatsApp) && (
        <div className="bg-white border border-amber-200 rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              Add your warehouse WhatsApp number in Settings so new order alerts link directly to your chat.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            Configure in Settings
          </button>
        </div>
      )}

      {tab === 'queue' ? (
        <div key="queue" className="space-y-4 animate-view-enter">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
                {(['All', 'Pending', 'Sent'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setStatusFilter(s);
                      setQueuePage(1);
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                      statusFilter === s
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
                {(['All', 'EA', 'RETUR'] as const).map((rt) => (
                  <button
                    key={rt}
                    type="button"
                    onClick={() => {
                      setRequestTypeFilter(rt);
                      setQueuePage(1);
                    }}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                      requestTypeFilter === rt
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {rt}
                  </button>
                ))}
              </div>
              <select
                value={kindFilter}
                onChange={(e) => {
                  setKindFilter(e.target.value as typeof kindFilter);
                  setQueuePage(1);
                }}
                aria-label="Filter alert type"
                className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="All">All Alert Types</option>
                <option value="new_order">New Order (Warehouse)</option>
                <option value="qty_adjusted">Qty Adjusted (Store)</option>
                <option value="stock_availability">Stock Availability (Store)</option>
                <option value="order_status">Order Status (Store)</option>
              </select>
              <DateRangeFilter
                value={queueDateRange}
                onChange={(next) => {
                  setQueueDateRange(next);
                  setQueuePage(1);
                }}
                ariaLabel="Filter alerts by date"
                compact
              />
            </div>

            {notifications.length > 0 && (
              <button
                type="button"
                onClick={clearAllNotifications}
                className="text-xs font-medium text-slate-500 hover:text-red-700 cursor-pointer self-start sm:self-auto"
              >
                Clear queue
              </button>
            )}
          </div>

          {filteredNotifications.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg px-6 py-14 text-center">
              <MessageSquare className="w-6 h-6 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900">No WhatsApp alerts in queue</p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Alerts appear here automatically when a store places an order, when fulfillment status changes, or when inventory is restocked.
              </p>
              <button
                type="button"
                onClick={() => setTab('broadcast')}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
              >
                Notify Stores About Stock
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {visibleNotifications.map((alert) => {
                const digits = normalizeWhatsAppNumber(alert.recipientPhone);
                const waUrl = buildWhatsAppUrl(alert.recipientPhone, alert.message);
                const reqType = getAlertRequestType(alert);
                const canRefreshOrderAlert =
                  alert.kind !== 'stock_availability' && Boolean(findMatchingOrder(alert));

                return (
                  <article
                    key={alert.id}
                    className="bg-white border border-slate-200 rounded-lg overflow-hidden"
                  >
                    <div className="px-5 py-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {alert.subject}
                          </span>
                          {reqType && (
                            <span
                              className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${getRequestBadgeClass(
                                reqType
                              )}`}
                            >
                              {reqType}
                            </span>
                          )}
                          <span
                            className={`text-xs font-medium ${
                              alert.status === 'Sent' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            · {alert.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {KIND_LABELS[alert.kind]} · To: {alert.recipientLabel}
                          {digits ? ` (+${digits})` : ' (No phone saved — pick contact in WhatsApp)'} ·{' '}
                          {formatTimestamp(alert.createdAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 self-end sm:self-auto">
                        {canRefreshOrderAlert && (
                          <button
                            type="button"
                            onClick={() => handleRefreshAlertTemplate(alert)}
                            title="Re-format message using latest EA/RETUR template"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Refresh Format
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteNotification(alert.id)}
                          className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                          aria-label="Delete alert"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="px-5 py-4 space-y-3">
                      <textarea
                        rows={Math.min(12, Math.max(4, alert.message.split('\n').length))}
                        value={alert.message}
                        onChange={(e) => updateNotificationMessage(alert.id, e.target.value)}
                        aria-label={`WhatsApp message for ${alert.subject}`}
                        className="w-full px-3 py-2.5 text-xs font-mono leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white resize-y"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => markNotificationSent(alert.id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors whitespace-nowrap"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Send on WhatsApp
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleCopy(alert.id, alert.message)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                          >
                            {copiedId === alert.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Copy Message
                              </>
                            )}
                          </button>
                        </div>

                        {alert.status === 'Pending' && (
                          <button
                            type="button"
                            onClick={() => markNotificationSent(alert.id)}
                            className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            Mark as sent
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <Pagination
                  currentPage={safeQueuePage}
                  totalItems={filteredNotifications.length}
                  pageSize={queuePageSize}
                  pageSizeOptions={[5, 10, 25, 50]}
                  itemLabel="alerts"
                  onPageChange={setQueuePage}
                  onPageSizeChange={(next) => {
                    setQueuePageSize(next);
                    setQueuePage(1);
                  }}
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Stock Availability Broadcast Builder */
        <div key="broadcast" className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start animate-view-enter">
          <div className="xl:col-span-2 space-y-5">
            {/* Heading */}
            <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
              <label
                htmlFor="broadcast-heading"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Message Title
              </label>
              <input
                id="broadcast-heading"
                type="text"
                value={broadcastHeading}
                onChange={(e) => setBroadcastHeading(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {/* Select Partner Stores */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  1. Select Partner Stores ({selectedStoreIds.length})
                </h3>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedStoreIds(activeStores.map((s) => s.id))}
                    className="text-blue-700 font-medium hover:underline cursor-pointer"
                  >
                    All active
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedStoreIds([])}
                    className="text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
              {stores.length === 0 ? (
                <p className="px-5 py-8 text-xs text-slate-500">
                  No partner stores in directory. Add stores in Settings first.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                  {stores.map((store) => (
                    <label
                      key={store.id}
                      className="px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer text-sm"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedStoreIds.includes(store.id)}
                          onChange={() => toggleStore(store.id)}
                          className="w-4 h-4 accent-blue-700 shrink-0"
                        />
                        <span className="min-w-0">
                          <span className="font-medium text-slate-900">{store.name}</span>
                          <span className="text-xs text-slate-500 ml-2 font-mono">
                            {store.code}
                          </span>
                        </span>
                      </span>
                      <span className="text-xs font-mono text-slate-500 shrink-0">
                        {store.phone || 'No WhatsApp'}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Select SKUs */}
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  2. Select Stock Items ({selectedSkus.length})
                </h3>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedSkus(inventory.filter((i) => i.stockQty > 0).map((i) => i.sku))
                    }
                    className="text-blue-700 font-medium hover:underline cursor-pointer"
                  >
                    In stock
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedSkus(
                        inventory
                          .filter((i) => i.stockQty <= i.reorderLevel)
                          .map((i) => i.sku)
                      )
                    }
                    className="text-amber-700 font-medium hover:underline cursor-pointer"
                  >
                    Low / out
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSkus([])}
                    className="text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
              {inventory.length === 0 ? (
                <p className="px-5 py-8 text-xs text-slate-500">
                  Warehouse inventory is empty. Upload an XLS sheet or add SKUs first.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {inventory.map((item) => {
                    const st = getStockStatus(item.stockQty, item.reorderLevel);
                    return (
                      <label
                        key={item.id}
                        className="px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer text-sm"
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={selectedSkus.includes(item.sku)}
                            onChange={() => toggleSku(item.sku)}
                            className="w-4 h-4 accent-blue-700 shrink-0"
                          />
                          <span className="min-w-0">
                            <span className="font-medium text-slate-900 block truncate">
                              {item.name}
                            </span>
                            <span className="text-xs font-mono text-slate-500">{item.sku}</span>
                          </span>
                        </span>
                        <span className="text-right shrink-0">
                          <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                            {item.stockQty}
                          </span>
                          <span className={`block text-[11px] font-medium ${st.colorClass}`}>
                            {st.label}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Preview Panel */}
          <aside className="bg-white border border-slate-200 rounded-lg xl:sticky xl:top-24 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Message Preview</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Personalized for each store when queued.
              </p>
            </div>
            <div className="px-5 py-4 space-y-4">
              <pre className="whitespace-pre-wrap text-xs font-mono leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-md p-3 max-h-80 overflow-y-auto">
                {previewMessage}
              </pre>
              <button
                type="button"
                disabled={selectedStoreIds.length === 0 || selectedSkus.length === 0}
                onClick={handleGenerateBroadcast}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Queue {selectedStoreIds.length} Store Alert{selectedStoreIds.length === 1 ? '' : 's'}
              </button>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Opens pre-filled WhatsApp chats via wa.me links with no API setup required.
              </p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
