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
import { StockMovementHistoryTab } from './StockMovementHistoryTab';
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
const LOW_STOCK_THRESHOLD = 3;

function isLowStockItem(item: InventoryItem): boolean {
  return item.stockQty > 0 && item.stockQty < LOW_STOCK_THRESHOLD;
}

interface InventoryViewProps {
  onNotifyStores?: () => void;
}

export function InventoryView({ onNotifyStores }: InventoryViewProps) {
  const {
    inventory,
    stockMovements,
    exportLogs,
    settings,
    upsertInventoryItem,
    adjustStockQty,
    deleteInventoryItem,
    clearStockMovements,
    applyInventoryImport,
    recordExportLog,
    downloadExportLogCsv,
    updateSettings,
    notify,
  } = useWarehouse();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [inventoryTab, setInventoryTab] = useState<'catalog' | 'history'>('catalog');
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

      {/* Tab Toggle: Catalog vs History Masuk / Keluar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
          <button
            type="button"
            onClick={() => setInventoryTab('catalog')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              inventoryTab === 'catalog'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Catalog ({inventory.length})
          </button>
          <button
            type="button"
            onClick={() => setInventoryTab('history')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              inventoryTab === 'history'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            History Masuk / Keluar ({stockMovements.length})
          </button>
        </div>
      </div>

      {inventoryTab === 'catalog' ? (
        <>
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
                    id: 'out',
                    label: `Out (${inventory.filter((i) => i.stockQty <= 0).length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStockFilter(tab.id);
                    setCurrentPage(1);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    stockFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Inventory Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {filteredItems.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                No inventory items match your filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-6 whitespace-nowrap">SKU</th>
                      <th className="py-2.5 px-4">Product</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Bin</th>
                      <th className="py-2.5 px-4 whitespace-nowrap text-right">Stock Qty</th>
                      <th className="py-2.5 px-4 whitespace-nowrap text-right">Reorder</th>
                      <th className="py-2.5 px-4 whitespace-nowrap text-right">Unit Price</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                      <th className="py-2.5 px-6 whitespace-nowrap text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleItems.map((item) => {
                      const status = getStockStatus(item.stockQty, LOW_STOCK_THRESHOLD);
                      return (
                        <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-6 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                            {item.sku}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900">{item.name}</p>
                            <p className="text-xs text-slate-500">
                              {[
                                item.category,
                                item.brand,
                                item.genericCode ? `Gen ${item.genericCode}` : '',
                                item.unit,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-600">
                            <div className="max-w-[160px] truncate" title={item.binLocation}>
                              {item.binLocation}
                            </div>
                            {item.zoneCodes && (
                              <p
                                className="text-[11px] font-sans text-slate-400 max-w-[160px] truncate"
                                title={item.zoneCodes}
                              >
                                {item.zoneCodes}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <input
                              type="number"
                              min={0}
                              value={item.stockQty}
                              onChange={(e) => adjustStockQty(item.id, Number(e.target.value))}
                              aria-label={`Stock quantity for ${item.sku}`}
                              className="w-20 px-2 py-1 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                            {(item.allocatedQty ?? 0) > 0 && (
                              <p className="text-[10px] font-mono text-amber-700 mt-0.5">
                                {item.allocatedQty} alloc
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                            {item.reorderLevel}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap">
                            {formatCurrency(item.unitPrice, settings.currencySymbol)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`text-xs font-medium ${status.colorClass}`}>
                              {status.label}
                            </span>
                          </td>
                          <td className="py-3 px-6 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteInventoryItem(item.id)}
                                className="text-slate-400 hover:text-red-600 cursor-pointer"
                                aria-label={`Delete ${item.sku}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <Pagination
                  currentPage={safePage}
                  totalItems={filteredItems.length}
                  pageSize={pageSize}
                  pageSizeOptions={[10, 25, 50, 100]}
                  itemLabel="SKUs"
                  onPageChange={setCurrentPage}
                  onPageSizeChange={(next) => {
                    setPageSize(next);
                    setCurrentPage(1);
                  }}
                />
              </div>
            )}
          </div>
        </>
      ) : (
        <StockMovementHistoryTab
          movements={stockMovements}
          onClear={clearStockMovements}
        />
      )}

      {/* Export History Log */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h3 className="text-sm font-semibold text-slate-900">Recent CSV / XLS Export Snapshots</h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {isDateFilterActive(exportDateRange)
                ? `${filteredExportLogs.length} / ${exportLogs.length} saved`
                : `${exportLogs.length} saved`}
            </span>
          </div>
          <DateRangeFilter
            value={exportDateRange}
            onChange={(next) => {
              setExportDateRange(next);
              setExportPage(1);
            }}
            ariaLabel="Filter export snapshots by date"
            compact
          />
        </div>
        {filteredExportLogs.length === 0 ? (
          <p className="px-6 py-8 text-xs text-slate-500">
            {exportLogs.length === 0
              ? 'Export snapshots will be listed here when you upload inventory, place orders, or click Export.'
              : 'No export snapshots match the selected date range.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left font-medium text-slate-500">
                  <th className="py-2.5 px-6 whitespace-nowrap">Timestamp</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Trigger</th>
                  <th className="py-2.5 px-4">Filename</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">Rows</th>
                  <th className="py-2.5 px-6 whitespace-nowrap text-right">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleExportLogs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-6 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                      {formatTimestamp(entry.timestamp)}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800 whitespace-nowrap">
                      {entry.trigger}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 truncate max-w-[260px]">
                      {entry.filename}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {entry.rowCount}
                    </td>
                    <td className="py-2.5 px-6 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => downloadExportLogCsv(entry)}
                        className="text-blue-700 font-medium hover:underline cursor-pointer"
                      >
                        Download CSV
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination
              currentPage={safeExportPage}
              totalItems={filteredExportLogs.length}
              pageSize={EXPORT_LOG_PAGE_SIZE}
              itemLabel="snapshots"
              onPageChange={setExportPage}
            />
          </div>
        )}
      </section>

      {/* Import Preview Modal */}
      {importPreview && (
        <InventoryImportModal
          filename={importPreview.filename}
          rows={importPreview.rows}
          rawRowCount={importPreview.rawRowCount}
          currencySymbol={settings.currencySymbol}
          onConfirm={(rows, mode) => {
            applyInventoryImport(rows, mode);
            setImportPreview(null);
          }}
          onClose={() => setImportPreview(null)}
        />
      )}

      {/* Add / Edit SKU Modal */}
      {skuModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingItem ? 'Edit SKU' : 'Add SKU'}
        >
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setSkuModalOpen(false)}
            aria-hidden="true"
          />
          <form
            onSubmit={handleSaveSku}
            className="relative z-10 bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {editingItem ? `Edit ${editingItem.sku}` : 'Add New SKU'}
              </h3>
              <button
                type="button"
                onClick={() => setSkuModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-6 py-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">SKU</label>
                <input
                  type="text"
                  required
                  value={formState.sku}
                  onChange={(e) => setFormState((s) => ({ ...s, sku: e.target.value }))}
                  placeholder="PKG-1020"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <input
                  type="text"
                  value={formState.category}
                  onChange={(e) => setFormState((s) => ({ ...s, category: e.target.value }))}
                  placeholder="Packaging"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Product Name
                </label>
                <input
                  type="text"
                  required
                  value={formState.name}
                  onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
                  placeholder="Corrugated Box (12×12×12)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Unit</label>
                <input
                  type="text"
                  value={formState.unit}
                  onChange={(e) => setFormState((s) => ({ ...s, unit: e.target.value }))}
                  placeholder="Case of 12"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bin Location</label>
                <input
                  type="text"
                  value={formState.binLocation}
                  onChange={(e) => setFormState((s) => ({ ...s, binLocation: e.target.value }))}
                  placeholder="A-02-03"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Stock Qty</label>
                <input
                  type="number"
                  min={0}
                  value={formState.stockQty}
                  onChange={(e) => setFormState((s) => ({ ...s, stockQty: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Reorder Level
                </label>
                <input
                  type="number"
                  min={0}
                  value={formState.reorderLevel}
                  onChange={(e) => setFormState((s) => ({ ...s, reorderLevel: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Unit Price ({settings.currencySymbol})
                </label>
                <input
                  type="number"
                  min={0}
                  step={isIdr ? 1 : 0.01}
                  value={formState.unitPrice}
                  onChange={(e) => setFormState((s) => ({ ...s, unitPrice: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSkuModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
              >
                {editingItem ? 'Save Changes' : 'Add SKU'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
