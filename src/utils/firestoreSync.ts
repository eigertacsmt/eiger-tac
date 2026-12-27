import {
  ref,
  onValue,
  set,
  update,
  remove,
  get,
  type Unsubscribe,
} from 'firebase/database';
import { rtdb } from '../firebase';
import type {
  InventoryItem,
  StockMovementLog,
  StockOrder,
  StoreBranch,
  WarehouseSettings,
} from '../types';

const INVENTORY_PATH = 'inventory';
const ORDERS_PATH = 'orders';
const STORES_PATH = 'stores';
const SETTINGS_PATH = 'settings/warehouse';
const STOCK_MOVEMENTS_PATH = 'stock_movements';

const MAX_CLOUD_MOVEMENTS = 500;
// Batas aman string base64/data URL di RTDB agar tidak membengkakkan Downloads
const MAX_INLINE_DATA_URL_CHARS = 120_000;

function sanitizeKey(raw: string): string {
  return raw.replace(/[.#$[\]/]/g, '_');
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) clean[key] = value;
  }
  return clean as Partial<T>;
}

function sanitizeOrderForCloud(order: StockOrder, docId: string): Record<string, unknown> {
  const rawUrl = order.approvalEvidenceImageUrl;
  const isOversizedDataUrl =
    typeof rawUrl === 'string' &&
    rawUrl.startsWith('data:') &&
    rawUrl.length > MAX_INLINE_DATA_URL_CHARS;

  const payload: Record<string, unknown> = {
    ...order,
    id: docId,
  };

  if (isOversizedDataUrl) {
    delete payload.approvalEvidenceImageUrl;
    payload.evidenceStorageSkipped = true;
  }

  return stripUndefined(payload);
}

export function subscribeInventory(
  onData: (items: InventoryItem[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, INVENTORY_PATH),
    (snapshot) => {
      const val = snapshot.val() as Record<string, InventoryItem> | null;
      if (!val) {
        onData([]);
        return;
      }
      onData(Object.entries(val).map(([key, data]) => ({ ...data, id: data.id || key })));
    },
    (err) => {
      console.error('[RTDB] inventory listener error:', err);
      onError?.(err);
    }
  );
}

export async function fetchInventoryOnce(): Promise<InventoryItem[]> {
  const snap = await get(ref(rtdb, INVENTORY_PATH));
  const val = snap.val() as Record<string, InventoryItem> | null;
  if (!val) return [];
  return Object.entries(val).map(([key, data]) => ({ ...data, id: data.id || key }));
}

export function subscribeOrders(
  onData: (orders: StockOrder[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, ORDERS_PATH),
    (snapshot) => {
      const val = snapshot.val() as Record<string, StockOrder> | null;
      if (!val) {
        onData([]);
        return;
      }
      const orders = Object.entries(val).map(([key, data]) => ({ ...data, id: data.id || key }));
      orders.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(orders);
    },
    (err) => {
      console.error('[RTDB] orders listener error:', err);
      onError?.(err);
    }
  );
}

export function subscribeStores(
  onData: (stores: StoreBranch[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, STORES_PATH),
    (snapshot) => {
      const val = snapshot.val() as Record<string, StoreBranch> | null;
      if (!val) {
        onData([]);
        return;
      }
      const stores = Object.entries(val).map(([key, data]) => ({ ...data, id: data.id || key }));
      stores.sort((a, b) => (a.code || a.name).localeCompare(b.code || b.name));
      onData(stores);
    },
    (err) => {
      console.error('[RTDB] stores listener error:', err);
      onError?.(err);
    }
  );
}

export function subscribeSettings(
  onData: (settings: Partial<WarehouseSettings> | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, SETTINGS_PATH),
    (snapshot) => {
      onData((snapshot.val() as Partial<WarehouseSettings> | null) ?? null);
    },
    (err) => {
      console.error('[RTDB] settings listener error:', err);
      onError?.(err);
    }
  );
}

