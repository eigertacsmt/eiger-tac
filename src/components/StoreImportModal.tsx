import { useState } from 'react';
import { X, Upload, AlertCircle } from 'lucide-react';
import { StoreImportRow } from '../types';

interface StoreImportModalProps {
  filename: string;
  rows: StoreImportRow[];
  onConfirm: (rows: StoreImportRow[], mode: 'merge' | 'replace') => void;
  onClose: () => void;
}

export function StoreImportModal({
  filename,
  rows,
  onConfirm,
  onClose,
}: StoreImportModalProps) {
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');

  const createCount = rows.filter((r) => r.action === 'create').length;
  const updateCount = rows.filter((r) => r.action === 'update').length;
  const unchangedCount = rows.filter((r) => r.action === 'unchanged').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Preview store directory import"
    >
      <div className="fixed inset-0 bg-slate-950/50" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              Preview Store Directory Import
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-mono truncate">
              {filename} · {rows.length} stores detected
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Close store import preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-4 text-xs tabular-nums">
            <span className="font-medium text-emerald-700">{createCount} new stores</span>
            <span className="text-slate-300">·</span>
            <span className="font-medium text-blue-700">{updateCount} updates</span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-500">{unchangedCount} unchanged</span>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-md self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setMode('merge')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'merge' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Merge &amp; Add New
            </button>
            <button
              type="button"
              onClick={() => setMode('replace')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'replace' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Replace Directory
            </button>
          </div>
        </div>

        {mode === 'replace' && (
          <div className="px-6 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center gap-2 text-xs text-amber-800">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              Replace mode removes existing stores not present in this spreadsheet. Existing order history stays intact.
            </span>
          </div>
        )}

        <div className="flex-1 overflow-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-white border-b border-slate-200 text-left font-medium text-slate-500">
              <tr>
                <th className="py-2.5 px-6 whitespace-nowrap">Change</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Code</th>
                <th className="py-2.5 px-4">Store Name</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Region</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Contact</th>
                <th className="py-2.5 px-6 whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.code} className="hover:bg-slate-50/70">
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
                    {row.code}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{row.name}</td>
                  <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{row.region}</td>
                  <td className="py-2.5 px-4 text-slate-600">
                    {row.contactName || row.email || '—'}
                  </td>
                  <td className="py-2.5 px-6 whitespace-nowrap">
                    <span
                      className={`font-medium ${
                        row.status === 'Active' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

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
            Import {rows.length} Stores
          </button>
        </div>
      </div>
    </div>
  );
}
