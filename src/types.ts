export type NavSection =
  | 'overview'
  | 'orders'
  | 'portal'
  | 'inventory'
  | 'alerts'
  | 'erased'
  | 'settings';

export type OrderStatus =
  | 'Pending'
  | 'Checking'
  | 'Ready Stock'
  | 'Not Ready'
  | 'Manager Approval'
  | 'Delivered'
  | 'Declined'
  | 'Cancelled';

export type OrderPriority = 'Standard' | 'Urgent';

export type RequestType = 'EA' | 'RETUR' | 'PEMINJAMAN';

export type EaMethod = 'EA Delivery' | 'EA Pickup';

export type LoanResolutionType = 'EA' | 'STO';

export type EvidenceStatus = 'Pending Review' | 'Valid' | 'Invalid';

export type StockMovementDirection = 'IN' | 'OUT';

export type StockMovementSource =
  | 'ORDER_DELIVERED'
  | 'ORDER_CANCELLED_RESTORE'
  | 'ORDER_DECLINED_RESTORE'
  | 'ORDER_ERASED_RESTORE'
  | 'MANUAL_ADJUSTMENT'
  | 'MANUAL_ADD_SKU';

export interface StockMovementLog {
  id: string;
  timestamp: string;
  direction: StockMovementDirection;
  source: StockMovementSource;
  sku: string;
  itemName: string;
  unit: string;
  qty: number;
  previousQty: number;
  newQty: number;
  reference?: string;
  storeCode?: string;
  storeName?: string;
  note?: string;
  actor: string;
}

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  stockQty: number;
  reorderLevel: number;
  unitPrice: number;
  binLocation: string;
  genericCode?: string;
  brand?: string;
  zoneCodes?: string;
  totalQty?: number;
  allocatedQty?: number;
  inProcessQty?: number;
  location?: string;
  mcLv2?: string;
  mcLv3?: string;
  mcLv4?: string;
  updatedAt: string;
}

export interface StoreBranch {
  id: string;
  code: string;
  name: string;
  region: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  status: 'Active' | 'Paused';
  createdAt: string;
}

export interface OrderLineItem {
  sku: string;
  name: string;
  unit: string;
  qty: number;
  originalQty?: number;
  unitPrice: number;
}

export interface OrderQtyAdjustment {
  sku: string;
  name: string;
  previousQty: number;
  newQty: number;
}

export interface OrderTimelineEvent {
  status: OrderStatus;
  timestamp: string;
  note: string;
  actor: string;
}

export interface StockOrder {
  id: string;
  orderNumber: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  storeRegion: string;
  requestType?: RequestType;
  eaMethod?: EaMethod;
  loanResolution?: LoanResolutionType;
  loanResolvedAt?: string;
  loanResolvedBy?: string;
  status: OrderStatus;
  priority: OrderPriority;
  items: OrderLineItem[];
  totalUnits: number;
  totalValue: number;
  notes: string;
  stockDeducted: boolean;
  declineReason?: string;
  qtyChangeReason?: string;
  qtyAdjustedAt?: string;
  carrier?: string;
  trackingRef?: string;
  approvalEvidenceImageUrl?: string;
  approvalEvidenceImageName?: string;
  approvalEvidenceUploadedAt?: string;
  evidenceStatus?: EvidenceStatus;
  evidenceReviewNote?: string;
  evidenceReviewedAt?: string;
  createdAt: string;
  updatedAt: string;
  timeline: OrderTimelineEvent[];
}

export interface ErasedOrderRecord {
  id: string;
  erasedAt: string;
  erasedBy: string;
  reason: string;
  stockRestored: boolean;
  order: StockOrder;
}

export interface ErasedDeletionLog {
  id: string;
  deletedAt: string;
  orderNumber: string;
  storeName: string;
  storeCode: string;
  totalValue: number;
  totalUnits: number;
  erasedReason: string;
  managerNote: string;
  proofImageName: string;
  proofImageDataUrl: string;
}

export interface ExportLogEntry {
  id: string;
  timestamp: string;
  trigger:
    | 'Manual CSV Export'
    | 'Manual XLS Export'
    | 'Auto-CSV (Inventory Upload)'
    | 'Auto-CSV (Stock Adjustment)'
    | 'Auto-CSV (Order Placed)'
    | 'Auto-CSV (Order Qty Adjusted)'
    | 'Auto-CSV (Order Declined)'
    | 'Auto-CSV (Order Cancelled)'
    | 'Store Directory XLS Export'
    | 'Store Directory CSV Export';
  filename: string;
  rowCount: number;
  csvContent?: string;
}

export interface WarehouseSettings {
  warehouseName: string;
  warehouseCode: string;
  warehouseWhatsApp: string;
  managerPhone: string;
  notifyWarehouseOnNewOrder: boolean;
  notifyStoresOnStockChange: boolean;
  contactEmail: string;
  defaultLowStockThreshold: number;
  autoExportCsvEnabled: boolean;
  autoDownloadFileOnExport: boolean;
  deductStockOnOrderPlace: boolean;
  currencySymbol: string;
  orderNumberPrefix: string;
  orderNumberNextSeq: number;
  orderNumberPadding: number;
  orderNumberResetMonthly: boolean;
  orderNumberIncludeYearMonth: boolean;
  orderNumberLastMonth: string;
  portalMarqueeEnabled?: boolean;
  portalMarqueeText?: string;
}

export type WhatsAppNotificationKind =
  | 'new_order'
  | 'stock_availability'
  | 'order_status'
  | 'qty_adjusted';

export interface WhatsAppNotification {
  id: string;
  kind: WhatsAppNotificationKind;
  recipientLabel: string;
  recipientPhone: string;
  storeId?: string;
  orderNumber?: string;
  subject: string;
  message: string;
  status: 'Pending' | 'Sent';
  createdAt: string;
  sentAt?: string;
}

export interface InventoryImportRow {
  sku: string;
  name: string;
  category: string;
  unit: string;
  stockQty: number;
  reorderLevel: number;
  unitPrice: number;
  binLocation: string;
  genericCode?: string;
  brand?: string;
  zoneCodes?: string;
  totalQty?: number;
  allocatedQty?: number;
  inProcessQty?: number;
  location?: string;
  mcLv2?: string;
  mcLv3?: string;
  mcLv4?: string;
  binRowCount?: number;
  action: 'create' | 'update' | 'unchanged';
  previousQty?: number;
}

export interface StoreImportRow {
  code: string;
  name: string;
  region: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  status: 'Active' | 'Paused';
  action: 'create' | 'update' | 'unchanged';
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

export const ORDER_FLOW: Exclude<
  OrderStatus,
  'Cancelled' | 'Declined' | 'Ready Stock' | 'Not Ready'
>[] = [
  'Pending',
  'Checking',
  'Manager Approval',
  'Delivered',
];

export const EA_ORDER_FLOW: Exclude<
  OrderStatus,
  'Cancelled' | 'Declined' | 'Manager Approval' | 'Not Ready'
>[] = [
  'Pending',
  'Checking',
  'Ready Stock',
  'Delivered',
];
