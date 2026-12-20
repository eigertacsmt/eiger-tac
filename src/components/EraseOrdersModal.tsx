import React, { useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { StockOrder } from '../types';
import { formatCurrency } from '../utils/format';

interface EraseOrdersModalProps {
  mode: 'single' | 'all';
  order?: StockOrder;
  totalOrdersCount?: number;
  hasDeductedStock: boolean;
  currencySymbol: string;
  onConfirm: (reason: string, restoreStock: boolean) => void;
  onClose: () => void;
}

const CONFIRM_KEYWORD = 'DELETE';

const PRESET_REASONS = [
  'Duplicate order',
  'Test / training entry',
  'Wrong store selected',
  'Order cancelled offline',
  'End-of-period archive',
];

export function EraseOrdersModal({
  mode,
  order,
  totalOrdersCount = 0,
  hasDeductedStock,
  currencySymbol,
  onConfirm,
  onClose,
}: EraseOrdersModalProps) {
  const [reason, setReason] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [restoreStock, setRestoreStock] = useState(hasDeductedStock);

  const isConfirmed = confirmText.trim().toUpperCase() === CONFIRM_KEYWORD;
  const hasReason = reason.trim().length > 0;
  const canSubmit = isConfirmed && hasReason;

  const title =
    mode === 'all'
      ? `Erase All Orders & History (${totalOrdersCount})`
      : `Erase ${order?.orderNumber || 'Order'}`;

  const subtitle =
    mode === 'all'
      ? 'Removes every order from Orders & Fulfillment and archives snapshots in History Erased.'
      : order
      ? `${order.storeName} (${order.storeCode}) · ${order.totalUnits} units · ${formatCurrency(
          order.totalValue,
          currencySymbol
        )}`
      : '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onConfirm(reason.trim(), hasDeductedStock ? restoreStock : false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-slate-950/50 animate-backdrop-enter"
        onClick={onClose}
        aria-hidden="true"
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-lg overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-md bg-red-50 border border-red-200 flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-4 h-4 text-red-600" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">{title}</h2>
              {subtitle && (
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{subtitle}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">
            {mode === 'all'
              ? `Are you sure you want to delete all ${totalOrdersCount} order${
                  totalOrdersCount === 1 ? '' : 's'
                }? A snapshot with your reason will be kept in History Erased so you can review or restore orders later.`
              : `Are you sure you want to delete ${
                  order?.orderNumber || 'this order'
                }? Its full snapshot and your reason will be logged in History Erased.`}
          </div>

          <div>
            <p className="text-xs font-medium text-slate-700 mb-2">Quick reasons</p>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className={`px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer ${
                    reason === preset
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="erase-order-reason"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Reason for erasing <span className="text-red-600">*</span>
            </label>
            <textarea
              id="erase-order-reason"
              rows={3}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this order or history is being erased..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-red-600 resize-none"
            />
          </div>

          {hasDeductedStock && (
            <label className="flex items-start gap-2.5 p-3 rounded-md bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={restoreStock}
                onChange={(e) => setRestoreStock(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                <strong className="font-semibold text-slate-900">
                  Restore deducted stock to warehouse inventory
                </strong>
                <br />
                Adds reserved item quantities back to available bin stock for active orders.
              </span>
            </label>
          )}

          <div>
            <label
              htmlFor="erase-confirm-text"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Type <span className="font-mono font-bold text-red-700">{CONFIRM_KEYWORD}</span> to
              confirm <span className="text-red-600">*</span>
            </label>
            <input
              id="erase-confirm-text"
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={`Type ${CONFIRM_KEYWORD} to unlock erase`}
              autoComplete="off"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-red-600"
            />
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-3 bg-slate-50/50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md transition-colors ${
              canSubmit
                ? 'bg-red-600 text-white hover:bg-red-700 cursor-pointer'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {mode === 'all' ? 'Erase All Orders' : 'Erase Order'}
          </button>
        </div>
      </form>
    </div>
  );
}
