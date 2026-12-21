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
    const mapped = mapInventoryImportRows(rawRows, inventory, LOW_STOCK_THRESHOLD);
    if (mapped.length === 0) {
      notify(
        'No SKU rows found',
        'Ensure your spreadsheet includes a SKU Code (or SKU) column and at least one item row.',
        'warning'
      );
      return;
    }
    setImportPreview({ filename, rows: mapped, rawRowCount: rawRows.length });
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!ext || !['xls', 'xlsx', 'csv'].includes(ext)) {
      notify(
        'Unsupported file type',
        'Please upload an .xls, .xlsx, or .csv spreadsheet.',
        'error'
      );
      return;
    }
    try {
      const rawRows = await parseSpreadsheetFile(file);
      openPreviewFromRawRows(file.name, rawRows);
    } catch (err) {
      notify(
        'Could not read spreadsheet',
        err instanceof Error ? err.message : 'Check the file format and try again.',
        'error'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleLoadAttachedTemplate = async () => {
    setIsLoadingTemplate(true);
    try {
      const res = await fetch(ATTACHED_TEMPLATE_URL);
      if (!res.ok) {
        throw new Error('Attached template CSV could not be loaded.');
      }
      const csvText = await res.text();
      const rawRows = parseSpreadsheetText(csvText);
      openPreviewFromRawRows(ATTACHED_TEMPLATE_NAME, rawRows);
    } catch (err) {
      notify(
        'Could not load attached CSV',
        err instanceof Error ? err.message : 'Please upload the CSV file manually.',
        'error'
      );
    } finally {
      setIsLoadingTemplate(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    void handleFileSelected(file);
  };

  const handleExportCsv = () => {
    const { filename, csv } = exportInventoryCsv(inventory);
    recordExportLog('Manual CSV Export', filename, inventory.length, csv);
    notify('CSV exported', filename, 'success');
  };

  const handleExportXls = () => {
    const { filename } = exportInventoryXls(inventory);
    recordExportLog('Manual XLS Export', filename, inventory.length);
    notify('XLS exported', filename, 'success');
  };

  const handleDownloadTemplate = () => {
    downloadInventoryTemplateXls();
    notify('Template downloaded', 'stockledger-bin-inventory-template.xls', 'info');
  };

  const isIdr = isIdrSymbol(settings.currencySymbol);

  const openAddModal = () => {
    setEditingItem(null);
    setFormState({
      sku: '',
      name: '',
      category: 'Packaging',
      unit: 'Box',
      stockQty: '50',
      reorderLevel: String(LOW_STOCK_THRESHOLD),
      unitPrice: isIdr ? '150000' : '15.00',
      binLocation: 'A-01-01',
    });
    setSkuModalOpen(true);
  };

  const openEditModal = (item: InventoryItem) => {
    setEditingItem(item);
    setFormState({
      sku: item.sku,
      name: item.name,
      category: item.category,
      unit: item.unit,
      stockQty: String(item.stockQty),
      reorderLevel: String(item.reorderLevel),
      unitPrice: isIdr ? String(Math.round(item.unitPrice)) : item.unitPrice.toFixed(2),
      binLocation: item.binLocation,
    });
    setSkuModalOpen(true);
  };

  const handleSaveSku = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.sku.trim() || !formState.name.trim()) {
      notify('Required fields missing', 'Enter both SKU and product name.', 'warning');
      return;
    }
    const rawPrice = Number(formState.unitPrice) || 0;
    upsertInventoryItem({
      id: editingItem?.id,
      sku: formState.sku.trim().toUpperCase(),
      name: formState.name.trim(),
      category: formState.category.trim() || 'General',
      unit: formState.unit.trim() || 'Unit',
      stockQty: Math.max(0, Math.round(Number(formState.stockQty) || 0)),
      reorderLevel: Math.max(0, Math.round(Number(formState.reorderLevel) || LOW_STOCK_THRESHOLD)),
      unitPrice: Math.max(0, isIdr ? Math.round(rawPrice) : Number(rawPrice.toFixed(2))),
      binLocation: formState.binLocation.trim() || 'UNASSIGNED',
    });
    setSkuModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Warehouse Inventory</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Update stock via XLS/XLSX/CSV upload and export CSV snapshots automatically or on demand.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            XLS Template
          </button>
          <button
            type="button"
            onClick={handleExportXls}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export XLS
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          {onNotifyStores && (
            <button
              type="button"
              onClick={onNotifyStores}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-white border border-emerald-300 rounded-md hover:bg-emerald-50 whitespace-nowrap cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Notify Stores
            </button>
          )}
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add SKU
          </button>
        </div>
      </div>

      {/* XLS Upload Dropzone + Auto-CSV Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`lg:col-span-2 bg-white border border-dashed rounded-lg px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
            isDragging ? 'border-blue-600 bg-blue-50/40' : 'border-slate-300'
          }`}
        >
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">
              Upload Inventory Spreadsheet (.xls, .xlsx, .csv)
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Supports the bin-export format (SKU Name, SKU Code, Generic Code, Bin Code, Zone Code, MC LV 2/3/4, Brand, Total Qty, Available Qty, Allocated Qty, Location) and standard SKU sheets. Duplicate SKU rows across bins are summed automatically.
            </p>
          </div>
          <div className="shrink-0 flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xls,.xlsx,.csv"
              onChange={(e) => void handleFileSelected(e.target.files?.[0])}
              className="hidden"
              id="inventory-file-upload"
            />
            <button
              type="button"
              onClick={() => void handleLoadAttachedTemplate()}
              disabled={isLoadingTemplate}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded-md hover:bg-blue-50 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {isLoadingTemplate ? 'Loading CSV...' : 'Load Attached Bin CSV'}
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Choose File
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg px-5 py-5 flex flex-col justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Automatic CSV Export</h3>
            <p className="text-xs text-slate-500 mt-1">
              Records a fresh CSV snapshot after every XLS upload, stock adjustment, or store order.
            </p>
          </div>
          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <label className="flex items-center justify-between gap-3 text-xs text-slate-700 cursor-pointer">
              <span>Auto-generate CSV snapshot</span>
              <input
                type="checkbox"
                checked={settings.autoExportCsvEnabled}
                onChange={(e) =>
                  updateSettings({ autoExportCsvEnabled: e.target.checked })
                }
                className="w-4 h-4 accent-blue-700 rounded cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-xs text-slate-700 cursor-pointer">
              <span>Auto-download file on change</span>
              <input
                type="checkbox"
                checked={settings.autoDownloadFileOnExport}
                disabled={!settings.autoExportCsvEnabled}
                onChange={(e) =>
                  updateSettings({ autoDownloadFileOnExport: e.target.checked })
                }
                className="w-4 h-4 accent-blue-700 rounded cursor-pointer disabled:opacity-40"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search SKU, name, brand, category, bin..."
            aria-label="Search inventory"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto">
          {(
            [
              { id: 'all', label: `All (${inventory.length})` },
              {
                id: 'low',
                label: `Low Stock (${inventory.filter(isLowStockItem).length})`,
              },
              {
                id:
