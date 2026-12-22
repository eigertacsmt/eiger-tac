import React from 'react';

interface SiteCodeBubbleProps {
  open: boolean;
  message?: string;
  onClose: () => void;
  onAction?: () => void;
  actionLabel?: string;
}

export function SiteCodeBubble({
  open,
  message = 'Silahkan isi kode site terlebih dahulu',
  onClose,
  onAction,
  actionLabel = 'Isi Kode Site',
}: SiteCodeBubbleProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-live="assertive"
      className="fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 shadow-2xl"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-500 text-xs font-bold text-white">
          !
        </span>
        <div className="flex-1">
          <p className="font-semibold leading-snug">{message}</p>
          <div className="mt-2.5 flex items-center gap-2">
            {onAction && (
              <button
                type="button"
                onClick={onAction}
                className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
              >
                {actionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
