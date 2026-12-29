import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Minus,
  ShoppingCart,
  Trash2,
  Check,
  MessageSquare,
  Copy,
  X,
  ImagePlus,
  Eye,
  Upload,
  Phone,
  Info,
} from 'lucide-react';
import { EaMethod, OrderPriority, OrderStatus, RequestType, StockOrder } from '../types';
import { useAuth } from '../context/AuthContext';
import { useWarehouse } from '../context/WarehouseContext';
import {
  formatCurrency,
  formatTimestamp,
  getOrderStatusTextColor,
  getStockStatus,
} from '../utils/format';
import {
  buildWhatsAppUrl,
  copyTextToClipboard,
  formatNewOrderWhatsAppMessage,
  normalizeWhatsAppNumber,
} from '../utils/whatsapp';
import { compressImageToDataUrl, MAX_IMAGE_FILE_BYTES } from '../utils/image';
import { StoreSearchSelect } from './StoreSearchSelect';
import { RegisterStoreModal } from './RegisterStoreModal';
import { PortalGuideModal } from './PortalGuideModal';
import { SiteCodeBubble } from './SiteCodeBubble';
import { Pagination } from './Pagination';
import {
  DateRangeFilter,
  DateRangeValue,
  DEFAULT_DATE_RANGE,
  isDateFilterActive,
  matchesDateRange,
} from './DateRangeFilter';

type StockFilter = 'All' | 'In Stock' | 'Low Stock' | 'Out of Stock' | 'In Cart';
type CatalogSort = 'name-asc' | 'stock-desc' | 'stock-asc' | 'price-asc' | 'price-desc';
type TrackStatusFilter =
  | 'All'
  | 'Pending'
  | 'Checking'
  | 'Ready Stock'
  | 'Not Ready'
  | 'Manager Approval'
  | 'Delivered'
  | 'Declined'
  | 'Cancelled';
type TrackTypeFilter = 'All' | RequestType;
type TrackPriorityFilter = 'All' | OrderPriority;
type TrackAdjustedFilter = 'All' | 'Adjusted';
type TrackSort = 'newest' | 'oldest' | 'value-desc' | 'value-asc' | 'units-desc';

const LOAN_ALLOWED_SITE_CODES = new Set(['2002', '2462']);

const EA_ORDER_FLOW: string[] = ['Pending', 'Checking', 'Ready Stock', 'Delivered'];
const RETUR_ORDER_FLOW: string[] = [
  'Pending',
  'Checking',
  'Manager Approval',
  'Delivered',
];

const TRACK_STATUS_TABS: TrackStatusFilter[] = [
  'All',
  'Pending',
  'Checking',
  'Ready Stock',
  'Not Ready',
  'Manager Approval',
  'Delivered',
  'Declined',
  'Cancelled',
];

function isLoanAllowedForStore(code?: string | null): boolean {
  return LOAN_ALLOWED_SITE_CODES.has((code || '').trim());
}

function getRequestTypeLabel(type?: RequestType | string): string {
  const normalized = String(type || '').trim().toUpperCase();
  if (normalized === 'RETUR') return 'RETUR';
  if (normalized === 'PEMINJAMAN' || normalized === 'LOAN') return 'PEMINJAMAN';
  return 'EA';
}

function isReturnOrder(order: Pick<StockOrder, 'requestType'>): boolean {
  return getRequestTypeLabel(order.requestType) === 'RETUR';
}

function isLoanOrder(order: Pick<StockOrder, 'requestType'>): boolean {
  return getRequestTypeLabel(order.requestType) === 'PEMINJAMAN';
}

function getEaMethodLabel(order: StockOrder): EaMethod | null {
  if (getRequestTypeLabel(order.requestType) !== 'EA') return null;
  if (order.eaMethod === 'EA Pickup') return 'EA Pickup';
  if (order.eaMethod === 'EA Delivery') return 'EA Delivery';
  return null;
}

function getLoanResolutionLabel(order: StockOrder): string {
  const res = (order as StockOrder & { loanResolution?: string }).loanResolution;
  const normalized = String(res || '').trim().toUpperCase();
  if (normalized === 'EA') return 'EA';
  if (normalized === 'STO') return 'STO';
  return 'EA / STO';
}

function getOrderFlow(order: StockOrder): string[] {
  if (isReturnOrder(order)) return RETUR_ORDER_FLOW;
  if (isLoanOrder(order)) {
    return ['Pending', 'Checking', getLoanResolutionLabel(order), 'Delivered'];
  }
  return EA_ORDER_FLOW;
}

function getPortalStatusLabel(order: StockOrder): Exclude<TrackStatusFilter, 'All'> {
  if (!isReturnOrder(order) && order.status === 'Manager Approval') {
    return 'Checking';
  }
  return order.status;
}

function getPortalStepIndex(order: StockOrder): number {
  if (isLoanOrder(order)) {
    if (order.status === 'Delivered') return 3;
    if (order.status === 'Checking') return 1;
    return 0;
  }
  if (!isReturnOrder(order)) {
    if (order.status === 'Delivered') return 3;
    if (order.status === 'Ready Stock' || order.status === 'Not Ready') return 2;
    if (order.status === 'Checking' || order.status === 'Manager Approval') return 1;
    return 0;
  }
  const flow = getOrderFlow(order);
  const idx = flow.indexOf(getPortalStatusLabel(order));
  return idx >= 0 ? idx : 0;
}

function getRequestTypeBadgeClass(type?: RequestType | string): string {
  const label = getRequestTypeLabel(type);
  if (label === 'RETUR') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (label === 'PEMINJAMAN') return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  return 'bg-amber-50 text-amber-800 border-amber-200';
}

interface StorePortalViewProps {
  onSelectOrder: (orderId: string) => void;
}

