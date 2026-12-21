import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  Upload,
  Download,
  FileSpreadsheet,
  Plus,
  Trash2,
  X,
  MessageSquare,
} from 'lucide-react';
import { InventoryImportRow, InventoryItem } from '../types';
import { useWarehouse } from '../context/WarehouseContext';
import {
  formatCurrency,
  formatTimestamp,
  getStockStatus,
  isIdrSymbol,
} from '../utils/format';
import {
  downloadInventoryTemplateXls,
  exportInventoryCsv,
  exportInventoryXls,
  mapInventoryImportRows,
  parseSpreadsheetFile,
  parseSpreadsheetText,
} from '../utils/spreadsheet';
import { InventoryImportModal } from './InventoryImportModal';
import { Pagination } from './Pagination';
import {
  DateRangeFilter,
  DateRangeValue,
  DEFAULT_DATE_RANGE,
  isDateFilterActive,
  matchesDateRange,
} from './DateRangeFilter';

const ATTACHED_TEMPLATE_URL = '/assets/aistudio/export_by_bin_19122026_204506_971e7796.csv';
const ATTACHED_TEMPLATE_NAME = 'export_by_bin_19122026_204506.csv';
const EXPORT_LOG_PAGE_SIZE = 5;
const LOW_STOCK_THRESHOLD = 5;

function isLowStockItem(item: InventoryItem): boolean {
  return item.stockQty > 0 && item.stockQty < LOW_STOCK_THRESHOLD;
}

interface InventoryViewProps {
  onNotifyStores?: () => void;
}

export function InventoryView({ onNotifyStores }: InventoryViewProps) {
  const {
    inventory,
    exportLogs,
    settings,
    upsertInventoryItem,
    adjustStockQty,
    deleteInventoryItem,
    applyInventoryImport,
    recordExportLog,
    downloadExportLogCsv,
    updateSettings,
    notify,
  } = useWarehouse();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [isDragging, setIsDragging] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [exportPage, setExportPage] = useState(1);
  const [exportDateRange, setExportDateRange] = useState<DateRangeValue>(DEFAULT_DATE_RANGE);
  const [isLoadingTemplate, setIsLoadingTemplate] = useState(false);

  const [importPreview, setImportPreview] = useState<{
    filename: string;
    rows: InventoryImportRow[];
    rawRowCount: number;
  } | null>(null);

  const [skuModalOpen, setSkuModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [formState, setFormState] = useState({
    sku: '',
    name: '',
    category: 'General',
    unit: 'Unit',
    stockQty: '0',
    reorderLevel: String(LOW_STOCK_THRESHOLD),
    unitPrice: '0',
    binLocation: '',
  });

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((item) => {
      if (stockFilter === 'low' && !isLowStockItem(item)) {
        return false;
      }
      if (stockFilter === 'out' && item.stockQty > 0) return false;
      if (!q) return true;
      return (
        item.sku.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.binLocation.toLowerCase().includes(q) ||
        (item.brand || '').toLowerCase().includes(q) ||
        (item.genericCode || '').toLowerCase().includes(q) ||
        (item.zoneCodes || '').toLowerCase().includes(q) ||
        (item.location || '').toLowerCase().includes(q)
      );
    });
  }, [inventory, search, stockFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const visibleItems = filteredItems.slice((safePage - 1) * pageSize, safePage * pageSize);

  const filteredExportLogs = useMemo(
    () => exportLogs.filter((entry) => matchesDateRange(entry.timestamp, exportDateRange)),
    [exportLogs, exportDateRange]
  );

  const totalExportPages = Math.max(1, Math.ceil(filteredExportLogs.length / EXPORT_LOG_PAGE_SIZE));
  const safeExportPage = Math.min(exportPage, totalExportPages);
  const visibleExportLogs = filteredExportLogs.slice(
    (safeExportPage - 1) * EXPORT_LOG_PAGE_SIZE,
    safeExportPage * EXPORT_LOG_PAGE_SIZE
  );

  const openPreviewFromRawRows = (filename: string, rawRows: Record<string, unknown>[]) => {
    const mapped = mapInventoryImportRows(rawRows,
