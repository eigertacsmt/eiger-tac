import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  writeBatch,
  onSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase';
import type { InventoryItem, StockOrder, StoreBranch } from '../types';

const INVENTORY_COL = 'inventory';
const ORDERS_COL = 'orders';
const STORES_COL = 'stores';
const CHUNK_SIZE = 400; // Aman di bawah batas 500 operasi per batch Firestore

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      clean[key] = value;
    }
  }
  return clean as Partial<T>;
}

// Listener real-time untuk katalog inventory (~960 SKU)
export function subscribeInventory(
  onData: (items: InventoryItem[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, INVENTORY_COL),
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...(d.data() as InventoryItem),
        id: d.id,
      }));
      onData(items);
    },
    (err) => {
      console.error('[Firestore] inventory listener error:', err);
      onError?.(err);
    }
  );
}

// Listener real-time untuk daftar orders
export function subscribeOrders(
  onData: (orders: StockOrder[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, ORDERS_COL),
    (snapshot) => {
      const orders = snapshot.docs.map((d) => ({
        ...(d.data() as StockOrder),
        id: d.id,
      }));
      orders.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(orders);
    },
    (err) => {
      console.error('[Firestore] orders listener error:', err);
      onError?.(err);
    }
  );
}

// Listener real-time untuk daftar partner stores
export function subscribeStores(
  onData: (stores: StoreBranch[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, STORES_COL),
    (snapshot) => {
      const stores = snapshot.docs.map((d) => ({
        ...(d.data() as StoreBranch),
        id: d.id,
      }));
      stores.sort((a, b) => (a.code || a.name).localeCompare(b.code || b.name));
      onData(stores);
    },
    (err) => {
      console.error('[Firestore] stores listener error:', err);
      onError?.(err);
    }
  );
}

// Simpan 1 item inventory ke Firestore
export async function saveInventoryItemToCloud(item: InventoryItem): Promise<void> {
  const docId = item.id || item.sku;
  await setDoc(
    doc(db, INVENTORY_COL, docId),
    stripUndefined({ ...item, id: docId }),
    { merge: true }
  );
}

// Hapus 1 item inventory dari Firestore
export async function deleteInventoryItemFromCloud(itemId: string): Promise<void> {
  await deleteDoc(doc(db, INVENTORY_COL, itemId));
}

// Simpan banyak item inventory sekaligus (chunk 400 dokumen per batch)
export async function syncInventoryBatchToCloud(items: InventoryItem[]): Promise<void> {
  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const chunk = items.slice(i, i + CHUNK_SIZE);
    for (const item of chunk) {
      const docId = item.id || item.sku;
      const ref = doc(collection(db, INVENTORY_COL), docId);
      batch.set(ref, stripUndefined({ ...item, id: docId }), { merge: true });
    }
    await batch.commit();
  }
}

// Simpan / update 1 order ke Firestore
export async function saveOrderToCloud(order: StockOrder): Promise<void> {
  await setDoc(
    doc(db, ORDERS_COL, order.id),
    stripUndefined({ ...order, id: order.id }),
    { merge: true }
  );
}

// Hapus 1 order dari Firestore
export async function deleteOrderFromCloud(orderId: string): Promise<void> {
  await deleteDoc(doc(db, ORDERS_COL, orderId));
}

// Simpan / update 1 store ke Firestore
export async function saveStoreToCloud(store: StoreBranch): Promise<void> {
  await setDoc(
    doc(db, STORES_COL, store.id),
    stripUndefined({ ...store, id: store.id }),
    { merge: true }
  );
}

// Hapus 1 store dari Firestore
export async function deleteStoreFromCloud(storeId: string): Promise<void> {
  await deleteDoc(doc(db, STORES_COL, storeId));
}

// Simpan banyak store sekaligus (chunk 400 dokumen per batch)
export async function syncStoresBatchToCloud(stores: StoreBranch[]): Promise<void> {
  for (let i = 0; i < stores.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    const chunk = stores.slice(i, i + CHUNK_SIZE);
    for (const store of chunk) {
      const ref = doc(collection(db, STORES_COL), store.id);
      batch.set(ref, stripUndefined({ ...store, id: store.id }), { merge: true });
    }
    await batch.commit();
  }
}
