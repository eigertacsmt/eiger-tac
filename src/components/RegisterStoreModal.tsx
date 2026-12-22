import {
  FormEvent,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { GripHorizontal, Minus, Maximize2, Pin, Store, X } from 'lucide-react';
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
  const [autoMinimizeOnScroll, setAutoMinimizeOnScroll] = useState(false);
  const [scrollShiftY, setScrollShiftY] = useState(0);

  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScrollYRef = useRef(0);
  const scrollIdleTimerRef = useRef<number | null>(null);

  const clampOffset = (x: number, y: number) => {
    const rect = panelRef.current?.getBoundingClientRect();
    const width = rect?.width ?? Math.min(512, window.innerWidth - 32);
    const height = rect?.height ?? 440;
    const margin = 16;

    const maxX = Math.max(0, (window.innerWidth - width) / 2 - margin);
    const maxY = Math.max(0, (window.innerHeight - height) / 2 - margin);

    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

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
    setOffset({ x: 0, y: 0 });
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

        if (autoMinimizeOnScroll && Math.abs(deltaY) > 6) {
          setMinimized(true);
        }

        // Jaga posisi tetap kembali ke tengah tampilan saat halaman di-scroll
        setOffset((prev) => clampOffset(prev.x * 0.85, prev.y * 0.85));

        if (scrollIdleTimerRef.current !== null) {
          window.clearTimeout(scrollIdleTimerRef.current);
        }
        scrollIdleTimerRef.current = window.setTimeout(() => {
          setScrollShiftY(0);
        }, 180);
      });
    };

    const handleResize = () => {
      set
