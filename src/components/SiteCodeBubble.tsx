import { AlertCircle, ArrowRight, X } from 'lucide-react';

interface SiteCodeBubbleProps {
  open: boolean;
  message?: string;
  actionLabel?: string;
  onAction: () => void;
  onClose: () => void;
  placement?: 'floating' | 'anchored';
}

export function SiteCodeBubble({
  open,
  message = 'Silahkan isi kode site terlebih dahulu',
  actionLabel = 'Isi Kode Site',
  onAction,
  onClose,
  placement = 'anchored',
}: SiteCodeBubbleProps) {
  if (!open) return null;

  const positionClass =
    placement === 'floating'
      ? 'fixed bottom-5 right-5 z-40 max-w-sm w-[calc(100vw-2.5rem)]'
      : 'absolute left-0 top-full mt-2.5 z-40 w-[min(22rem,calc(100vw-3rem))]';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`${positionClass} bg-amber-50 border border-amber-300 rounded-xl shadow-lg p-3.5 text-amber-950`}
    >
      {placement === 'anchored' && (
        <span
          aria-hidden="true"
          className="absolute -top-1.5 left-6 w-3 h-3 rotate-45 bg-amber-50 border-l border-t border-amber-300"
        />
      )}
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-xs font-semibold leading-snug">{message}</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onAction}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-amber-700 rounded-md hover:bg-amber-800 transition-colors cursor-pointer"
            >
              {actionLabel}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-100/70 transition-colors cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup notifikasi kode site"
          className="p-0.5 text-amber-700/70 hover:text-amber-950 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
