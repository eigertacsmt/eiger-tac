import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  EaMethod,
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
  StockMovementLog,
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
  subscribeSettings,
  subscribeStockMovements,
  saveInventoryItemToCloud,
  deleteInventoryItemFromCloud,
  syncInventoryBatchToCloud,
  clearInventoryFromCloud,
  saveOrderToCloud,
  deleteOrderFromCloud,
  saveStoreToCloud,
  deleteStoreFromCloud,
  syncStoresBatchToCloud,
  saveSettingsToCloud,
  syncStockMovementsBatchToCloud,
  clearStockMovementsFromCloud,
} from '../utils/firestoreSync';
import { showNewOrderNotification } from '../utils/desktopNotifications';

export type LoanResolutionType = 'EA' | 'STO';

export type StockOrderWithLoan = StockOrder & {
  loanResolution?: LoanResolutionType;
  loanResolvedAt?: string;
  loanResolvedBy?: string;
};

const STORAGE_KEY = 'stockledger_state_v1';
const MOVEMENTS_STORAGE_KEY = 'stockledger_movements_v1';
const CHANNEL_NAME = 'stockledger_realtime_sync';
const NOTIFIED_ORDERS_KEY = 'eigertac_notified_order_ids_v1';
const MAX_NOTIFIED_IDS = 300;
const MAX_MOVEMENT_LOGS = 1000;

interface PersistedState {
  inventory: InventoryItem[];
  stores: StoreBranch[];
  orders: StockOrderWithLoan[];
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

function loadStockMovements(): StockMovementLog[] {
  try {
    const raw = localStorage.getItem(MOVEMENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StockMovementLog[]) : [];
  } catch {
    return [];
  }
}

function loadNotifiedOrderIds(): Set<string> {
  try {
    const raw = sessionStorage.getItem(NOTIFIED_ORDERS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function persistNotifiedOrderIds(set: Set<string>): void {
  try {
    const trimmed = Array.from(set).slice(-MAX_NOTIFIED_IDS);
    sessionStorage.setItem(NOTIFIED_ORDERS_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage errors
  }
}

function ordersFingerprint(orders: StockOrderWithLoan[]): string {
  return orders
    .map(
      (o) =>
        `${o.id}:${o.status}:${o.eaMethod || ''}:${o.loanResolution || ''}:${o.updatedAt || ''}:${o.totalUnits}`
    )
    .join('|');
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
    activeStoreId: '',
    lastSyncedAt: new Date().toISOString(),
  };
}

function normalizeRequestType(raw: unknown): RequestType {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'RETUR') return 'RETUR';
  if (upper === 'PEMINJAMAN' || upper === 'LOAN') return 'PEMINJAMAN' as RequestType;
  return 'EA';
}

function normalizeEaMethod(raw: unknown): EaMethod | undefined {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'ea pickup' || val === 'pickup') return 'EA Pickup';
  if (val === 'ea delivery' || val === 'delivery') return 'EA Delivery';
  return undefined;
}

function normalizeOrderStatus(status: string): OrderStatus {
  if (status === 'Picking' || status === 'Packed' || status === 'Dispatched') {
    return 'Manager Approval';
  }
  if (
    status === 'Pending' ||
    status === 'Checking' ||
    status === 'Ready Stock' ||
    status === 'Not Ready' ||
    status === 'Manager Approval' ||
    status === 'Delivered' ||
    status === 'Declined' ||
    status === 'Cancelled'
  ) {
    return status;
  }
  return 'Pending';
}

function normalizeLoanResolution(raw: unknown): LoanResolutionType | undefined {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'EA' || upper === 'STO') return upper;
  return undefined;
}

function normalizeOrderRecord(ord: StockOrderWithLoan): StockOrderWithLoan {
  const requestType = normalizeRequestType(ord.requestType);
  const loanResolution = normalizeLoanResolution(ord.loanResolution);
  const eaMethod = requestType === 'EA' ? normalizeEaMethod(ord.eaMethod) : undefined;
  return {
    ...ord,
    requestType,
    status: normalizeOrderStatus(ord.status as string),
    ...(eaMethod ? { eaMethod } : {}),
    ...(loanResolution ? { loanResolution } : {}),
    timeline: Array.isArray(ord.timeline)
      ? ord.timeline.map((ev) => ({
          ...ev,
          status: normalizeOrderStatus(ev.status as string),
        }))
      : [],
  };
}

function loadPersistedState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return buildInitialState();
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    if (
      !Array.isArray(parsed.inventory) ||
      !Array.isArray(parsed.stores) ||
      !Array.isArray(parsed.orders)
    ) {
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

    return {
      inventory: parsed.inventory,
      stores: parsed.stores,
      orders: parsed.orders.map(normalizeOrderRecord),
      erasedOrders: Array.isArray(parsed.erasedOrders)
        ? parsed.erasedOrders.map((rec) => ({
            ...rec,
            order: normalizeOrderRecord(rec.order),
          }))
        : [],
      erasedDeletionLogs: Array.isArray(parsed.erasedDeletionLogs)
        ? parsed.erasedDeletionLogs
        : [],
      exportLogs: Array.isArray(parsed.exportLogs) ? parsed.exportLogs : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      settings: mergedSettings,
      activeStoreId: '',
      lastSyncedAt: parsed.lastSyncedAt || new Date().toISOString(),
    };
  } catch {
    return buildInitialState();
  }
}

interface PlaceOrderPayload {
  storeId: string;
  requestType?: RequestType;
  eaMethod?: EaMethod;
  priority: OrderPriority;
  notes: string;
  items: OrderLineItem[];
  approvalEvidenceImageUrl?: string;
  approvalEvidenceImageName?: string;
}

interface WarehouseContextValue {
  inventory: InventoryItem[];
  stores: StoreBranch[];
  orders: StockOrderWithLoan[];
  stockMovements: StockMovementLog[];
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
  placeOrder: (payload: PlaceOrderPayload) => StockOrderWithLoan | null;
  setOrderLoanResolution: (
    orderId: string,
    resolution: LoanResolutionType,
    actor?: string
  ) => boolean;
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
  clearStockMovements: () => void;
  applyInventoryImport: (rows: InventoryImportRow[], mode: 'merge' | 'replace') => void;
  recordExportLog: (
    trigger: ExportLogEntry['trigger'],
    filename: string,
    rowCount: number,
    csvContent?: string
  ) => void;
  downloadExportLogCsv: (entry: ExportLogEntry) => void;

  // Stores
  upsertStore: (
    store: Omit<StoreBranch, 'id' | 'createdAt'> & { id?: string }
  ) => StoreBranch | null;
  deleteStore: (storeId: string) => void;
  clearAllStores: () => void;
  applyStoreImport: (rows: StoreImportRow[], mode: 'merge' | 'replace') => void;

  // WhatsApp Notifications
  queueStockBroadcast: (storeIds: string[], skus: string[], heading?: string) => number;
  updateNotificationMessage: (id: string, message: string) => void;
  markNotificationSent: (id: string) => void;
  deleteNotification: (id: string) => void;
  clearAllNotifications: () => void;

  // Settings
  updateSettings: (patch: Partial<WarehouseSettings>) => void;
  resetDemoData: () => void;
}

const WarehouseContext = createContext<WarehouseContextValue | null>(null);

