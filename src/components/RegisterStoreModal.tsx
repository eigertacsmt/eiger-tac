import { FormEvent, useEffect, useState } from 'react';
import { Store, X } from 'lucide-react';
import { StoreBranch } from '../types';
import { useWarehouse } from '../context/WarehouseContext';

interface RegisterStoreModalProps {
  open: boolean;
  onClose: () => void;
  onRegistered: (store: StoreBranch) => void;
}

function suggestNextStoreCode(stores: StoreBranch[]): string {
  const usedNumbers = stores
    .map((s) => {
      const match = /^STR-(\d+)$/i.exec(s.code.trim());
      return match ? Number(match[1]) : 0;
    })
    .filter((n) => n > 0);
  const next = usedNumbers.length > 0 ? Math.max(...usedNumbers) + 1 : stores.length + 1;
  return `STR-${String(next).padStart(3, '0')}`;
}

export function RegisterStoreModal({
  open,
  onClose,
  onRegistered,
}: RegisterStoreModalProps) {
  const { stores, upsertStore } = useWarehouse();

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [region, setRegion] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setCode(suggestNextStoreCode(stores));
    setName('');
    setRegion('');
    setContactName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setError('');
  }, [open, stores]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    const cleanName = name.trim();
    const cleanContact = contactName.trim();

    if (!cleanCode || !cleanName) {
      setError('Enter both store code and store name.');
      return;
    }
    if (!cleanContact) {
      setError('Enter the contact or requester name for this store.');
      return;
    }
    const duplicate = stores.some(
      (s) => s.code.trim().toUpperCase() === cleanCode
    );
    if (duplicate) {
      setError(`Store code "${cleanCode}" is already registered. Choose a different code.`);
      return;
    }

    const created = upsertStore({
      code: cleanCode,
      name: cleanName,
      region: region.trim() || 'General',
      contactName: cleanContact,
      phone: phone.trim(),
      email: email.trim(),
      address: address.trim(),
      status: 'Active',
    });

    if (created) {
      onRegistered(created);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="register-store-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 animate-backdrop-enter"
        onClick={onClose}
        aria-hidden="true"
      />

      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-lg bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
              <Store className="w-4 h-4 text-blue-700" />
            </div>
            <div>
              <h2
                id="register-store-title"
                className="text-base font-semibold text-slate-900"
              >
                Register New Store
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Add your store branch manually to start submitting stock requests right away.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Close registration modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="reg-store-code"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Store Code <span className="text-red-600">*</span>
              </label>
              <input
                id="reg-store-code"
                type="text"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  setError('');
                }}
                placeholder="STR-006"
                required
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="reg-store-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Store Name <span className="text-red-600">*</span>
              </label>
              <input
                id="reg-store-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError('');
                }}
                placeholder="e.g., Harborview Branch"
                autoFocus
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="reg-store-contact"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Contact / Requester Name <span className="text-red-600">*</span>
              </label>
              <input
                id="reg-store-contact"
                type="text"
                value={contactName}
                onChange={(e) => {
                  setContactName(e.target.value);
                  setError('');
                }}
                placeholder="Full name"
                required
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="reg-store-region"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Region / Area
              </label>
              <input
                id="reg-store-region"
                type="text"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="e.g., South Jakarta"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="reg-store-phone"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                WhatsApp / Phone
              </label>
              <input
                id="reg-store-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+62 812..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="reg-store-email"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Email
              </label>
              <input
                id="reg-store-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="store@example.com"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="reg-store-address"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Delivery Address
            </label>
            <textarea
              id="reg-store-address"
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street address, building, or dock instructions"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/60 flex items-center justify-end gap-2.5">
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
