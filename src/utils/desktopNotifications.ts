const UNREAD_KEY = 'eigertac_unread_orders_count';
const UNREAD_EVENT = 'eigertac:unread-change';

let audioCtx: AudioContext | null = null;

function dispatchUnreadChange(count: number): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<number>(UNREAD_EVENT, { detail: count }));
}

export function getUnreadOrdersCount(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(UNREAD_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function syncDocumentTitleUnread(count = getUnreadOrdersCount()): void {
  if (typeof document === 'undefined') return;
  const baseTitle = document.title.replace(/^\(\d+\)\s*/, '');
  document.title = count > 0 ? `(${count}) ${baseTitle}` : baseTitle;
}

export function setUnreadOrdersCount(count: number): number {
  const safe = Math.max(0, Math.floor(count));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(UNREAD_KEY, String(safe));
    } catch {
      // Ignore storage quota errors
    }
  }
  syncDocumentTitleUnread(safe);
  dispatchUnreadChange(safe);
  return safe;
}

export function incrementUnreadOrdersCount(delta = 1): number {
  return setUnreadOrdersCount(getUnreadOrdersCount() + delta);
}

export function clearUnreadOrdersCount(): number {
  return setUnreadOrdersCount(0);
}

export function subscribeUnreadOrdersCount(
  onChange: (count: number) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleCustom = (event: Event) => {
    const detail = (event as CustomEvent<number>).detail;
    onChange(typeof detail === 'number' ? detail : getUnreadOrdersCount());
  };

  const handleStorage = (event: StorageEvent) => {
    if (event.key === UNREAD_KEY) {
      const next = getUnreadOrdersCount();
      syncDocumentTitleUnread(next);
      onChange(next);
    }
  };

  window.addEventListener(UNREAD_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);

  return () => {
    window.removeEventListener(UNREAD_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}

export function playOrderAlertSound(): void {
  if (typeof window === 'undefined') return;
  const AudioContextCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextCtor) return;

  try {
    audioCtx = audioCtx ?? new AudioContextCtor();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }

    const now = audioCtx.currentTime;
    const notes = [880, 1174.66];

    notes.forEach((freq, idx) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.3);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.32);
    });
  } catch {
    // Autoplay may be blocked before user interaction
  }
}

export function playOrderBeep(): void {
  playOrderAlertSound();
}

export async function requestOrderNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    playOrderAlertSound();
    return 'granted';
  }
  if (Notification.permission === 'denied') return 'denied';
  const result = await Notification.requestPermission();
  if (result === 'granted') {
    playOrderAlertSound();
  }
  return result;
}

export function showNewOrderNotification(params: {
  orderNumber: string;
  storeName: string;
  requestType?: string;
  totalUnits: number;
  onClick?: () => void;
}): void {
  const nextUnread = incrementUnreadOrdersCount(1);
  playOrderAlertSound();

  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const notification = new Notification(
    `Order Baru: ${params.orderNumber} (${nextUnread})`,
    {
      body: `${params.storeName} · ${params.requestType || 'EA'} · ${params.totalUnits} units`,
      tag: `order-${params.orderNumber}`,
    }
  );

  notification.onclick = () => {
    window.focus();
    clearUnreadOrdersCount();
    params.onClick?.();
    notification.close();
  };
}
