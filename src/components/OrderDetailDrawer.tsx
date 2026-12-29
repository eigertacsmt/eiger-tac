import { useState } from 'react';
import {
  X,
  Download,
  Printer,
  Check,
  ArrowRight,
  MessageSquare,
  Pencil,
  Trash2,
  Eye,
  ShieldCheck,
  ShieldAlert,
  PackageCheck,
  PackageX,
  RotateCcw,
} from 'lucide-react';
import { EaMethod, ORDER_FLOW, OrderStatus, RequestType, StockOrder } from '../types';
import { useAuth } from '../context/AuthContext';
import { LoanResolutionType, useWarehouse } from '../context/WarehouseContext';
import {
  formatCurrency,
  formatTimestamp,
  getOrderStatusTextColor,
} from '../utils/format';
import { exportOrderPackingSlipCsv } from '../utils/spreadsheet';
import {
  buildWhatsAppUrl,
  formatNewOrderWhatsAppMessage,
  formatOrderStatusWhatsAppMessage,
  formatQtyAdjustmentWhatsAppMessage,
} from '../utils/whatsapp';
import { AdjustOrderQtyModal } from './AdjustOrderQtyModal';
import { EraseOrdersModal } from './EraseOrdersModal';

interface OrderDetailDrawerProps {
  order: StockOrder | null;
  onClose: () => void;
  readOnly?: boolean;
}

type FlowStage = Exclude<OrderStatus, 'Cancelled' | 'Declined'>;

const EA_FLOW: FlowStage[] = ['Pending', 'Checking', 'Ready Stock', 'Delivered'];