export function WarehouseProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(loadPersistedState);
  const [stockMovements, setStockMovements] = useState<StockMovementLog[]>(loadStockMovements);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const tabIdRef = useRef<string>(makeId('tab'));
  const pendingRemoteSyncRef = useRef(0);
  const hasSeededCloudRef = useRef(false);
  const initializedOrdersRef = useRef(false);
  const notifiedOrderIdsRef = useRef<Set<string>>(loadNotifiedOrderIds());

  const appendMovementLogs = useCallback(
    (entries: Omit<StockMovementLog, 'id' | 'timestamp'>[], timestamp?: string) => {
      if (entries.length === 0) return;
      const ts = timestamp || new Date().toISOString();
      const created: StockMovementLog[] = entries.map((entry, idx) => ({
        ...entry,
        id: makeId(`mov-${idx}`),
        timestamp: ts,
      }));
      setStockMovements((prev) => [...created, ...prev].slice(0, MAX_MOVEMENT_LOGS));
      syncStockMovementsBatchToCloud(created).catch((err) =>
        console.error('[RTDB] syncStockMovementsBatchToCloud:', err)
      );
    },
    []
  );

  const notify = useCallback(
    (title: string, description?: string, tone: ToastMessage['tone'] = 'info') => {
      const id = makeId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist stock movements separately so large inventory imports do not bloat main state
  useEffect(() => {
    try {
      localStorage.setItem(
        MOVEMENTS_STORAGE_KEY,
        JSON.stringify(stockMovements.slice(0, MAX_MOVEMENT_LOGS))
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [stockMovements]);

  // Deduplicated new-order desktop alert across tabs & reloads
  useEffect(() => {
    if (!initializedOrdersRef.current) {
      initializedOrdersRef.current = true;
      let changed = false;
      for (const o of state.orders) {
        if (!notifiedOrderIdsRef.current.has(o.id)) {
          notifiedOrderIdsRef.current.add(o.id);
          changed = true;
        }
      }
      if (changed) persistNotifiedOrderIds(notifiedOrderIdsRef.current);
      return;
    }

    let changed = false;
    for (const order of state.orders) {
      if (!notifiedOrderIdsRef.current.has(order.id)) {
        notifiedOrderIdsRef.current.add(order.id);
        changed = true;
        const storeName =
          state.stores.find((s) => s.id === order.storeId)?.name ||
          order.storeName ||
          order.storeId;

        showNewOrderNotification({
          orderNumber: order.orderNumber,
          storeName,
          requestType: order.requestType,
          totalUnits: order.totalUnits,
        });
      }
    }
    if (changed) persistNotifiedOrderIds(notifiedOrderIdsRef.current);
  }, [state.orders, state.stores]);

  // Real-time RTDB listeners for inventory, orders, stores, settings & stock movements across devices
  useEffect(() => {
    const unsubInv = subscribeInventory(
      (remoteInventory) => {
        if (remoteInventory.length > 0) {
          hasSeededCloudRef.current = true;
          pendingRemoteSyncRef.current += 1;
          setState((prev) => ({
            ...prev,
            inventory: remoteInventory,
            lastSyncedAt: new Date().toISOString(),
          }));
        }
      },
      (err) => {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code === 'permission-denied') {
          notify('RTDB read blocked', 'Periksa aturan baca inventory.', 'warning');
        }
      }
    );

    const unsubOrders = subscribeOrders((remoteOrders) => {
      setState((prev) => {
        const localById = new Map(prev.orders.map((o) => [o.id, o]));
        const merged = remoteOrders.map((remote) => {
          const normalizedRemote = normalizeOrderRecord(remote);
          const local = localById.get(remote.id);
          if (!local) return normalizedRemote;
          const localTime = Date.parse(local.updatedAt || '');
          const remoteTime = Date.parse(normalizedRemote.updatedAt || '');
          if (Number.isFinite(localTime) && Number.isFinite(remoteTime) && localTime > remoteTime) {
            return local;
          }
          return {
            ...normalizedRemote,
            eaMethod: normalizedRemote.eaMethod ?? local.eaMethod,
            loanResolution: normalizedRemote.loanResolution ?? local.loanResolution,
            loanResolvedAt: normalizedRemote.loanResolvedAt ?? local.loanResolvedAt,
            loanResolvedBy: normalizedRemote.loanResolvedBy ?? local.loanResolvedBy,
          };
        });

        if (ordersFingerprint(prev.orders) === ordersFingerprint(merged)) {
          return prev;
        }

        pendingRemoteSyncRef.current += 1;
        return {
          ...prev,
          orders: merged,
          lastSyncedAt: new Date().toISOString(),
        };
      });
    });

    const unsubStores = subscribeStores(
      (remoteStores) => {
        pendingRemoteSyncRef.current += 1;
        setState((prev) => ({
          ...prev,
          stores: remoteStores,
          lastSyncedAt: new Date().toISOString(),
        }));
      },
      (err) => {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code === 'permission-denied') {
          notify('RTDB read blocked', 'Periksa aturan baca stores.', 'warning');
        }
      }
    );

    const unsubSettings = subscribeSettings(
      (remoteSettings) => {
        if (!remoteSettings) return;
        pendingRemoteSyncRef.current += 1;
        setState((prev) => {
          const nextSettings: WarehouseSettings = {
            ...prev.settings,
            ...remoteSettings,
          };
          if (nextSettings.currencySymbol === '$') {
            nextSettings.currencySymbol = 'Rp';
          }
          return {
            ...prev,
            settings: nextSettings,
            lastSyncedAt: new Date().toISOString(),
          };
        });
      },
      (err) => {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code === 'permission-denied') {
          notify('RTDB read blocked', 'Periksa aturan baca settings/warehouse.', 'warning');
        }
      }
    );

    const unsubMovements = subscribeStockMovements(
      (remoteMovements) => {
        setStockMovements((prev) => {
          const byId = new Map<string, StockMovementLog>();
          for (const m of prev) byId.set(m.id, m);
          for (const m of remoteMovements) byId.set(m.id, m);
          return Array.from(byId.values())
            .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))
            .slice(0, MAX_MOVEMENT_LOGS);
        });
      },
      (err) => {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code === 'permission-denied') {
          notify('RTDB read blocked', 'Periksa aturan baca stock_movements.', 'warning');
        }
      }
    );

    return () => {
      unsubInv();
      unsubOrders();
      unsubStores();
      unsubSettings();
      unsubMovements();
    };
  }, [notify]);

  // Persist to localStorage & broadcast to sibling tabs for real-time sync
  useEffect(() => {
    if (pendingRemoteSyncRef.current > 0) {
      pendingRemoteSyncRef.current -= 1;
      return;
    }
    try {
      const maxCachedCsv = state.inventory.length > 200 ? 3 : 8;
      const trimmedLogs = state.exportLogs.slice(0, 20).map((entry, idx) =>
        idx < maxCachedCsv ? entry : { ...entry, csvContent: undefined }
      );
      const persistPayload: PersistedState = {
        ...state,
        activeStoreId: '',
        exportLogs: trimmedLogs,
      };
      const serialized = JSON.stringify(persistPayload);
      localStorage.setItem(STORAGE_KEY, serialized);
      channelRef.current?.postMessage({
        type: 'SYNC',
        senderTabId: tabIdRef.current,
        payload: persistPayload,
      });
    } catch {
      // Ignore storage quota warnings gracefully
    }
  }, [state]);

  // Listen for real-time updates from other browser tabs
  useEffect(() => {
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(CHANNEL_NAME);
      channelRef.current = bc;
      bc.onmessage = (event) => {
        if (
          event.data?.type === 'SYNC' &&
          event.data.senderTabId !== tabIdRef.current &&
          event.data.payload
        ) {
          const incoming = event.data.payload as PersistedState;
          pendingRemoteSyncRef.current += 1;
          setState((prev) => ({
            ...incoming,
            activeStoreId: prev.activeStoreId,
          }));
        }
      };
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as PersistedState;
          pendingRemoteSyncRef.current += 1;
          setState((prev) => ({
            ...parsed,
            activeStoreId: prev.activeStoreId,
          }));
        } catch {
          // Ignore malformed storage event
        }
      }
      if (e.key === MOVEMENTS_STORAGE_KEY && e.newValue) {
        try {
          const parsedMovements = JSON.parse(e.newValue) as StockMovementLog[];
          if (Array.isArray(parsedMovements)) {
            setStockMovements(parsedMovements);
          }
        } catch {
          // Ignore malformed storage event
        }
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('storage', handleStorage);
      bc?.close();
      channelRef.current = null;
    };
  }, []);

  const createAutoCsvEntry = useCallback(
    (
      nextInventory: InventoryItem[],
      settings: WarehouseSettings,
      trigger: ExportLogEntry['trigger']
    ): ExportLogEntry | null => {
      if (!settings.autoExportCsvEnabled) return null;
      const csv = buildInventoryCsv(nextInventory);
      const filename = `auto-inventory-${formatDateStamp()}.csv`;
      if (settings.autoDownloadFileOnExport) {
        triggerFileDownload(csv, filename, 'text/csv;charset=utf-8;');
      }
      return {
        id: makeId('exp'),
        timestamp: new Date().toISOString(),
        trigger,
        filename,
        rowCount: nextInventory.length,
        csvContent: csv,
      };
    },
    []
  );

  const setActiveStoreId = useCallback((storeId: string) => {
    setState((prev) => ({ ...prev, activeStoreId: storeId }));
  }, []);

  const recordExportLog = useCallback(
    (
      trigger: ExportLogEntry['trigger'],
      filename: string,
      rowCount: number,
      csvContent?: string
    ) => {
      const entry: ExportLogEntry = {
        id: makeId('exp'),
        timestamp: new Date().toISOString(),
        trigger,
        filename,
        rowCount,
        csvContent,
      };
      setState((prev) => ({
        ...prev,
        exportLogs: [entry, ...prev.exportLogs].slice(0, 20),
        lastSyncedAt: new Date().toISOString(),
      }));
    },
    []
  );

  const downloadExportLogCsv = useCallback(
    (entry: ExportLogEntry) => {
      const content = entry.csvContent
        ? entry.csvContent
        : entry.trigger.includes('Store Directory')
          ? buildStoresCsv(state.stores)
          : buildInventoryCsv(state.inventory);
      const filename = entry.filename.endsWith('.csv')
        ? entry.filename
        : entry.filename.replace(/\.xls$/i, '.csv');
      triggerFileDownload(content, filename, 'text/csv;charset=utf-8;');
      notify('Downloaded snapshot', filename, 'success');
    },
    [state.inventory, state.stores, notify]
  );

  const placeOrder = useCallback(
    (payload: PlaceOrderPayload): StockOrderWithLoan | null => {
      const store = state.stores.find((s) => s.id === payload.storeId);
      if (!store) {
        notify('Select a valid store', 'Choose a partner store before placing an order.', 'error');
        return null;
      }
      if (payload.items.length === 0) {
        notify('Order is empty', 'Add at least one SKU to submit the stock request.', 'warning');
        return null;
      }
      const hasEvidence = Boolean(payload.approvalEvidenceImageUrl);
      const reqType = normalizeRequestType(payload.requestType);
      const isLoan = String(reqType).toUpperCase() === 'PEMINJAMAN';
      const eaMethod: EaMethod | undefined =
        reqType === 'EA' ? normalizeEaMethod(payload.eaMethod) || 'EA Delivery' : undefined;

      const now = new Date().toISOString();
      const nowDate = new Date(now);
      const resolved = resolveNextOrderNumber(state.settings, state.orders, nowDate);
      const orderNumber = resolved.orderNumber;
      const totalUnits = payload.items.reduce((sum, i) => sum + i.qty, 0);
      const totalValue = Number(
        payload.items.reduce((sum, i) => sum + i.qty * i.unitPrice, 0).toFixed(2)
      );

      const newOrder: StockOrderWithLoan = {
        id: makeId('ord'),
        orderNumber,
        storeId: store.id,
        storeCode: store.code,
        storeName: store.name,
        storeRegion: store.region,
        requestType: reqType,
        ...(eaMethod ? { eaMethod } : {}),
        status: 'Pending',
        priority: payload.priority,
        items: payload.items,
        totalUnits,
        totalValue,
        notes: payload.notes.trim(),
        stockDeducted: state.settings.deductStockOnOrderPlace,
        ...(hasEvidence
          ? {
              approvalEvidenceImageUrl: payload.approvalEvidenceImageUrl,
              approvalEvidenceImageName:
                payload.approvalEvidenceImageName?.trim() || 'approval-evidence.jpg',
              approvalEvidenceUploadedAt: now,
              evidenceStatus: 'Pending Review' as const,
            }
          : {}),
        createdAt: now,
        updatedAt: now,
        timeline: [
          {
            status: 'Pending',
            timestamp: now,
            note: isLoan
              ? 'PEMINJAMAN order submitted via Store Portal. Waiting for checking and EA/STO resolution.'
              : eaMethod
                ? `EA (${eaMethod}) order submitted via Store Portal.`
                : hasEvidence
                  ? `${reqType} order submitted via Store Portal with approval evidence photo.`
                  : `${reqType} order submitted via Store Portal. Waiting for checking and approval evidence photo.`,
            actor: store.contactName || store.name,
          },
        ],
      };

      notifiedOrderIdsRef.current.add(newOrder.id);
      persistNotifiedOrderIds(notifiedOrderIdsRef.current);

      const changedInventory: InventoryItem[] = [];
      const outMovements: Omit<StockMovementLog, 'id' | 'timestamp'>[] = [];

      setState((prev) => {
        const nextInventory = prev.settings.deductStockOnOrderPlace
          ? prev.inventory.map((inv) => {
              const line = payload.items.find((li) => li.sku === inv.sku);
              if (!line) return inv;
              const nextQty = Math.max(0, inv.stockQty - line.qty);
              const deductedQty = inv.stockQty - nextQty;
              const updated = {
                ...inv,
                stockQty: nextQty,
                updatedAt: now,
              };
              changedInventory.push(updated);
              if (deductedQty > 0) {
                outMovements.push({
                  direction: 'OUT',
                  source: 'ORDER_DELIVERED',
                  sku: inv.sku,
                  itemName: inv.name,
                  unit: inv.unit,
                  qty: deductedQty,
                  previousQty: inv.stockQty,
                  newQty: nextQty,
                  reference: orderNumber,
                  storeCode: store.code,
                  storeName: store.name,
                  note: eaMethod ? `${reqType} (${eaMethod}) order placed` : `${reqType} order placed`,
                  actor: store.contactName || store.name,
                });
              }
              return updated;
            })
          : prev.inventory;

        const autoLog = prev.settings.deductStockOnOrderPlace
          ? createAutoCsvEntry(nextInventory, prev.settings, 'Auto-CSV (Order Placed)')
          : null;

        const orderAlert: WhatsAppNotification | null = prev.settings.notifyWarehouseOnNewOrder
          ? ({
              id: makeId('wa'),
              kind: 'new_order',
              requestType: reqType,
              recipientLabel: `${prev.settings.warehouseName} (Warehouse)`,
              recipientPhone: prev.settings.warehouseWhatsApp,
              orderNumber,
              subject: eaMethod
                ? `New ${reqType} (${eaMethod}) order ${orderNumber} from ${store.name}`
                : `New ${reqType} order ${orderNumber} from ${store.name}`,
              message: formatNewOrderWhatsAppMessage(newOrder, prev.settings),
              status: 'Pending',
              createdAt: now,
            } as WhatsAppNotification)
          : null;

        return {
          ...prev,
          orders: [newOrder, ...prev.orders],
          inventory: nextInventory,
          exportLogs: autoLog ? [autoLog, ...prev.exportLogs].slice(0, 20) : prev.exportLogs,
          notifications: orderAlert
            ? [orderAlert, ...prev.notifications].slice(0, 60)
            : prev.notifications,
          settings: {
            ...prev.settings,
            orderNumberNextSeq: resolved.nextSeq,
            orderNumberLastMonth: resolved.lastMonth,
          },
          lastSyncedAt: now,
        };
      });

      appendMovementLogs(outMovements, now);

      saveOrderToCloud(newOrder).catch((err) => console.error('[RTDB] placeOrder:', err));
      if (changedInventory.length > 0) {
        syncInventoryBatchToCloud(changedInventory).catch((err) =>
          console.error('[RTDB] deductStockOnOrderPlace:', err)
        );
      }

      notify(
        eaMethod ? `${reqType} (${eaMethod}) ${orderNumber} placed` : `${reqType} Order ${orderNumber} placed`,
        resolved.wasReset
          ? `Monthly counter reset · ${store.name}`
          : state.settings.notifyWarehouseOnNewOrder
            ? `${store.name} · WhatsApp alert queued for warehouse`
            : `${store.name} · ${totalUnits} units requested`,
        'success'
      );
      return newOrder;
    },
    [state.orders, state.settings, state.stores, createAutoCsvEntry, appendMovementLogs, notify]
  );

  const setOrderLoanResolution = useCallback(
    (orderId: string, resolution: LoanResolutionType, actor = 'Warehouse Desk'): boolean => {
      const target = state.orders.find((o) => o.id === orderId);
      if (!target) return false;
      if (String(target.requestType).toUpperCase() !== 'PEMINJAMAN') {
        notify('Invalid order type', 'EA/STO resolution only applies to PEMINJAMAN orders.', 'warning');
        return false;
      }

      const now = new Date().toISOString();
      let updatedOrderRef: StockOrderWithLoan | null = null;

      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((ord) => {
          if (ord.id !== orderId) return ord;
          const updated: StockOrderWithLoan = {
            ...ord,
            loanResolution: resolution,
            loanResolvedAt: now,
            loanResolvedBy: actor,
            updatedAt: now,
            timeline: [
              ...ord.timeline,
              {
                status: ord.status,
                timestamp: now,
                note: `Peminjaman resolution set to ${resolution}.`,
                actor,
              },
            ],
          };
          updatedOrderRef = updated;
          return updated;
        }),
        lastSyncedAt: now,
      }));

      if (updatedOrderRef) {
        saveOrderToCloud(updatedOrderRef).catch((err) =>
          console.error('[RTDB] setOrderLoanResolution:', err)
        );
      }
      notify(`Peminjaman set to ${resolution}`, target.orderNumber, 'success');
      return true;
    },
    [state.orders, notify]
  );

  const updateOrderNumber = useCallback(
    (orderId: string, newOrderNumber: string): { ok: boolean; error?: string } => {
      const cleaned = newOrderNumber.trim();
      if (!cleaned) {
        return { ok: false, error: 'Order number cannot be empty.' };
      }
      const target = state.orders.find((o) => o.id === orderId);
      if (!target) {
        return { ok: false, error: 'Order not found.' };
      }
      const previous = target.orderNumber;
      if (cleaned === previous) {
        return { ok: true };
      }
      const duplicate = state.orders.some(
        (o) => o.id !== orderId && o.orderNumber.trim().toUpperCase() === cleaned.toUpperCase()
      );
      if (duplicate) {
        return { ok: false, error: `Order number "${cleaned}" is already in use.` };
      }
      const now = new Date().toISOString();
      let updatedOrderRef: StockOrderWithLoan | null = null;

      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((ord) => {
          if (ord.id !== orderId) return ord;
          const updated: StockOrderWithLoan = {
            ...ord,
            orderNumber: cleaned,
            updatedAt: now,
            timeline: [
              ...ord.timeline,
              {
                status: ord.status,
                timestamp: now,
                note: `Order number changed from ${previous} to ${cleaned}.`,
                actor: 'Warehouse Desk',
              },
            ],
          };
          updatedOrderRef = updated;
          return updated;
        }),
        notifications: prev.notifications.map((n) =>
          n.orderNumber === previous
            ? {
                ...n,
                orderNumber: cleaned,
                subject: n.subject.replace(previous, cleaned),
              }
            : n
        ),
        lastSyncedAt: now,
      }));

      if (updatedOrderRef) {
        saveOrderToCloud(updatedOrderRef).catch((err) =>
          console.error('[RTDB] updateOrderNumber:', err)
        );
      }

      notify('Order number updated', `${previous} → ${cleaned}`, 'success');
      return { ok: true };
    },
    [state.orders, notify]
  );

  const updateOrderStatus = useCallback(
    (
      orderId: string,
      nextStatus: OrderStatus,
      note?: string,
      carrier?: string,
      trackingRef?: string
    ) => {
      const targetBefore = state.orders.find((o) => o.id === orderId);
      if (!targetBefore || targetBefore.status === nextStatus) return;

      const isLoan = String(targetBefore.requestType).toUpperCase() === 'PEMINJAMAN';
      if (isLoan && targetBefore.status === 'Checking' && nextStatus === 'Delivered') {
        if (targetBefore.loanResolution !== 'EA' && targetBefore.loanResolution !== 'STO') {
          notify(
            'Pilih EA atau STO dulu',
            'Tentukan apakah Peminjaman diselesaikan sebagai EA atau STO sebelum Delivered.',
            'warning'
          );
          return;
        }
      }

      const now = new Date().toISOString();
      let updatedOrderRef: StockOrderWithLoan | null = null;
      const changedInventory: InventoryItem[] = [];
      const movementEntries: Omit<StockMovementLog, 'id' | 'timestamp'>[] = [];

      setState((prev) => {
        const target = prev.orders.find((o) => o.id === orderId);
        if (!target || target.status === nextStatus) return prev;

        let nextInventory = prev.inventory;
        let autoLog: ExportLogEntry | null = null;
        let stockDeducted = target.stockDeducted;

        if ((nextStatus === 'Cancelled' || nextStatus === 'Declined') && target.stockDeducted) {
          nextInventory = prev.inventory.map((inv) => {
            const line = target.items.find((li) => li.sku === inv.sku);
            if (!line) return inv;
            const nextQty = inv.stockQty + line.qty;
            const restored = {
              ...inv,
              stockQty: nextQty,
              updatedAt: now,
            };
            changedInventory.push(restored);
            movementEntries.push({
              direction: 'IN',
              source:
                nextStatus === 'Declined' ? 'ORDER_DECLINED_RESTORE' : 'ORDER_CANCELLED_RESTORE',
              sku: inv.sku,
              itemName: inv.name,
              unit: inv.unit,
              qty: line.qty,
              previousQty: inv.stockQty,
              newQty: nextQty,
              reference: target.orderNumber,
              storeCode: target.storeCode,
              storeName: target.storeName,
              note: note?.trim() || `Order ${nextStatus.toLowerCase()}`,
              actor: 'Warehouse Desk',
            });
            return restored;
          });
          stockDeducted = false;
          autoLog = createAutoCsvEntry(
            nextInventory,
            prev.settings,
            nextStatus === 'Declined'
              ? 'Auto-CSV (Order Declined)'
              : 'Auto-CSV (Order Cancelled)'
          );
        } else if (nextStatus === 'Delivered' && !target.stockDeducted) {
          nextInventory = prev.inventory.map((inv) => {
            const line = target.items.find((li) => li.sku === inv.sku);
            if (!line) return inv;
            const nextQty = Math.max(0, inv.stockQty - line.qty);
            const deductedQty = inv.stockQty - nextQty;
            const updated = {
              ...inv,
              stockQty: nextQty,
              updatedAt: now,
            };
            changedInventory.push(updated);
            if (deductedQty > 0) {
              movementEntries.push({
                direction: 'OUT',
                source: 'ORDER_DELIVERED',
                sku: inv.sku,
                itemName: inv.name,
                unit: inv.unit,
                qty: deductedQty,
                previousQty: inv.stockQty,
                newQty: nextQty,
                reference: target.orderNumber,
                storeCode: target.storeCode,
                storeName: target.storeName,
                note: note?.trim() || 'Order delivered',
                actor: 'Warehouse Desk',
              });
            }
            return updated;
          });
          stockDeducted = true;
          autoLog = createAutoCsvEntry(nextInventory, prev.settings, 'Auto-CSV (Stock Adjustment)');
        }

        const isLoanTarget = String(target.requestType).toUpperCase() === 'PEMINJAMAN';
        const loanSuffix =
          isLoanTarget && target.loanResolution ? ` [${target.loanResolution}]` : '';

        const defaultNotes: Record<OrderStatus, string> = {
          Pending: 'Returned to pending queue.',
          Checking: 'Order is being checked by the warehouse team.',
          'Ready Stock': 'Stock verified as Ready Stock and ready for dispatch.',
          'Not Ready': 'Stock is currently Not Ready; held for replenishment or recheck.',
          'Manager Approval': carrier
            ? `Moved to Manager Approval (${carrier}${trackingRef ? ` · Ref ${trackingRef}` : ''}).`
            : 'Checking complete — awaiting manager approval.',
          Delivered: carrier
            ? `Delivered${loanSuffix} via ${carrier}${trackingRef ? ` (Ref ${trackingRef})` : ''}.`
            : `Delivery confirmed${loanSuffix} at partner store.`,
          Declined: 'Order declined by warehouse and reserved stock restored.',
          Cancelled: `Order cancelled${loanSuffix} and reserved stock restored.`,
        };

        const cleanedNote = note?.trim();

        const updatedOrders = prev.orders.map((ord) => {
          if (ord.id !== orderId) return ord;
          const updated: StockOrderWithLoan = {
            ...ord,
            status: nextStatus,
            stockDeducted,
            declineReason:
              nextStatus === 'Declined'
                ? cleanedNote || 'Declined by warehouse.'
                : ord.declineReason,
            carrier: carrier !== undefined ? carrier : ord.carrier,
            trackingRef: trackingRef !== undefined ? trackingRef : ord.trackingRef,
            updatedAt: now,
            timeline: [
              ...ord.timeline,
              {
                status: nextStatus,
                timestamp: now,
                note: cleanedNote || defaultNotes[nextStatus],
                actor: 'Warehouse Desk',
              },
            ],
          };
          updatedOrderRef = updated;
          return updated;
        });

        let statusAlert: WhatsAppNotification | null = null;
        if (prev.settings.notifyStoresOnStockChange) {
          const updatedOrder = updatedOrders.find((o) => o.id === orderId);
          const store = prev.stores.find((s) => s.id === target.storeId);
          if (updatedOrder) {
            const reqType = normalizeRequestType(updatedOrder.requestType);
            statusAlert = {
              id: makeId('wa'),
              kind: 'order_status',
              requestType: reqType,
              recipientLabel: `${target.storeName} (${target.storeCode})`,
              recipientPhone: store?.phone || '',
              storeId: target.storeId,
              orderNumber: target.orderNumber,
              subject: `[${reqType}] ${target.orderNumber} updated to ${nextStatus}`,
              message: formatOrderStatusWhatsAppMessage(updatedOrder, prev.settings),
              status: 'Pending',
              createdAt: now,
            } as WhatsAppNotification;
          }
        }

        return {
          ...prev,
          orders: updatedOrders,
          inventory: nextInventory,
          exportLogs: autoLog ? [autoLog, ...prev.exportLogs].slice(0, 20) : prev.exportLogs,
          notifications: statusAlert
            ? [statusAlert, ...prev.notifications].slice(0, 60)
            : prev.notifications,
          lastSyncedAt: now,
        };
      });

      appendMovementLogs(movementEntries, now);

      if (updatedOrderRef) {
        saveOrderToCloud(updatedOrderRef).catch((err) =>
          console.error('[RTDB] updateOrderStatus:', err)
        );
      }
      if (changedInventory.length > 0) {
        syncInventoryBatchToCloud(changedInventory).catch((err) =>
          console.error('[RTDB] syncInventoryOnStatusChange:', err)
        );
      }

      notify(`Status updated to ${nextStatus}`, 'Synced across active store views.', 'success');
    },
    [state.orders, createAutoCsvEntry, appendMovementLogs, notify]
  );

  const reviewOrderEvidence = useCallback(
    (orderId: string, decision: 'Valid' | 'Invalid', note?: string) => {
      const now = new Date().toISOString();
      let updatedOrderRef: StockOrderWithLoan | null = null;

      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((ord) => {
          if (ord.id !== orderId) return ord;
          const updated: StockOrderWithLoan = {
            ...ord,
            evidenceStatus: decision,
            evidenceReviewedAt: now,
            evidenceReviewNote: note?.trim() || ord.evidenceReviewNote,
            updatedAt: now,
            timeline: [
              ...ord.timeline,
              {
                status: ord.status,
                timestamp: now,
                note: `Approval evidence marked ${decision}${note?.trim() ? `: ${note.trim()}` : '.'}`,
                actor: 'Warehouse Desk',
              },
            ],
          };
          updatedOrderRef = updated;
          return updated;
        }),
        lastSyncedAt: now,
      }));

      if (updatedOrderRef) {
        saveOrderToCloud(updatedOrderRef).catch((err) =>
          console.error('[RTDB] reviewOrderEvidence:', err)
        );
      }
      notify(`Evidence marked ${decision}`, undefined, decision === 'Valid' ? 'success' : 'warning');
    },
    [notify]
  );

  const replaceOrderEvidence = useCallback(
    (orderId: string, imageUrl: string, imageName: string): boolean => {
      const now = new Date().toISOString();
      let updatedOrderRef: StockOrderWithLoan | null = null;

      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((ord) => {
          if (ord.id !== orderId) return ord;
          const updated: StockOrderWithLoan = {
            ...ord,
            approvalEvidenceImageUrl: imageUrl,
            approvalEvidenceImageName: imageName.trim() || 'approval-evidence.jpg',
            approvalEvidenceUploadedAt: now,
            evidenceStatus: 'Pending Review',
            updatedAt: now,
          };
          updatedOrderRef = updated;
          return updated;
        }),
        lastSyncedAt: now,
      }));

      if (updatedOrderRef) {
        saveOrderToCloud(updatedOrderRef).catch((err) =>
          console.error('[RTDB] replaceOrderEvidence:', err)
        );
      }
      notify('Evidence photo updated', imageName, 'success');
      return true;
    },
    [notify]
  );

  const updateOrderItemQuantities = useCallback(
    (orderId: string, updatedQuantities: Record<string, number>, reason: string): boolean => {
      const target = state.orders.find((o) => o.id === orderId);
      if (!target) return false;
      const cleanedReason = reason.trim();
      if (!cleanedReason) return false;

      const changes: OrderQtyAdjustment[] = [];
      const nextItems: OrderLineItem[] = target.items.map((item) => {
        const rawNext = updatedQuantities[item.sku];
        const nextQty =
          rawNext === undefined ? item.qty : Math.max(0, Math.floor(Number(rawNext) || 0));
        if (nextQty !== item.qty) {
          changes.push({
            sku: item.sku,
            name: item.name,
            previousQty: item.qty,
            newQty: nextQty,
          });
        }
        return {
          ...item,
          qty: nextQty,
          originalQty: item.originalQty ?? item.qty,
        };
      });

      if (changes.length === 0) return false;

      const now = new Date().toISOString();
      const totalUnits = nextItems.reduce((sum, i) => sum + i.qty, 0);
      const totalValue = Number(
        nextItems.reduce((sum, i) => sum + i.qty * i.unitPrice, 0).toFixed(2)
      );
      const summaryText = changes
        .map((c) => `${c.sku}: ${c.previousQty} → ${c.newQty}`)
        .join(', ');

      let updatedOrderRef: StockOrderWithLoan | null = null;
      const changedInventory: InventoryItem[] = [];
      const adjMovements: Omit<StockMovementLog, 'id' | 'timestamp'>[] = [];

      setState((prev) => {
        const currentOrder = prev.orders.find((o) => o.id === orderId);
        if (!currentOrder) return prev;

        let nextInventory = prev.inventory;
        let autoLog: ExportLogEntry | null = null;

        if (currentOrder.stockDeducted) {
          const deltaBySku = new Map(
            changes.map((c) => [c.sku.toUpperCase(), c.newQty - c.previousQty])
          );
          nextInventory = prev.inventory.map((inv) => {
            const delta = deltaBySku.get(inv.sku.toUpperCase());
            if (!delta) return inv;
            const nextQty = Math.max(0, inv.stockQty - delta);
            const adjusted = {
              ...inv,
              stockQty: nextQty,
              updatedAt: now,
            };
            changedInventory.push(adjusted);
            const actualDiff = nextQty - inv.stockQty;
            if (actualDiff !== 0) {
              adjMovements.push({
                direction: actualDiff > 0 ? 'IN' : 'OUT',
                source: 'MANUAL_ADJUSTMENT',
                sku: inv.sku,
                itemName: inv.name,
                unit: inv.unit,
                qty: Math.abs(actualDiff),
                previousQty: inv.stockQty,
                newQty: nextQty,
                reference: currentOrder.orderNumber,
                storeCode: currentOrder.storeCode,
                storeName: currentOrder.storeName,
                note: `Order qty adjusted: ${cleanedReason}`,
                actor: 'Warehouse Desk',
              });
            }
            return adjusted;
          });
          autoLog = createAutoCsvEntry(
            nextInventory,
            prev.settings,
            'Auto-CSV (Order Qty Adjusted)'
          );
        }

        const updatedOrder: StockOrderWithLoan = {
          ...currentOrder,
          items: nextItems,
          totalUnits,
          totalValue,
          qtyChangeReason: cleanedReason,
          qtyAdjustedAt: now,
          updatedAt: now,
          timeline: [
            ...currentOrder.timeline,
            {
              status: currentOrder.status,
              timestamp: now,
              note: `Quantities adjusted (${summaryText}). Reason: ${cleanedReason}`,
              actor: 'Warehouse Desk',
            },
          ],
        };
        updatedOrderRef = updatedOrder;

        const store = prev.stores.find((s) => s.id === currentOrder.storeId);
        const reqType = normalizeRequestType(currentOrder.requestType);
        const qtyAlert: WhatsAppNotification | null = prev.settings.notifyStoresOnStockChange
          ? ({
              id: makeId('wa'),
              kind: 'qty_adjusted',
              requestType: reqType,
              recipientLabel: `${currentOrder.storeName} (${currentOrder.storeCode})`,
              recipientPhone: store?.phone || '',
              storeId: currentOrder.storeId,
              orderNumber: currentOrder.orderNumber,
              subject: `[${reqType}] ${currentOrder.orderNumber} quantities adjusted`,
              message: formatQtyAdjustmentWhatsAppMessage(
                updatedOrder,
                changes,
                cleanedReason,
                prev.settings
              ),
              status: 'Pending',
              createdAt: now,
            } as WhatsAppNotification)
          : null;

        return {
          ...prev,
          orders: prev.orders.map((o) => (o.id === orderId ? updatedOrder : o)),
          inventory: nextInventory,
          exportLogs: autoLog ? [autoLog, ...prev.exportLogs].slice(0, 20) : prev.exportLogs,
          notifications: qtyAlert
            ? [qtyAlert, ...prev.notifications].slice(0, 60)
            : prev.notifications,
          lastSyncedAt: now,
        };
      });

      appendMovementLogs(adjMovements, now);

      if (updatedOrderRef) {
        saveOrderToCloud(updatedOrderRef).catch((err) =>
          console.error('[RTDB] updateOrderItemQuantities:', err)
        );
      }
      if (changedInventory.length > 0) {
        syncInventoryBatchToCloud(changedInventory).catch((err) =>
          console.error('[RTDB] adjustStockQtyBatch:', err)
        );
      }

      notify(
        `Quantities updated for ${target.orderNumber}`,
        state.settings.notifyStoresOnStockChange
          ? 'Store updated in real time & WhatsApp alert queued.'
          : 'Updated order synced across active views.',
        'success'
      );
      return true;
    },
    [state.orders, state.settings.notifyStoresOnStockChange, createAutoCsvEntry, appendMovementLogs, notify]
  );

  const eraseOrder = useCallback(
    (orderId: string, reason: string, restoreStock: boolean): boolean => {
      const cleanedReason = reason.trim();
      if (!cleanedReason) {
        notify('Reason required', 'Enter a reason before erasing this order.', 'warning');
        return false;
      }

      const target = state.orders.find((o) => o.id === orderId);
      if (!target) return false;

      const now = new Date().toISOString();
      const shouldRestore =
        restoreStock &&
        target.stockDeducted &&
        target.status !== 'Declined' &&
        target.status !== 'Cancelled';

      const restoredInventory: InventoryItem[] = [];
      const restoreMovements: Omit<StockMovementLog, 'id' | 'timestamp'>[] = [];

      setState((prev) => {
        const currentOrder = prev.orders.find((o) => o.id === orderId);
        if (!currentOrder) return prev;

        const doRestore =
          restoreStock &&
          currentOrder.stockDeducted &&
          currentOrder.status !== 'Declined' &&
          currentOrder.status !== 'Cancelled';

        let nextInventory = prev.inventory;
        let stockChanged = false;
        if (doRestore) {
          const restoreBySku = new Map<string, number>();
          for (const item of currentOrder.items) {
            const key = item.sku.toUpperCase();
            restoreBySku.set(key, (restoreBySku.get(key) || 0) + item.qty);
          }
          nextInventory = prev.inventory.map((inv) => {
            const delta = restoreBySku.get(inv.sku.toUpperCase());
            if (!delta) return inv;
            stockChanged = true;
            const nextQty = inv.stockQty + delta;
            const restored = { ...inv, stockQty: nextQty, updatedAt: now };
            restoredInventory.push(restored);
            restoreMovements.push({
              direction: 'IN',
              source: 'ORDER_ERASED_RESTORE',
              sku: inv.sku,
              itemName: inv.name,
              unit: inv.unit,
              qty: delta,
              previousQty: inv.stockQty,
              newQty: nextQty,
              reference: currentOrder.orderNumber,
              storeCode: currentOrder.storeCode,
              storeName: currentOrder.storeName,
              note: `Erased order: ${cleanedReason}`,
              actor: 'Warehouse Admin',
            });
            return restored;
          });
        }

        const erasedRecord: ErasedOrderRecord = {
          id: makeId('del'),
          erasedAt: now,
          erasedBy: 'Warehouse Admin',
          reason: cleanedReason,
          stockRestored: doRestore && stockChanged,
          order: currentOrder,
        };

        const autoLog = stockChanged
          ? createAutoCsvEntry(nextInventory, prev.settings, 'Auto-CSV (Stock Adjustment)')
          : null;

        return {
          ...prev,
          orders: prev.orders.filter((o) => o.id !== orderId),
          erasedOrders: [erasedRecord, ...prev.erasedOrders].slice(0, 200),
          inventory: nextInventory,
          exportLogs: autoLog ? [autoLog, ...prev.exportLogs].slice(0, 20) : prev.exportLogs,
          lastSyncedAt: now,
        };
      });

      appendMovementLogs(restoreMovements, now);

      deleteOrderFromCloud(orderId).catch((err) => console.error('[RTDB] eraseOrder:', err));
      if (restoredInventory.length > 0) {
        syncInventoryBatchToCloud(restoredInventory).catch((err) =>
          console.error('[RTDB] eraseOrder restore:', err)
        );
      }

      notify(
        `Erased ${target.orderNumber}`,
        shouldRestore
          ? 'Saved to History Erased and stock restored.'
          : 'Saved to History Erased.',
        'info'
      );
      return true;
    },
    [state.orders, createAutoCsvEntry, appendMovementLogs, notify]
  );

  const eraseAllOrders = useCallback(
    (reason: string, restoreStock: boolean): number => {
      const cleanedReason = reason.trim();
      if (!cleanedReason) {
        notify('Reason required', 'Enter a reason before erasing order history.', 'warning');
        return 0;
      }

      const ordersToErase = state.orders;
      const count = ordersToErase.length;
      if (count === 0) return 0;

      const now = new Date().toISOString();
      const restoredInventory: InventoryItem[] = [];
      const restoreMovements: Omit<StockMovementLog, 'id' | 'timestamp'>[] = [];

      setState((prev) => {
        if (prev.orders.length === 0) return prev;

        const restoreBySku = new Map<string, number>();
        if (restoreStock) {
          for (const ord of prev.orders) {
            if (ord.stockDeducted && ord.status !== 'Declined' && ord.status !== 'Cancelled') {
              for (const item of ord.items) {
                const key = item.sku.toUpperCase();
                restoreBySku.set(key, (restoreBySku.get(key) || 0) + item.qty);
              }
            }
          }
        }

        let stockChanged = false;
        const nextInventory =
          restoreBySku.size > 0
            ? prev.inventory.map((inv) => {
                const delta = restoreBySku.get(inv.sku.toUpperCase());
                if (!delta) return inv;
                stockChanged = true;
                const nextQty = inv.stockQty + delta;
                const restored = { ...inv, stockQty: nextQty, updatedAt: now };
                restoredInventory.push(restored);
                restoreMovements.push({
                  direction: 'IN',
                  source: 'ORDER_ERASED_RESTORE',
                  sku: inv.sku,
                  itemName: inv.name,
                  unit: inv.unit,
                  qty: delta,
                  previousQty: inv.stockQty,
                  newQty: nextQty,
                  reference: 'BULK-ERASE',
                  note: `Bulk erase orders: ${cleanedReason}`,
                  actor: 'Warehouse Admin',
                });
                return restored;
              })
            : prev.inventory;

        const existingSkus = new Set(prev.inventory.map((inv) => inv.sku.toUpperCase()));
        const archivedRecords: ErasedOrderRecord[] = prev.orders.map((ord) => {
          const canRestoreOrder =
            restoreStock &&
            ord.stockDeducted &&
            ord.status !== 'Declined' &&
            ord.status !== 'Cancelled' &&
            ord.items.some((item) => existingSkus.has(item.sku.toUpperCase()));
          return {
            id: makeId('del'),
            erasedAt: now,
            erasedBy: 'Warehouse Admin',
            reason: cleanedReason,
            stockRestored: canRestoreOrder,
            order: ord,
          };
        });

        const autoLog = stockChanged
          ? createAutoCsvEntry(nextInventory, prev.settings, 'Auto-CSV (Stock Adjustment)')
          : null;

        return {
          ...prev,
          orders: [],
          erasedOrders: [...archivedRecords, ...prev.erasedOrders].slice(0, 200),
          inventory: nextInventory,
          exportLogs: autoLog ? [autoLog, ...prev.exportLogs].slice(0, 20) : prev.exportLogs,
          lastSyncedAt: now,
        };
      });

      appendMovementLogs(restoreMovements, now);

      Promise.all(ordersToErase.map((o) => deleteOrderFromCloud(o.id))).catch((err) =>
        console.error('[RTDB] eraseAllOrders:', err)
      );
      if (restoredInventory.length > 0) {
        syncInventoryBatchToCloud(restoredInventory).catch((err) =>
          console.error('[RTDB] eraseAllOrders restore:', err)
        );
      }

      notify(`Erased ${count} orders`, 'Archived to History Erased.', 'info');
      return count;
    },
    [state.orders, createAutoCsvEntry, appendMovementLogs, notify]
  );

  const restoreErasedOrder = useCallback(
    (erasedId: string): boolean => {
      const record = state.erasedOrders.find((r) => r.id === erasedId);
      if (!record) return false;
      const now = new Date().toISOString();
      const restoredOrder: StockOrderWithLoan = { ...record.order, updatedAt: now };

      setState((prev) => ({
        ...prev,
        orders: [restoredOrder, ...prev.orders],
        erasedOrders: prev.erasedOrders.filter((r) => r.id !== erasedId),
        lastSyncedAt: now,
      }));

      saveOrderToCloud(restoredOrder).catch((err) =>
        console.error('[RTDB] restoreErasedOrder:', err)
      );
      notify(`Restored ${restoredOrder.orderNumber}`, undefined, 'success');
      return true;
    },
    [state.erasedOrders, notify]
  );

  const permanentlyDeleteErasedRecord = useCallback(
    (
      erasedId: string,
      proof: { imageDataUrl: string; imageName: string; managerNote: string }
    ): boolean => {
      const record = state.erasedOrders.find((r) => r.id === erasedId);
      if (!record) return false;
      const now = new Date().toISOString();
      const logEntry: ErasedDeletionLog = {
        id: makeId('dlog'),
        deletedAt: now,
        orderNumber: record.order.orderNumber,
        storeName: record.order.storeName,
        storeCode: record.order.storeCode,
        totalValue: record.order.totalValue,
        totalUnits: record.order.totalUnits,
        erasedReason: record.reason,
        managerNote: proof.managerNote,
        proofImageName: proof.imageName,
        proofImageDataUrl: proof.imageDataUrl,
      };
      setState((prev) => ({
        ...prev,
        erasedOrders: prev.erasedOrders.filter((r) => r.id !== erasedId),
        erasedDeletionLogs: [logEntry, ...prev.erasedDeletionLogs].slice(0, 200),
        lastSyncedAt: now,
      }));
      notify('Permanently deleted', record.order.orderNumber, 'info');
      return true;
    },
    [state.erasedOrders, notify]
  );

  // Inventory mutations
  const upsertInventoryItem = useCallback(
    (item: Omit<InventoryItem, 'id' | 'updatedAt'> & { id?: string }) => {
      const now = new Date().toISOString();
      const id = item.id || makeId('sku');
      const nextItem: InventoryItem = { ...item, id, updatedAt: now };
      const movementsToAdd: Omit<StockMovementLog, 'id' | 'timestamp'>[] = [];

      setState((prev) => {
        const existing = prev.inventory.find((i) => i.id === id);
        if (!existing && nextItem.stockQty > 0) {
          movementsToAdd.push({
            direction: 'IN',
            source: 'MANUAL_ADD_SKU',
            sku: nextItem.sku,
            itemName: nextItem.name,
            unit: nextItem.unit,
            qty: nextItem.stockQty,
            previousQty: 0,
            newQty: nextItem.stockQty,
            reference: 'MANUAL-SKU',
            note: 'Manual SKU added with initial stock',
            actor: 'Warehouse Admin',
          });
        } else if (existing && existing.stockQty !== nextItem.stockQty) {
          const diff = nextItem.stockQty - existing.stockQty;
          movementsToAdd.push({
            direction: diff > 0 ? 'IN' : 'OUT',
            source: 'MANUAL_ADJUSTMENT',
            sku: nextItem.sku,
            itemName: nextItem.name,
            unit: nextItem.unit,
            qty: Math.abs(diff),
            previousQty: existing.stockQty,
            newQty: nextItem.stockQty,
            reference: 'MANUAL-EDIT',
            note: 'SKU edited manually',
            actor: 'Warehouse Admin',
          });
        }

        const nextInventory = existing
          ? prev.inventory.map((i) => (i.id === id ? nextItem : i))
          : [nextItem, ...prev.inventory];
        return { ...prev, inventory: nextInventory, lastSyncedAt: now };
      });

      appendMovementLogs(movementsToAdd, now);

      saveInventoryItemToCloud(nextItem).catch((err) =>
        console.error('[RTDB] upsertInventoryItem:', err)
      );
      notify(item.id ? 'SKU updated' : 'SKU added', nextItem.sku, 'success');
    },
    [appendMovementLogs, notify]
  );

  const adjustStockQty = useCallback(
    (itemId: string, newQty: number) => {
      const now = new Date().toISOString();
      const clamped = Math.max(0, Math.floor(Number(newQty) || 0));
      let updatedItemRef: InventoryItem | null = null;
      const movementsToAdd: Omit<StockMovementLog, 'id' | 'timestamp'>[] = [];

      setState((prev) => ({
        ...prev,
        inventory: prev.inventory.map((inv) => {
          if (inv.id !== itemId) return inv;
          const diff = clamped - inv.stockQty;
          if (diff !== 0) {
            movementsToAdd.push({
              direction: diff > 0 ? 'IN' : 'OUT',
              source: 'MANUAL_ADJUSTMENT',
              sku: inv.sku,
              itemName: inv.name,
              unit: inv.unit,
              qty: Math.abs(diff),
              previousQty: inv.stockQty,
              newQty: clamped,
              reference: 'MANUAL-ADJ',
              note: 'Inline stock quantity adjustment',
              actor: 'Warehouse Admin',
            });
          }
          const updated = { ...inv, stockQty: clamped, updatedAt: now };
          updatedItemRef = updated;
          return updated;
        }),
        lastSyncedAt: now,
      }));

      appendMovementLogs(movementsToAdd, now);

      if (updatedItemRef) {
        saveInventoryItemToCloud(updatedItemRef).catch((err) =>
          console.error('[RTDB] adjustStockQty:', err)
        );
      }
    },
    [appendMovementLogs]
  );

  const deleteInventoryItem = useCallback(
    (itemId: string) => {
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        inventory: prev.inventory.filter((i) => i.id !== itemId),
        lastSyncedAt: now,
      }));
      deleteInventoryItemFromCloud(itemId).catch((err) =>
        console.error('[RTDB] deleteInventoryItem:', err)
      );
      notify('SKU removed', undefined, 'info');
    },
    [notify]
  );

  const clearAllInventory = useCallback(() => {
    const now = new Date().toISOString();
    setState((prev) => ({ ...prev, inventory: [], lastSyncedAt: now }));
    clearInventoryFromCloud()
      .then(() => {
        notify('Inventory cleared from RTDB', undefined, 'warning');
      })
      .catch((err) => {
        console.error('[RTDB] clearInventoryFromCloud:', err);
        notify('Cleared locally (RTDB failed)', 'Cek login admin & rules inventory.', 'error');
      });
  }, [notify]);

  const clearStockMovements = useCallback(() => {
    setStockMovements([]);
    try {
      localStorage.removeItem(MOVEMENTS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    clearStockMovementsFromCloud().catch((err) =>
      console.error('[RTDB] clearStockMovementsFromCloud:', err)
    );
    notify('Movement history cleared', undefined, 'info');
  }, [notify]);

  // Intentionally excluded from stockMovements: import file stock additions are not recorded in history
  const applyInventoryImport = useCallback(
    (rows: InventoryImportRow[], mode: 'merge' | 'replace') => {
      const now = new Date().toISOString();
      let finalInventory: InventoryItem[] = [];

      setState((prev) => {
        const bySku = new Map<string, InventoryItem>();
        if (mode === 'merge') {
          for (const item of prev.inventory) {
            bySku.set(item.sku.trim().toUpperCase(), item);
          }
        }
        for (const row of rows) {
          const key = row.sku.trim().toUpperCase();
          if (!key) continue;
          const existing = bySku.get(key);
          bySku.set(key, {
            id: existing?.id || makeId('sku'),
            sku: row.sku.trim(),
            name: row.name.trim(),
            category: row.category.trim() || existing?.category || 'General',
            unit: row.unit.trim() || existing?.unit || 'pcs',
            stockQty: Math.max(0, Math.floor(Number(row.stockQty) || 0)),
            reorderLevel: Math.max(
              0,
              Math.floor(Number(row.reorderLevel) || existing?.reorderLevel || 0)
            ),
            unitPrice: Math.max(0, Number(row.unitPrice) || existing?.unitPrice || 0),
            binLocation: row.binLocation?.trim() || existing?.binLocation || '',
            updatedAt: now,
          });
        }
        finalInventory = Array.from(bySku.values());
        const autoLog = createAutoCsvEntry(
          finalInventory,
          prev.settings,
          'Auto-CSV (Inventory Upload)'
        );
        return {
          ...prev,
          inventory: finalInventory,
          exportLogs: autoLog ? [autoLog, ...prev.exportLogs].slice(0, 20) : prev.exportLogs,
          lastSyncedAt: now,
        };
      });

      syncInventoryBatchToCloud(finalInventory)
        .then(() => {
          notify('Inventory synced to RTDB', `${finalInventory.length} SKUs updated.`, 'success');
        })
        .catch((err) => {
          console.error('[RTDB] applyInventoryImport:', err);
          notify('RTDB sync failed', 'Cek login admin & rules.', 'error');
        });
    },
    [createAutoCsvEntry, notify]
  );

  // Stores mutations
  const upsertStore = useCallback(
    (store: Omit<StoreBranch, 'id' | 'createdAt'> & { id?: string }): StoreBranch | null => {
      const now = new Date().toISOString();
      const id = store.id || makeId('str');
      const nextStore: StoreBranch = { ...store, id, createdAt: now };
      setState((prev) => {
        const exists = prev.stores.some((s) => s.id === id);
        return {
          ...prev,
          stores: exists
            ? prev.stores.map((s) => (s.id === id ? nextStore : s))
            : [nextStore, ...prev.stores],
          activeStoreId: prev.activeStoreId || id,
          lastSyncedAt: now,
        };
      });
      saveStoreToCloud(nextStore).catch((err) => console.error('[RTDB] upsertStore:', err));
      notify(store.id ? 'Store updated' : 'Store added', nextStore.name, 'success');
      return nextStore;
    },
    [notify]
  );

  const deleteStore = useCallback((storeId: string) => {
    setState((prev) => ({
      ...prev,
      stores: prev.stores.filter((s) => s.id !== storeId),
      lastSyncedAt: new Date().toISOString(),
    }));
    deleteStoreFromCloud(storeId).catch((err) => console.error('[RTDB] deleteStore:', err));
  }, []);

  const clearAllStores = useCallback(() => {
    setState((prev) => {
      const ids = prev.stores.map((s) => s.id);
      if (ids.length > 0) {
        Promise.all(ids.map((id) => deleteStoreFromCloud(id))).catch((err) =>
          console.error('[RTDB] clearAllStores:', err)
        );
      }
      return { ...prev, stores: [], activeStoreId: '', lastSyncedAt: new Date().toISOString() };
    });
  }, []);

  const applyStoreImport = useCallback(
    (rows: StoreImportRow[], mode: 'merge' | 'replace') => {
      const now = new Date().toISOString();
      let finalStores: StoreBranch[] = [];
      setState((prev) => {
        const byCode = new Map<string, StoreBranch>();
        if (mode === 'merge') {
          for (const s of prev.stores) byCode.set(s.code.trim().toUpperCase(), s);
        }
        for (const r of rows) {
          const key = r.code.trim().toUpperCase();
          if (!key) continue;
          const existing = byCode.get(key);
          byCode.set(key, {
            id: existing?.id || makeId('str'),
            code: r.code.trim(),
            name: r.name.trim(),
            region: r.region.trim() || 'General',
            contactName: r.contactName?.trim() || '',
            email: r.email?.trim() || existing?.email || '',
            phone: r.phone?.trim() || '',
            address: r.address?.trim() || '',
            status: r.status || 'Active',
            createdAt: existing?.createdAt || now,
          });
        }
        finalStores = Array.from(byCode.values());
        return {
          ...prev,
          stores: finalStores,
          activeStoreId: finalStores.some((s) => s.id === prev.activeStoreId)
            ? prev.activeStoreId
            : '',
          lastSyncedAt: now,
        };
      });
      syncStoresBatchToCloud(finalStores)
        .then(() => {
          notify('Stores synced to RTDB', `${finalStores.length} stores updated.`, 'success');
        })
        .catch((err) => {
          console.error('[RTDB] applyStoreImport:', err);
          notify('Stores sync failed', 'Cek login admin & rules.', 'error');
        });
    },
    [notify]
  );

  // WhatsApp notifications
  const queueStockBroadcast = useCallback(
    (storeIds: string[], skus: string[], heading?: string): number => {
      const now = new Date().toISOString();
      const targetStores = state.stores.filter((s) => storeIds.includes(s.id));
      const targetItems = state.inventory.filter((i) => skus.includes(i.sku));
      if (targetStores.length === 0 || targetItems.length === 0) return 0;

      const created: WhatsAppNotification[] = targetStores.map((store) => ({
        id: makeId('wa'),
        kind: 'stock_availability',
        recipientLabel: `${store.name} (${store.code})`,
        recipientPhone: store.phone || '',
        storeId: store.id,
        subject: heading || `Stock update for ${store.name}`,
        message: formatStockAvailabilityMessage(targetItems, state.settings, heading),
        status: 'Pending',
        createdAt: now,
      }));

      setState((prev) => ({
        ...prev,
        notifications: [...created, ...prev.notifications].slice(0, 60),
        lastSyncedAt: now,
      }));
      notify('Broadcast queued', `${created.length} WhatsApp alerts`, 'success');
      return created.length;
    },
    [state.inventory, state.settings, state.stores, notify]
  );

  const updateNotificationMessage = useCallback((id: string, message: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, message } : n)),
    }));
  }, []);

  const markNotificationSent = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === id ? { ...n, status: 'Sent', sentAt: new Date().toISOString() } : n
      ),
    }));
  }, []);

  const deleteNotification = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.filter((n) => n.id !== id),
    }));
  }, []);

  const clearAllNotifications = useCallback(() => {
    setState((prev) => ({ ...prev, notifications: [] }));
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<WarehouseSettings>) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const nextSettings: WarehouseSettings = {
          ...prev.settings,
          ...patch,
        };
        if (nextSettings.currencySymbol === '$') {
          nextSettings.currencySymbol = 'Rp';
        }
        saveSettingsToCloud(nextSettings).catch((err) => {
          console.error('[RTDB] updateSettings:', err);
          notify('Settings sync failed', 'Cek koneksi atau rules Realtime Database.', 'warning');
        });
        return {
          ...prev,
          settings: nextSettings,
          lastSyncedAt: now,
        };
      });
    },
    [notify]
  );

  const resetDemoData = useCallback(() => {
    const fresh = buildInitialState();
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(MOVEMENTS_STORAGE_KEY);
    setState(fresh);
    setStockMovements([]);
    clearStockMovementsFromCloud().catch(console.error);
    if (!hasSeededCloudRef.current) {
      syncInventoryBatchToCloud(fresh.inventory).catch(console.error);
      syncStoresBatchToCloud(fresh.stores).catch(console.error);
    }
    notify('Reset to seed data', undefined, 'info');
  }, [notify]);

  return (
    <WarehouseContext.Provider
      value={{
        ...state,
        stockMovements,
        toasts,
        setActiveStoreId,
        dismissToast,
        notify,
        placeOrder,
        setOrderLoanResolution,
        updateOrderStatus,
        reviewOrderEvidence,
        replaceOrderEvidence,
        updateOrderItemQuantities,
        updateOrderNumber,
        eraseOrder,
        eraseAllOrders,
        restoreErasedOrder,
        permanentlyDeleteErasedRecord,
        upsertInventoryItem,
        adjustStockQty,
        deleteInventoryItem,
        clearAllInventory,
        clearStockMovements,
        applyInventoryImport,
        recordExportLog,
        downloadExportLogCsv,
        upsertStore,
        deleteStore,
        clearAllStores,
        applyStoreImport,
        queueStockBroadcast,
        updateNotificationMessage,
        markNotificationSent,
        deleteNotification,
        clearAllNotifications,
        updateSettings,
        resetDemoData,
      }}
    >
      {children}
    </WarehouseContext.Provider>
  );
}

export function useWarehouse(): WarehouseContextValue {
  const ctx = useContext(WarehouseContext);
  if (!ctx) {
    throw new Error('useWarehouse must be used inside WarehouseProvider');
  }
  return ctx;
}
