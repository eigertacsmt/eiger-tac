import { AlertCircle, X } from 'lucide-react';

interface SiteCodeBubbleProps {
  open: boolean;
  placement?: 'anchored' | 'floating';
  message?: string;
  onAction?: () => void;
  onClose: () => void;
}

export function SiteCodeBubble({
  open,
  placement = 'anchored',
  message = 'Silahkan isi kode site terlebih dahulu',
  onClose,
}: SiteCodeBubbleProps) {
  if (!open) return null;

  const text = message.trim() || 'Silahkan isi kode site terlebih dahulu';

  const containerClass =
    placement === 'floating'
      ? 'fixed bottom-5 right-5 z-40 w-80 max-w-[calc(100vw-2rem)]'
      : 'absolute left-0 top-full mt-2 z-30 w-80 max-w-[calc(100vw-2rem)]';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`${containerClass} rounded-xl border border-amber-300 bg-amber-50 p-3.5 shadow-lg`}
    >
      {placement === 'anchored' && (
        <span
          aria-hidden="true"
          className="-top-1.5 left-6 absolute h-3 w-3 rotate-45 border-l border-t border-amber-300 bg-amber-50"
        />
      )}

      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p className="text-xs font-medium text-amber-950 leading-snug">{text}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup"
          className="p-0.5 text-amber-700 hover:text-amber-950 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="mt-2.5 flex items-center">
        <button
          type="button"
          onClick={onClose}
          className="px-2.5 py-1 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-100/70 cursor-pointer"
        >
          Tutup
        </button>
      </div>
    </div>
  );
}