export function subscribeStockMovements(
  onData: (movements: StockMovementLog[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, STOCK_MOVEMENTS_PATH),
    (snapshot) => {
      const val = snapshot.val() as Record<string, StockMovementLog> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list = Object.entries(val).map(([key, data]) => ({
        ...data,
        id: data.id || key,
      }));
      list.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
      onData(list.slice(0, MAX_CLOUD_MOVEMENTS));
    },
    (err) => {
      console.error('[RTDB] stock_movements listener error:', err);
      onError?.(err);
    }
  );
}

export async function saveSettingsToCloud(settings: WarehouseSettings): Promise<void> {
  await set(
    ref(rtdb, SETTINGS_PATH),
    stripUndefined(settings as unknown as Record<string, unknown>)
  );
}

export async function saveInventoryItemToCloud(item: InventoryItem): Promise<void> {
  const docId = sanitizeKey(item.id || item.sku);
  await set(ref(rtdb, `${INVENTORY_PATH}/${docId}`), stripUndefined({ ...item, id: docId }));
}

export async function deleteInventoryItemFromCloud(itemId: string): Promise<void> {
  await remove(ref(rtdb, `${INVENTORY_PATH}/${sanitizeKey(itemId)}`));
}

export async function clearInventoryFromCloud(): Promise<void> {
  await remove(ref(rtdb, INVENTORY_PATH));
}

export async function syncInventoryBatchToCloud(items: InventoryItem[]): Promise<void> {
  if (items.length === 0) return;
  const updates: Record<string, unknown> = {};
  for (const item of items) {
    const docId = sanitizeKey(item.id || item.sku);
    updates[`${INVENTORY_PATH}/${docId}`] = stripUndefined({ ...item, id: docId });
  }
  await update(ref(rtdb), updates);
}

export async function saveOrderToCloud(order: StockOrder): Promise<void> {
  const docId = sanitizeKey(order.id);
  await set(ref(rtdb, `${ORDERS_PATH}/${docId}`), sanitizeOrderForCloud(order, docId));
}

export async function updateOrderFieldsInCloud(
  orderId: string,
  patch: Partial<StockOrder>
): Promise<void> {
  const docId = sanitizeKey(orderId);
  const cleanPatch = stripUndefined(patch as Record<string, unknown>);
  if (Object.keys(cleanPatch).length === 0) return;
  await update(ref(rtdb, `${ORDERS_PATH}/${docId}`), cleanPatch);
}

export async function deleteOrderFromCloud(orderId: string): Promise<void> {
  await remove(ref(rtdb, `${ORDERS_PATH}/${sanitizeKey(orderId)}`));
}

export async function saveStoreToCloud(store: StoreBranch): Promise<void> {
  const docId = sanitizeKey(store.id);
  await set(ref(rtdb, `${STORES_PATH}/${docId}`), stripUndefined({ ...store, id: docId }));
}

export async function deleteStoreFromCloud(storeId: string): Promise<void> {
  await remove(ref(rtdb, `${STORES_PATH}/${sanitizeKey(storeId)}`));
}

export async function syncStoresBatchToCloud(stores: StoreBranch[]): Promise<void> {
  if (stores.length === 0) return;
  const updates: Record<string, unknown> = {};
  for (const store of stores) {
    const docId = sanitizeKey(store.id);
    updates[`${STORES_PATH}/${docId}`] = stripUndefined({ ...store, id: docId });
  }
  await update(ref(rtdb), updates);
}

export async function saveStockMovementToCloud(entry: StockMovementLog): Promise<void> {
  const docId = sanitizeKey(entry.id);
  await set(
    ref(rtdb, `${STOCK_MOVEMENTS_PATH}/${docId}`),
    stripUndefined({ ...entry, id: docId })
  );
}

export async function syncStockMovementsBatchToCloud(
  entries: StockMovementLog[]
): Promise<void> {
  if (entries.length === 0) return;
  const updates: Record<string, unknown> = {};
  for (const entry of entries.slice(0, MAX_CLOUD_MOVEMENTS)) {
    const docId = sanitizeKey(entry.id);
    updates[`${STOCK_MOVEMENTS_PATH}/${docId}`] = stripUndefined({ ...entry, id: docId });
  }
  await update(ref(rtdb), updates);
}

export async function clearStockMovementsFromCloud(): Promise<void> {
  await remove(ref(rtdb, STOCK_MOVEMENTS_PATH));
}
