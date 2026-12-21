import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ErasedDeletionLog,
  ErasedOrderRecord,
  ExportLogEntry,
  InventoryImportRow,
  InventoryItem,
  OrderLineItem,
  OrderPriority,
  OrderQtyAdjustment,
  OrderStatus,
  RequestType,
  StockOrder,
  StoreBranch,
  StoreImportRow,
  ToastMessage,
  WarehouseSettings,
  WhatsAppNotification,
} from '../types';
import {
  DEFAULT_SETTINGS,
  SEED_EXPORT_LOGS,
  SEED_INVENTORY,
  SEED_ORDERS,
  SEED_STORES,
} from '../data/seed';
import {
  buildInventoryCsv,
  buildStoresCsv,
  formatDateStamp,
  triggerFileDownload,
} from '../utils/spreadsheet';
import {
  formatNewOrderWhatsAppMessage,
  formatOrderStatusWhatsAppMessage,
  formatQtyAdjustmentWhatsAppMessage,
  formatStockAvailabilityMessage,
} from '../utils/whatsapp';
import { getCurrentYearMonth, resolveNextOrderNumber } from '../utils/orderNumber';
import {
  subscribeInventory,
  subscribeOrders,
  subscribeStores,
  saveInventoryItemToCloud,
  deleteInventoryItemFromCloud,
  syncInventoryBatchToCloud,
  saveOrderToCloud,
  deleteOrderFromCloud,
  saveStoreToCloud,
  deleteStoreFromCloud,
  syncStoresBatchToCloud,
} from '../utils/firestoreSync';

const STORAGE_KEY = 'stockledger_state_v1';
const CHANNEL_NAME = 'stockledger_realtime_sync';

interface PersistedState {
  inventory: InventoryItem[];
  stores: StoreBranch[];
  orders: StockOrder[];
  erasedOrders: ErasedOrderRecord[];
  erasedDeletionLogs: ErasedDeletionLog[];
  exportLogs: ExportLogEntry[];
  notifications: WhatsAppNotification[];
  settings: WarehouseSettings;
  activeStoreId: string;
  lastSyncedAt: string;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function buildInitialState(): PersistedState {
  return {
    inventory: SEED_INVENTORY,
    stores: SEED_STORES,
    orders: SEED_ORDERS,
    erasedOrders: [],
    erasedDeletionLogs: [],
    exportLogs: SEED_EXPORT_LOGS,
    notifications: [],
    settings: DEFAULT_SETTINGS,
    activeStoreId: SEED_STORES[0].id,
    lastSyncedAt: new Date().toISOString(),
  };
}

function normalizeRequestType(raw: unknown): RequestType {
  return raw === 'RETUR' ? 'RETUR' : 'EA';
}

function loadPersistedState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return buildInitialState();
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    if (!Array.isArray(parsed.inventory) || !Array.isArray(parsed.stores) || !Array.isArray(parsed.orders)) {
      return buildInitialState();
    }
    const mergedSettings: WarehouseSettings = {
      ...DEFAULT_SETTINGS,
      ...(parsed.settings || {}),
    };
    if (mergedSettings.currencySymbol === '$') {
      mergedSettings.currencySymbol = 'Rp';
    }
    const currentMonth = getCurrentYearMonth();
    if (!mergedSettings.orderNumberLastMonth) {
      mergedSettings.orderNumberLastMonth = currentMonth;
    } else if (
      mergedSettings.orderNumberResetMonthly &&
      mergedSettings.orderNumberLastMonth !== currentMonth
    ) {
      mergedSettings.orderNumberNextSeq = 1;
      mergedSettings.orderNumberLastMonth = currentMonth;
    }
    const normalizeStatus = (status: string): OrderStatus => {
      if (status === 'Picking' || status === 'Packed' || status === 'Dispatched') {
        return 'Manager Approval';
      }
      if (
        status === 'Pending' ||
        status === 'Checking' ||
        status === 'Manager Approval' ||
        status === 'Delivered' ||
        status === 'Declined' ||
        status === 'Cancelled'
      ) {
        return status;
      }
      return 'Pending';
    };