export function StorePortalView({ onSelectOrder }: StorePortalViewProps) {
  const { isAdmin } = useAuth();
  const {
    stores,
    inventory,
    orders,
    settings,
    activeStoreId,
    setActiveStoreId,
    placeOrder,
    replaceOrderEvidence,
    notify,
  } = useWarehouse();

  const reuploadInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<'order' | 'track'>('order');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [stockFilter, setStockFilter] = useState<StockFilter>('All');
  const [catalogSort, setCatalogSort] = useState<CatalogSort>('name-asc');
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogPageSize, setCatalogPageSize] = useState(10);
  const [trackSearch, setTrackSearch] = useState('');
  const [trackStatusFilter, setTrackStatusFilter] = useState<TrackStatusFilter>('All');
  const [trackTypeFilter, setTrackTypeFilter] = useState<TrackTypeFilter>('All');
  const [trackPriorityFilter, setTrackPriorityFilter] = useState<TrackPriorityFilter>('All');
  const [trackAdjustedFilter, setTrackAdjustedFilter] = useState<TrackAdjustedFilter>('All');
  const [trackSort, setTrackSort] = useState<TrackSort>('newest');
  const [trackDateRange, setTrackDateRange] = useState<DateRangeValue>(DEFAULT_DATE_RANGE);
  const [trackPage, setTrackPage] = useState(1);
  const [trackPageSize, setTrackPageSize] = useState(10);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [requestType, setRequestType] = useState<RequestType>('EA');
  const [eaMethod, setEaMethod] = useState<EaMethod>('EA Delivery');
  const [priority, setPriority] = useState<OrderPriority>('Standard');
  const [notes, setNotes] = useState('');
  const [reuploadOrderId, setReuploadOrderId] = useState<string | null>(null);
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);
  const [viewingEvidenceOrder, setViewingEvidenceOrder] = useState<StockOrder | null>(null);
  const [recentOrder, setRecentOrder] = useState<StockOrder | null>(null);
  const [registerStoreOpen, setRegisterStoreOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [siteBubbleDismissed, setSiteBubbleDismissed] = useState(false);

  const settingsWithMarquee = settings as typeof settings & {
    portalMarqueeEnabled?: boolean;
    portalMarqueeText?: string;
  };
  const marqueeText = (settingsWithMarquee.portalMarqueeText || '').trim();
  const showMarquee = settingsWithMarquee.portalMarqueeEnabled !== false && marqueeText.length > 0;

  const selectedStore = useMemo(
    () => stores.find((s) => s.id === activeStoreId) || null,
    [stores, activeStoreId]
  );

  const canUseLoanType = isLoanAllowedForStore(selectedStore?.code);

  const requestTypeOptions = useMemo<{ id: RequestType; label: string }[]>(() => {
    const base: { id: RequestType; label: string }[] = [
      { id: 'EA', label: 'EA' },
      { id: 'RETUR', label: 'RETUR' },
    ];
    if (canUseLoanType) {
      base.push({ id: 'PEMINJAMAN' as RequestType, label: 'Peminjaman' });
    }
    return base;
  }, [canUseLoanType]);

  useEffect(() => {
    if (!canUseLoanType && getRequestTypeLabel(requestType) === 'PEMINJAMAN') {
      setRequestType('EA');
    }
  }, [canUseLoanType, requestType]);

  const normalizedCode = selectedStore?.code?.trim().toLowerCase() || '';
  const isSiteCodeMissing =
    !selectedStore ||
    !normalizedCode ||
    normalizedCode === '02' ||
    normalizedCode === '-';

  const categories = useMemo(() => {
    const set = new Set(inventory.map((i) => i.category));
    return ['All', ...Array.from(set).sort()];
  }, [inventory]);

  const hasCatalogFilters =
    Boolean(search.trim()) ||
    category !== 'All' ||
    stockFilter !== 'All' ||
    catalogSort !== 'name-asc';

  const resetCatalogFilters = () => {
    setSearch('');
    setCategory('All');
    setStockFilter('All');
    setCatalogSort('name-asc');
    setCatalogPage(1);
  };

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = inventory.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (stockFilter === 'In Cart') {
        if ((cart[item.sku] || 0) <= 0) return false;
      } else if (stockFilter !== 'All') {
        const status = getStockStatus(item.stockQty, item.reorderLevel).label;
        if (status !== stockFilter) return false;
      }
      if (!q) return true;
      return (
        item.sku.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.unit.toLowerCase().includes(q) ||
        (item.brand || '').toLowerCase().includes(q) ||
        (item.genericCode || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      switch (catalogSort) {
        case 'stock-desc':
          return b.stockQty - a.stockQty;
        case 'stock-asc':
          return a.stockQty - b.stockQty;
        case 'price-asc':
          return a.unitPrice - b.unitPrice;
        case 'price-desc':
          return b.unitPrice - a.unitPrice;
        case 'name-asc':
        default:
          return a.name.localeCompare(b.name);
      }
    });
  }, [inventory, category, stockFilter, catalogSort, search, cart]);

  const catalogTotalPages = Math.max(1, Math.ceil(filteredCatalog.length / catalogPageSize));
  const safeCatalogPage = Math.min(catalogPage, catalogTotalPages);
  const visibleCatalog = filteredCatalog.slice(
    (safeCatalogPage - 1) * catalogPageSize,
    safeCatalogPage * catalogPageSize
  );

  const cartLines = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([sku, qty]) => {
        const inv = inventory.find((i) => i.sku === sku);
        if (!inv) return null;
        const clampedQty = Math.min(qty, Math.max(0, inv.stockQty));
        return {
          sku: inv.sku,
          name: inv.name,
          unit: inv.unit,
          qty: clampedQty,
          unitPrice: inv.unitPrice,
          maxStock: inv.stockQty,
        };
      })
      .filter((line): line is NonNullable<typeof line> => line !== null && line.qty > 0);
  }, [cart, inventory]);

  const cartTotalUnits = cartLines.reduce((sum, l) => sum + l.qty, 0);
  const cartTotalValue = cartLines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);

  const storeOrders = useMemo(() => {
    if (!selectedStore) return [];
    return orders.filter((o) => o.storeId === selectedStore.id);
  }, [orders, selectedStore]);

  const trackStatusCounts = useMemo(() => {
    const counts: Record<TrackStatusFilter, number> = {
      All: storeOrders.length,
      Pending: 0,
      Checking: 0,
      'Ready Stock': 0,
      'Not Ready': 0,
      'Manager Approval': 0,
      Delivered: 0,
      Declined: 0,
      Cancelled: 0,
    };
    for (const o of storeOrders) {
      counts[getPortalStatusLabel(o)] += 1;
    }
    return counts;
  }, [storeOrders]);

  const trackTypeCounts = useMemo(() => {
    let ea = 0;
    let retur = 0;
    let peminjaman = 0;
    for (const o of storeOrders) {
      const label = getRequestTypeLabel(o.requestType);
      if (label === 'RETUR') retur += 1;
      else if (label === 'PEMINJAMAN') peminjaman += 1;
      else ea += 1;
    }
    return { All: storeOrders.length, EA: ea, RETUR: retur, PEMINJAMAN: peminjaman };
  }, [storeOrders]);

  const visibleStatusTabs = useMemo(() => {
    if (trackTypeFilter === 'EA') {
      return TRACK_STATUS_TABS.filter((s) => s !== 'Manager Approval');
    }
    if (getRequestTypeLabel(trackTypeFilter) === 'PEMINJAMAN') {
      return TRACK_STATUS_TABS.filter(
        (s) => s !== 'Manager Approval' && s !== 'Ready Stock' && s !== 'Not Ready'
      );
    }
    return TRACK_STATUS_TABS;
  }, [trackTypeFilter]);

  const hasTrackFilters =
    Boolean(trackSearch.trim()) ||
    trackStatusFilter !== 'All' ||
    trackTypeFilter !== 'All' ||
    trackPriorityFilter !== 'All' ||
    trackAdjustedFilter !== 'All' ||
    trackSort !== 'newest' ||
    isDateFilterActive(trackDateRange);

  const resetTrackFilters = () => {
    setTrackSearch('');
    setTrackStatusFilter('All');
    setTrackTypeFilter('All');
    setTrackPriorityFilter('All');
    setTrackAdjustedFilter('All');
    setTrackSort('newest');
    setTrackDateRange(DEFAULT_DATE_RANGE);
    setTrackPage(1);
  };

  const filteredStoreOrders = useMemo(() => {
    const q = trackSearch.trim().toLowerCase();
    const list = storeOrders.filter((ord) => {
      const portalStatus = getPortalStatusLabel(ord);
      const ordType = getRequestTypeLabel(ord.requestType);
      const ordEaMethod = getEaMethodLabel(ord) || '';
      if (trackStatusFilter !== 'All' && portalStatus !== trackStatusFilter) return false;
      if (trackTypeFilter !== 'All' && ordType !== getRequestTypeLabel(trackTypeFilter)) {
        return false;
      }
      if (trackPriorityFilter !== 'All' && ord.priority !== trackPriorityFilter) return false;
      if (trackAdjustedFilter === 'Adjusted' && !ord.qtyChangeReason) return false;
      if (!matchesDateRange(ord.createdAt, trackDateRange)) return false;
      if (!q) return true;
      return (
        ord.orderNumber.toLowerCase().includes(q) ||
        ordType.toLowerCase().includes(q) ||
        ordEaMethod.toLowerCase().includes(q) ||
        ord.status.toLowerCase().includes(q) ||
        portalStatus.toLowerCase().includes(q) ||
        ord.priority.toLowerCase().includes(q) ||
        (ord.notes && ord.notes.toLowerCase().includes(q)) ||
        (ord.declineReason && ord.declineReason.toLowerCase().includes(q)) ||
        (ord.qtyChangeReason && ord.qtyChangeReason.toLowerCase().includes(q)) ||
        ord.items.some(
          (i) => i.sku.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)
        ) ||
        ord.timeline.some((t) => t.note.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      switch (trackSort) {
        case 'oldest':
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'value-desc':
          return b.totalValue - a.totalValue;
        case 'value-asc':
          return a.totalValue - b.totalValue;
        case 'units-desc':
          return b.totalUnits - a.totalUnits;
        case 'newest':
        default:
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });
  }, [
    storeOrders,
    trackSearch,
    trackStatusFilter,
    trackTypeFilter,
    trackPriorityFilter,
    trackAdjustedFilter,
    trackSort,
    trackDateRange,
  ]);

  const trackTotalPages = Math.max(1, Math.ceil(filteredStoreOrders.length / trackPageSize));
  const safeTrackPage = Math.min(trackPage, trackTotalPages);
  const visibleStoreOrders = filteredStoreOrders.slice(
    (safeTrackPage - 1) * trackPageSize,
    safeTrackPage * trackPageSize
  );

  const handleStoreChange = (storeId: string) => {
    setActiveStoreId(storeId);
    setSiteBubbleDismissed(false);
    setTrackTypeFilter('All');
    setTrackStatusFilter('All');
    setTrackPage(1);
    setCart({});
    setEaMethod('EA Delivery');
    setRecentOrder(null);
  };

  const setItemQty = (sku: string, qty: number, maxStock: number) => {
    if (isSiteCodeMissing) {
      setSiteBubbleDismissed(false);
      return;
    }
    const safe = Math.max(0, Math.min(maxStock, Math.floor(qty)));
    setCart((prev) => {
      if (safe <= 0) {
        const next = { ...prev };
        delete next[sku];
        return next;
      }
      return { ...prev, [sku]: safe };
    });
  };

  const processReuploadEvidence = async (file: File | undefined) => {
    const orderId = reuploadOrderId;
    setReuploadOrderId(null);
    if (!file || !orderId) return;
    if (!file.type.startsWith('image/')) {
      notify('Invalid file', 'Please select an image file (PNG, JPG, WebP).', 'error');
      return;
    }
    if (file.size > MAX_IMAGE_FILE_BYTES) {
      notify('File too large', 'Please upload an image under 10 MB.', 'error');
      return;
    }
    setProcessingOrderId(orderId);
    try {
      const compressed = await compressImageToDataUrl(file);
      replaceOrderEvidence(orderId, compressed, file.name);
    } catch (err) {
      notify(
        'Upload failed',
        err instanceof Error ? err.message : 'Could not read image.',
        'error'
      );
    } finally {
      setProcessingOrderId(null);
      if (reuploadInputRef.current) reuploadInputRef.current.value = '';
    }
  };

  const handleSubmitOrder = () => {
    if (isSiteCodeMissing) {
      setSiteBubbleDismissed(false);
      return;
    }
    if (!selectedStore || cartLines.length === 0) return;
    const effectiveRequestType: RequestType =
      getRequestTypeLabel(requestType) === 'PEMINJAMAN' && !canUseLoanType
        ? 'EA'
        : requestType;
    const effectiveEaMethod: EaMethod | undefined =
      getRequestTypeLabel(effectiveRequestType) === 'EA' ? eaMethod : undefined;

    const created = placeOrder({
      storeId: selectedStore.id,
      requestType: effectiveRequestType,
      eaMethod: effectiveEaMethod,
      priority,
      notes,
      items: cartLines.map(({ sku, name, unit, qty, unitPrice }) => ({
        sku,
        name,
        unit,
        qty,
        unitPrice,
      })),
    });
    if (created) {
      setRecentOrder(created);
      setCart({});
      setNotes('');
      setPriority('Standard');
      setRequestType('EA');
      setEaMethod('EA Delivery');
      setTab('track');
    }
  };

  if (stores.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg px-6 py-16 text-center">
        <h2 className="text-base font-semibold text-slate-900">No partner stores configured</h2>
        <p className="text-sm text-slate-500 mt-1">
          {isAdmin
            ? 'Register a new store below or import stores via XLS in the Settings menu to start accepting orders.'
            : 'Register your store below to start placing stock orders.'}
        </p>
        <button
          type="button"
          onClick={() => setRegisterStoreOpen(true)}
          className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New Store
        </button>
        <RegisterStoreModal
          open={registerStoreOpen}
          onClose={() => setRegisterStoreOpen(false)}
          onRegistered={(created) => handleStoreChange(created.id)}
        />
        {tab === 'order' && (
          <SiteCodeBubble
            placement="floating"
            open={!siteBubbleDismissed}
            message=""
            onAction={() => {
              setSiteBubbleDismissed(true);
              setRegisterStoreOpen(true);
            }}
            onClose={() => setSiteBubbleDismissed(true)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {showMarquee && (
        <div
          role="status"
          aria-live="polite"
          className="group overflow-hidden rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900"
        >
          <span className="portal-marquee-track">{marqueeText}</span>
        </div>
      )}

      {/* Top Store Selector + Tab Bar */}
      <div className="bg-white border border-slate-200 rounded-lg px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 min-w-0">
          <label
            htmlFor="portal-store-select"
            className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0"
          >
            Ordering Store
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <StoreSearchSelect
                id="portal-store-select"
                stores={stores}
                selectedStore={selectedStore}
                onSelect={handleStoreChange}
              />
              {tab === 'order' && (
                <SiteCodeBubble
                  placement="anchored"
                  open={isSiteCodeMissing && !siteBubbleDismissed}
                  message=""
                  onAction={() => {
                    setSiteBubbleDismissed(true);
                    setRegisterStoreOpen(true);
                  }}
                  onClose={() => setSiteBubbleDismissed(true)}
                />
              )}
            </div>
            <button
              type="button"
              onClick={() => setRegisterStoreOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Store
            </button>
          </div>
          {selectedStore && (
            <span className="text-xs text-slate-500 truncate">
              {selectedStore.region}
              {selectedStore.contactName ? ` · ${selectedStore.contactName}` : ''}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto shrink-0">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setTab('order')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'order' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Place Order
            </button>
            <button
              type="button"
              onClick={() => setTab('track')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'track' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Track Orders
              <span className="font-mono tabular-nums text-slate-400 ml-1.5">
                {storeOrders.length}
              </span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Panduan penggunaan Store Order Portal"
          >
            <Info className="w-3.5 h-3.5 text-blue-700" />
            Panduan
          </button>
        </div>
      </div>

      {tab === 'order' ? (
        <div key="order" className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start animate-view-enter">
          {/* Warehouse Catalog */}
          <div className="xl:col-span-2 space-y-4">
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setCatalogPage(1);
                    }}
                    placeholder="Search SKU, product, category, or unit..."
                    aria-label="Search warehouse catalog"
                    className="w-full pl-9 pr-8 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setCatalogPage(1);
                      }}
                      aria-label="Clear catalog search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    value={stockFilter}
                    onChange={(e) => {
                      setStockFilter(e.target.value as StockFilter);
                      setCatalogPage(1);
                    }}
                    aria-label="Filter by stock availability"
                    className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="All">All Stock</option>
                    <option value="In Stock">In Stock</option>
                    <option value="Low Stock">Low Stock</option>
                    <option value="Out of Stock">Out of Stock</option>
                    <option value="In Cart">In Cart ({cartLines.length})</option>
                  </select>

                  <select
                    value={catalogSort}
                    onChange={(e) => {
                      setCatalogSort(e.target.value as CatalogSort);
                      setCatalogPage(1);
                    }}
                    aria-label="Sort warehouse catalog"
                    className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="name-asc">Name (A–Z)</option>
                    <option value="stock-desc">Stock: High → Low</option>
                    <option value="stock-asc">Stock: Low → High</option>
                    <option value="price-asc">Price: Low → High</option>
                    <option value="price-desc">Price: High → Low</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setCategory(cat);
                        setCatalogPage(1);
                      }}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        category === cat
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0 whitespace-nowrap">
                  <span className="font-mono tabular-nums">
                    {filteredCatalog.length} / {inventory.length} SKUs
                  </span>
                  {hasCatalogFilters && (
                    <button
                      type="button"
                      onClick={resetCatalogFilters}
                      className="font-medium text-blue-700 hover:underline cursor-pointer"
                    >
                      Reset filters
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              {filteredCatalog.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <p className="text-sm font-medium text-slate-900">
                    No warehouse items match your filters
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Try adjusting your search query, category, or stock availability filter.
                  </p>
                  {hasCatalogFilters && (
                    <button
                      type="button"
                      onClick={resetCatalogFilters}
                      className="mt-4 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      Reset filters
                    </button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                        <th className="py-2.5 px-6">Product</th>
                        <th className="py-2.5 px-4 whitespace-nowrap text-right">Unit Price</th>
                        <th className="py-2.5 px-4 whitespace-nowrap text-right">Available</th>
                        <th className="py-2.5 px-6 whitespace-nowrap text-right">Order Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {visibleCatalog.map((item) => {
                        const qty = cart[item.sku] || 0;
                        const stockState = getStockStatus(item.stockQty, item.reorderLevel);
                        const outOfStock = item.stockQty <= 0;

                        return (
                          <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3 px-6">
                              <p className="font-medium text-slate-900">{item.name}</p>
                              <p className="text-xs text-slate-500 font-mono">
                                {[item.sku, item.category, item.brand, item.unit]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                              {formatCurrency(item.unitPrice, settings.currencySymbol)}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                                {item.stockQty}
                              </span>
                              <span className={`block text-[11px] font-medium ${stockState.colorClass}`}>
                                {stockState.label}
                              </span>
                            </td>
                            <td className="py-3 px-6 text-right whitespace-nowrap">
                              {outOfStock ? (
                                <span className="text-xs text-slate-400">Unavailable</span>
                              ) : qty === 0 ? (
                                <button
                                  type="button"
                                  onClick={() => setItemQty(item.sku, 1, item.stockQty)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded-md hover:bg-blue-50 transition-colors cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Add
                                </button>
                              ) : (
                                <div className="inline-flex items-center border border-slate-300 rounded-md bg-white overflow-hidden">
                                  <button
                                    type="button"
                                    onClick={() => setItemQty(item.sku, qty - 1, item.stockQty)}
                                    className="px-2 py-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                                    aria-label={`Decrease quantity for ${item.name}`}
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <input
                                    type="number"
                                    min={0}
                                    max={item.stockQty}
                                    value={qty}
                                    onChange={(e) =>
                                      setItemQty(item.sku, Number(e.target.value), item.stockQty)
                                    }
                                    aria-label={`Order quantity for ${item.name}`}
                                    className="w-12 text-center text-xs font-mono tabular-nums py-1.5 border-x border-slate-200 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setItemQty(item.sku, qty + 1, item.stockQty)}
                                    disabled={qty >= item.stockQty}
                                    className="px-2 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                                    aria-label={`Increase quantity for ${item.name}`}
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <Pagination
                    currentPage={safeCatalogPage}
                    totalItems={filteredCatalog.length}
                    pageSize={catalogPageSize}
                    pageSizeOptions={[10, 25, 50, 100]}
                    itemLabel="items"
                    onPageChange={setCatalogPage}
                    onPageSizeChange={(next) => {
                      setCatalogPageSize(next);
                      setCatalogPage(1);
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Sticky Order Request Panel */}
          <aside className="bg-white border border-slate-200 rounded-lg xl:sticky xl:top-24 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900">Stock Request</h2>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {cartTotalUnits} units
              </span>
            </div>

            {cartLines.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-medium text-slate-700">Your cart is empty</p>
                <p className="text-xs text-slate-500 mt-1">
                  Add available items from the warehouse catalog to request stock for{' '}
                  {selectedStore?.name || 'your store'}.
                </p>
              </div>
            ) : (
              <>
                <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                  {cartLines.map((line) => (
                    <li key={line.sku} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 truncate">{line.name}</p>
                        <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {line.qty} × {formatCurrency(line.unitPrice, settings.currencySymbol)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-mono font-medium tabular-nums text-slate-900">
                          {formatCurrency(line.qty * line.unitPrice, settings.currencySymbol)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setItemQty(line.sku, 0, line.maxStock)}
                          className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                          aria-label={`Remove ${line.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="px-5 py-4 border-t border-slate-200 space-y-3 bg-slate-50/50">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Request Type
                    </label>
                    <div
                      className={`grid gap-1 p-1 bg-slate-200/70 rounded-md ${
                        requestTypeOptions.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
                      }`}
                    >
                      {requestTypeOptions.map((rt) => (
                        <button
                          key={rt.id}
                          type="button"
                          onClick={() => setRequestType(rt.id)}
                          className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                            getRequestTypeLabel(requestType) === getRequestTypeLabel(rt.id)
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {rt.label}
                        </button>
                      ))}
                    </div>

                    {getRequestTypeLabel(requestType) === 'EA' && (
                      <div className="mt-2 space-y-1">
                        <label className="block text-[11px] font-medium text-slate-500">
                          EA Sub-Type
                        </label>
                        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-md">
                          {(['EA Delivery', 'EA Pickup'] as EaMethod[]).map((method) => {
                            const active = eaMethod === method;
                            return (
                              <button
                                key={method}
                                type="button"
                                onClick={() => setEaMethod(method)}
                                className={`py-1.5 px-2 text-xs font-medium rounded transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-white text-blue-700 shadow-xs font-semibold'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {method}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Priority
                    </label>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-md">
                      {(['Standard', 'Urgent'] as OrderPriority[]).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setPriority(p)}
                          className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                            priority === p
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="portal-notes"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Delivery Instructions
                    </label>
                    <textarea
                      id="portal-notes"
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Dock hours, contact name, packaging notes..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                    />
                  </div>

                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm">
                    <span className="text-slate-600">Estimated Total</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(cartTotalValue, settings.currencySymbol)}
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-500 leading-snug">
                    {requestType === 'RETUR'
                      ? 'After submitting, your RETUR order moves through Pending, Checking, Manager Approval, and Delivered. Upload your approval evidence photo in Track Orders for warehouse review.'
                      : isLoanOrder({ requestType })
                        ? 'After submitting, your Peminjaman order moves through Pending, Checking, EA/STO resolution, and Delivered/Cancelled. Cantumkan durasi/keperluan peminjaman di Delivery Instructions.'
                        : `After submitting, your EA (${eaMethod}) order moves through Pending, Checking, Ready Stock / Not Ready, and Delivered.`}
                  </p>

                  <button
                    type="button"
                    onClick={handleSubmitOrder}
                    disabled={isSiteCodeMissing || selectedStore?.status === 'Paused'}
                    className="w-full py-2.5 px-4 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    {isSiteCodeMissing
                      ? 'Isi Kode Site Terlebih Dahulu'
                      : selectedStore?.status === 'Paused'
                        ? 'Store Account Paused'
                        : requestType === 'RETUR'
                          ? 'Submit RETUR Order'
                          : isLoanOrder({ requestType })
                            ? 'Submit Peminjaman Order'
                            : `Submit ${eaMethod} Order`}
                  </button>
                </div>
              </>
            )}
          </aside>
        </div>
      ) : (
        /* Real-Time Tracking Tab for Selected Store */
        <div key="track" className="space-y-4 animate-view-enter">
          {(() => {
            const managerPhone = settings.managerPhone.trim();
            const managerTelHref = managerPhone
              ? `tel:${managerPhone.replace(/[^\d+]/g, '')}`
              : '';
            const hasValidManagerDigits = normalizeWhatsAppNumber(managerPhone).length > 0;
            const managerWaMessage = selectedStore
              ? `Hello Manager Eiger Tac, I am contacting you regarding stock orders for ${selectedStore.name} (${selectedStore.code}).`
              : 'Hello Manager Eiger Tac, I would like to follow up on a stock order.';

            return (
              <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    Contact Manager Eiger Tac
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {managerPhone ? (
                      <>
                        Reach the manager for approval confirmation or order follow-ups:{' '}
                        <span className="font-mono font-semibold text-slate-900">
                          {managerPhone}
                        </span>
                      </>
                    ) : isAdmin ? (
                      'Set the Manager Contact Number in Settings → Warehouse Profile so stores can contact the manager directly.'
                    ) : (
                      'Manager contact number has not been configured yet. Please check with your warehouse administrator.'
                    )}
                  </p>
                </div>
                {managerPhone && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {hasValidManagerDigits && (
                      <a
                        href={buildWhatsAppUrl(managerPhone, managerWaMessage)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        WhatsApp Manager
                      </a>
                    )}
                    {managerTelHref && (
                      <a
                        href={managerTelHref}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Call
                      </a>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {recentOrder && (
            <div className="bg-white border border-emerald-200 rounded-lg px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-semibold text-slate-900">
                    Order {recentOrder.orderNumber} submitted
                  </p>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${getRequestTypeBadgeClass(
                      recentOrder.requestType
                    )}`}
                  >
                    {getRequestTypeLabel(recentOrder.requestType)}
                  </span>
                  {getEaMethodLabel(recentOrder) && (
                    <span className="px-2 py-0.5 text-[10px] font-semibold rounded border bg-sky-50 text-sky-700 border-sky-200">
                      {getEaMethodLabel(recentOrder)}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  {isReturnOrder(recentOrder)
                    ? 'Your RETUR order is now Pending warehouse checking. Upload your approval evidence photo below for the Manager Approval step, and optionally notify the warehouse team on WhatsApp.'
                    : isLoanOrder(recentOrder)
                      ? 'Your Peminjaman order is now Pending warehouse checking and will move through Checking, EA/STO resolution, and Delivered/Cancelled. Optionally notify the warehouse team on WhatsApp.'
                      : `Your EA (${getEaMethodLabel(recentOrder) || 'EA Delivery'}) order is now Pending warehouse checking and will move through Checking, Ready Stock / Not Ready, to Delivered. Optionally notify the warehouse team on WhatsApp.`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={buildWhatsAppUrl(
                    settings.warehouseWhatsApp,
                    formatNewOrderWhatsAppMessage(recentOrder, settings)
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800 whitespace-nowrap"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Notify Warehouse WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => {
                    void copyTextToClipboard(
                      formatNewOrderWhatsAppMessage(recentOrder, settings)
                    ).then((ok) => {
                      if (ok) notify('Order summary copied', 'Paste into WhatsApp.', 'success');
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() => setRecentOrder(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="Dismiss order confirmation"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {storeOrders.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg px-6 py-14 text-center">
              <p className="text-sm font-medium text-slate-900">
                No orders yet for {selectedStore?.name || 'this store'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Submit a stock request to track real-time warehouse fulfillment status here.
              </p>
              <button
                type="button"
                onClick={() => setTab('order')}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
              >
                Place First Order
              </button>
            </div>
          ) : (
            <>
              {/* Track Orders Filter Controls */}
              <div className="bg-white border border-slate-200 rounded-lg px-5 py-4 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={trackSearch}
                      onChange={(e) => {
                        setTrackSearch(e.target.value);
                        setTrackPage(1);
                      }}
                      placeholder="Search order #, SKU, product, or status note..."
                      aria-label="Search store orders"
                      className="w-full pl-9 pr-8 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    {trackSearch && (
                      <button
                        type="button"
                        onClick={() => {
                          setTrackSearch('');
                          setTrackPage(1);
                        }}
                        aria-label="Clear order search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      value={trackPriorityFilter}
                      onChange={(e) => {
                        setTrackPriorityFilter(e.target.value as TrackPriorityFilter);
                        setTrackPage(1);
                      }}
                      aria-label="Filter orders by priority"
                      className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="All">All Priorities</option>
                      <option value="Urgent">Urgent Only</option>
                      <option value="Standard">Standard Only</option>
                    </select>

                    <select
                      value={trackAdjustedFilter}
                      onChange={(e) => {
                        setTrackAdjustedFilter(e.target.value as TrackAdjustedFilter);
                        setTrackPage(1);
                      }}
                      aria-label="Filter orders by quantity adjustment"
                      className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="All">All Orders</option>
                      <option value="Adjusted">Qty Adjusted Only</option>
                    </select>

                    <select
                      value={trackSort}
                      onChange={(e) => {
                        setTrackSort(e.target.value as TrackSort);
                        setTrackPage(1);
                      }}
                      aria-label="Sort store orders"
                      className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="newest">Newest First</option>
                      <option value="oldest">Oldest First</option>
                      <option value="value-desc">Value: High → Low</option>
                      <option value="value-asc">Value: Low → High</option>
                      <option value="units-desc">Most Units</option>
                    </select>
                  </div>
                </div>

                <DateRangeFilter
                  value={trackDateRange}
                  onChange={(next) => {
                    setTrackDateRange(next);
                    setTrackPage(1);
                  }}
                  ariaLabel="Filter store orders by date"
                />

                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-1">
                  <div className="flex flex-wrap items-center gap-2 overflow-x-auto pb-0.5">
                    <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
                      {(
                        [
                          { id: 'All', label: 'All Types', count: trackTypeCounts.All },
                          { id: 'EA', label: 'EA', count: trackTypeCounts.EA },
                          { id: 'RETUR', label: 'RETUR', count: trackTypeCounts.RETUR },
                          ...(trackTypeCounts.PEMINJAMAN > 0 || canUseLoanType
                            ? [
                                {
                                  id: 'PEMINJAMAN' as RequestType,
                                  label: 'Peminjaman',
                                  count: trackTypeCounts.PEMINJAMAN,
                                },
                              ]
                            : []),
                        ] as { id: TrackTypeFilter; label: string; count: number }[]
                      ).map((typeTab) => {
                        const active = trackTypeFilter === typeTab.id;
                        return (
                          <button
                            key={typeTab.id}
                            type="button"
                            onClick={() => {
                              setTrackTypeFilter(typeTab.id);
                              if (
                                (typeTab.id === 'EA' ||
                                  getRequestTypeLabel(typeTab.id) === 'PEMINJAMAN') &&
                                trackStatusFilter === 'Manager Approval'
                              ) {
                                setTrackStatusFilter('All');
                              }
                              if (
                                getRequestTypeLabel(typeTab.id) === 'PEMINJAMAN' &&
                                (trackStatusFilter === 'Ready Stock' ||
                                  trackStatusFilter === 'Not Ready')
                              ) {
                                setTrackStatusFilter('All');
                              }
                              setTrackPage(1);
                            }}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {typeTab.label}
                            <span className="font-mono tabular-nums text-slate-400 ml-1">
                              {typeTab.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
                      {visibleStatusTabs.map((statusTab) => {
                        const active = trackStatusFilter === statusTab;
                        return (
                          <button
                            key={statusTab}
                            type="button"
                            onClick={() => {
                              setTrackStatusFilter(statusTab);
                              setTrackPage(1);
                            }}
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {statusTab}
                            <span className="font-mono tabular-nums text-slate-400 ml-1">
                              {trackStatusCounts[statusTab]}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0 whitespace-nowrap">
                    <span className="font-mono tabular-nums">
                      {filteredStoreOrders.length} / {storeOrders.length} orders
                    </span>
                    {hasTrackFilters && (
                      <button
                        type="button"
                        onClick={resetTrackFilters}
                        className="font-medium text-blue-700 hover:underline cursor-pointer"
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {filteredStoreOrders.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center">
                  <p className="text-sm font-medium text-slate-900">
                    No matching orders for {selectedStore?.name || 'this store'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Try clearing your search or status filters to see all orders.
                  </p>
                  {hasTrackFilters && (
                    <button
                      type="button"
                      onClick={resetTrackFilters}
                      className="mt-4 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      Reset filters
                    </button>
                  )}
                </div>
              ) : (
                visibleStoreOrders.map((order) => {
                  const hasReturnFlow = isReturnOrder(order);
                  const hasLoanFlow = isLoanOrder(order);
                  const eaMethodLabel = getEaMethodLabel(order);
                  const orderFlow = getOrderFlow(order);
                  const portalStatus = getPortalStatusLabel(order);
                  const stepIdx = getPortalStepIndex(order);

                  return (
                    <article
                      key={order.id}
                      className="bg-white border border-slate-200 rounded-lg px-6 py-5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                        <div>
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <h3 className="font-mono text-sm font-semibold text-slate-900">
                              {order.orderNumber}
                            </h3>
                            <span
                              className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${getRequestTypeBadgeClass(
                                order.requestType
                              )}`}
                            >
                              {getRequestTypeLabel(order.requestType)}
                            </span>
                            {eaMethodLabel && (
                              <span className="px-2 py-0.5 text-[10px] font-semibold rounded border bg-sky-50 text-sky-700 border-sky-200">
                                {eaMethodLabel}
                              </span>
                            )}
                            {hasLoanFlow && (
                              <span className="px-2 py-0.5 text-[10px] font-semibold rounded border bg-slate-900 text-white border-slate-900">
                                {getLoanResolutionLabel(order)}
                              </span>
                            )}
                            <span
                              className={`text-xs font-semibold ${getOrderStatusTextColor(
                                portalStatus as OrderStatus
                              )}`}
                            >
                              {portalStatus}
                            </span>
                            {order.priority === 'Urgent' && (
                              <span className="text-xs font-medium text-red-700">· Urgent</span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {order.totalUnits} units ·{' '}
                            {formatCurrency(order.totalValue, settings.currencySymbol)} · Updated{' '}
                            {formatTimestamp(order.updatedAt)}
                          </p>
                        </div>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => onSelectOrder(order.id)}
                            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                          >
                            View Full Details
                          </button>
                        )}
                      </div>

                      {order.status === 'Declined' ? (
                        <div className="pt-4 space-y-1">
                          <p className="text-xs font-medium text-red-700">
                            Order declined by the warehouse.
                          </p>
                          <p className="text-xs text-slate-600">
                            {order.declineReason || order.timeline[order.timeline.length - 1]?.note}
                          </p>
                        </div>
                      ) : order.status === 'Cancelled' ? (
                        <p className="pt-4 text-xs font-medium text-red-700">
                          Order cancelled. {order.timeline[order.timeline.length - 1]?.note}
                        </p>
                      ) : (
                        <div className="pt-4 grid gap-3 sm:gap-2 grid-cols-2 sm:grid-cols-4">
                          {orderFlow.map((step, idx) => {
                            const completed = idx < stepIdx;
                            const active = idx === stepIdx;
                            const isEaNotReady =
                              !hasReturnFlow &&
                              !hasLoanFlow &&
                              idx === 2 &&
                              order.status === 'Not Ready';
                            const stepLabel = isEaNotReady ? 'Not Ready' : step;
                            const showEvidenceSlot = hasReturnFlow && step === 'Manager Approval';
                            return (
                              <div key={step} className="flex flex-col min-w-0">
                                <div className="flex items-center gap-1.5 mb-1.5">
                                  <div
                                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-medium shrink-0 ${
                                      completed
                                        ? 'bg-emerald-600 text-white'
                                        : isEaNotReady
                                          ? 'bg-amber-600 text-white'
                                          : active
                                            ? 'bg-blue-700 text-white'
                                            : 'bg-slate-100 text-slate-400 border border-slate-200'
                                    }`}
                                  >
                                    {completed ? <Check className="w-3 h-3" /> : idx + 1}
                                  </div>
                                  {idx < orderFlow.length - 1 && (
                                    <div
                                      className={`h-px flex-1 ${
                                        completed ? 'bg-emerald-600' : 'bg-slate-200'
                                      }`}
                                    />
                                  )}
                                </div>
                                <span
                                  className={`text-xs ${
                                    isEaNotReady
                                      ? 'font-semibold text-amber-800'
                                      : active
                                        ? 'font-semibold text-slate-900'
                                        : completed
                                          ? 'font-medium text-emerald-700'
                                          : 'text-slate-400'
                                  }`}
                                >
                                  {stepLabel}
                                </span>

                                {showEvidenceSlot && (
                                  <div className="mt-2 min-w-0">
                                    {order.approvalEvidenceImageUrl ? (
                                      <div
                                        className={`p-2 rounded-md border text-[11px] space-y-1.5 ${
                                          order.evidenceStatus === 'Valid'
                                            ? 'bg-emerald-50/70 border-emerald-200'
                                            : order.evidenceStatus === 'Invalid'
                                              ? 'bg-red-50/70 border-red-200'
                                              : 'bg-slate-50 border-slate-200'
                                        }`}
                                      >
                                        <div className="flex items-center gap-2 min-w-0">
                                          <button
                                            type="button"
                                            onClick={() => setViewingEvidenceOrder(order)}
                                            className="shrink-0 cursor-pointer rounded overflow-hidden border border-slate-200 bg-white hover:opacity-90"
                                            title="View approval evidence photo"
                                          >
                                            <img
                                              src={order.approvalEvidenceImageUrl}
                                              alt={`Approval evidence for ${order.orderNumber}`}
                                              className="w-8 h-8 object-cover block"
                                            />
                                          </button>
                                          <div className="min-w-0 flex-1">
                                            <p
                                              className={`font-semibold leading-tight ${
                                                order.evidenceStatus === 'Valid'
                                                  ? 'text-emerald-700'
                                                  : order.evidenceStatus === 'Invalid'
                                                    ? 'text-red-700'
                                                    : 'text-amber-700'
                                              }`}
                                            >
                                              {order.evidenceStatus || 'Pending Review'}
                                            </p>
                                            <p className="text-[10px] text-slate-600 truncate">
                                              {order.evidenceReviewNote ||
                                                order.approvalEvidenceImageName ||
                                                'Awaiting review'}
                                            </p>
                                          </div>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() => setViewingEvidenceOrder(order)}
                                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                                          >
                                            <Eye className="w-3 h-3" />
                                            View
                                          </button>
                                          {order.evidenceStatus === 'Invalid' && (
                                            <button
                                              type="button"
                                              disabled={processingOrderId === order.id}
                                              onClick={() => {
                                                setReuploadOrderId(order.id);
                                                reuploadInputRef.current?.click();
                                              }}
                                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-white bg-blue-700 rounded hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-500 cursor-pointer whitespace-nowrap"
                                            >
                                              <Upload className="w-3 h-3" />
                                              {processingOrderId === order.id
                                                ? 'Uploading...'
                                                : 'Re-upload'}
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    ) : (
                                      order.status !== 'Delivered' && (
                                        <div
                                          className={`p-2 rounded-md border border-dashed text-[11px] space-y-1.5 ${
                                            active
                                              ? 'border-amber-400 bg-amber-50/80'
                                              : 'border-slate-300 bg-slate-50/80'
                                          }`}
                                        >
                                          <p
                                            className={`leading-snug flex items-start gap-1.5 ${
                                              active
                                                ? 'text-amber-950 font-medium'
                                                : 'text-slate-600'
                                            }`}
                                          >
                                            <ImagePlus
                                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                                active ? 'text-amber-700' : 'text-slate-400'
                                              }`}
                                            />
                                            <span>
                                              {active
                                                ? 'Evidence photo required'
                                                : 'Upload approval photo'}
                                            </span>
                                          </p>
                                          <button
                                            type="button"
                                            disabled={processingOrderId === order.id}
                                            onClick={() => {
                                              setReuploadOrderId(order.id);
                                              reuploadInputRef.current?.click();
                                            }}
                                            className={`inline-flex items-center justify-center gap-1 w-full px-2 py-1 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap disabled:bg-slate-300 disabled:text-slate-500 ${
                                              active
                                                ? 'text-white bg-blue-700 hover:bg-blue-800'
                                                : 'text-slate-700 bg-white border border-slate-300 hover:bg-slate-100'
                                            }`}
                                          >
                                            <Upload className="w-3 h-3" />
                                            {processingOrderId === order.id
                                              ? 'Uploading...'
                                              : 'Upload Photo'}
                                          </button>
                                        </div>
                                      )
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {order.qtyChangeReason && (
                        <div className="mt-4 px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 space-y-1">
                          <p>
                            <span className="font-semibold">Requested quantity adjusted by warehouse:</span>{' '}
                            {order.qtyChangeReason}
                          </p>
                          <p className="font-mono text-[11px] text-amber-800">
                            {order.items
                              .filter((i) => i.originalQty !== undefined && i.originalQty !== i.qty)
                              .map((i) => `${i.sku}: ${i.originalQty} → ${i.qty}`)
                              .join(' · ')}
                          </p>
                        </div>
                      )}

                      {order.timeline.length > 0 && (
                        <p className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-600">
                          Latest update: {order.timeline[order.timeline.length - 1].note}
                        </p>
                      )}
                    </article>
                  );
                })
              )}
              {filteredStoreOrders.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <Pagination
                    currentPage={safeTrackPage}
                    totalItems={filteredStoreOrders.length}
                    pageSize={trackPageSize}
                    pageSizeOptions={[5, 10, 25, 50]}
                    itemLabel="orders"
                    onPageChange={setTrackPage}
                    onPageSizeChange={(next) => {
                      setTrackPageSize(next);
                      setTrackPage(1);
                    }}
                  />
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Hidden input for requester uploading or re-uploading approval evidence */}
      <input
        ref={reuploadInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void processReuploadEvidence(e.target.files?.[0])}
        className="hidden"
      />

      {/* Full-Size Evidence Preview Modal */}
      {viewingEvidenceOrder && viewingEvidenceOrder.approvalEvidenceImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Approval evidence for ${viewingEvidenceOrder.orderNumber}`}
        >
          <div
            className="fixed inset-0 bg-slate-950/60 animate-backdrop-enter"
            onClick={() => setViewingEvidenceOrder(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Approval Evidence —{' '}
                  <span className="font-mono">{viewingEvidenceOrder.orderNumber}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Status: {viewingEvidenceOrder.evidenceStatus || 'Pending Review'}
                  {viewingEvidenceOrder.approvalEvidenceUploadedAt
                    ? ` · Uploaded ${formatTimestamp(viewingEvidenceOrder.approvalEvidenceUploadedAt)}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingEvidenceOrder(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close evidence preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-3">
              <div className="rounded-lg border border-slate-200 bg-slate-100 p-2 flex items-center justify-center">
                <img
                  src={viewingEvidenceOrder.approvalEvidenceImageUrl}
                  alt={`Approval evidence for ${viewingEvidenceOrder.orderNumber}`}
                  className="max-h-[60vh] w-auto object-contain rounded"
                />
              </div>
              {viewingEvidenceOrder.evidenceReviewNote && (
                <p className="text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">Warehouse Review Note:</span>{' '}
                  {viewingEvidenceOrder.evidenceReviewNote}
                </p>
              )}
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end bg-slate-50/50">
              <button
                type="button"
                onClick={() => setViewingEvidenceOrder(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual New Store Registration Modal */}
      <RegisterStoreModal
        open={registerStoreOpen}
        onClose={() => setRegisterStoreOpen(false)}
        onRegistered={(created) => handleStoreChange(created.id)}
      />

      {/* Indonesian Portal Usage Guide Modal */}
      <PortalGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
