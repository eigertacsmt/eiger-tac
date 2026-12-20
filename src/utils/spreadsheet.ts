import * as XLSX from 'xlsx';
import {
  InventoryItem,
  InventoryImportRow,
  StoreBranch,
  StoreImportRow,
  StockOrder,
} from '../types';

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getRowValue(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const candidate of candidates) {
    const target = normalizeKey(candidate);
    const match = entries.find(([k]) => normalizeKey(k) === target);
    if (match && match[1] !== undefined && match[1] !== null) {
      return String(match[1]).trim();
    }
  }
  return '';
}

function parseNumber(val: string, fallback = 0): number {
  const cleaned = val.replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function csvEscape(val: string | number | boolean | undefined | null): string {
  const s = val === undefined || val === null ? '' : String(val);
  if (s.includes('"') || s.includes(',') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function triggerFileDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatDateStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}_${hh}${mm}`;
}

export function buildInventoryCsv(items: InventoryItem[]): string {
  const headers = [
    'SKU',
    'Product Name',
    'Generic Code',
    'Category',
    'Brand',
    'Unit',
    'Stock Qty',
    'Allocated Qty',
    'Reorder Level',
    'Unit Price',
    'Bin Location',
    'Zone Code',
    'Location',
    'Status',
    'Last Updated',
  ];
  const rows = items.map((item) => {
    const status =
      item.stockQty <= 0
        ? 'Out of Stock'
        : item.stockQty <= item.reorderLevel
          ? 'Low Stock'
          : 'In Stock';
    return [
      item.sku,
      item.name,
      item.genericCode || '',
      item.category,
      item.brand || '',
      item.unit,
      item.stockQty,
      item.allocatedQty ?? 0,
      item.reorderLevel,
      Number.isInteger(item.unitPrice) ? item.unitPrice : item.unitPrice.toFixed(2),
      item.binLocation,
      item.zoneCodes || '',
      item.location || '',
      status,
      item.updatedAt,
    ]
      .map(csvEscape)
      .join(',');
  });
  return [headers.map(csvEscape).join(','), ...rows].join('\r\n');
}

export function exportInventoryCsv(items: InventoryItem[], customFilename?: string) {
  const filename = customFilename || `warehouse-inventory-${formatDateStamp()}.csv`;
  const csv = buildInventoryCsv(items);
  triggerFileDownload(csv, filename, 'text/csv;charset=utf-8;');
  return { filename, csv };
}

export function exportInventoryXls(items: InventoryItem[], customFilename?: string) {
  const filename = customFilename || `warehouse-inventory-${formatDateStamp()}.xls`;
  const data = items.map((item) => ({
    SKU: item.sku,
    'Product Name': item.name,
    'Generic Code': item.genericCode || '',
    Category: item.category,
    Brand: item.brand || '',
    Unit: item.unit,
    'Stock Qty': item.stockQty,
    'Allocated Qty': item.allocatedQty ?? 0,
    'Reorder Level': item.reorderLevel,
    'Unit Price': Number.isInteger(item.unitPrice)
      ? item.unitPrice
      : Number(item.unitPrice.toFixed(2)),
    'Bin Location': item.binLocation,
    'Zone Code': item.zoneCodes || '',
    Location: item.location || '',
  }));
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(data);
  ws['!cols'] = [
    { wch: 15 },
    { wch: 38 },
    { wch: 14 },
    { wch: 15 },
    { wch: 10 },
    { wch: 10 },
    { wch: 11 },
    { wch: 13 },
    { wch: 13 },
    { wch: 11 },
    { wch: 24 },
    { wch: 20 },
    { wch: 32 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Inventory');
  XLSX.writeFile(wb, filename, { bookType: 'biff8' });
  return { filename };
}

export function downloadInventoryTemplateXls() {
  const sample = [
    {
      'SKU Name': 'BRAVO ADMIN POUCH, BLK, 1L',
      'SKU Code': '910007808001',
      'Generic Code': '910007808',
      'Bin Code': 'SB-01-00-00',
      'Zone Code': 'Sales Area',
      'MC LV 2': 'TACTICAL',
      'MC LV 3': 'BAGS',
      'MC LV 4': 'POUCH',
      Brand: 'EIGER',
      'Bin Status': 'active',
      'Bin Category': 'saleable goods',
      'Total Qty': 2,
      'Available Qty': 2,
      'Allocated Qty': 0,
      'In Process Qty': 0,
      Location: '2397 - EIGER Tactical Store Sumatera',
    },
    {
      'SKU Name': 'BRAVO ADMIN POUCH, BLK, 1L',
      'SKU Code': '910007808001',
      'Generic Code': '910007808',
      'Bin Code': 'WA-07-01-02',
      'Zone Code': 'Warehouse',
      'MC LV 2': 'TACTICAL',
      'MC LV 3': 'BAGS',
      'MC LV 4': 'POUCH',
      Brand: 'EIGER',
      'Bin Status': 'active',
      'Bin Category': 'saleable goods',
      'Total Qty': 10,
      'Available Qty': 10,
      'Allocated Qty': 0,
      'In Process Qty': 0,
      Location: '2397 - EIGER Tactical Store Sumatera',
    },
    {
      'SKU Name': 'WOMENS STRYKER 4" SHORT 1.0, KHK, 31',
      'SKU Code': '910009013023',
      'Generic Code': '910009013',
      'Bin Code': 'WA-03-02-02',
      'Zone Code': 'Warehouse',
      'MC LV 2': 'TACTICAL',
      'MC LV 3': 'APPAREL',
      'MC LV 4': 'SHORTS',
      Brand: 'EIGER',
      'Bin Status': 'active',
      'Bin Category': 'saleable goods',
      'Total Qty': 5,
      'Available Qty': 4,
      'Allocated Qty': 1,
      'In Process Qty': 0,
      Location: '2397 - EIGER Tactical Store Sumatera',
    },
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sample);
  ws['!cols'] = [
    { wch: 36 },
    { wch: 15 },
    { wch: 13 },
    { wch: 14 },
    { wch: 13 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 10 },
    { wch: 11 },
    { wch: 15 },
    { wch: 10 },
    { wch: 13 },
    { wch: 13 },
    { wch: 14 },
    { wch: 34 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'ExportByBin');
  XLSX.writeFile(wb, 'stockledger-bin-inventory-template.xls', { bookType: 'biff8' });
}

export async function parseSpreadsheetFile(file: File): Promise<Record<string, unknown>[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('The uploaded file contains no readable worksheet.');
  }
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });
  return rows;
}

export function parseSpreadsheetText(text: string): Record<string, unknown>[] {
  const workbook = XLSX.read(text, { type: 'string' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('The spreadsheet contains no readable worksheet.');
  }
  const sheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });
}

function hasHeaderKey(row: Record<string, unknown>, candidates: string[]): boolean {
  const normalizedKeys = new Set(Object.keys(row).map(normalizeKey));
  return candidates.some((c) => normalizedKeys.has(normalizeKey(c)));
}

function isMeaningfulCategoryText(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed || trimmed === '-') return false;
  if (/^\d+(\.\d+)?$/.test(trimmed)) return false;
  return true;
}

function toDisplayCase(val: string): string {
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed)) {
    return trimmed
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }
  return trimmed;
}

function cleanOptionalText(val: string): string {
  const trimmed = val.trim();
  if (!trimmed || trimmed === '-') return '';
  return trimmed;
}

export function mapInventoryImportRows(
  rawRows: Record<string, unknown>[],
  existing: InventoryItem[],
  defaultReorder: number
): InventoryImportRow[] {
  const existingBySku = new Map(existing.map((i) => [i.sku.trim().toUpperCase(), i]));

  interface SkuBucket {
    sku: string;
    name: string;
    category: string;
    unit: string;
    hasQtyValue: boolean;
    availSum: number;
    hasTotalValue: boolean;
    totalSum: number;
    hasAllocatedValue: boolean;
    allocatedSum: number;
    hasInProcessValue: boolean;
    inProcessSum: number;
    reorderLevel?: number;
    unitPrice?: number;
    bins: Set<string>;
    zones: Set<string>;
    genericCode: string;
    brand: string;
    location: string;
    mcLv2: string;
    mcLv3: string;
    mcLv4: string;
    rowCount: number;
  }

  const buckets = new Map<string, SkuBucket>();
  const sampleRow = rawRows[0] || {};
  const isBinExportFormat =
    hasHeaderKey(sampleRow, ['SKU Code']) ||
    hasHeaderKey(sampleRow, ['Bin Code']) ||
    hasHeaderKey(sampleRow, ['Available Qty']);

  for (const row of rawRows) {
    const sku = getRowValue(row, [
      'SKU Code',
      'SKU',
      'Item Code',
      'Code',
      'Product Code',
      'Part Number',
    ]).toUpperCase();
    const name = getRowValue(row, [
      'SKU Name',
      'Product Name',
      'Name',
      'Item Name',
      'Description',
      'Title',
    ]);
    if (!sku && !name) continue;
    if (!sku) continue;

    const prev = existingBySku.get(sku);
    const hasBinCodeColumn = hasHeaderKey(row, ['Bin Code', 'Bin Location', 'Bin', 'Shelf', 'Aisle']);
    const binCode = hasBinCodeColumn
      ? getRowValue(row, ['Bin Code', 'Bin Location', 'Bin', 'Shelf', 'Aisle'])
      : getRowValue(row, ['Location']);
    const locationVal = hasBinCodeColumn ? cleanOptionalText(getRowValue(row, ['Location'])) : '';
    const zoneVal = cleanOptionalText(getRowValue(row, ['Zone Code', 'Zone']));
    const genericCode = cleanOptionalText(getRowValue(row, ['Generic Code']));
    const brand = cleanOptionalText(getRowValue(row, ['Brand']));
    const mcLv2 = cleanOptionalText(getRowValue(row, ['MC LV 2', 'MC LV2']));
    const mcLv3 = cleanOptionalText(getRowValue(row, ['MC LV 3', 'MC LV3']));
    const mcLv4 = cleanOptionalText(getRowValue(row, ['MC LV 4', 'MC LV4']));

    const explicitCategory = getRowValue(row, ['Category', 'Group', 'Department', 'Type']);
    const derivedCategory = isMeaningfulCategoryText(explicitCategory)
      ? toDisplayCase(explicitCategory)
      : isMeaningfulCategoryText(mcLv3)
        ? toDisplayCase(mcLv3)
        : isMeaningfulCategoryText(mcLv4)
          ? toDisplayCase(mcLv4)
          : isMeaningfulCategoryText(mcLv2)
            ? toDisplayCase(mcLv2)
            : '';

    const unitRaw = getRowValue(row, ['Unit', 'UOM', 'Pack Size', 'Packaging']);
    const availRaw = getRowValue(row, [
      'Available Qty',
      'Available',
      'Stock Qty',
      'Stock',
      'Qty',
      'Quantity',
      'On Hand',
      'Count',
      'Total Qty',
    ]);
    const totalRaw = getRowValue(row, ['Total Qty']);
    const allocRaw = getRowValue(row, ['Allocated Qty']);
    const inProcRaw = getRowValue(row, ['In Process Qty']);
    const reorderRaw = getRowValue(row, ['Reorder Level', 'Reorder', 'Min Stock', 'Threshold']);
    const priceRaw = getRowValue(row, ['Unit Price', 'Price', 'Cost', 'Unit Cost', 'Rate']);

    let bucket = buckets.get(sku);
    if (!bucket) {
      bucket = {
        sku,
        name: name || prev?.name || sku,
        category: derivedCategory || prev?.category || 'General',
        unit: unitRaw || prev?.unit || (isBinExportFormat ? 'pcs' : 'Unit'),
        hasQtyValue: false,
        availSum: 0,
        hasTotalValue: false,
        totalSum: 0,
        hasAllocatedValue: false,
        allocatedSum: 0,
        hasInProcessValue: false,
        inProcessSum: 0,
        bins: new Set<string>(),
        zones: new Set<string>(),
        genericCode: genericCode || prev?.genericCode || '',
        brand: brand || prev?.brand || '',
        location: locationVal || prev?.location || '',
        mcLv2: mcLv2 || prev?.mcLv2 || '',
        mcLv3: mcLv3 || prev?.mcLv3 || '',
        mcLv4: mcLv4 || prev?.mcLv4 || '',
        rowCount: 0,
      };
      buckets.set(sku, bucket);
    }

    bucket.rowCount += 1;
    if (!bucket.name && name) bucket.name = name;
    if (bucket.category === 'General' && derivedCategory) bucket.category = derivedCategory;
    if (!bucket.genericCode && genericCode) bucket.genericCode = genericCode;
    if (!bucket.brand && brand) bucket.brand = brand;
    if (!bucket.location && locationVal) bucket.location = locationVal;
    if (!bucket.mcLv2 && mcLv2) bucket.mcLv2 = mcLv2;
    if (!bucket.mcLv3 && mcLv3) bucket.mcLv3 = mcLv3;
    if (!bucket.mcLv4 && mcLv4) bucket.mcLv4 = mcLv4;
    if (unitRaw) bucket.unit = unitRaw;
    if (binCode && binCode !== '-') bucket.bins.add(binCode);
    if (zoneVal) bucket.zones.add(zoneVal);

    if (availRaw !== '') {
      bucket.hasQtyValue = true;
      bucket.availSum += parseNumber(availRaw, 0);
    }
    if (totalRaw !== '') {
      bucket.hasTotalValue = true;
      bucket.totalSum += parseNumber(totalRaw, 0);
    }
    if (allocRaw !== '') {
      bucket.hasAllocatedValue = true;
      bucket.allocatedSum += parseNumber(allocRaw, 0);
    }
    if (inProcRaw !== '') {
      bucket.hasInProcessValue = true;
      bucket.inProcessSum += parseNumber(inProcRaw, 0);
    }
    if (reorderRaw !== '') {
      bucket.reorderLevel = Math.max(0, Math.round(parseNumber(reorderRaw, prev?.reorderLevel ?? defaultReorder)));
    }
    if (priceRaw !== '') {
      bucket.unitPrice = Math.max(0, Number(parseNumber(priceRaw, prev?.unitPrice ?? 0).toFixed(2)));
    }
  }

  const parsed: InventoryImportRow[] = [];
  for (const bucket of buckets.values()) {
    const prev = existingBySku.get(bucket.sku);
    const stockQty = Math.max(
      0,
      Math.round(bucket.hasQtyValue ? bucket.availSum : prev?.stockQty ?? 0)
    );
    const reorderLevel = bucket.reorderLevel ?? prev?.reorderLevel ?? defaultReorder;
    const unitPrice = bucket.unitPrice ?? prev?.unitPrice ?? 0;
    const binLocation =
      bucket.bins.size > 0
        ? Array.from(bucket.bins).join(', ')
        : prev?.binLocation || 'UNASSIGNED';
    const zoneCodes =
      bucket.zones.size > 0 ? Array.from(bucket.zones).join(', ') : prev?.zoneCodes || '';
    const totalQty = bucket.hasTotalValue ? Math.max(0, Math.round(bucket.totalSum)) : prev?.totalQty;
    const allocatedQty = bucket.hasAllocatedValue
      ? Math.max(0, Math.round(bucket.allocatedSum))
      : prev?.allocatedQty;
    const inProcessQty = bucket.hasInProcessValue
      ? Math.max(0, Math.round(bucket.inProcessSum))
      : prev?.inProcessQty;

    let action: InventoryImportRow['action'] = 'create';
    if (prev) {
      const changed =
        prev.name !== bucket.name ||
        prev.category !== bucket.category ||
        prev.unit !== bucket.unit ||
        prev.stockQty !== stockQty ||
        prev.reorderLevel !== reorderLevel ||
        prev.unitPrice !== unitPrice ||
        prev.binLocation !== binLocation ||
        (prev.genericCode || '') !== bucket.genericCode ||
        (prev.brand || '') !== bucket.brand ||
        (prev.zoneCodes || '') !== zoneCodes ||
        (prev.allocatedQty ?? 0) !== (allocatedQty ?? 0) ||
        (prev.location || '') !== bucket.location;
      action = changed ? 'update' : 'unchanged';
    }

    parsed.push({
      sku: bucket.sku,
      name: bucket.name,
      category: bucket.category,
      unit: bucket.unit,
      stockQty,
      reorderLevel,
      unitPrice,
      binLocation,
      genericCode: bucket.genericCode || undefined,
      brand: bucket.brand || undefined,
      zoneCodes: zoneCodes || undefined,
      totalQty,
      allocatedQty,
      inProcessQty,
      location: bucket.location || undefined,
      mcLv2: bucket.mcLv2 || undefined,
      mcLv3: bucket.mcLv3 || undefined,
      mcLv4: bucket.mcLv4 || undefined,
      binRowCount: bucket.rowCount,
      action,
      previousQty: prev?.stockQty,
    });
  }

  return parsed;
}

export function buildStoresCsv(stores: StoreBranch[]): string {
  const headers = [
    'Store Code',
    'Store Name',
    'Region',
    'Contact Person',
    'Email',
    'Phone',
    'Address',
    'Status',
  ];
  const rows = stores.map((s) =>
    [s.code, s.name, s.region, s.contactName, s.email, s.phone, s.address, s.status]
      .map(csvEscape)
      .join(',')
  );
  return [headers.map(csvEscape).join(','), ...rows].join('\r\n');
}

export function exportStoresCsv(stores: StoreBranch[], customFilename?: string) {
  const filename = customFilename || `partner-stores-${formatDateStamp()}.csv`;
  const csv = buildStoresCsv(stores);
  triggerFileDownload(csv, filename, 'text/csv;charset=utf-8;');
  return { filename, csv };
}

export function exportStoresXls(stores: StoreBranch[], customFilename?: string) {
  const filename = customFilename || `partner-stores-${formatDateStamp()}.xls`;
  const data = stores.map((s) => ({
    'Store Code': s.code,
    'Store Name': s.name,
    Region: s.region,
    'Contact Person': s.contactName,
    Email: s.email,
    Phone: s.phone,
    Address: s.address,
    Status: s.status,
  }));
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(data);
  ws['!cols'] = [
    { wch: 13 },
    { wch: 28 },
    { wch: 20 },
    { wch: 20 },
    { wch: 28 },
    { wch: 14 },
    { wch: 30 },
    { wch: 10 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Stores');
  XLSX.writeFile(wb, filename, { bookType: 'biff8' });
  return { filename };
}

export function downloadStoreTemplateXls() {
  const sample = [
    {
      'Store Code': 'STR-006',
      'Store Name': 'Bayside Provisions',
      Region: 'South Bay',
      'Contact Person': 'Elena Rostova',
      Email: 'orders@baysideprovisions.example',
      Phone: '555-0411',
      Address: '390 Bayside Dr',
      Status: 'Active',
    },
    {
      'Store Code': 'STR-007',
      'Store Name': 'Oakridge Market',
      Region: 'Uptown',
      'Contact Person': 'Marcus Hill',
      Email: 'stock@oakridgemarket.example',
      Phone: '555-0478',
      Address: '77 Oakridge Ave',
      Status: 'Active',
    },
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sample);
  ws['!cols'] = [
    { wch: 13 },
    { wch: 28 },
    { wch: 20 },
    { wch: 20 },
    { wch: 28 },
    { wch: 14 },
    { wch: 30 },
    { wch: 10 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'StoresTemplate');
  XLSX.writeFile(wb, 'stockledger-stores-template.xls', { bookType: 'biff8' });
}

export function mapStoreImportRows(
  rawRows: Record<string, unknown>[],
  existing: StoreBranch[]
): StoreImportRow[] {
  const existingByCode = new Map(existing.map((s) => [s.code.trim().toUpperCase(), s]));
  const existingByName = new Map(existing.map((s) => [s.name.trim().toLowerCase(), s]));
  const parsed: StoreImportRow[] = [];
  const seenKeys = new Set<string>();
  let nextNum = existing.length + 1;

  for (const row of rawRows) {
    const rawName = getRowValue(row, ['Store Name', 'Name', 'Branch', 'Branch Name', 'Store', 'Shop Name']);
    let code = getRowValue(row, ['Store Code', 'Code', 'Store ID', 'ID', 'Branch Code']).toUpperCase();
    if (!rawName && !code) continue;

    const matchedByCode = code ? existingByCode.get(code) : undefined;
    const matchedByName = !matchedByCode && rawName ? existingByName.get(rawName.toLowerCase()) : undefined;
    const prev = matchedByCode || matchedByName;

    if (!code) {
      if (prev) {
        code = prev.code;
      } else {
        code = `STR-${String(nextNum).padStart(3, '0')}`;
        nextNum += 1;
      }
    }

    const dedupeKey = code;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const name = rawName || prev?.name || code;
    const region = getRowValue(row, ['Region', 'City', 'Area', 'District', 'Zone']) || prev?.region || 'General';
    const contactName = getRowValue(row, ['Contact Person', 'Contact', 'Manager', 'Owner']) || prev?.contactName || '';
    const email = getRowValue(row, ['Email', 'Email Address', 'Mail']) || prev?.email || '';
    const phone =
      getRowValue(row, ['WhatsApp', 'WhatsApp Number', 'WA', 'Phone', 'Telephone', 'Mobile', 'Tel']) ||
      prev?.phone ||
      '';
    const address = getRowValue(row, ['Address', 'Street', 'Location']) || prev?.address || '';
    const statusRaw = getRowValue(row, ['Status', 'State', 'Active']).toLowerCase();
    const status: 'Active' | 'Paused' =
      statusRaw === 'paused' || statusRaw === 'inactive' || statusRaw === 'disabled'
        ? 'Paused'
        : statusRaw === 'active'
          ? 'Active'
          : prev?.status || 'Active';

    let action: StoreImportRow['action'] = 'create';
    if (prev) {
      const changed =
        prev.name !== name ||
        prev.region !== region ||
        prev.contactName !== contactName ||
        prev.email !== email ||
        prev.phone !== phone ||
        prev.address !== address ||
        prev.status !== status;
      action = changed ? 'update' : 'unchanged';
    }

    parsed.push({
      code,
      name,
      region,
      contactName,
      email,
      phone,
      address,
      status,
      action,
    });
  }

  return parsed;
}

export function exportOrderPackingSlipCsv(order: StockOrder) {
  const headers = ['Order Number', 'Store', 'Status', 'SKU', 'Product Name', 'Unit', 'Qty', 'Unit Price', 'Line Total'];
  const rows = order.items.map((item) =>
    [
      order.orderNumber,
      order.storeName,
      order.status,
      item.sku,
      item.name,
      item.unit,
      item.qty,
      Number.isInteger(item.unitPrice) ? item.unitPrice : item.unitPrice.toFixed(2),
      Number.isInteger(item.qty * item.unitPrice)
        ? item.qty * item.unitPrice
        : (item.qty * item.unitPrice).toFixed(2),
    ]
      .map(csvEscape)
      .join(',')
  );
  const csv = [headers.map(csvEscape).join(','), ...rows].join('\r\n');
  const filename = `packing-slip-${order.orderNumber}.csv`;
  triggerFileDownload(csv, filename, 'text/csv;charset=utf-8;');
}
