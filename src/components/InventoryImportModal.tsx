import { useMemo, useState } from 'react';
import { X, Upload, AlertCircle, Search } from 'lucide-react';
import { InventoryImportRow } from '../types';
import { formatCurrency } from '../utils/format';
import { Pagination } from './Pagination';

interface InventoryImportModalProps {
  filename: string;
  rows: InventoryImportRow[];
  rawRowCount?: number;
  currencySymbol: string;
  onConfirm: (rows: InventoryImportRow[], mode: 'merge' | 'replace') => void;
  onClose: () => void;
}

export function InventoryImportModal({
  filename,
  rows,
  rawRowCount,
  currencySymbol,
  onConfirm,
  onClose,
}: InventoryImportModalProps) {
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const createCount = useMemo(() => rows.filter((r) => r.action === 'create').length, [rows]);
  const updateCount = useMemo(() => rows.filter((r) => r.action === 'update').length, [rows]);
  const unchangedCount = useMemo(() => rows.filter((r) => r.action === 'unchanged').length, [rows]);
  const multiBinCount = useMemo(
    () => rows.filter((r) => (r.binRowCount ?? 1) > 1).length,
    [rows]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.sku.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.binLocation.toLowerCase().includes(q) ||
        (r.brand || '').toLowerCase().includes(q) ||
        (r.genericCode || '').toLowerCase().includes(q)
    );
  }, [rows, search]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const visibleRows = filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize);
  const wasAggregated = rawRowCount !== undefined && rawRowCount > rows.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Preview inventory spreadsheet import"
    >
      <div className="fixed inset-0 bg-slate-950/50" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-5xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              Preview Inventory Import
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono truncate">
              {filename} ·{' '}
              {wasAggregated
                ? `${rawRowCount.toLocaleString()} bin rows → ${rows.length.toLocaleString()} unique SKUs`
                : `${rows.length.toLocaleString()} rows parsed`}
              {multiBinCount > 0 ? ` · ${multiBinCount.toLocaleString()} multi-bin` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Close import preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
            <span className="font-medium text-emerald-700">
              {createCount.toLocaleString()} new SKUs
            </span>
            <span className="text-slate-300">·</span>
            <span className="font-medium text-blue-700">
              {updateCount.toLocaleString()} updates
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-500">
              {unchangedCount.toLocaleString()} unchanged
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Filter preview SKUs..."
                aria-label="Filter import preview"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-md self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setMode('merge')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'merge' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Merge &amp; Update
              </button>
              <button
                type="button"
                onClick={() => setMode('replace')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'replace' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Replace Entire Inventory
              </button>
            </div>
          </div>
        </div>

        {mode === 'replace' && (
          <div className="px-6 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center gap-2 text-xs text-amber-800">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              Replace mode removes existing SKUs that are not included in this spreadsheet.
            </span>
          </div>
        )}

        <div className="flex-1 overflow-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-white border-b border-slate-200 text-left font-medium text-slate-500">
              <tr>
                <th className="py-2.5 px-6 whitespace-nowrap">Change</th>
                <th className="py-2.5 px-4 whitespace-nowrap">SKU Code</th>
                <th className="py-2.5 px-4">Product Name</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Category</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Available</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Unit Price</th>
                <th className="py-2.5 px-6 whitespace-nowrap">Bin Code(s)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-6 text-center text-slate-500">
                    No preview rows match &ldquo;{search}&rdquo;.
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => (
                  <tr key={row.sku} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-6 whitespace-nowrap font-medium">
                      {row.action === 'create' ? (
                        <span className="text-emerald-700">New</span>
                      ) : row.action === 'update' ? (
                        <span className="text-blue-700">Update</span>
                      ) : (
                        <span className="text-slate-400">Unchanged</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-900 whitespace-nowrap">
                      {row.sku}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="text-slate-800">{row.name}</p>
                      {(row.brand || row.genericCode || row.zoneCodes) && (
                        <p className="text-[11px] text-slate-400 mt-0.5 truncate max-w-[300px]">
                          {[
                            row.brand,
                            row.genericCode ? `Gen ${row.genericCode}` : '',
                            row.zoneCodes,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                      {row.category}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <div>
                        {row.action === 'update' &&
                        row.previousQty !== undefined &&
                        row.previousQty !== row.stockQty ? (
                          <span>
                            <span className="text-slate-400 line-through mr-1.5">
                              {row.previousQty}
                            </span>
                            <span className="text-slate-900 font-semibold">{row.stockQty}</span>
                          </span>
                        ) : (
                          <span className="text-slate-900">{row.stockQty}</span>
                        )}
                      </div>
                      {(row.allocatedQty ?? 0) > 0 && (
                        <p className="text-[10px] text-amber-700">
                          {row.allocatedQty} alloc
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {formatCurrency(row.unitPrice, currencySymbol)}
                    </td>
                    <td className="py-2.5 px-6 font-mono text-slate-600">
                      <div
                        className="max-w-[200px] truncate"
                        title={row.binLocation}
                      >
                        {row.binLocation}
                      </div>
                      {(row.binRowCount ?? 1) > 1 && (
                        <p className="text-[10px] font-sans text-slate-400">
                          {row.binRowCount} bins summed
                        </p>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={safePage}
          totalItems={filteredRows.length}
          pageSize={pageSize}
          pageSizeOptions={[25, 50, 100, 200]}
          itemLabel="SKUs"
          onPageChange={setCurrentPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setCurrentPage(1);
          }}
        />

        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-3 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(rows, mode)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Apply {rows.length.toLocaleString()} SKUs
          </button>
        </div>
      </div>
    </div>
  );
}
