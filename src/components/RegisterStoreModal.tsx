import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Maximize2, Store, X } from 'lucide-react';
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
  const [scrollShiftY, setScrollShiftY] = useState(0);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScrollYRef = useRef(0);
  const scrollIdleTimerRef = useRef<number | null>(null);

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
    setScrollShiftY(0);
    lastScrollYRef.current = window.scrollY;
  }, [open, stores]);

  useEffect(() => {
    if (!open) return;

    const handleScroll = (e: Event) => {
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        target.closest('[data-register-store-scroll="true"]')
      ) {
        return;
      }

      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const currentY = window.scrollY;
        const deltaY = currentY - lastScrollYRef.current;
        lastScrollYRef.current = currentY;

        if (Math.abs(deltaY) < 1) return;

        const followOffset = Math.max(-6, Math.min(6, -deltaY * 0.08));
        setScrollShiftY(followOffset);

        if (scrollIdleTimerRef.current !== null) {
          window.clearTimeout(scrollIdleTimerRef.current);
        }
        scrollIdleTimerRef.current = window.setTimeout(() => {
          setScrollShiftY(0);
        }, 180);
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener('scroll', handleScroll, { capture: true });
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (scrollIdleTimerRef.current !== null) window.clearTimeout(scrollIdleTimerRef.current);
    };
  }, [open]);

  if (!open) return null;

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
      <div
        ref={panelRef}
        style={{ transform: `translate3d(0, ${scrollShiftY}px, 0)` }}
        className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-2.5 shadow-2xl transition-transform duration-150 ease-out"
      >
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
          title="Buka kembali"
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
      ref={panelRef}
      style={{
        left: '50%',
        top: '50%',
        transform: `translate3d(calc(-50% + 48px), calc(-50% - 140px + ${scrollShiftY}px), 0)`,
      }}
      role="dialog"
      aria-label="Register New Store"
      className="fixed z-50 w-[calc(100vw-2rem)] max-w-lg max-h-[calc(100vh-4rem)] rounded-2xl border border-slate-200 bg-white shadow-[0_24px_70px_-15px_rgba(15,23,42,0.35)] overflow-hidden transition-transform duration-150 ease-out"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/90 flex items-start justify-between gap-3 select-none">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0 mt-0.5">
            <Store className="w-4 h-4 text-blue-700" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Register New Store
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Mengikuti saat scroll & tetap di tengah.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-md cursor-pointer"
            aria-label="Minimize panel"
            title="Minimize"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-md cursor-pointer"
            aria-label="Close panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        data-register-store-scroll="true"
        className="px-5 py-4 space-y-3.5 max-h-[75vh] overflow-y-auto"
      >
        {error && (
          <div className="px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
              className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
              className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
              className="w-full px-3 py-1.5 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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
              className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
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
            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
          />
        </div>

        <div className="pt-1 flex items-center justify-end gap-2">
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
  );
}
