import { useMemo, useState } from 'react';
import {
  Copy,
  Eye,
  History,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Phone,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { ErasedDeletionLog, ErasedOrderRecord } from '../types';
import { useWarehouse } from '../context/WarehouseContext';
import {
  formatCurrency,
  formatTimestamp,
  getOrderStatusTextColor,
} from '../utils/format';
import { buildWhatsAppUrl, normalizeWhatsAppNumber } from '../utils/whatsapp';
import { PermanentEraseModal } from './PermanentEraseModal';
import { Pagination } from './Pagination';
import {
  DateRangeFilter,
  DateRangeValue,
  DEFAULT_DATE_RANGE,
  isDateFilterActive,
  matchesDateRange,
} from './DateRangeFilter';

type HistoryTab = 'erased' | 'approved_deletions';

export function ErasedHistoryView() {
  const {
    erasedOrders,
    erasedDeletionLogs,
    settings,
    restoreErasedOrder,
    permanentlyDeleteErasedRecord,
    notify,
  } = useWarehouse();

  const [activeTab, setActiveTab] = useState<HistoryTab>('erased');
  const [query, setQuery] = useState('');
  const [dateRange, setDateRange] = useState<DateRangeValue>(DEFAULT_DATE_RANGE);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [viewingRecord, setViewingRecord] = useState<ErasedOrderRecord | null>(null);
  const [requestDeleteRecord, setRequestDeleteRecord] = useState<ErasedOrderRecord | null>(null);
  const [erasingWithProofRecord, setErasingWithProofRecord] = useState<ErasedOrderRecord | null>(
    null
  );
  const [viewingProofLog, setViewingProofLog] = useState<ErasedDeletionLog | null>(null);

  const managerPhone = settings.managerPhone.trim();
  const managerTelHref = managerPhone ? `tel:${managerPhone.replace(/[^\d+]/g, '')}` : '';
  const hasValidManagerDigits = normalizeWhatsAppNumber(managerPhone).length > 0;

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    return erasedOrders.filter((rec) => {
      if (!matchesDateRange(rec.erasedAt, dateRange)) return false;
      if (!q) return true;
      return (
        rec.order.orderNumber.toLowerCase().includes(q) ||
        rec.order.storeName.toLowerCase().includes(q) ||
        rec.order.storeCode.toLowerCase().includes(q) ||
        rec.reason.toLowerCase().includes(q) ||
        rec.order.items.some(
          (i) => i.sku.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)
        )
      );
    });
  }, [erasedOrders, query, dateRange]);

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return erasedDeletionLogs.filter((log) => {
      if (!matchesDateRange(log.deletedAt, dateRange)) return false;
      if (!q) return true;
      return (
        log.orderNumber.toLowerCase().includes(q) ||
        log.storeName.toLowerCase().includes(q) ||
        log.storeCode.toLowerCase().includes(q) ||
        log.erasedReason.toLowerCase().includes(q) ||
        log.managerNote.toLowerCase().includes(q)
      );
    });
  }, [erasedDeletionLogs, query, dateRange]);

  const activeListLength = activeTab === 'erased' ? filteredRecords.length : filteredLogs.length;
  const totalPages = Math.max(1, Math.ceil(activeListLength / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const visibleRecords = filteredRecords.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );
  const visibleLogs = filteredLogs.slice((safePage - 1) * pageSize, safePage * pageSize);

  const buildDeletionRequestMessage = (rec: ErasedOrderRecord) =>
    [
      `*Permanent Deletion Request — ${rec.order.orderNumber}*`,
      `Warehouse: ${settings.warehouseName}`,
      `Store: ${rec.order.storeName} (${rec.order.storeCode})`,
      `Value: ${formatCurrency(rec.order.totalValue, settings.currencySymbol)} (${rec.order.totalUnits} units)`,
      `Erased At: ${formatTimestamp(rec.erasedAt)}`,
      `Reason Erased: ${rec.reason}`,
      '',
      'Requesting manager approval to permanently delete this erased record.',
    ].join('\n');

  const handleCopyMessage = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('Message copied', 'Share this request with the manager.', 'success');
    } catch {
      notify('Copy unavailable', 'Select and copy the message text manually.', 'warning');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">History Erased</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Protected audit log of erased orders. Permanent deletion requires manager confirmation and chat screenshot proof.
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
              placeholder="Search order, store, reason..."
              aria-label="Search erased history"
              className="pl-9 pr-3 py-2 w-60 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <DateRangeFilter
            value={dateRange}
            onChange={(next) => {
              setDateRange(next);
              setCurrentPage(1);
            }}
            ariaLabel="Filter erased history by date"
          />
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
        <button
          type="button"
          onClick={() => {
            setActiveTab('erased');
            setCurrentPage(1);
          }}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'erased'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Erased Orders{' '}
          <span className="font-mono tabular-nums text-slate-400 ml-1">
            {erasedOrders.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('approved_deletions');
            setCurrentPage(1);
          }}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'approved_deletions'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Approved Deletion Log{' '}
          <span className="font-mono tabular-nums text-slate-400 ml-1">
            {erasedDeletionLogs.length}
          </span>
        </button>
      </div>

      {/* Permanent Deletion Policy Notice */}
      {activeTab === 'erased' && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
            <div className="text-xs text-amber-900 leading-relaxed">
              <span className="font-semibold">Manager confirmation required to erase.</span>{' '}
              {managerPhone ? (
                <>
                  Contact the manager at{' '}
                  <span className="font-mono font-semibold text-amber-950">{managerPhone}</span>,
                  then click <span className="font-semibold">Erase</span> to upload a screenshot
                  photo of the chat confirmation.
                </>
              ) : (
                <>
                  Set the Manager Contact Number in{' '}
                  <span className="font-semibold">Settings → Warehouse Profile</span>. After the
                  manager confirms, click <span className="font-semibold">Erase</span> to upload a
                  chat screenshot photo.
                </>
              )}
            </div>
          </div>
          {managerPhone && (
            <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
              <a
                href={managerTelHref}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-100 whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5" />
                Call Manager
              </a>
              {hasValidManagerDigits && (
                <a
                  href={buildWhatsAppUrl(
                    managerPhone,
                    `Hi Manager, I need assistance requesting permanent deletion of erased order records at ${settings.warehouseName}.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
              )}
            </div>
          )}
        </div>
      )}

      {/* Active Tab Content */}
      {activeTab === 'erased' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {filteredRecords.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <History className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900">
                {erasedOrders.length === 0 ? 'No erased orders yet' : 'No matching erased records'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {erasedOrders.length === 0
                  ? 'Orders deleted from Orders & Fulfillment will appear here with their reason and full snapshot.'
                  : 'Try clearing your search or date filter.'}
              </p>
              {(query || isDateFilterActive(dateRange)) && (
                <button
                  type="button"
                  onClick={() => {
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
                    <th className="py-2.5 px-4 whitespace-nowrap text-right">Value</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Reason Erased</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Stock</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Erased At</th>
                    <th className="py-2.5 px-6 whitespace-nowrap text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRecords.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-6 whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold text-slate-900">
                          {rec.order.orderNumber}
                        </div>
                        <div
                          className={`text-[11px] font-medium ${getOrderStatusTextColor(
                            rec.order.status
                          )}`}
                        >
                          Was {rec.order.status}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 truncate max-w-[180px]">
                          {rec.order.storeName}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {rec.order.storeCode} · {rec.order.totalUnits} units
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap">
                        {formatCurrency(rec.order.totalValue, settings.currencySymbol)}
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-xs text-slate-700 max-w-[240px] break-words leading-relaxed">
                          {rec.reason}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">{rec.erasedBy}</p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        {rec.stockRestored ? (
                          <span className="font-medium text-emerald-700">Restored</span>
                        ) : (
                          <span className="text-slate-500">Not restored</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatTimestamp(rec.erasedAt)}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewingRecord(rec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                            title="View Snapshot"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Snapshot
                          </button>
                          <button
                            type="button"
                            onClick={() => restoreErasedOrder(rec.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded-md hover:bg-blue-50 cursor-pointer"
                            title="Restore Order"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => setRequestDeleteRecord(rec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 cursor-pointer"
                            title="Contact manager for deletion approval"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            Contact Manager
                          </button>
                          <button
                            type="button"
                            onClick={() => setErasingWithProofRecord(rec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 cursor-pointer"
                            title="Erase permanently with manager chat screenshot"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Erase
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination
                currentPage={safePage}
                totalItems={filteredRecords.length}
                pageSize={pageSize}
                pageSizeOptions={[10, 25, 50]}
                itemLabel="erased records"
                onPageChange={setCurrentPage}
                onPageSizeChange={(next) => {
                  setPageSize(next);
                  setCurrentPage(1);
                }}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {filteredLogs.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900">
                {erasedDeletionLogs.length === 0
                  ? 'No approved permanent deletions yet'
                  : 'No matching deletion logs'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {erasedDeletionLogs.length === 0
                  ? 'Records permanently erased with a manager chat screenshot will be logged here for audit.'
                  : 'Try clearing your search or date filter.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-6 whitespace-nowrap">Order</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Store</th>
                    <th className="py-2.5 px-4 whitespace-nowrap text-right">Value</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Original Reason / Manager Note</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Chat Screenshot</th>
                    <th className="py-2.5 px-6 whitespace-nowrap text-right">Deleted At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-6 whitespace-nowrap font-mono text-xs font-semibold text-slate-900">
                        {log.orderNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 truncate max-w-[180px]">
                          {log.storeName}
                        </div>
                        <div className="text-xs text-slate-500">
                          {log.storeCode} · {log.totalUnits} units
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap">
                        {formatCurrency(log.totalValue, settings.currencySymbol)}
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-xs text-slate-700 max-w-[260px] break-words">
                          {log.erasedReason}
                        </p>
                        {log.managerNote && (
                          <p className="text-[11px] text-emerald-700 mt-0.5 max-w-[260px] break-words">
                            Manager note: {log.managerNote}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setViewingProofLog(log)}
                          className="inline-flex items-center gap-2 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                        >
                          <img
                            src={log.proofImageDataUrl}
                            alt={`Manager approval proof for ${log.orderNumber}`}
                            className="w-8 h-8 object-cover rounded border border-slate-200 shrink-0"
                          />
                          <span className="text-xs font-medium text-blue-700 inline-flex items-center gap-1">
                            <ImageIcon className="w-3.5 h-3.5" />
                            View Proof
                          </span>
                        </button>
                      </td>
                      <td className="py-3 px-6 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatTimestamp(log.deletedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination
                currentPage={safePage}
                totalItems={filteredLogs.length}
                pageSize={pageSize}
                pageSizeOptions={[10, 25, 50]}
                itemLabel="deletion logs"
                onPageChange={setCurrentPage}
                onPageSizeChange={(next) => {
                  setPageSize(next);
                  setCurrentPage(1);
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Snapshot Detail Modal */}
      {viewingRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Erased order snapshot ${viewingRecord.order.orderNumber}`}
        >
          <div
            className="fixed inset-0 bg-slate-950/50 animate-backdrop-enter"
            onClick={() => setViewingRecord(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 font-mono">
                  {viewingRecord.order.orderNumber}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {viewingRecord.order.storeName} ({viewingRecord.order.storeCode}) · Erased{' '}
                  {formatTimestamp(viewingRecord.erasedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close snapshot modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              <div className="p-3.5 rounded-md bg-red-50 border border-red-200 space-y-1">
                <p className="text-xs font-semibold text-red-800">Reason Erased</p>
                <p className="text-sm text-red-900">{viewingRecord.reason}</p>
                <p className="text-[11px] text-red-700">
                  By {viewingRecord.erasedBy} · Stock{' '}
                  {viewingRecord.stockRestored ? 'restored to inventory' : 'not restored'}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Original Status</div>
                  <div
                    className={`font-semibold mt-0.5 ${getOrderStatusTextColor(
                      viewingRecord.order.status
                    )}`}
                  >
                    {viewingRecord.order.status}
                  </div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Total Units</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {viewingRecord.order.totalUnits}
                  </div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Total Value</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {formatCurrency(viewingRecord.order.totalValue, settings.currencySymbol)}
                  </div>
                </div>
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Placed At</div>
                  <div className="font-mono text-slate-900 mt-0.5">
                    {formatTimestamp(viewingRecord.order.createdAt)}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-500 mb-2">Line Items</h4>
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-500">
                        <th className="py-2 px-3">SKU</th>
                        <th className="py-2 px-3">Item</th>
                        <th className="py-2 px-3 text-right">Qty</th>
                        <th className="py-2 px-3 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {viewingRecord.order.items.map((item) => (
                        <tr key={item.sku}>
                          <td className="py-2 px-3 font-mono text-slate-600">{item.sku}</td>
                          <td className="py-2 px-3 text-slate-900">{item.name}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900">
                            {item.qty}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900">
                            {formatCurrency(item.qty * item.unitPrice, settings.currencySymbol)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-500 mb-2">Original Timeline</h4>
                <ol className="space-y-3">
                  {[...viewingRecord.order.timeline].reverse().map((ev, idx) => (
                    <li key={`${ev.timestamp}-${idx}`} className="flex items-start gap-2.5 text-xs">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 mt-1.5 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className={`font-semibold ${getOrderStatusTextColor(ev.status)}`}>
                            {ev.status}
                          </span>
                          <span className="font-mono text-slate-400 tabular-nums">
                            {formatTimestamp(ev.timestamp)}
                          </span>
                        </div>
                        <p className="text-slate-700 mt-0.5">{ev.note}</p>
                        <p className="text-[11px] text-slate-400">{ev.actor}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-3 bg-slate-50/50 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    restoreErasedOrder(viewingRecord.id);
                    setViewingRecord(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restore Order
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErasingWithProofRecord(viewingRecord);
                    setViewingRecord(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Erase with Manager Proof
                </button>
              </div>
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Contact Manager Modal */}
      {requestDeleteRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Request permanent deletion for ${requestDeleteRecord.order.orderNumber}`}
        >
          <div
            className="fixed inset-0 bg-slate-950/50 animate-backdrop-enter"
            onClick={() => setRequestDeleteRecord(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-md bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0 mt-0.5">
                  <Lock className="w-4 h-4 text-amber-700" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Contact Manager for Approval
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {requestDeleteRecord.order.orderNumber} · {requestDeleteRecord.order.storeName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRequestDeleteRecord(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4">
              <p className="text-xs text-slate-700 leading-relaxed">
                Contact the manager first to approve erasing{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {requestDeleteRecord.order.orderNumber}
                </span>
                . Once confirmed, attach the screenshot photo of the chat confirmation to permanently erase it.
              </p>

              <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-medium text-slate-500">Manager Contact Number</p>
                  {managerPhone ? (
                    <p className="text-sm font-mono font-semibold text-slate-900 mt-0.5">
                      {managerPhone}
                    </p>
                  ) : (
                    <p className="text-xs text-amber-700 mt-0.5">
                      Not configured yet. Add it in Settings → Warehouse Profile.
                    </p>
                  )}
                </div>
                {managerPhone && (
                  <a
                    href={managerTelHref}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Call
                  </a>
                )}
              </div>

              <div>
                <p className="text-xs font-medium text-slate-700 mb-1.5">
                  Prepared Deletion Request Message
                </p>
                <pre className="p-3 rounded-md bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700 whitespace-pre-wrap break-words leading-relaxed max-h-48 overflow-y-auto">
                  {buildDeletionRequestMessage(requestDeleteRecord)}
                </pre>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-3 bg-slate-50/50 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                {hasValidManagerDigits && (
                  <a
                    href={buildWhatsAppUrl(
                      managerPhone,
                      buildDeletionRequestMessage(requestDeleteRecord)
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyMessage(buildDeletionRequestMessage(requestDeleteRecord))
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErasingWithProofRecord(requestDeleteRecord);
                    setRequestDeleteRecord(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Already Confirmed → Erase
                </button>
              </div>
              <button
                type="button"
                onClick={() => setRequestDeleteRecord(null)}
                className="px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Erase with Manager Screenshot Modal */}
      {erasingWithProofRecord && (
        <PermanentEraseModal
          record={erasingWithProofRecord}
          currencySymbol={settings.currencySymbol}
          managerPhone={managerPhone}
          onConfirm={(proof) => {
            const ok = permanentlyDeleteErasedRecord(erasingWithProofRecord.id, proof);
            if (ok) {
              setErasingWithProofRecord(null);
            }
          }}
          onClose={() => setErasingWithProofRecord(null)}
        />
      )}

      {/* Full-Size Proof Screenshot Preview Modal */}
      {viewingProofLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Manager chat proof for ${viewingProofLog.orderNumber}`}
        >
          <div
            className="fixed inset-0 bg-slate-950/60 animate-backdrop-enter"
            onClick={() => setViewingProofLog(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Manager Approval Screenshot —{' '}
                  <span className="font-mono">{viewingProofLog.orderNumber}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {viewingProofLog.storeName} · Deleted {formatTimestamp(viewingProofLog.deletedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingProofLog(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close proof modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-100 p-2 flex items-center justify-center">
                <img
                  src={viewingProofLog.proofImageDataUrl}
                  alt={`Manager chat screenshot for ${viewingProofLog.orderNumber}`}
                  className="max-h-[60vh] w-auto object-contain rounded"
                />
              </div>
              <div className="text-xs text-slate-600 space-y-1">
                <p>
                  <span className="font-medium text-slate-900">File:</span>{' '}
                  {viewingProofLog.proofImageName}
                </p>
                <p>
                  <span className="font-medium text-slate-900">Original Erase Reason:</span>{' '}
                  {viewingProofLog.erasedReason}
                </p>
                {viewingProofLog.managerNote && (
                  <p>
                    <span className="font-medium text-slate-900">Manager Note:</span>{' '}
                    {viewingProofLog.managerNote}
                  </p>
                )}
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end bg-slate-50/50">
              <button
                type="button"
                onClick={() => setViewingProofLog(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
