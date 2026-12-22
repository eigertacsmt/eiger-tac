import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { StoreBranch } from '../types';

interface StoreSearchSelectProps {
  id?: string;
  stores: StoreBranch[];
  selectedStore: StoreBranch | null;
  onSelect: (storeId: string) => void;
}

function isPlaceholderSiteCode(code?: string | null): boolean {
  const normalized = code?.trim().toLowerCase() || '';
  return !normalized || normalized === '02' || normalized === '-';
}

export function StoreSearchSelect({
  id = 'portal-store-select',
  stores,
  selectedStore,
  onSelect,
}: StoreSearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selectedHasPlaceholderCode = selectedStore
    ? isPlaceholderSiteCode(selectedStore.code)
    : false;

  const displayLabel = selectedStore
    ? `${selectedStore.name} (${selectedHasPlaceholderCode ? 'NO-SITE' : selectedStore.code})${
        selectedStore.status === 'Paused' ? ' — Paused' : ''
      }`
    : '';

  const filteredStores = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return stores;
    return stores.filter(
      (store) =>
        store.name.toLowerCase().includes(q) ||
        store.code.toLowerCase().includes(q) ||
        store.region.toLowerCase().includes(q) ||
        (store.contactName && store.contactName.toLowerCase().includes(q))
    );
  }, [stores, query]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const item = listRef.current.children[activeIndex] as HTMLElement | undefined;
    item?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const handleOpen = () => {
    if (!open) {
      setOpen(true);
      setQuery('');
      const idx = selectedStore
        ? stores.findIndex((s) => s.id === selectedStore.id)
        : -1;
      setActiveIndex(idx >= 0 ? idx : 0);
    }
  };

  const handleSelectStore = (storeId: string) => {
    onSelect(storeId);
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter')) {
      e.preventDefault();
      handleOpen();
      return;
    }

    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) =>
        filteredStores.length === 0 ? 0 : (prev + 1) % filteredStores.length
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        filteredStores.length === 0
          ? 0
          : (prev - 1 + filteredStores.length) % filteredStores.length
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredStores[activeIndex];
      if (target) {
        handleSelectStore(target.id);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setQuery('');
      inputRef.current?.blur();
    }
  };

  return (
    <div ref={containerRef} className="relative w-full sm:w-[300px]">
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          aria-label="Search and select ordering store"
          value={open ? query : displayLabel}
          placeholder="Pilih / cari toko atau kode site..."
          onFocus={handleOpen}
          onClick={handleOpen}
          onChange={(e) => {
            if (!open) setOpen(true);
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          className={`w-full pl-9 pr-14 py-2 text-sm font-medium placeholder:font-normal placeholder:text-slate-400 bg-white border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 truncate ${
            !selectedStore || selectedHasPlaceholderCode
              ? 'border-amber-400 text-amber-950'
              : 'border-slate-300 text-slate-900'
          }`}
        />
        <div className="absolute right-1.5 flex items-center gap-0.5">
          {open && query && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                setQuery('');
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="Clear store search"
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => {
              e.preventDefault();
              if (open) {
                setOpen(false);
                setQuery('');
              } else {
                inputRef.current?.focus();
                handleOpen();
              }
            }}
            aria-label={open ? 'Close store list' : 'Open store list'}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <ChevronDown
              className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-md shadow-lg z-30 overflow-hidden">
          <div className="px-3 py-1.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500">
            <span>Type to search by name, code, or region</span>
            <span className="font-mono tabular-nums">
              {filteredStores.length}/{stores.length}
            </span>
          </div>

          <ul
            ref={listRef}
            id={`${id}-listbox`}
            role="listbox"
            className="max-h-64 overflow-y-auto divide-y divide-slate-100"
          >
            {filteredStores.length === 0 ? (
              <li className="px-3 py-6 text-center text-xs text-slate-500">
                No stores match &ldquo;{query}&rdquo;
              </li>
            ) : (
              filteredStores.map((store, idx) => {
                const isSelected = store.id === selectedStore?.id;
                const isHighlighted = idx === activeIndex;
                const missingCode = isPlaceholderSiteCode(store.code);
                return (
                  <li
                    key={store.id}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectStore(store.id);
                    }}
                    className={`px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isHighlighted ? 'bg-blue-50' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-medium text-slate-900 truncate">
                          {store.name}
                        </span>
                        {missingCode && (
                          <span className="text-[10px] font-semibold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded shrink-0">
                            No Site
                          </span>
                        )}
                        {store.status === 'Paused' && (
                          <span className="text-[11px] font-medium text-amber-700 shrink-0">
                            Paused
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        <span className="font-mono">
                          {missingCode ? 'Kode site kosong / 02' : store.code}
                        </span>{' '}
                        · {store.region}
                        {store.contactName ? ` · ${store.contactName}` : ''}
                      </p>
                    </div>
                    {isSelected && (
                      <Check className="w-4 h-4 text-blue-700 shrink-0" />
                    )}
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
