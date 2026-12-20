import { useEffect } from 'react';
import {
  Info,
  X,
  Store,
  ShoppingCart,
  Upload,
  CheckCircle2,
  Phone,
} from 'lucide-react';

interface PortalGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function PortalGuideModal({ open, onClose }: PortalGuideModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="portal-guide-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 animate-backdrop-enter"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-2xl bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
              <Info className="w-4 h-4 text-blue-700" />
            </div>
            <div>
              <h2
                id="portal-guide-title"
                className="text-base font-semibold text-slate-900"
              >
                Panduan Penggunaan Store Order Portal
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Langkah mudah mengajukan dan memantau permintaan stok toko di Eigertac monitoring STO.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Tutup panduan"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-sm text-slate-700">
          {/* Step 1 */}
          <section className="flex gap-3">
            <div className="w-7 h-7 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
              <Store className="w-4 h-4 text-slate-700" />
            </div>
            <div className="min-w-0 space-y-1">
              <h3 className="text-sm font-semibold text-slate-900">
                1. Pilih atau Daftarkan Toko
              </h3>
              <p className="text-xs leading-relaxed text-slate-600">
                Pilih nama toko Anda pada kolom <span className="font-semibold text-slate-800">Ordering Store</span>. Jika toko Anda belum terdaftar, klik tombol{' '}
                <span className="font-semibold text-slate-800">New Store</span>, isi kode toko, nama toko, dan nama pemohon/PIC, lalu simpan. Toko baru akan langsung terpilih otomatis tanpa perlu login.
              </p>
            </div>
          </section>

          {/* Step 2 */}
          <section className="flex gap-3">
            <div className="w-7 h-7 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
              <ShoppingCart className="w-4 h-4 text-slate-700" />
            </div>
            <div className="min-w-0 space-y-1">
              <h3 className="text-sm font-semibold text-slate-900">
                2. Pilih Barang & Kirim Pesanan
              </h3>
              <p className="text-xs leading-relaxed text-slate-600">
                Pada tab <span className="font-semibold text-slate-800">Place Order</span>, cari produk berdasarkan nama atau SKU, lalu gunakan tombol <span className="font-semibold text-slate-800">+ / −</span> untuk menentukan jumlah pesanan. Atur prioritas (<span className="font-semibold text-slate-800">Standard</span> atau <span className="font-semibold text-slate-800">Urgent</span>), tambahkan catatan bila diperlukan, lalu klik{' '}
                <span className="font-semibold text-slate-800">Submit Stock Order</span>.
              </p>
            </div>
          </section>

          {/* Step 3 */}
          <section className="flex gap-3">
            <div className="w-7 h-7 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
              <CheckCircle2 className="w-4 h-4 text-slate-700" />
            </div>
            <div className="min-w-0 space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">
                3. Pahami Alur Status Pesanan (Track Orders)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 rounded-md border border-amber-200 bg-amber-50/70">
                  <p className="font-semibold text-amber-800">Pending</p>
                  <p className="text-slate-600 mt-0.5 leading-snug">
                    Pesanan berhasil dikirim dan menunggu pemeriksaan dari tim gudang.
                  </p>
                </div>
                <div className="p-2.5 rounded-md border border-indigo-200 bg-indigo-50/70">
                  <p className="font-semibold text-indigo-800">Checking</p>
                  <p className="text-slate-600 mt-0.5 leading-snug">
                    Tim gudang sedang mengecek ketersediaan stok dan jumlah barang yang diminta.
                  </p>
                </div>
                <div className="p-2.5 rounded-md border border-blue-200 bg-blue-50/70">
                  <p className="font-semibold text-blue-800">Manager Approval</p>
                  <p className="text-slate-600 mt-0.5 leading-snug">
                    Toko pemohon mengunggah foto bukti persetujuan untuk diperiksa oleh gudang (Valid / Invalid).
                  </p>
                </div>
                <div className="p-2.5 rounded-md border border-emerald-200 bg-emerald-50/70">
                  <p className="font-semibold text-emerald-800">Delivered</p>
                  <p className="text-slate-600 mt-0.5 leading-snug">
                    Pesanan selesai diproses dan telah dikirim atau diterima oleh toko.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Step 4 */}
          <section className="flex gap-3">
            <div className="w-7 h-7 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
              <Upload className="w-4 h-4 text-slate-700" />
            </div>
            <div className="min-w-0 space-y-1">
              <h3 className="text-sm font-semibold text-slate-900">
                4. Unggah Foto Bukti Persetujuan
              </h3>
              <p className="text-xs leading-relaxed text-slate-600">
                Setelah mengirim pesanan, buka tab <span className="font-semibold text-slate-800">Track Orders</span>. Pada bagian tahap{' '}
                <span className="font-semibold text-slate-800">Manager Approval</span>, klik{' '}
                <span className="font-semibold text-slate-800">Upload Photo</span> untuk mengunggah foto bukti bahwa manager gudang dan pemohon telah menyetujui permintaan stok tersebut. Format gambar yang didukung: PNG, JPG, atau WebP (maks. 10 MB).
              </p>
              <p className="text-xs leading-relaxed text-slate-600">
                Jika tim gudang menandai foto sebagai <span className="font-semibold text-red-700">Invalid</span>, baca catatan pemeriksa lalu klik tombol{' '}
                <span className="font-semibold text-slate-800">Re-upload</span> untuk mengirim ulang foto yang lebih jelas.
              </p>
            </div>
          </section>

          {/* Step 5 */}
          <section className="flex gap-3">
            <div className="w-7 h-7 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
              <Phone className="w-4 h-4 text-slate-700" />
            </div>
            <div className="min-w-0 space-y-1">
              <h3 className="text-sm font-semibold text-slate-900">
                5. Hubungi Manager Eiger Tac
              </h3>
              <p className="text-xs leading-relaxed text-slate-600">
                Gunakan bagian <span className="font-semibold text-slate-800">Contact Manager Eiger Tac</span> di bagian atas tab{' '}
                <span className="font-semibold text-slate-800">Track Orders</span> untuk menghubungi manager melalui{' '}
                <span className="font-semibold text-slate-800">WhatsApp Manager</span> atau tombol <span className="font-semibold text-slate-800">Call</span> apabila memerlukan konfirmasi persetujuan atau tindak lanjut pesanan mendesak.
              </p>
            </div>
          </section>

          {/* Notes */}
          <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200 space-y-1.5 text-xs text-slate-600">
            <p className="font-semibold text-slate-900">Catatan Penting</p>
            <ul className="list-disc pl-4 space-y-1 leading-relaxed">
              <li>Hanya pihak toko pemohon yang mengunggah foto bukti persetujuan; tim gudang bertugas memvalidasi foto tersebut.</li>
              <li>Status pesanan dan penyesuaian jumlah barang dari gudang akan diperbarui secara langsung di tab Track Orders.</li>
              <li>Apabila pesanan ditolak (<span className="font-medium text-slate-800">Declined</span>) atau dibatalkan (<span className="font-medium text-slate-800">Cancelled</span>), stok gudang yang sempat terpotong akan dikembalikan otomatis.</li>
            </ul>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/60 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
          >
            Mengerti
          </button>
        </div>
      </div>
    </div>
  );
}
