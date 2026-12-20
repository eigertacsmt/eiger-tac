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
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const isRemoteUpdateRef = useRef(false);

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

  // Persist to localStorage & broadcast to sibling tabs for real-time sync
  useEffect(() => {
    if (isRemoteUpdateRef.current) {
      isRemoteUpdateRef.current = false;
      return;
    }
    try {
      // Keep export log csvContent bounded so localStorage stays lean on large bin exports
      const maxCachedCsv = state.inventory.length > 200 ? 3 : 8;
      const trimmedLogs = state.exportLogs.slice(0, 20).map((entry, idx) =>
        idx < maxCachedCsv ? entry : { ...entry, csvContent: undefined }
      );
      const serialized = JSON.stringify({ ...state, exportLogs: trimmedLogs });
      localStorage.setItem(STORAGE_KEY, serialized);
      channelRef.current?.postMessage({ type: 'SYNC', payload: { ...state, exportLogs: trimmedLogs } });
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
        if (event.data?.type === 'SYNC' && event.data.payload) {
          isRemoteUpdateRef.current = true;
          setState(event.data.payload as PersistedState);
        }
      };
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as PersistedState;
          isRemoteUpdateRef.current = true;
          setState(parsed);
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
    (payload: PlaceOrderPayload): StockOrder | null => {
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

      const now = new Date().toISOString();
      const nowDate = new Date(now);
      const resolved = resolveNextOrderNumber(state.settings, state.orders, nowDate);
      const orderNumber = resolved.orderNumber;
      const totalUnits = payload.items.reduce((sum, i) => sum + i.qty, 0);
      const totalValue = Number(
        payload.items.reduce((sum, i) => sum + i.qty * i.unitPrice, 0).toFixed(2)
      );

      const newOrder: StockOrder = {
        id: makeId('ord'),
        orderNumber,
        storeId: store.id,
        storeCode: store.code,
        storeName: store.name,
        storeRegion: store.region,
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
            note: hasEvidence
              ? 'Order submitted via Store Portal with approval evidence photo.'
              : 'Order submitted via Store Portal. Waiting for checking and approval evidence photo.',
            actor: store.contactName || store.name,
          },
        ],
      };

      setState((prev) => {
        const nextInventory = prev.settings.deductStockOnOrderPlace
          ? prev.inventory.map((inv) => {
              const line = payload.items.find((li) => li.sku === inv.sku);
              if (!line) return inv;
              return {
                ...inv,
                stockQty: Math.max(0, inv.stockQty - line.qty),
                updatedAt: now,
              };
            })
          : prev.inventory;

        const autoLog = prev.settings.deductStockOnOrderPlace
          ? createAutoCsvEntry(nextInventory, prev.settings, 'Auto-CSV (Order Placed)')
          : null;

        const orderAlert: WhatsAppNotification | null = prev.settings.notifyWarehouseOnNewOrder
          ? {
              id: makeId('wa'),
              kind: 'new_order',
              recipientLabel: `${prev.settings.warehouseName} (Warehouse)`,
              recipientPhone: prev.settings.warehouseWhatsApp,
              orderNumber,
              subject: `New order ${orderNumber} from ${store.name}`,
              message: formatNewOrderWhatsAppMessage(newOrder, prev.settings),
              status: 'Pending',
              createdAt: now,
            }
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

      notify(
        `Order ${orderNumber} placed`,
        resolved.wasReset
          ? `Monthly counter reset · ${store.name}`
          : state.settings.notifyWarehouseOnNewOrder
            ? `${store.name} · WhatsApp alert queued for warehouse`
            : `${store.name} · ${totalUnits} units requested`,
        'success'
      );
      return newOrder;
    },
    [state.orders, state.settings, state.stores, createAutoCsvEntry, notify]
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
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((ord) => {
          if (ord.id !== orderId) return ord;
          return {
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
      const now = new Date().toISOString();
      setState((prev) => {
        const target = prev.orders.find((o) => o.id === orderId);
        if (!target || target.status === nextStatus) return prev;

        let nextInventory = prev.inventory;
        let autoLog: ExportLogEntry | null = null;
        let stockDeducted = target.stockDeducted;

        // Restore stock when declining or cancelling a deducted order
        if ((nextStatus === 'Cancelled' || nextStatus === 'Declined') && target.stockDeducted) {
          nextInventory = prev.inventory.map((inv) => {
            const line = target.items.find((li) => li.sku === inv.sku);
            if (!line) return inv;
            return {
              ...inv,
              stockQty: inv.stockQty + line.qty,
              updatedAt: now,
            };
          });
          stockDeducted = false;
          autoLog = createAutoCsvEntry(
            nextInventory,
            prev.settings,
            nextStatus === 'Declined'
              ? 'Auto-CSV (Order Declined)'
              : 'Auto-CSV (Order Cancelled)'
          );
        }

        const defaultNotes: Record<OrderStatus, string> = {
          Pending: 'Returned to pending queue.',
          Checking: 'Order is being checked by the warehouse team.',
          'Manager Approval': carrier
            ? `Moved to Manager Approval (${carrier}${trackingRef ? ` · Ref ${trackingRef}` : ''}).`
            : 'Checking complete — awaiting manager approval.',
          Delivered: carrier
            ? `Delivered via ${carrier}${trackingRef ? ` (Ref ${trackingRef})` : ''}.`
            : 'Delivery confirmed at partner store.',
          Declined: 'Order declined by warehouse and reserved stock restored.',
          Cancelled: 'Order cancelled and reserved stock restored.',
        };

        const cleanedNote = note?.trim();

        const updatedOrders = prev.orders.map((ord) => {
          if (ord.id !== orderId) return ord;
          return {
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
        });

        let statusAlert: WhatsAppNotification | null = null;
        if (prev.settings.notifyStoresOnStockChange) {
          const updatedOrder = updatedOrders.find((o) => o.id === orderId);
          const store = prev.stores.find((s) => s.id === target.storeId);
          if (updatedOrder) {
            statusAlert = {
              id: makeId('wa'),
              kind: 'order_status',
              recipientLabel: `${target.storeName} (${target.storeCode})`,
              recipientPhone: store?.phone || '',
              storeId: target.storeId,
              orderNumber: target.orderNumber,
              subject: `${target.orderNumber} updated to ${nextStatus}`,
              message: formatOrderStatusWhatsAppMessage(updatedOrder, prev.settings),
              status: 'Pending',
              createdAt: now,
            };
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
      notify(`Status updated to ${nextStatus}`, 'Synced across active store views.', 'success');
    },
    [createAutoCsvEntry, notify]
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
            return {
              ...inv,
              stockQty: Math.max(0, inv.stockQty - delta),
              updatedAt: now,
            };
          });
          autoLog = createAutoCsvEntry(
            nextInventory,
            prev.settings,
            'Auto-CSV (Order Qty Adjusted)'
          );
        }

        const updatedOrder: StockOrder = {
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

        const store = prev.stores.find((s) => s.id === currentOrder.storeId);
        const qtyAlert: WhatsAppNotification | null = prev.settings.notifyStoresOnStockChange
          ? {
              id: makeId('wa'),
              kind: 'qty_adjusted',
              recipientLabel: `${currentOrder.storeName} (${currentOrder.storeCode})`,
              recipientPhone: store?.phone || '',
              storeId: currentOrder.storeId,
              orderNumber: currentOrder.orderNumber,
              subject: `${currentOrder.orderNumber} quantities adjusted`,
              message: formatQtyAdjustmentWhatsAppMessage(
                updatedOrder,
                changes,
                cleanedReason,
                prev.settings
              ),
              status: 'Pending',
              createdAt: now,
            }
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

      notify(
        `Quantities updated for ${target.orderNumber}`,
        state.settings.notifyStoresOnStockChange
          ? 'Store updated in real time & WhatsApp alert queued.'
          : 'Updated order synced across active views.',
        'success'
      );
      return true;
    },
    [state.orders, state.settings.notifyStoresOnStockChange, createAutoCsvEntry, notify]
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
            return { ...inv, stockQty: inv.stockQty + delta, updatedAt: now };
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

      notify(
        `Erased ${target.orderNumber}`,
        shouldRestore
          ? 'Saved to History Erased and stock restored.'
          : 'Saved to History Erased.',
        'info'
      );
      return true;
    },
    [state.orders, createAutoCsvEntry, notify]
  );

  const eraseAllOrders = useCallback(
    (reason: string, restoreStock: boolean): number => {
      const cleanedReason = reason.trim();
      if (!cleanedReason) {
        notify('Reason required', 'Enter a reason before erasing order history.', 'warning');
        return 0;
      }

      const count = state.orders.length;
      if (count === 0) return 0;

      const now = new Date().toISOString();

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
                return { ...inv, stockQty: inv.stockQty + delta, updatedAt: now };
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

      notify(
        `${count} order${count === 1 ? '' : 's'} erased`,
        restoreStock
          ? 'Archived to History Erased and reserved stock restored.'
          : 'Archived to History Erased.',
        'info'
      );
      return count;
    },
    [state.orders, createAutoCsvEntry, notify]
  );

  const restoreErasedOrder = useCallback(
    (erasedId: string): boolean => {
      const targetRecord = state.erasedOrders.find((r) => r.id === erasedId);
      if (!targetRecord) return false;

      const now = new Date().toISOString();

      setState((prev) => {
        const record = prev.erasedOrders.find((r) => r.id === erasedId);
        if (!record) return prev;

        const existingNumbers = new Set(prev.orders.map((o) => o.orderNumber.toUpperCase()));
        let restoredNumber = record.order.orderNumber;
        if (existingNumbers.has(restoredNumber.toUpperCase())) {
          let suffix = 1;
          while (existingNumbers.has(`${record.order.orderNumber}-R${suffix}`.toUpperCase())) {
            suffix += 1;
          }
          restoredNumber = `${record.order.orderNumber}-R${suffix}`;
        }

        let nextInventory = prev.inventory;
        let stockChanged = false;
        if (record.stockRestored) {
          const deductBySku = new Map<string, number>();
          for (const item of record.order.items) {
            const key = item.sku.toUpperCase();
            deductBySku.set(key, (deductBySku.get(key) || 0) + item.qty);
          }
          nextInventory = prev.inventory.map((inv) => {
            const delta = deductBySku.get(inv.sku.toUpperCase());
            if (!delta) return inv;
            stockChanged = true;
            return { ...inv, stockQty: Math.max(0, inv.stockQty - delta), updatedAt: now };
          });
        }

        const restoredOrder: StockOrder = {
          ...record.order,
          orderNumber: restoredNumber,
          stockDeducted: record.stockRestored ? true : record.order.stockDeducted,
          updatedAt: now,
          timeline: [
            ...record.order.timeline,
            {
              status: record.order.status,
              timestamp: now,
              note: `Order restored from History Erased${
                restoredNumber !== record.order.orderNumber
                  ? ` (renumbered to ${restoredNumber} to avoid duplicate)`
                  : ''
              }.`,
              actor: 'Warehouse Admin',
            },
          ],
        };

        const nextOrders = [restoredOrder, ...prev.orders].sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        );

        const autoLog = stockChanged
          ? createAutoCsvEntry(nextInventory, prev.settings, 'Auto-CSV (Stock Adjustment)')
          : null;

        return {
          ...prev,
          orders: nextOrders,
          erasedOrders: prev.erasedOrders.filter((r) => r.id !== erasedId),
          inventory: nextInventory,
          exportLogs: autoLog ? [autoLog, ...prev.exportLogs].slice(0, 20) : prev.exportLogs,
          lastSyncedAt: now,
        };
      });

      notify(
        `Restored ${targetRecord.order.orderNumber}`,
        targetRecord.stockRestored
          ? 'Returned to Orders & Fulfillment and stock re-deducted.'
          : 'Returned to Orders & Fulfillment.',
        'success'
      );
      return true;
    },
    [state.erasedOrders, createAutoCsvEntry, notify]
  );

  const permanentlyDeleteErasedRecord = useCallback(
    (
      erasedId: string,
      proof: { imageDataUrl: string; imageName: string; managerNote: string }
    ): boolean => {
      if (!proof.imageDataUrl) {
        notify(
          'Screenshot proof required',
          'Attach a screenshot photo of the manager chat confirmation first.',
          'warning'
        );
        return false;
      }

      const targetRecord = state.erasedOrders.find((r) => r.id === erasedId);
      if (!targetRecord) return false;

      const now = new Date().toISOString();
      const logEntry: ErasedDeletionLog = {
        id: makeId('pdel'),
        deletedAt: now,
        orderNumber: targetRecord.order.orderNumber,
        storeName: targetRecord.order.storeName,
        storeCode: targetRecord.order.storeCode,
        totalValue: targetRecord.order.totalValue,
        totalUnits: targetRecord.order.totalUnits,
        erasedReason: targetRecord.reason,
        managerNote: proof.managerNote.trim(),
        proofImageName: proof.imageName.trim() || 'manager-approval.jpg',
        proofImageDataUrl: proof.imageDataUrl,
      };

      setState((prev) => ({
        ...prev,
        erasedOrders: prev.erasedOrders.filter((r) => r.id !== erasedId),
        erasedDeletionLogs: [logEntry, ...prev.erasedDeletionLogs].slice(0, 25),
        lastSyncedAt: now,
      }));

      notify(
        `Permanently erased ${targetRecord.order.orderNumber}`,
        'Manager chat confirmation screenshot saved in Approved Deletion Log.',
        'info'
      );
      return true;
    },
    [state.erasedOrders, notify]
  );

  const reviewOrderEvidence = useCallback(
    (orderId: string, decision: 'Valid' | 'Invalid', note?: string) => {
      const cleanedNote = note?.trim() || '';
      const target = state.orders.find((o) => o.id === orderId);
      if (!target || !target.approvalEvidenceImageUrl) return;
      if (decision === 'Invalid' && !cleanedNote) {
        notify(
          'Reason required',
          'Add a note explaining why the evidence photo is invalid.',
          'warning'
        );
        return;
      }
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((ord) => {
          if (ord.id !== orderId) return ord;
          return {
            ...ord,
            evidenceStatus: decision,
            evidenceReviewNote:
              cleanedNote ||
              (decision === 'Valid' ? 'Evidence verified by warehouse.' : 'Evidence rejected.'),
            evidenceReviewedAt: now,
            updatedAt: now,
            timeline: [
              ...ord.timeline,
              {
                status: ord.status,
                timestamp: now,
                note:
                  decision === 'Valid'
                    ? `Approval evidence marked Valid.${cleanedNote ? ` ${cleanedNote}` : ''}`
                    : `Approval evidence marked Invalid: ${cleanedNote}`,
                actor: 'Warehouse Admin',
              },
            ],
          };
        }),
        lastSyncedAt: now,
      }));
      notify(
        `Evidence marked ${decision}`,
        `${target.orderNumber} updated for ${target.storeName}.`,
        decision === 'Valid' ? 'success' : 'warning'
      );
    },
    [state.orders, notify]
  );

  const replaceOrderEvidence = useCallback(
    (orderId: string, imageUrl: string, imageName: string): boolean => {
      if (!imageUrl) {
        notify('Select a photo', 'Choose an approval evidence image.', 'warning');
        return false;
      }
      const target = state.orders.find((o) => o.id === orderId);
      if (!target) return false;
      const isInitialUpload = !target.approvalEvidenceImageUrl;
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((ord) => {
          if (ord.id !== orderId) return ord;
          const timelineNote = !ord.approvalEvidenceImageUrl
            ? 'Approval evidence uploaded by requester for warehouse review.'
            : 'Requester uploaded replacement approval evidence photo.';
          return {
            ...ord,
            approvalEvidenceImageUrl: imageUrl,
            approvalEvidenceImageName: imageName.trim() || 'approval-evidence.jpg',
            approvalEvidenceUploadedAt: now,
            evidenceStatus: 'Pending Review',
            evidenceReviewNote: undefined,
            evidenceReviewedAt: undefined,
            updatedAt: now,
            timeline: [
              ...ord.timeline,
              {
                status: ord.status,
                timestamp: now,
                note: timelineNote,
                actor: ord.storeName,
              },
            ],
          };
        }),
        lastSyncedAt: now,
      }));
      notify(
        isInitialUpload ? 'Evidence uploaded' : 'Evidence re-uploaded',
        `${target.orderNumber} sent to warehouse for verification.`,
        'success'
      );
      return true;
    },
    [state.orders, notify]
  );

  const upsertInventoryItem = useCallback(
    (payload: Omit<InventoryItem, 'id' | 'updatedAt'> & { id?: string }) => {
      const now = new Date().toISOString();
      const normalizedSku = payload.sku.trim().toUpperCase();
      setState((prev) => {
        let nextInventory: InventoryItem[];
        if (payload.id) {
          nextInventory = prev.inventory.map((i) =>
            i.id === payload.id
              ? { ...i, ...payload, sku: normalizedSku, updatedAt: now }
              : i
          );
        } else {
          const existingBySku = prev.inventory.find(
            (i) => i.sku.toUpperCase() === normalizedSku
          );
          if (existingBySku) {
            nextInventory = prev.inventory.map((i) =>
              i.id === existingBySku.id
                ? { ...i, ...payload, sku: normalizedSku, updatedAt: now }
                : i
            );
          } else {
            nextInventory = [
              {
                ...payload,
                sku: normalizedSku,
                id: makeId('inv'),
                updatedAt: now,
              },
              ...prev.inventory,
            ];
          }
        }
        const autoLog = createAutoCsvEntry(
          nextInventory,
          prev.settings,
          'Auto-CSV (Stock Adjustment)'
        );

        const prevItem = payload.id
          ? prev.inventory.find((i) => i.id === payload.id)
          : prev.inventory.find((i) => i.sku.toUpperCase() === normalizedSku);
        const savedItem = nextInventory.find((i) => i.sku.toUpperCase() === normalizedSku);
        const shouldNotifyStores =
          prev.settings.notifyStoresOnStockChange &&
          savedItem &&
          savedItem.stockQty > 0 &&
          (!prevItem || prevItem.stockQty <= 0 || savedItem.stockQty > prevItem.stockQty);

        const newAlerts: WhatsAppNotification[] = shouldNotifyStores
          ? prev.stores
              .filter((s) => s.status === 'Active')
              .map((s) => ({
                id: makeId('wa'),
                kind: 'stock_availability' as const,
                recipientLabel: `${s.name} (${s.code})`,
                recipientPhone: s.phone,
                storeId: s.id,
                subject: `Stock available: ${savedItem.name}`,
                message: formatStockAvailabilityMessage(
                  [savedItem],
                  prev.settings,
                  s.name,
                  prevItem ? 'Restock Availability Update' : 'New Stock Available'
                ),
                status: 'Pending' as const,
                createdAt: now,
              }))
          : [];

        return {
          ...prev,
          inventory: nextInventory,
          exportLogs: autoLog ? [autoLog, ...prev.exportLogs].slice(0, 20) : prev.exportLogs,
          notifications:
            newAlerts.length > 0
              ? [...newAlerts, ...prev.notifications].slice(0, 60)
              : prev.notifications,
          lastSyncedAt: now,
        };
      });
      notify(payload.id ? 'SKU updated' : 'SKU added', normalizedSku, 'success');
    },
    [createAutoCsvEntry, notify]
  );

  const adjustStockQty = useCallback(
    (itemId: string, newQty: number) => {
      const clamped = Math.max(0, Math.round(newQty));
      const now = new Date().toISOString();
      setState((prev) => {
        const current = prev.inventory.find((i) => i.id === itemId);
        if (!current || current.stockQty === clamped) return prev;
        const nextInventory = prev.inventory.map((i) =>
          i.id === itemId ? { ...i, stockQty: clamped, updatedAt: now } : i
        );
        const autoLog = createAutoCsvEntry(
          nextInventory,
          prev.settings,
          'Auto-CSV (Stock Adjustment)'
        );
        return {
          ...prev,
          inventory: nextInventory,
          exportLogs: autoLog ? [autoLog, ...prev.exportLogs].slice(0, 20) : prev.exportLogs,
          lastSyncedAt: now,
        };
      });
    },
    [createAutoCsvEntry]
  );

  const deleteInventoryItem = useCallback(
    (itemId: string) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const nextInventory = prev.inventory.filter((i) => i.id !== itemId);
        const autoLog = createAutoCsvEntry(
          nextInventory,
          prev.settings,
          'Auto-CSV (Stock Adjustment)'
        );
        return {
          ...prev,
          inventory: nextInventory,
          exportLogs: autoLog ? [autoLog, ...prev.exportLogs].slice(0, 20) : prev.exportLogs,
          lastSyncedAt: now,
        };
      });
      notify('SKU removed', 'Warehouse inventory updated.', 'info');
    },
    [createAutoCsvEntry, notify]
  );

  const applyInventoryImport = useCallback(
    (rows: InventoryImportRow[], mode: 'merge' | 'replace') => {
      const now = new Date().toISOString();
      setState((prev) => {
        let nextInventory: InventoryItem[];
        if (mode === 'replace') {
          nextInventory = rows.map((r) => ({
            id: makeId('inv'),
            sku: r.sku,
            name: r.name,
            category: r.category,
            unit: r.unit,
            stockQty: r.stockQty,
            reorderLevel: r.reorderLevel,
            unitPrice: r.unitPrice,
            binLocation: r.binLocation,
            genericCode: r.genericCode,
            brand: r.brand,
            zoneCodes: r.zoneCodes,
            totalQty: r.totalQty,
            allocatedQty: r.allocatedQty,
            inProcessQty: r.inProcessQty,
            location: r.location,
            mcLv2: r.mcLv2,
            mcLv3: r.mcLv3,
            mcLv4: r.mcLv4,
            updatedAt: now,
          }));
        } else {
          const map = new Map(prev.inventory.map((i) => [i.sku.toUpperCase(), i]));
          for (const r of rows) {
            const existing = map.get(r.sku.toUpperCase());
            if (existing) {
              map.set(r.sku.toUpperCase(), {
                ...existing,
                name: r.name,
                category: r.category,
                unit: r.unit,
                stockQty: r.stockQty,
                reorderLevel: r.reorderLevel,
                unitPrice: r.unitPrice,
                binLocation: r.binLocation,
                genericCode: r.genericCode ?? existing.genericCode,
                brand: r.brand ?? existing.brand,
                zoneCodes: r.zoneCodes ?? existing.zoneCodes,
                totalQty: r.totalQty ?? existing.totalQty,
                allocatedQty: r.allocatedQty ?? existing.allocatedQty,
                inProcessQty: r.inProcessQty ?? existing.inProcessQty,
                location: r.location ?? existing.location,
                mcLv2: r.mcLv2 ?? existing.mcLv2,
                mcLv3: r.mcLv3 ?? existing.mcLv3,
                mcLv4: r.mcLv4 ?? existing.mcLv4,
                updatedAt: now,
              });
            } else {
              map.set(r.sku.toUpperCase(), {
                id: makeId('inv'),
                sku: r.sku,
                name: r.name,
                category: r.category,
                unit: r.unit,
                stockQty: r.stockQty,
                reorderLevel: r.reorderLevel,
                unitPrice: r.unitPrice,
                binLocation: r.binLocation,
                genericCode: r.genericCode,
                brand: r.brand,
                zoneCodes: r.zoneCodes,
                totalQty: r.totalQty,
                allocatedQty: r.allocatedQty,
                inProcessQty: r.inProcessQty,
                location: r.location,
                mcLv2: r.mcLv2,
                mcLv3: r.mcLv3,
                mcLv4: r.mcLv4,
                updatedAt: now,
              });
            }
          }
          nextInventory = Array.from(map.values());
        }

        const autoLog = createAutoCsvEntry(
          nextInventory,
          prev.settings,
          'Auto-CSV (Inventory Upload)'
        );

        const prevBySku = new Map(prev.inventory.map((i) => [i.sku.toUpperCase(), i]));
        const restockedItems = nextInventory.filter((item) => {
          const previous = prevBySku.get(item.sku.toUpperCase());
          return (
            item.stockQty > 0 &&
            (!previous || previous.stockQty <= 0 || item.stockQty > previous.stockQty)
          );
        });

        const newAlerts: WhatsAppNotification[] =
          prev.settings.notifyStoresOnStockChange && restockedItems.length > 0
            ? prev.stores
                .filter((s) => s.status === 'Active')
                .map((s) => ({
                  id: makeId('wa'),
                  kind: 'stock_availability' as const,
                  recipientLabel: `${s.name} (${s.code})`,
                  recipientPhone: s.phone,
                  storeId: s.id,
                  subject: `${restockedItems.length} SKU${restockedItems.length === 1 ? '' : 's'} updated/available`,
                  message: formatStockAvailabilityMessage(
                    restockedItems,
                    prev.settings,
                    s.name,
                    'Warehouse Inventory Restocked'
                  ),
                  status: 'Pending' as const,
                  createdAt: now,
                }))
            : [];

        return {
          ...prev,
          inventory: nextInventory,
          exportLogs: autoLog ? [autoLog, ...prev.exportLogs].slice(0, 20) : prev.exportLogs,
          notifications:
            newAlerts.length > 0
              ? [...newAlerts, ...prev.notifications].slice(0, 60)
              : prev.notifications,
          lastSyncedAt: now,
        };
      });

      const created = rows.filter((r) => r.action === 'create').length;
      const updated = rows.filter((r) => r.action === 'update').length;
      notify(
        'Inventory synced from spreadsheet',
        `${created} added · ${updated} updated · ${rows.length} total processed`,
        'success'
      );
    },
    [createAutoCsvEntry, notify]
  );

  const upsertStore = useCallback(
    (payload: Omit<StoreBranch, 'id' | 'createdAt'> & { id?: string }): StoreBranch | null => {
      const now = new Date().toISOString();
      const code = payload.code.trim().toUpperCase();
      const name = payload.name.trim();
      if (!code || !name) return null;

      let result: StoreBranch | null = null;
      if (payload.id) {
        const existing = state.stores.find((s) => s.id === payload.id);
        result = existing
          ? { ...existing, ...payload, code, name }
          : {
              ...payload,
              code,
              name,
              id: payload.id,
              createdAt: now,
            };
      } else {
        result = {
          ...payload,
          code,
          name,
          id: makeId('str'),
          createdAt: now,
        };
      }

      setState((prev) => {
        let nextStores: StoreBranch[];
        if (payload.id) {
          nextStores = prev.stores.map((s) =>
            s.id === payload.id ? { ...s, ...payload, code, name } : s
          );
        } else {
          nextStores = [...prev.stores, result!];
        }
        return {
          ...prev,
          stores: nextStores,
          activeStoreId: prev.activeStoreId || nextStores[0]?.id || '',
          lastSyncedAt: now,
        };
      });
      notify(payload.id ? 'Store updated' : 'Store registered', name, 'success');
      return result;
    },
    [state.stores, notify]
  );

  const deleteStore = useCallback(
    (storeId: string) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const nextStores = prev.stores.filter((s) => s.id !== storeId);
        return {
          ...prev,
          stores: nextStores,
          activeStoreId:
            prev.activeStoreId === storeId ? nextStores[0]?.id || '' : prev.activeStoreId,
          lastSyncedAt: now,
        };
      });
      notify('Store removed', 'Directory updated.', 'info');
    },
    [notify]
  );

  const applyStoreImport = useCallback(
    (rows: StoreImportRow[], mode: 'merge' | 'replace') => {
      const now = new Date().toISOString();
      setState((prev) => {
        let nextStores: StoreBranch[];
        if (mode === 'replace') {
          nextStores = rows.map((r) => ({
            id: makeId('str'),
            code: r.code,
            name: r.name,
            region: r.region,
            contactName: r.contactName,
            email: r.email,
            phone: r.phone,
            address: r.address,
            status: r.status,
            createdAt: now,
          }));
        } else {
          const byCode = new Map(prev.stores.map((s) => [s.code.toUpperCase(), s]));
          for (const r of rows) {
            const existing = byCode.get(r.code.toUpperCase());
            if (existing) {
              byCode.set(r.code.toUpperCase(), {
                ...existing,
                name: r.name,
                region: r.region,
                contactName: r.contactName,
                email: r.email,
                phone: r.phone,
                address: r.address,
                status: r.status,
              });
            } else {
              byCode.set(r.code.toUpperCase(), {
                id: makeId('str'),
                code: r.code,
                name: r.name,
                region: r.region,
                contactName: r.contactName,
                email: r.email,
                phone: r.phone,
                address: r.address,
                status: r.status,
                createdAt: now,
              });
            }
          }
          nextStores = Array.from(byCode.values());
        }

        return {
          ...prev,
          stores: nextStores,
          activeStoreId: nextStores.some((s) => s.id === prev.activeStoreId)
            ? prev.activeStoreId
            : nextStores[0]?.id || '',
          lastSyncedAt: now,
        };
      });

      const created = rows.filter((r) => r.action === 'create').length;
      const updated = rows.filter((r) => r.action === 'update').length;
      notify(
        'Store directory imported',
        `${created} added · ${updated} updated from spreadsheet`,
        'success'
      );
    },
    [notify]
  );

  const updateSettings = useCallback(
    (patch: Partial<WarehouseSettings>) => {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
        lastSyncedAt: new Date().toISOString(),
      }));
    },
    []
  );

  const clearAllInventory = useCallback(() => {
    const now = new Date().toISOString();
    setState((prev) => {
      const autoLog = createAutoCsvEntry(
        [],
        prev.settings,
        'Auto-CSV (Stock Adjustment)'
      );
      return {
        ...prev,
        inventory: [],
        exportLogs: autoLog ? [autoLog, ...prev.exportLogs].slice(0, 20) : prev.exportLogs,
        lastSyncedAt: now,
      };
    });
    notify('All stock removed', 'Warehouse inventory is now empty.', 'info');
  }, [createAutoCsvEntry, notify]);

  const clearAllStores = useCallback(() => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      stores: [],
      activeStoreId: '',
      lastSyncedAt: now,
    }));
    notify('All stores removed', 'The partner store directory is now empty.', 'info');
  }, [notify]);

  const queueStockBroadcast = useCallback(
    (storeIds: string[], skus: string[], heading = 'Warehouse Stock Availability Update'): number => {
      const selectedItems = state.inventory.filter((i) => skus.includes(i.sku));
      const selectedStores = state.stores.filter((s) => storeIds.includes(s.id));
      if (selectedItems.length === 0 || selectedStores.length === 0) {
        notify('Select stores and items', 'Choose at least one store and one SKU.', 'warning');
        return 0;
      }
      const now = new Date().toISOString();
      const created: WhatsAppNotification[] = selectedStores.map((store) => ({
        id: makeId('wa'),
        kind: 'stock_availability',
        recipientLabel: `${store.name} (${store.code})`,
        recipientPhone: store.phone,
        storeId: store.id,
        subject: `${heading} (${selectedItems.length} SKU${selectedItems.length === 1 ? '' : 's'})`,
        message: formatStockAvailabilityMessage(selectedItems, state.settings, store.name, heading),
        status: 'Pending',
        createdAt: now,
      }));
      setState((prev) => ({
        ...prev,
        notifications: [...created, ...prev.notifications].slice(0, 60),
        lastSyncedAt: now,
      }));
      notify(
        `${created.length} WhatsApp alert${created.length === 1 ? '' : 's'} queued`,
        'Open each alert to send via WhatsApp.',
        'success'
      );
      return created.length;
    },
    [state.inventory, state.stores, state.settings, notify]
  );

  const updateNotificationMessage = useCallback((id: string, message: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, message } : n)),
    }));
  }, []);

  const markNotificationSent = useCallback((id: string) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === id ? { ...n, status: 'Sent', sentAt: now } : n
      ),
      lastSyncedAt: now,
    }));
  }, []);

  const deleteNotification = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.filter((n) => n.id !== id),
    }));
  }, []);

  const clearAllNotifications = useCallback(() => {
    setState((prev) => ({
      ...prev,
      notifications: [],
    }));
    notify('Alert queue cleared', undefined, 'info');
  }, [notify]);

  const resetDemoData = useCallback(() => {
    const initial = buildInitialState();
    setState(initial);
    notify('Sample data restored', 'Inventory, stores, and orders have been reset.', 'info');
  }, [notify]);

  return (
    <WarehouseContext.Provider
      value={{
        ...state,
        toasts,
        setActiveStoreId,
        dismissToast,
        notify,
        placeOrder,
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
