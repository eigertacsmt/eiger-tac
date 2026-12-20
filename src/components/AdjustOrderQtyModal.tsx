import React, { useMemo, useState } from 'react';
import { X, Plus, Minus } from 'lucide-react';
import { InventoryItem, StockOrder } from '../types';
import { formatCurrency } from '../utils/format';

interface AdjustOrderQtyModalProps {
  order: StockOrder;
  inventory: InventoryItem[];
  currencySymbol: string;
  onConfirm: (updatedQuantities: Record<string, number>, reason: string) => void;
  onClose: () => void;
}

const PRESET_REASONS = [
  'Limited stock available',
  'Damaged units removed',
  'Partial allocation across stores',
  'Warehouse pack size rounding',
];

export function AdjustOrderQtyModal({
  order,
  inventory,
  currencySymbol,
  onConfirm,
  onClose,
}: AdjustOrderQtyModalProps) {
  const [quantities, setQuantities] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const item of order.items) {
      initial[item.sku] = item.qty;
    }
    return initial;
  });
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const invBySku = useMemo(
    () => new Map(inventory.map((i) => [i.sku.toUpperCase(), i])),
    [inventory]
  );

  const getMaxQty = (sku: string, currentOrderQty: number): number | null => {
    if (!order.stockDeducted) {
      const inv = invBySku.get(sku.toUpperCase());
      return inv ? inv.stockQty : null;
    }
    const inv = invBySku.get(sku.toUpperCase());
    if (!inv) return null;
    return currentOrderQty + inv.stockQty;
  };

  const setItemQty = (sku: string, value: number, maxQty: number | null) => {
    let safe = Number.isFinite(value) ? Math.floor(value) : 0;
    safe = Math.max(0, safe);
    if (maxQty !== null) safe = Math.min(maxQty, safe);
    setQuantities((prev) => ({ ...prev, [sku]: safe }));
    setError('');
  };

  const changedItems = useMemo(
    () => order.items.filter((item) => (quantities[item.sku] ?? item.qty) !== item.qty),
    [order.items, quantities]
  );

  const updatedTotalUnits = order.items.reduce(
    (sum, item) => sum + (quantities[item.sku] ?? item.qty),
    0
  );
  const updatedTotalValue = order.items.reduce(
    (sum, item) => sum + (quantities[item.sku] ?? item.qty) * item.unitPrice,
    0
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (changedItems.length === 0) {
      setError('Change at least one item quantity before saving.');
      return;
    }
    if (!reason.trim()) {
      setError('Please enter a reason so the partner store knows why their quantities changed.');
      return;
    }
    onConfirm(quantities, reason.trim());
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Adjust quantities for ${order.orderNumber}`}
    >
      <div className="fixed inset-0 bg-slate-950/50" onClick={onClose} aria-hidden="true" />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Adjust Order Quantities — {order.orderNumber}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {order.storeName} · Changes sync live to the store and automatically reconcile warehouse stock.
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

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-6">Item</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Requested</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Warehouse Avail.</th>
                  <th className="py-2.5 px-6 text-right whitespace-nowrap">New Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {order.items.map((item) => {
                  const inv = invBySku.get(item.sku.toUpperCase());
                  const maxQty = getMaxQty(item.sku, item.qty);
                  const newQty = quantities[item.sku] ?? item.qty;
                  const delta = newQty - item.qty;
                  const origQty = item.originalQty ?? item.qty;

                  return (
                    <tr key={item.sku}>
                      <td className="py-3 px-6">
                        <p className="font-medium text-slate-900 text-xs">{item.name}</p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {item.sku} · {item.unit}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {origQty}
                        {origQty !== item.qty && (
                          <span className="block text-[11px] text-slate-400">
                            now {item.qty}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {inv ? inv.stockQty : '—'}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex flex-col items-end gap-1">
                          <div className="inline-flex items-center border border-slate-300 rounded-md bg-white overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setItemQty(item.sku, newQty - 1, maxQty)}
                              disabled={newQty <= 0}
                              className="px-2 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                              aria-label={`Decrease quantity for ${item.sku}`}
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={maxQty ?? undefined}
                              value={newQty}
                              onChange={(e) =>
                                setItemQty(item.sku, Number(e.target.value), maxQty)
                              }
                              aria-label={`New quantity for ${item.sku}`}
                              className="w-14 text-center text-xs font-mono font-semibold tabular-nums py-1.5 border-x border-slate-200 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setItemQty(item.sku, newQty + 1, maxQty)}
                              disabled={maxQty !== null && newQty >= maxQty}
                              className="px-2 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                              aria-label={`Increase quantity for ${item.sku}`}
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          {delta !== 0 && (
                            <span
                              className={`text-[11px] font-mono tabular-nums font-medium ${
                                delta < 0 ? 'text-amber-700' : 'text-blue-700'
                              }`}
                            >
                              {item.qty} → {newQty} ({delta > 0 ? `+${delta}` : delta})
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="px-6 py-4 bg-slate-50/50 space-y-3">
            <div>
              <p className="text-xs font-medium text-slate-600 mb-2">Quick reasons</p>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_REASONS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setReason(preset);
                      setError('');
                    }}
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
                htmlFor="qty-change-reason"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Reason for quantity change (sent to {order.storeName})
              </label>
              <textarea
                id="qty-change-reason"
                rows={2}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setError('');
                }}
                placeholder="Explain why the requested quantity was adjusted..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
              />
            </div>

            {error && <p className="text-xs font-medium text-red-700">{error}</p>}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
          <div className="text-xs text-slate-600 tabular-nums">
            Updated total:{' '}
            <span className="font-mono font-semibold text-slate-900">
              {updatedTotalUnits} units
            </span>{' '}
            ·{' '}
            <span className="font-mono font-semibold text-slate-900">
              {formatCurrency(updatedTotalValue, currencySymbol)}
            </span>
          </div>
          <div className="flex items-center gap-3 self-end sm:self-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors cursor-pointer"
            >
              Save &amp; Notify Store
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
