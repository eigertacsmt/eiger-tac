import {
  InventoryItem,
  OrderQtyAdjustment,
  RequestType,
  StockOrder,
  WarehouseSettings,
} from '../types';
import { formatCurrency } from './format';

export function normalizeWhatsAppNumber(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = normalizeWhatsAppNumber(phone);
  const encoded = encodeURIComponent(message);
  if (!digits) {
    return `https://wa.me/?text=${encoded}`;
  }
  return `https://wa.me/${digits}?text=${encoded}`;
}

function getRequestType(order: StockOrder): RequestType {
  return order.requestType === 'RETUR' ? 'RETUR' : 'EA';
}

function getEvidenceSummary(order: StockOrder): string {
  if (getRequestType(order) !== 'RETUR') {
    return 'Not required (EA direct flow)';
  }
  if (order.approvalEvidenceImageUrl) {
    return order.evidenceStatus || 'Pending Review';
  }
  return 'Required (No photo yet)';
}

export function formatNewOrderWhatsAppMessage(
  order: StockOrder,
  settings: WarehouseSettings
): string {
  const reqType = getRequestType(order);
  const isReturn = reqType === 'RETUR';
  const lines = [
    `*[${reqType}] New ${isReturn ? 'Return' : 'Stock'} Order — ${order.orderNumber}*`,
    `Request Type: ${reqType}${isReturn ? ' (Return)' : ' (EA / Endless Aisle)'}`,
    `Workflow: ${
      isReturn
        ? '4-step (Pending -> Checking -> Manager Approval -> Delivered)'
        : '3-step (Pending -> Checking -> Delivered)'
    }`,
    `Manager Approval: ${isReturn ? 'Required' : 'Not required'}`,
    `Evidence: ${getEvidenceSummary(order)}`,
    `Warehouse: ${settings.warehouseName}`,
    `Store: ${order.storeName} (${order.storeCode})`,
    `Region: ${order.storeRegion}`,
    `Priority: ${order.priority}`,
    '',
    '*Items Requested:*',
    ...order.items.map(
      (item) => `- ${item.sku} | ${item.name}: ${item.qty} × ${item.unit}`
    ),
    '',
    `Total Units: ${order.totalUnits}`,
    `Est. Value: ${formatCurrency(order.totalValue, settings.currencySymbol)}`,
  ];
  if (order.notes) {
    lines.push(`Notes: ${order.notes}`);
  }
  lines.push(
    '',
    isReturn
      ? 'Please verify approval evidence, checking, and manager approval.'
      : 'Please confirm picking, checking, and delivery (no manager approval required).'
  );
  return lines.join('\n');
}

export function formatOrderStatusWhatsAppMessage(
  order: StockOrder,
  settings: WarehouseSettings
): string {
  const reqType = getRequestType(order);
  const isReturn = reqType === 'RETUR';
  const latest = order.timeline[order.timeline.length - 1];
  const lines = [
    `*[${reqType}] Order Update — ${order.orderNumber}*`,
    `Type: ${reqType}`,
    `Hi ${order.storeName},`,
    order.status === 'Declined'
      ? `Your ${reqType} warehouse request from ${settings.warehouseName} has been *Declined*.`
      : `Your ${reqType} warehouse request from ${settings.warehouseName} is now *${order.status}*.`,
  ];
  if (isReturn) {
    lines.push(`Evidence: ${getEvidenceSummary(order)}`);
  }
  if (order.status === 'Declined' && order.declineReason) {
    lines.push(`Reason: ${order.declineReason}`);
  }
  if (order.carrier || order.trackingRef) {
    lines.push(
      `Carrier: ${order.carrier || '—'}${order.trackingRef ? ` (Ref: ${order.trackingRef})` : ''}`
    );
  }
  if (latest?.note && latest.note !== order.declineReason) {
    lines.push(`Note: ${latest.note}`);
  }
  lines.push(
    '',
    '*Order Summary:*',
    ...order.items.map((item) => `- ${item.sku} | ${item.name}: ${item.qty}`),
    '',
    `Total Units: ${order.totalUnits}`
  );
  return lines.join('\n');
}

export function formatQtyAdjustmentWhatsAppMessage(
  order: StockOrder,
  changes: OrderQtyAdjustment[],
  reason: string,
  settings: WarehouseSettings
): string {
  const reqType = getRequestType(order);
  const lines = [
    `*[${reqType}] Order Quantity Adjusted — ${order.orderNumber}*`,
    `Type: ${reqType}`,
    `Hi ${order.storeName},`,
    `${settings.warehouseName} has adjusted the requested quantities for your ${reqType} order:`,
    '',
    '*Quantity Changes:*',
    ...changes.map(
      (c) => `- ${c.sku} | ${c.name}: *${c.previousQty} → ${c.newQty}*`
    ),
    '',
    `Reason: ${reason}`,
    '',
    `Updated Total Units: ${order.totalUnits}`,
    `Updated Est. Value: ${formatCurrency(order.totalValue, settings.currencySymbol)}`,
    '',
    'View the updated order live in your Store Order Portal.',
  ];
  return lines.join('\n');
}

export function formatStockAvailabilityMessage(
  items: InventoryItem[],
  settings: WarehouseSettings,
  storeName?: string,
  heading = 'Warehouse Stock Availability Update'
): string {
  const greeting = storeName ? `Hi ${storeName},` : 'Hello team,';
  const lines = [
    `*${heading}*`,
    greeting,
    `Latest availability from *${settings.warehouseName}*:`,
    '',
  ];

  const previewItems = items.slice(0, 25);
  for (const item of previewItems) {
    const state =
      item.stockQty <= 0
        ? 'Out of Stock'
        : item.stockQty <= item.reorderLevel
          ? 'Low Stock'
          : 'In Stock';
    lines.push(
      `- ${item.sku} | ${item.name}: *${item.stockQty} available* (${state}) · ${formatCurrency(
        item.unitPrice,
        settings.currencySymbol
      )}`
    );
  }

  if (items.length > previewItems.length) {
    lines.push(`...and ${items.length - previewItems.length} more SKUs in the portal.`);
  }

  lines.push('', 'Place your restock order anytime through the Store Order Portal.');
  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
