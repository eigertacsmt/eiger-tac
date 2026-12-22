import { FormEvent, PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { GripHorizontal, Minus, Maximize2, Store, X } from 'lucide-react';
import { useWarehouse } from '../context/WarehouseContext';
import { StoreBranch } from '../types';

interface RegisterStoreModalProps {
  open: boolean;
  onClose: () => void;
  onRegistered: (store: StoreBranch) => void;
}

function generateNextStoreCode(stores: StoreBranch[]): string {
  const used = new Set(stores.map((s) => s.code.trim().toUpperCase()));
  for (let i = 0; i < 200; i += 1) {
    const num = Math.floor(100 + Math.random() * 900);
    const candidate = `STR-${num}`;
    if (!used.has(candidate)) return candidate;
  }
  return `STR-${Date.now().toString().slice(-4)}`;
}

export function RegisterStoreModal({
  open,
  onClose,
  onRegistered,
}: RegisterStoreModalProps) {
  const { registerStore, stores } = useWarehouse();

  const defaultCode = useMemo(() => generateNextStoreCode(stores), [stores, open]);

  const [code, setCode] = useState(defaultCode);
  const [name, setName] = useState('');
  const [region, setRegion] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [minimized, setMinimized] = useState(false);

  // Offset posisi floating (relative dari posisi tengah)
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setCode(generateNextStoreCode(stores));
    setName('');
    setRegion('');
    setContactName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setError('');
    setMinimized(false);
    setOffset({ x: 0, y: 0 });
  }, [open, stores]);

  if (!open) return null;

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const maxX = Math.max(120, window.innerWidth * 0.45);
    const maxY = Math.max(120, window.innerHeight * 0.45);
    setOffset({
      x: Math.max(-maxX, Math.min(maxX, drag.originX + dx)),
      y: Math.max(-maxY, Math.min(maxY, drag.originY + dy)),
    });
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedCode = code.trim();
    const trimmedName = name.trim();
    const trimmedContact = contactName.trim();

    if (!trimmedCode) {
      setError('Store Code is required.');
      return;
    }
    if (!trimmedName) {
      setError('Store Name is required.');
      return;
    }
    if (!trimmedContact) {
      setError('Contact / Requester Name is required.');
      return;
    }

    const result = registerStore({
      code: trimmedCode,
      name: trimmedName,
      region: region.trim() || 'Unassigned',
      contactName: trimmedContact,
      phone: phone.trim(),
      email: email.trim(),
      address: address.trim(),
    });

    if (!result.ok) {
      setError(result.error);
      return;
    }

    onRegistered(result.store);
    onClose();
  };

  if (minimized) {
    return (
      <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-2.5 shadow-2xl">
        <Store className="w-4 h-4 text-blue-700 shrink-0" />
        <span className="text-xs font-semibold text-slate-900 whitespace-nowrap">
          Register New Store
        </span>
        {name.trim() && (
          <span className="text-[11px] text-slate-500 max-w-32 truncate">
            · {name.trim()}
          </span>
        )}
        <button
          type="button"
          onClick={() => setMinimized(false)}
          aria-label="Restore Register New Store"
          className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="register-store-title"
    >
      {/* Backdrop semi-transparan agar katalog tetap terlihat melayang */}
      <div
        className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px] pointer-events-auto"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
        className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_70px_-15px_rgba(15,23,42,0.35)] overflow-hidden pointer-events-auto"
      >
        {/* Drag Handle Header */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="px-6 py-4 border-b border-slate-200 bg-slate-50/80 flex items-start justify-between gap-4 cursor-grab active:cursor-grabbing select-none touch-none"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0 mt-0.5">
              <Store className="w-4 h-4 text-blue-700" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 id="register-store-title" className="text-base font-semibold text-slate-900">
                  Register New Store
                </h2>
                <GripHorizontal className="w-4 h-4 text-slate-400" aria-hidden="true" />
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Add your store branch manually to start submitting stock requests right away.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setMinimized(true)}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-md cursor-pointer"
              aria-label="Minimize modal"
              title="Minimize"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-md cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4 max-h-[78vh] overflow-y-auto">
          {error && (
            <div className="px-3.5 py-2.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label htmlFor="store-code" className="block text-xs font-medium text-slate-700 mb-1">
                Store Code <span className="text-red-600">*</span>
              </label>
              <input
                id="store-code"
                type="text"
                required
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  setError('');
                }}
                placeholder="e.g., STR-105"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="store-name" className="block text-xs font-medium text-slate-700 mb-1">
                Store Name <span className="text-red-600">*</span>
              </label>
              <input
                id="store-name"
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError('');
                }}
                placeholder="e.g., Harborview Branch"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="store-contact" className="block text-xs font-medium text-slate-700 mb-1">
                Contact / Requester Name <span className="text-red-600">*</span>
              </label>
              <input
                id="store-contact"
                type="text"
                required
                value={contactName}
                onChange={(e) => {
                  setContactName(e.target.value);
                  setError('');
                }}
                placeholder="Full name"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="store-region" className="block text-xs font-medium text-slate-700 mb-1">
                Region / Area
              </label>
              <input
                id="store-region"
                type="text"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="e.g., South Jakarta"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="store-phone" className="block text-xs font-medium text-slate-700 mb-1">
                WhatsApp / Phone
              </label>
              <input
                id="store-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+62 812..."
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="store-email" className="block text-xs font-medium text-slate-700 mb-1">
                Email
              </label>
              <input
                id="store-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="store@example.com"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="store-address" className="block text-xs font-medium text-slate-700 mb-1">
              Delivery Address
            </label>
            <textarea
              id="store-address"
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street address, building, or dock instructions"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
            >
              Register Store
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
