import { useMemo, useState } from 'react';
import { Download, Search, Trash2 } from 'lucide-react';
import { StockMovementDirection, StockMovementLog } from '../types';
import { formatTimestamp } from '../utils/format';

interface StockMovementHistoryTabProps {
  movements: StockMovementLog[];
  onClear?: () => void;
}

const SOURCE_LABELS: Record<StockMovementLog['source'], string> = {
  ORDER_DELIVERED: 'Order Keluar',
  ORDER_CANCELLED_RESTORE: 'Restore (Cancelled)',
  ORDER_DECLINED_RESTORE: 'Restore (Declined)',
  ORDER_ERASED_RESTORE: 'Restore (Erased)',
  MANUAL_ADJUSTMENT: 'Edit Manual',
  MANUAL_ADD_SKU: 'Tambah SKU Manual',
};

export function StockMovementHistoryTab({
  movements,
  onClear,
}: StockMovementHistoryTabProps) {
  const [direction, setDirection] = useState<'All' | StockMovementDirection>('All');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((m) => {
      if (direction !== 'All' && m.direction !== direction) return false;
      if (!q) return true;
      return (
        m.sku.toLowerCase().includes(q) ||
        m.itemName.toLowerCase().includes(q) ||
        (m.reference || '').toLowerCase().includes(q) ||
        (m.storeCode || '').toLowerCase().includes(q) ||
        (m.storeName || '').toLowerCase().includes(q)
      );
    });
  }, [movements, direction, search]);

  const handleExportCsv = () => {
    const headers = [
      'Waktu',
      'Arah',
      'Sumber',
      'SKU',
      'Produk',
      'Qty',
      'Stok Awal',
      'Stok Akhir',
      'Referensi',
      'Toko',
      'Aktor',
      'Catatan',
    ];
    const rows = filtered.map((m) => [
      m.timestamp,
      m.direction === 'IN' ? 'MASUK' : 'KELUAR',
      SOURCE_LABELS[m.source],
      m.sku,
      m.itemName,
      m.qty,
      m.previousQty,
      m.newQty,
      m.reference || '',
      [m.storeCode, m.storeName].filter(Boolean).join(' - '),
      m.actor,
      m.note || '',
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `history-keluar-masuk-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      {/* Toolbar: Search + Filter + Export */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari SKU, barang, no. order, atau toko..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 bg-slate-100 rounded-lg">
            {(['All', 'IN', 'OUT'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDirection(d)}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  direction === d
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {d === 'All' ? 'Semua' : d === 'IN' ? 'Masuk' : 'Keluar'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>

          {onClear && movements.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-white border border-rose-200 rounded-md hover:bg-rose-50 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Bersihkan
            </button>
          )}
        </div>
      </div>

      {/* Tabel */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
              <th className="py-2.5 px-4">Waktu</th>
              <th className="py-2.5 px-3">Arah</th>
              <th className="py-2.5 px-3">Sumber</th>
              <th className="py-2.5 px-4">Barang</th>
              <th className="py-2.5 px-3 text-right">Qty</th>
              <th className="py-2.5 px-3 text-right">Stok</th>
              <th className="py-2.5 px-4">Referensi / Toko</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                  Belum ada riwayat barang masuk/keluar (import file tidak dicatat).
                </td>
              </tr>
            ) : (
              filtered.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 text-xs font-mono text-slate-500 whitespace-nowrap">
                    {formatTimestamp(m.timestamp)}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                        m.direction === 'IN'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {m.direction === 'IN' ? 'MASUK' : 'KELUAR'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                    {SOURCE_LABELS[m.source]}
                  </td>
                  <td className="py-2.5 px-4">
                    <p className="text-xs font-medium text-slate-900">{m.itemName}</p>
                    <p className="text-[11px] font-mono text-slate-500">{m.sku}</p>
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono text-xs font-semibold tabular-nums ${
                      m.direction === 'IN' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {m.direction === 'IN' ? `+${m.qty}` : `-${m.qty}`}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                    {m.previousQty} → {m.newQty}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">
                    <p>
                      {[m.reference, m.storeCode && `${m.storeCode} · ${m.storeName || ''}`]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </p>
                    {m.note && (
                      <p className="text-[11px] text-slate-400 truncate max-w-xs">{m.note}</p>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
