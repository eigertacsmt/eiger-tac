import React, { useRef, useState } from 'react';
import { ImagePlus, ShieldCheck, Trash2, X } from 'lucide-react';
import { ErasedOrderRecord } from '../types';
import { formatCurrency, formatTimestamp } from '../utils/format';
import {
  compressImageToDataUrl,
  formatFileSize,
  MAX_IMAGE_FILE_BYTES,
} from '../utils/image';

interface PermanentEraseModalProps {
  record: ErasedOrderRecord;
  currencySymbol: string;
  managerPhone: string;
  onConfirm: (proof: { imageDataUrl: string; imageName: string; managerNote: string }) => void;
  onClose: () => void;
}

const CONFIRM_KEYWORD = 'DELETE';
const MAX_RAW_FILE_BYTES = MAX_IMAGE_FILE_BYTES;

export function PermanentEraseModal({
  record,
  currencySymbol,
  managerPhone,
  onConfirm,
  onClose,
}: PermanentEraseModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [imageName, setImageName] = useState('');
  const [imageSizeLabel, setImageSizeLabel] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [managerNote, setManagerNote] = useState('');
  const [approvedChecked, setApprovedChecked] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const isKeywordMatch = confirmText.trim().toUpperCase() === CONFIRM_KEYWORD;
  const canSubmit = Boolean(imageDataUrl) && approvedChecked && isKeywordMatch && !isProcessing;

  const processFile = async (file: File | undefined) => {
    if (!file) return;
    setUploadError('');
    if (!file.type.startsWith('image/')) {
      setUploadError('Please upload an image file (PNG, JPG, WebP, etc.).');
      return;
    }
    if (file.size > MAX_RAW_FILE_BYTES) {
      setUploadError('Image file is too large. Please upload a screenshot under 10 MB.');
      return;
    }

    setIsProcessing(true);
    try {
      const compressed = await compressImageToDataUrl(file);
      setImageDataUrl(compressed);
      setImageName(file.name);
      setImageSizeLabel(formatFileSize(file.size));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to process screenshot.');
    } finally {
      setIsProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    void processFile(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onConfirm({
      imageDataUrl,
      imageName,
      managerNote,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Permanently erase ${record.order.orderNumber} with manager proof`}
    >
      <div
        className="fixed inset-0 bg-slate-950/50 animate-backdrop-enter"
        onClick={onClose}
        aria-hidden="true"
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-md bg-red-50 border border-red-200 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-4 h-4 text-red-600" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                Erase Record — Manager Proof Required
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {record.order.orderNumber} · {record.order.storeName} ·{' '}
                {formatCurrency(record.order.totalValue, currencySymbol)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
            Upload a screenshot photo of the chat confirmation from the manager
            {managerPhone ? (
              <>
                {' '}
                (<span className="font-mono font-semibold">{managerPhone}</span>)
              </>
            ) : null}{' '}
            before erasing <span className="font-mono font-semibold">{record.order.orderNumber}</span>{' '}
            (erased {formatTimestamp(record.erasedAt)}).
          </div>

          {/* Screenshot Upload Area */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Screenshot Photo of Manager Chat <span className="text-red-600">*</span>
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void processFile(e.target.files?.[0])}
              className="hidden"
            />

            {!imageDataUrl ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`w-full border-2 border-dashed rounded-lg px-4 py-8 text-center transition-colors cursor-pointer ${
                  isDragging
                    ? 'border-blue-500 bg-blue-50/70'
                    : 'border-slate-300 bg-slate-50/60 hover:bg-slate-50 hover:border-slate-400'
                }`}
              >
                <ImagePlus className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                <p className="text-xs font-medium text-slate-800">
                  {isProcessing
                    ? 'Processing screenshot...'
                    : 'Click to upload or drag & drop chat screenshot'}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  PNG, JPG, or WebP up to 10 MB (automatically compressed for storage)
                </p>
              </button>
            ) : (
              <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                <div className="max-h-60 overflow-hidden bg-slate-900/5 flex items-center justify-center">
                  <img
                    src={imageDataUrl}
                    alt="Manager chat confirmation screenshot preview"
                    className="max-h-60 w-auto object-contain"
                  />
                </div>
                <div className="px-3 py-2 border-t border-slate-200 bg-white flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 truncate">{imageName}</p>
                    <p className="text-[11px] text-slate-500">Original: {imageSizeLabel}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setImageDataUrl('');
                        setImageName('');
                        setImageSizeLabel('');
                      }}
                      className="px-2.5 py-1 text-xs font-medium text-red-700 bg-white border border-red-200 rounded hover:bg-red-50 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            )}

            {uploadError && (
              <p className="text-xs text-red-600 mt-1.5" role="alert">
                {uploadError}
              </p>
            )}
          </div>

          {/* Optional Note */}
          <div>
            <label
              htmlFor="manager-approval-note"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Manager Confirmation Note (optional)
            </label>
            <textarea
              id="manager-approval-note"
              rows={2}
              value={managerNote}
              onChange={(e) => setManagerNote(e.target.value)}
              placeholder="e.g. Approved via WhatsApp by manager..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-red-600 resize-none"
            />
          </div>

          {/* Checkbox */}
          <label className="flex items-start gap-2.5 p-3 rounded-md bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={approvedChecked}
              onChange={(e) => setApprovedChecked(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-red-600 focus:ring-red-600"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              I confirm the manager has approved permanently erasing this record and the attached
              screenshot is genuine proof of confirmation.
            </span>
          </label>

          {/* Confirm Keyword */}
          <div>
            <label
              htmlFor="perm-erase-confirm-text"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Type <span className="font-mono font-bold text-red-700">{CONFIRM_KEYWORD}</span> to
              confirm <span className="text-red-600">*</span>
            </label>
            <input
              id="perm-erase-confirm-text"
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={`Type ${CONFIRM_KEYWORD} to unlock erase`}
              autoComplete="off"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-red-600"
            />
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-3 bg-slate-50/50 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md transition-colors ${
              canSubmit
                ? 'bg-red-600 text-white hover:bg-red-700 cursor-pointer'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            Erase Permanently
          </button>
        </div>
      </form>
    </div>
  );
}
