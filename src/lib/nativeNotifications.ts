export interface AppNotification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  type: 'request' | 'quote' | 'accepted' | 'mechanic' | 'test';
  clickUrl?: string;
}

const NOTIFICATIONS_STORAGE_KEY = 'texiar_inapp_notifications_v1';
const NOTIFICATION_EVENT = 'texiar:new-notification';
const NOTIFICATION_LIST_EVENT = 'texiar:notifications-changed';

export function isDeviceNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getDeviceNotificationPermission(): NotificationPermission {
  if (!isDeviceNotificationSupported()) return 'denied';
  return Notification.permission;
}

export async function requestDeviceNotificationPermission(): Promise<NotificationPermission> {
  if (!isDeviceNotificationSupported()) return 'denied';
  try {
    const perm = await Notification.requestPermission();
    return perm;
  } catch {
    return 'denied';
  }
}

// Play pleasant dual-tone chime using Web Audio API (zero external assets, instant & reliable)
export function playNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    const now = ctx.currentTime;

    // Tone 1: 587.33 Hz (D5)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now);
    gain1.gain.setValueAtTime(0, now);
    gain1.gain.linearRampToValueAtTime(0.18, now + 0.02);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.35);

    // Tone 2: 880.00 Hz (A5)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880.0, now + 0.09);
    gain2.gain.setValueAtTime(0, now + 0.09);
    gain2.gain.linearRampToValueAtTime(0.24, now + 0.11);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.09);
    osc2.stop(now + 0.58);
  } catch {
    // Audio autoplay might be suspended by browser policy
  }
}

export function getStoredAppNotifications(): AppNotification[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.slice(0, 50);
      }
    }
  } catch {
    // Ignore storage parse errors
  }
  return [];
}

export function saveAppNotifications(notifications: AppNotification[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      NOTIFICATIONS_STORAGE_KEY,
      JSON.stringify(notifications.slice(0, 50))
    );
  } catch {
    // Ignore quota errors
  }
  window.dispatchEvent(
    new CustomEvent(NOTIFICATION_LIST_EVENT, { detail: notifications })
  );
}

export async function showDeviceNotification(options: {
  title: string;
  message: string;
  icon?: string;
  url?: string;
  type?: AppNotification['type'];
}): Promise<void> {
  const { title, message, icon = '/pwa-192x192.png', url, type = 'request' } = options;

  // 1. Play audio chime
  playNotificationChime();

  // 2. Add to in-app notification center store
  const newNotif: AppNotification = {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    message,
    timestamp: new Date().toISOString(),
    read: false,
    type,
    clickUrl: url,
  };
  const current = getStoredAppNotifications();
  saveAppNotifications([newNotif, ...current]);

  // Dispatch toast popup event
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(NOTIFICATION_EVENT, { detail: newNotif })
    );
  }

  // 3. Trigger Native System/Device Notification if permission granted
  if (isDeviceNotificationSupported() && Notification.permission === 'granted') {
    try {
      if ('serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.getRegistration();
        if (registration && registration.showNotification) {
          await registration.showNotification(title, {
            body: message,
            icon,
            badge: icon,
            tag: 'texiar-alert',
            data: { url: url || '/' },
          });
          return;
        }
      }
      new Notification(title, {
        body: message,
        icon,
      });
    } catch {
      // Fall back cleanly to in-app toast
    }
  }
}

export function markAllNotificationsAsRead(): void {
  const updated = getStoredAppNotifications().map((n) => ({ ...n, read: true }));
  saveAppNotifications(updated);
}

export function clearAllNotifications(): void {
  saveAppNotifications([]);
}
