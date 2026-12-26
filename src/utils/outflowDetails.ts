export interface OutflowItemRow {
  orderId: string;
  orderType: string;
  status: string;
  storeCode: string;
  storeName: string;
  sku: string;
  name: string;
  category: string;
  qty: number;
}

const ACTIVE_STATUSES = new Set([
  'Pending',
  'Checking',
  'Manager Approval',
  'Delivered',
]);

export function buildOutflowItemRows(orders: any[]): OutflowItemRow[] {
  const rows: OutflowItemRow[] = [];

  for (const order of orders || []) {
    if (!ACTIVE_STATUSES.has(order?.status)) continue;

    for (const item of order?.items || []) {
      rows.push({
        orderId: String(order.id || ''),
        orderType: String(order.type || 'EA'),
        status: String(order.status || ''),
        storeCode: String(order.storeCode || ''),
        storeName: String(order.storeName || ''),
        sku: String(item.sku || ''),
        name: String(item.name || ''),
        category: String(item.category || 'Uncategorized').trim(),
        qty: Number(item.qty) || 0,
      });
    }
  }

  return rows;
}