    const normalizeOrder = (ord: StockOrder): StockOrder => ({
      ...ord,
      requestType: normalizeRequestType(ord.requestType),
      status: normalizeStatus(ord.status as string),
      timeline: Array.isArray(ord.timeline)
        ? ord.timeline.map((ev) => ({
            ...ev,
            status: normalizeStatus(ev.status as string),
          }))
        : [],
    });

    return {
      inventory: parsed.inventory,
      stores: parsed.stores,
      orders: parsed.orders.map(normalizeOrder),
      erasedOrders: Array.isArray(parsed.erasedOrders)
        ? parsed.erasedOrders.map((rec) => ({
            ...rec,
            order: normalizeOrder(rec.order),
          }))
        : [],
      erasedDeletionLogs: Array.isArray(parsed.erasedDeletionLogs)
        ? parsed.erasedDeletionLogs
        : [],
      exportLogs: Array.isArray(parsed.exportLogs) ? parsed.exportLogs : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      settings: mergedSettings,
      activeStoreId: parsed.activeStoreId || parsed.stores[0]?.id || '',
      lastSyncedAt: parsed.lastSyncedAt || new Date().toISOString(),
    };
  } catch {
    return buildInitialState();
  }
}

interface PlaceOrderPayload {
  storeId: string;
  requestType?: RequestType;
  priority: OrderPriority;
  notes: string;
  items: OrderLineItem[];
  approvalEvidenceImageUrl?: string;
  approvalEvidenceImageName?: string;
}

interface WarehouseContextValue {
  inventory: InventoryItem[];
  stores: StoreBranch[];
  orders: StockOrder[];
  erasedOrders: ErasedOrderRecord[];
  erasedDeletionLogs: ErasedDeletionLog[];
  exportLogs: ExportLogEntry[];
  notifications: WhatsAppNotification[];
  settings: WarehouseSettings;
  activeStoreId: string;
  lastSyncedAt: string;
  toasts: ToastMessage[];
  setActiveStoreId: (storeId: string) => void;
  dismissToast: (id: string) => void;
  notify: (title: string, description?: string, tone?: ToastMessage['tone']) => void;

  // Orders & Fulfillment
  placeOrder: (payload: PlaceOrderPayload) => StockOrder | null;
  updateOrderStatus: (
    orderId: string,
    nextStatus: OrderStatus,
    note?: string,
    carrier?: string,
    trackingRef?: string
  ) => void;
  reviewOrderEvidence: (
    orderId: string,
    decision: 'Valid' | 'Invalid',
    note?: string
  ) => void;
  replaceOrderEvidence: (
    orderId: string,
    imageUrl: string,
    imageName: string
  ) => boolean;
  updateOrderItemQuantities: (
    orderId: string,
    updatedQuantities: Record<string, number>,
    reason: string
  ) => boolean;
  updateOrderNumber: (orderId: string, newOrderNumber: string) => { ok: boolean; error?: string };
  eraseOrder: (orderId: string, reason: string, restoreStock: boolean) => boolean;
  eraseAllOrders: (reason: string, restoreStock: boolean) => number;
  restoreErasedOrder: (erasedId: string) => boolean;
  permanentlyDeleteErasedRecord: (
    erasedId: string,
    proof: { imageDataUrl: string; imageName: string; managerNote: string }
  ) => boolean;

  // Inventory
  upsertInventoryItem: (item: Omit<InventoryItem, 'id' | 'updatedAt'> & { id?: string }) => void;
  adjustStockQty: (itemId: string, newQty: number) => void;
  deleteInventoryItem: (itemId: string) => void;
  clearAllInventory: () => void;
  applyInventoryImport: (rows: InventoryImportRow[], mode: 'merge' | 'replace') => void;
