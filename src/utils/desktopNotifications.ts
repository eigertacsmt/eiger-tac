let audioCtx: AudioContext | null = null;

export async function requestOrderNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return Notification.requestPermission();
}

export function playOrderBeep() {
  if (typeof window === 'undefined') return;
  const AudioContextCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioContextCtor) return;

  audioCtx = audioCtx ?? new AudioContextCtor();
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }

  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.value = 880;
  gain.gain.value = 0.08;
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.18);
}

export function showNewOrderNotification(params: {
  orderNumber: string;
  storeName: string;
  requestType?: string;
  totalUnits: number;
  onClick?: () => void;
}) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  playOrderBeep();

  const notification = new Notification(`Order Baru: ${params.orderNumber}`, {
    body: `${params.storeName} · ${params.requestType || 'EA'} · ${params.totalUnits} units`,
    tag: `order-${params.orderNumber}`,
  });

  notification.onclick = () => {
    window.focus();
    params.onClick?.();
    notification.close();
  };
}
