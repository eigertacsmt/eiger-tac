import React, { useState } from 'react';
import { X } from 'lucide-react';
import { StockOrder } from '../types';

interface DeclineOrderModalProps {
  order: StockOrder;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

const PRESET_REASONS = [
  'Insufficient warehouse stock',
  'Item temporarily out of stock',
  'Order exceeds branch allocation limit',
  'Delivery route unavailable',
];

export function DeclineOrderModal({ order, onConfirm, onClose }: DeclineOrderModalProps) {
  const [reason, setReason] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(reason.trim() || 'Declined by warehouse.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Decline order ${order.orderNumber}`}
    >
      <div className="fixed inset-0 bg-slate-950/50" onClick={onClose} aria-hidden="true" />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-md overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Decline {order.orderNumber}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {order.storeName} · {order.totalUnits} units requested
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Declining this request notifies the partner store immediately and restores any reserved warehouse stock back to inventory.
          </p>

          <div>
            <p className="text-xs font-medium text-slate-600 mb-2">Quick reasons</p>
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
              htmlFor="decline-order-reason"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Reason for declining (optional)
            </label>
            <textarea
              id="decline-order-reason"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this order cannot be fulfilled..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-red-600 resize-none"
            />
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-3 bg-slate-50/50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            Keep Order
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 transition-colors cursor-pointer"
          >
            Confirm Decline
          </button>
        </div>
      </form>
    </div>
  );
}