function getRequestTypeLabel(type?: RequestType | string): RequestType {
  const normalized = String(type || '').trim().toUpperCase();
  if (normalized === 'RETUR') return 'RETUR';
  if (normalized === 'PEMINJAMAN' || normalized === 'LOAN') return 'PEMINJAMAN';
  return 'EA';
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

function getLoanResolutionLabel(resolution?: LoanResolutionType): string {
  const normalized = String(resolution || '').trim().toUpperCase();
  if (normalized === 'EA') return 'EA';
  if (normalized === 'STO') return 'STO';
  return 'EA / STO';
}

export function OrderDetailDrawer({ order, onClose, readOnly = false }: OrderDetailDrawerProps) {
  const { isAdmin } = useAuth();
  const {
    updateOrderStatus,
    setOrderLoanResolution,
    reviewOrderEvidence,
    updateOrderItemQuantities,
    updateOrderNumber,
    eraseOrder,
    inventory,
    stores,
    settings,
    notify,
  } = useWarehouse();
  const [carrier, setCarrier] = useState(order?.carrier || '');
  const [trackingRef, setTrackingRef] = useState(order?.trackingRef || '');
  const [note, setNote] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [evidencePreviewOpen, setEvidencePreviewOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'decline' | 'cancel' | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [eraseOpen, setEraseOpen] = useState(false);
  const [editingNumber, setEditingNumber] = useState(false);
  const [numberDraft, setNumberDraft] = useState(order?.orderNumber || '');
  const [numberError, setNumberError] = useState('');

  if (!order || !isAdmin) return null;

  const requestType = getRequestTypeLabel(order.requestType);
  const eaMethodLabel = getEaMethodLabel(order);
  const isReturn = requestType === 'RETUR';
  const isLoan = requestType === 'PEMINJAMAN';
  const isEa = !isReturn && !isLoan;
  const loanResolution = order.loanResolution;
  const canDeliverLoan = loanResolution === 'EA' || loanResolution === 'STO';
  const isLoanChecking = isLoan && order.status === 'Checking';

  const activeFlow: FlowStage[] = isReturn ? [...ORDER_FLOW] : EA_FLOW;
  const loanFlowSteps = ['Pending', 'Checking', getLoanResolutionLabel(loanResolution), 'Delivered'];

  const canAdjustQty =
    !readOnly &&
    (order.status === 'Pending' ||
      order.status === 'Checking' ||
      order.status === 'Ready Stock' ||
      order.status === 'Not Ready' ||
      order.status === 'Manager Approval');

  const adjustedItems = order.items
    .filter((i) => i.originalQty !== undefined && i.originalQty !== i.qty)
    .map((i) => ({
      sku: i.sku,
      name: i.name,
      previousQty: i.originalQty ?? i.qty,
      newQty: i.qty,
    }));

  const storeRecord = stores.find((s) => s.id === order.storeId);
  const warehouseWaUrl = buildWhatsAppUrl(
    settings.warehouseWhatsApp,
    formatNewOrderWhatsAppMessage(order, settings)
  );
  const storeWaUrl = buildWhatsAppUrl(
    storeRecord?.phone || '',
    formatOrderStatusWhatsAppMessage(order, settings)
  );

  const rawStepIdx = activeFlow.indexOf(order.status as FlowStage);
  const currentStepIdx =
    rawStepIdx >= 0
      ? rawStepIdx
      : isEa && order.status === 'Not Ready'
        ? activeFlow.indexOf('Ready Stock')
        : !isReturn && order.status === 'Manager Approval'
          ? activeFlow.indexOf('Checking')
          : -1;

  const nextStatus: OrderStatus | null = isEa
    ? order.status === 'Pending'
      ? 'Checking'
      : order.status === 'Ready Stock'
        ? 'Delivered'
        : null
    : currentStepIdx >= 0 && currentStepIdx < activeFlow.length - 1
      ? activeFlow[currentStepIdx + 1]
      : null;

  const showCarrierInputs = nextStatus === 'Delivered' || (isEa && order.status === 'Ready Stock');

  const loanStepIdx =
    order.status === 'Delivered'
      ? 3
      : order.status === 'Checking'
        ? canDeliverLoan
          ? 2
          : 1
        : 0;

  const handleAdvance = () => {
    if (!nextStatus) return;
    if (isLoanChecking && !canDeliverLoan) return;
    updateOrderStatus(
      order.id,
      nextStatus,
      note,
      nextStatus === 'Delivered' ? carrier || order.carrier || 'Warehouse Fleet' : order.carrier,
      nextStatus === 'Delivered' ? trackingRef || order.trackingRef : order.trackingRef
    );
    setNote('');
    setConfirmAction(null);
  };

  const handleStockDecision = (decision: 'Ready Stock' | 'Not Ready' | 'Checking') => {
    const defaultNote =
      decision === 'Ready Stock'
        ? 'Stok terkonfirmasi Ready Stock dan siap dikirim.'
        : decision === 'Not Ready'
          ? 'Stok belum tersedia (Not Ready) saat pengecekan.'
          : 'Dikembalikan ke Checking untuk pengecekan ulang stok.';
    updateOrderStatus(order.id, decision, note.trim() || defaultNote);
    setNote('');
    setConfirmAction(null);
  };

  const handleDecline = () => {
    updateOrderStatus(order.id, 'Declined', note || 'Declined by warehouse.');
    setConfirmAction(null);
    setNote('');
  };

  const handleCancel = () => {
    const suffix = loanResolution ? ` [${loanResolution}]` : '';
    updateOrderStatus(
      order.id,
      'Cancelled',
      note ||
        (isLoan
          ? `Peminjaman dibatalkan oleh warehouse${suffix}.`
          : 'Order dibatalkan oleh warehouse.')
    );
    setConfirmAction(null);
    setNote('');
  };

  const handlePackingSlip = () => {
    exportOrderPackingSlipCsv(order);
    notify('Packing slip downloaded', `packing-slip-${order.orderNumber}.csv`, 'success');
  };

  const handleSaveOrderNumber = () => {
    const result = updateOrderNumber(order.id, numberDraft);
    if (!result.ok) {
      setNumberError(result.error || 'Invalid order number.');
      return;
    }
    setEditingNumber(false);
    setNumberError('');
  };

  const formatTimelineNote = (evNote: string) => {
    if (isReturn) return evNote;
    return evNote.replace(/ and approval evidence photo/gi, '');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`Order ${order.orderNumber}`}
    >
      <div
        className="fixed inset-0 bg-slate-950/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col shadow-xl">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            {editingNumber && !readOnly ? (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={numberDraft}
                    onChange={(e) => {
                      setNumberDraft(e.target.value);
                      if (numberError) setNumberError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveOrderNumber();
                      } else if (e.key === 'Escape') {
                        setEditingNumber(false);
                        setNumberDraft(order.orderNumber);
                        setNumberError('');
                      }
                    }}
                    autoFocus
                    aria-label="Edit order number"
                    className="px-2.5 py-1 text-sm font-mono font-semibold text-slate-900 bg-white border border-blue-500 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 w-48"
                  />
                  <button
                    type="button"
                    onClick={handleSaveOrderNumber}
                    className="px-2.5 py-1 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingNumber(false);
                      setNumberDraft(order.orderNumber);
                      setNumberError('');
                    }}
                    className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
                {numberError && (
                  <p className="text-xs text-red-600">{numberError}</p>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-semibold font-mono text-slate-900">
                  {order.orderNumber}
                </h2>
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${getRequestTypeBadgeClass(
                    order.requestType
                  )}`}
                >
                  {requestType}
                </span>
                {eaMethodLabel && (
                  <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded border bg-sky-50 text-sky-700 border-sky-200">
                    {eaMethodLabel}
                  </span>
                )}
                {isLoan && (
                  <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded border bg-slate-900 text-white border-slate-900">
                    {getLoanResolutionLabel(loanResolution)}
                  </span>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setNumberDraft(order.orderNumber);
                      setNumberError('');
                      setEditingNumber(true);
                    }}
                    title="Edit order number"
                    aria-label="Edit order number"
                    className="p-1 text-slate-400 hover:text-blue-700 transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
                <span className={`text-xs font-semibold ${getOrderStatusTextColor(order.status)}`}>
                  {order.status}
                </span>
                {order.priority === 'Urgent' && (
                  <span className="text-xs font-medium text-red-700">· Urgent</span>
                )}
              </div>
            )}
            <p className="text-xs text-slate-500 mt-1">
              {order.storeName} · {order.storeCode} · {order.storeRegion}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
            aria-label="Close order details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {/* Progress Tracker */}
          <section className="px-6 py-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-xs font-semibold text-slate-500">Fulfillment Progress</h3>
              <span className="text-[11px] text-slate-400">
                {isReturn
                  ? '4-step RETUR flow'
                  : isLoan
                    ? '4-step Peminjaman flow'
                    : eaMethodLabel
                      ? `4-step EA flow · ${eaMethodLabel}`
                      : '4-step EA flow'}
              </span>
            </div>
            {order.status === 'Declined' ? (
              <div className="space-y-1">
                <p className="text-sm font-medium text-red-700">
                  This order was declined by the warehouse. Any reserved warehouse inventory has been restored.
                </p>
                {order.declineReason && (
                  <p className="text-xs text-slate-600">
                    Reason: <span className="font-medium text-slate-900">{order.declineReason}</span>
                  </p>
                )}
              </div>
            ) : order.status === 'Cancelled' ? (
              <p className="text-sm font-medium text-red-700">
                This order was cancelled. Any reserved warehouse inventory has been restored.
              </p>
            ) : isLoan ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {loanFlowSteps.map((step, idx) => {
                  const completed = idx < loanStepIdx;
                  const active = idx === loanStepIdx;
                  return (
                    <div key={`${step}-${idx}`} className="flex flex-col items-start">
                      <div className="w-full flex items-center gap-1.5 mb-2">
                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-medium shrink-0 ${
                            completed
                              ? 'bg-emerald-600 text-white'
                              : active
                                ? 'bg-blue-700 text-white'
                                : 'bg-slate-100 text-slate-500 border border-slate-300'
                          }`}
                        >
                          {completed ? <Check className="w-3 h-3" /> : idx + 1}
                        </div>
                        {idx < loanFlowSteps.length - 1 && (
                          <div
                            className={`h-px flex-1 ${
                              completed ? 'bg-emerald-600' : 'bg-slate-200'
                            }`}
                          />
                        )}
                      </div>
                      <span
                        className={`text-xs leading-tight ${
                          active
                            ? 'font-semibold text-slate-900'
                            : completed
                              ? 'font-medium text-emerald-700'
                              : 'text-slate-400'
                        }`}
                      >
                        {step}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div
                className={`grid grid-cols-2 ${
                  isReturn || isEa ? 'sm:grid-cols-4' : 'sm:grid-cols-3'
                } gap-2`}
              >
                {activeFlow.map((step, idx) => {
                  const isNotReadyStage = isEa && step === 'Ready Stock' && order.status === 'Not Ready';
                  const displayLabel = isNotReadyStage ? 'Not Ready' : step;
                  const completed = idx < currentStepIdx;
                  const active = idx === currentStepIdx;
                  return (
                    <div key={step} className="flex flex-col items-start">
                      <div className="w-full flex items-center gap-1.5 mb-2">
                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-medium shrink-0 ${
                            completed
                              ? 'bg-emerald-600 text-white'
                              : isNotReadyStage
                                ? 'bg-amber-600 text-white'
                                : active
                                  ? 'bg-blue-700 text-white'
                                  : 'bg-slate-100 text-slate-500 border border-slate-300'
                          }`}
                        >
                          {completed ? <Check className="w-3 h-3" /> : idx + 1}
                        </div>
                        {idx < activeFlow.length - 1 && (
                          <div
                            className={`h-px flex-1 ${
                              completed ? 'bg-emerald-600' : 'bg-slate-200'
                            }`}
                          />
                        )}
                      </div>
                      <span
                        className={`text-xs leading-tight ${
                          isNotReadyStage
                            ? 'font-semibold text-amber-800'
                            : active
                              ? 'font-semibold text-slate-900'
                              : completed
                                ? 'font-medium text-emerald-700'
                                : 'text-slate-400'
                        }`}
                      >
                        {displayLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {(order.carrier || order.trackingRef) && (
              <p className="mt-4 text-xs text-slate-600 font-mono">
                Carrier: {order.carrier || '—'} · Ref: {order.trackingRef || '—'}
              </p>
            )}
          </section>

          {/* Approval Evidence Verification */}
          <section className="px-6 py-5 border-b border-slate-200">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-semibold text-slate-700">
                Requester Approval Evidence
              </h3>
              {isReturn && order.approvalEvidenceImageUrl ? (
                <span
                  className={`text-xs font-semibold ${
                    order.evidenceStatus === 'Valid'
                      ? 'text-emerald-700'
                      : order.evidenceStatus === 'Invalid'
                        ? 'text-red-700'
                        : 'text-amber-700'
                  }`}
                >
                  {order.evidenceStatus || 'Pending Review'}
                </span>
              ) : !isReturn ? (
                <span className="text-xs font-medium text-slate-400">Not required</span>
              ) : null}
            </div>

            {!isReturn ? (
              <p className="text-xs text-slate-500">
                {isLoan
                  ? 'Not required for Peminjaman orders. Select EA or STO during Checking before marking Delivered.'
                  : 'Not required for EA orders. EA flow: Pending → Checking → Ready Stock / Not Ready → Delivered.'}
              </p>
            ) : !order.approvalEvidenceImageUrl ? (
              <p className="text-xs text-slate-500">
                No approval evidence photo was attached by the requester for this order.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-start gap-3 p-3 rounded-md bg-slate-50 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setEvidencePreviewOpen(true)}
                    className="shrink-0 rounded border border-slate-300 overflow-hidden bg-white hover:opacity-90 cursor-pointer"
                    title="Click to enlarge evidence photo"
                  >
                    <img
                      src={order.approvalEvidenceImageUrl}
                      alt={`Approval evidence for ${order.orderNumber}`}
                      className="w-20 h-20 object-cover"
                    />
                  </button>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-medium text-slate-900 truncate">
                      {order.approvalEvidenceImageName || 'approval-evidence.jpg'}
                    </p>
                    {order.approvalEvidenceUploadedAt && (
                      <p className="text-[11px] font-mono text-slate-500">
                        Uploaded {formatTimestamp(order.approvalEvidenceUploadedAt)}
                      </p>
                    )}
                    {order.evidenceReviewNote && (
                      <p className="text-xs text-slate-700">
                        <span className="font-medium text-slate-900">Review note:</span>{' '}
                        {order.evidenceReviewNote}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => setEvidencePreviewOpen(true)}
                      className="inline-flex items-center gap-1 pt-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Inspect Full Photo
                    </button>
                  </div>
                </div>

                {!readOnly && (
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      value={evidenceNote}
                      onChange={(e) => setEvidenceNote(e.target.value)}
                      placeholder="Review note (required when marking Invalid)..."
                      aria-label="Evidence verification note"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          reviewOrderEvidence(order.id, 'Valid', evidenceNote);
                          setEvidenceNote('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Mark Valid
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          reviewOrderEvidence(order.id, 'Invalid', evidenceNote);
                          if (evidenceNote.trim()) setEvidenceNote('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 cursor-pointer"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Mark Invalid
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Warehouse Actions */}
          {!readOnly &&
            order.status !== 'Delivered' &&
            order.status !== 'Cancelled' &&
            order.status !== 'Declined' && (
              <section className="px-6 py-5 bg-slate-50/60">
                <h3 className="text-xs font-semibold text-slate-700 mb-3">
                  Update Fulfillment Status
                </h3>

                {isLoanChecking && (
                  <div className="mb-3 p-3 rounded-md bg-indigo-50/70 border border-indigo-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-indigo-950">
                        Resolusi Peminjaman (Wajib sebelum Delivered)
                      </span>
                      <span className="text-[11px] font-mono text-indigo-700">
                        {loanResolution ? `Dipilih: ${loanResolution}` : 'Belum dipilih'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setOrderLoanResolution(order.id, 'EA')}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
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
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                          loanResolution === 'STO'
                            ? 'bg-amber-700 text-white border-amber-700'
                            : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-50'
                        }`}
                      >
                        STO
                      </button>
                    </div>
                  </div>
                )}

                {showCarrierInputs && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                    <div>
                      <label className="block text-xs text-slate-600 mb-1" htmlFor="dispatch-carrier">
                        Carrier / Vehicle
                      </label>
                      <input
                        id="dispatch-carrier"
                        type="text"
                        value={carrier}
                        onChange={(e) => setCarrier(e.target.value)}
                        placeholder="e.g. MetroFreight Van #2"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-600 mb-1" htmlFor="dispatch-ref">
                        Tracking / Manifest Ref
                      </label>
                      <input
                        id="dispatch-ref"
                        type="text"
                        value={trackingRef}
                        onChange={(e) => setTrackingRef(e.target.value)}
                        placeholder="e.g. MF-90214"
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                )}
                <div>
                  <label className="block text-xs text-slate-600 mb-1" htmlFor="status-note">
                    Status Note (optional)
                  </label>
                  <input
                    id="status-note"
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Visible to store immediately..."
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  {confirmAction === null ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {isEa && order.status === 'Checking' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleStockDecision('Ready Stock')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors cursor-pointer"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              Ready Stock
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStockDecision('Not Ready')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-900 bg-amber-100 border border-amber-300 rounded-md hover:bg-amber-200 transition-colors cursor-pointer"
                            >
                              <PackageX className="w-3.5 h-3.5" />
                              Not Ready
                            </button>
                          </>
                        )}

                        {isEa && order.status === 'Not Ready' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleStockDecision('Ready Stock')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors cursor-pointer"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              Mark Ready Stock
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStockDecision('Checking')}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Recheck Checking
                            </button>
                          </>
                        )}

                        {nextStatus && (
                          <button
                            type="button"
                            disabled={isLoanChecking && !canDeliverLoan}
                            onClick={handleAdvance}
                            title={
                              isLoanChecking && !canDeliverLoan
                                ? 'Pilih EA atau STO terlebih dahulu'
                                : undefined
                            }
                            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            Advance to {nextStatus}
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {(order.status === 'Pending' ||
                          order.status === 'Checking' ||
                          order.status === 'Ready Stock' ||
                          order.status === 'Not Ready' ||
                          order.status === 'Manager Approval') && (
                          <button
                            type="button"
                            onClick={() => setConfirmAction('decline')}
                            className="px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            Decline Order
                          </button>
                        )}
                      </div>

                      {(order.status === 'Checking' ||
                        order.status === 'Ready Stock' ||
                        order.status === 'Not Ready' ||
                        order.status === 'Manager Approval') && (
                        <button
                          type="button"
                          onClick={() => setConfirmAction('cancel')}
                          className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                        >
                          Cancel order
                        </button>
                      )}
                    </>
                  ) : confirmAction === 'decline' ? (
                    <div className="flex flex-wrap items-center gap-2.5 w-full">
                      <span className="text-xs text-red-700">
                        Decline this request and restore reserved stock?
                      </span>
                      <button
                        type="button"
                        onClick={handleDecline}
                        className="px-3.5 py-1.5 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 cursor-pointer"
                      >
                        Confirm Decline
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Keep
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2.5 w-full">
                      <span className="text-xs text-red-700">Confirm cancel?</span>
                      <button
                        type="button"
                        onClick={handleCancel}
                        className="px-3.5 py-1.5 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 cursor-pointer"
                      >
                        Yes, cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Keep
                      </button>
                    </div>
                  )}
                </div>
              </section>
            )}

          {/* Requested Line Items */}
          <section className="px-6 py-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-500">Order Items</h3>
                <span className="text-xs text-slate-500 tabular-nums">
                  {order.totalUnits} units · {formatCurrency(order.totalValue, settings.currencySymbol)}
                </span>
              </div>
              {canAdjustQty && (
                <button
                  type="button"
                  onClick={() => setAdjustOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Adjust Qty
                </button>
              )}
            </div>

            {order.qtyChangeReason && (
              <div className="mb-3 px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900">
                <span className="font-semibold">Quantity adjusted by warehouse:</span>{' '}
                {order.qtyChangeReason}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                    <th className="py-2 pr-3">Item</th>
                    <th className="py-2 px-2 text-right">Qty</th>
                    <th className="py-2 pl-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {order.items.map((item) => {
                    const wasAdjusted =
                      item.originalQty !== undefined && item.originalQty !== item.qty;
                    return (
                      <tr key={item.sku}>
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-slate-900 text-xs">{item.name}</p>
                          <p className="text-xs text-slate-500 font-mono">
                            {item.sku} · {item.unit}
                          </p>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          {wasAdjusted && (
                            <span className="text-slate-400 line-through mr-1.5">
                              {item.originalQty}
                            </span>
                          )}
                          <span className="text-slate-900 font-medium">{item.qty}</span>
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono text-xs tabular-nums text-slate-900">
                          {formatCurrency(item.qty * item.unitPrice, settings.currencySymbol)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {order.notes && (
              <div className="mt-4 pt-3 border-t border-slate-100">
                <p className="text-xs font-medium text-slate-500">Delivery Notes</p>
                <p className="text-sm text-slate-700 mt-0.5">{order.notes}</p>
              </div>
            )}
          </section>

          {/* WhatsApp Direct Notifications */}
          <section className="px-6 py-4 bg-slate-50/50">
            <h3 className="text-xs font-semibold text-slate-500 mb-3">WhatsApp Notifications</h3>
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={warehouseWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Notify Warehouse
              </a>
              {isAdmin && (
                <a
                  href={storeWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-white border border-emerald-200 rounded-md hover:bg-emerald-50 transition-colors whitespace-nowrap"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Notify Store Status
                </a>
              )}
              {isAdmin && adjustedItems.length > 0 && order.qtyChangeReason && (
                <a
                  href={buildWhatsAppUrl(
                    storeRecord?.phone || '',
                    formatQtyAdjustmentWhatsAppMessage(
                      order,
                      adjustedItems,
                      order.qtyChangeReason,
                      settings
                    )
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-50 transition-colors whitespace-nowrap"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Notify Qty Change
                </a>
              )}
            </div>
          </section>

          {/* Activity Timeline */}
          <section className="px-6 py-5">
            <h3 className="text-xs font-semibold text-slate-500 mb-4">Real-Time Status Log</h3>
            <ol className="space-y-4">
              {[...order.timeline].reverse().map((ev, index) => (
                <li key={`${ev.timestamp}-${index}`} className="flex items-start gap-3">
                  <div className="w-1.5 h-1.5 rounded-full bg-slate-400 mt-1.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className={`text-xs font-semibold ${getOrderStatusTextColor(ev.status)}`}>
                        {ev.status}
                      </span>
                      <span className="text-xs font-mono text-slate-400 tabular-nums">
                        {formatTimestamp(ev.timestamp)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 mt-0.5">{formatTimelineNote(ev.note)}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">{ev.actor}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between gap-3 bg-white flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handlePackingSlip}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Packing Slip CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            {!readOnly && (
              <button
                type="button"
                onClick={() => setEraseOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Erase Order
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      {adjustOpen && (
        <AdjustOrderQtyModal
          order={order}
          inventory={inventory}
          currencySymbol={settings.currencySymbol}
          onConfirm={(updatedQuantities, reason) => {
            const ok = updateOrderItemQuantities(order.id, updatedQuantities, reason);
            if (ok) setAdjustOpen(false);
          }}
          onClose={() => setAdjustOpen(false)}
        />
      )}

      {eraseOpen && (
        <EraseOrdersModal
          mode="single"
          order={order}
          hasDeductedStock={
            order.stockDeducted &&
            order.status !== 'Declined' &&
            order.status !== 'Cancelled'
          }
          currencySymbol={settings.currencySymbol}
          onConfirm={(reason, restoreStock) => {
            const ok = eraseOrder(order.id, reason, restoreStock);
            if (ok) {
              setEraseOpen(false);
              onClose();
            }
          }}
          onClose={() => setEraseOpen(false)}
        />
      )}

      {evidencePreviewOpen && isReturn && order.approvalEvidenceImageUrl && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Approval evidence photo for ${order.orderNumber}`}
        >
          <div
            className="fixed inset-0 bg-slate-950/70 animate-backdrop-enter"
            onClick={() => setEvidencePreviewOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Approval Evidence — <span className="font-mono">{order.orderNumber}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {order.storeName} · Status: {order.evidenceStatus || 'Pending Review'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEvidencePreviewOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close photo preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-5 bg-slate-100 flex items-center justify-center">
              <img
                src={order.approvalEvidenceImageUrl}
                alt={`Approval evidence for ${order.orderNumber}`}
                className="max-h-[65vh] w-auto object-contain rounded border border-slate-200 bg-white"
              />
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end bg-white">
              <button
                type="button"
                onClick={() => setEvidencePreviewOpen(false)}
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
