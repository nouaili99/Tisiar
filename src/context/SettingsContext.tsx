import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export interface AppSettings {
  admin_d17_phone: string;
  admin_edinar_card: string;
  admin_account_name: string;
  escrow_fee_percent: number;
  whatsapp_number: string; // format: 216XXXXXXXX (no + or spaces)
  telegram_handle: string;
  telegram_group_url: string;
  facebook_page_url: string;
  messenger_username: string;
  ntfy_topic: string;
  outreach_webhook_url: string;
  free_launch_mode: boolean; // true = hide all fees/D17/Escrow from users during 2-month free launch
  custom_promo_url: string; // optional branded short domain e.g. https://qitatn.tn
  updated_at?: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  admin_d17_phone: '',
  admin_edinar_card: '',
  admin_account_name: "Texiar - Admin",
  escrow_fee_percent: 5,
  whatsapp_number: '21623647512',
  telegram_handle: '@Katounsi',
  telegram_group_url: 'https://t.me/+TD18jnYbPGgwNWJk',
  facebook_page_url: '',
  messenger_username: '',
  ntfy_topic: 'qita-tn-d17-alerts',
  outreach_webhook_url: '',
  free_launch_mode: true,
  custom_promo_url: '',
};

const SETTINGS_STORAGE_KEY = 'qita_tn_app_settings_v1';
const SETTINGS_EVENT = 'qita_tn:settings-updated';

export function cleanWhatsAppPhone(phone: string): string {
  let digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  // Convert 00-prefixed international format (e.g. 00216...) to plain E.164 digits
  if (digits.startsWith('00')) digits = digits.slice(2);
  // Normalize 8-digit Tunisian numbers automatically if admin forgot 216 prefix
  if (digits.length === 8) return `216${digits}`;
  return digits;
}

export function getWhatsAppUrl(phone: string, text?: string): string {
  const cleanPhone = cleanWhatsAppPhone(phone);
  const base = cleanPhone ? `https://wa.me/${cleanPhone}` : 'https://wa.me/';
  const cleanText = text?.trim();
  if (!cleanText) return base;
  return `${base}?text=${encodeURIComponent(cleanText)}`;
}

export function getSafeTelegramGroupUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https:\/\/(t\.me|telegram\.me)\/[a-zA-Z0-9_+/\-?=]+$/i.test(trimmed)) return trimmed;
  if (/^@[a-zA-Z0-9_]{4,}$/.test(trimmed)) return `https://t.me/${trimmed.slice(1)}`;
  return '';
}

export function getTelegramUrl(handle: string, text?: string): string {
  const cleanHandle = (handle || '@Katounsi').trim().replace(/^@+/, '').replace(/^https?:\/\/t\.me\//i, '');
  const base = `https://t.me/${cleanHandle || 'Katounsi'}`;
  const cleanText = text?.trim();
  if (!cleanText) return base;
  return `${base}?text=${encodeURIComponent(cleanText)}`;
}

export function getFacebookPageUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
      return '';
    } catch {
      return '';
    }
  }
  const cleanHandle = trimmed.replace(/^@+/, '').replace(/[^a-zA-Z0-9._-]/g, '');
  return cleanHandle ? `https://www.facebook.com/${cleanHandle}` : '';
}

export function getMessengerUrl(rawHandleOrUrl?: string, fallbackPageUrl?: string): string {
  const trimmed = (rawHandleOrUrl || '').trim();
  if (trimmed) {
    if (/^https?:\/\/(www\.)?m\.me\//i.test(trimmed)) {
      try {
        const u = new URL(trimmed);
        return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : '';
      } catch {
        return '';
      }
    }
    const clean = trimmed
      .replace(/^@+/, '')
      .replace(/^https?:\/\/(www\.)?facebook\.com\//i, '')
      .replace(/\/.*$/, '')
      .replace(/[^a-zA-Z0-9._-]/g, '');
    if (clean) return `https://m.me/${clean}`;
  }
  const pageUrl = getFacebookPageUrl(fallbackPageUrl);
  if (pageUrl) {
    try {
      const u = new URL(pageUrl);
      const seg = u.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
      if (seg && seg !== 'profile.php' && seg !== 'groups' && seg !== 'share') {
        return `https://m.me/${encodeURIComponent(seg)}`;
      }
    } catch {
      return '';
    }
  }
  return '';
}

export function getFacebookShareUrl(targetUrl: string, quote?: string): string {
  const cleanTarget = (targetUrl || '').trim();
  const params = new URLSearchParams({ u: cleanTarget });
  if (quote?.trim()) {
    params.set('quote', quote.trim().slice(0, 500));
  }
  return `https://www.facebook.com/sharer/sharer.php?${params.toString()}`;
}

export function computeEscrowBreakdown(
  partPriceTnd: number,
  feePercent?: number
): { partPriceTnd: number; feePercent: number; platformFeeTnd: number; totalPaidTnd: number } {
  const safePrice = Math.max(0, Number(partPriceTnd) || 0);
  const activePercent =
    feePercent !== undefined && Number.isFinite(Number(feePercent))
      ? Math.max(0, Math.min(50, Number(feePercent)))
      : getStoredSettings().escrow_fee_percent;
  const platformFeeTnd = Math.round(safePrice * (activePercent / 100) * 100) / 100;
  const totalPaidTnd = Math.round((safePrice + platformFeeTnd) * 100) / 100;
  return {
    partPriceTnd: Math.round(safePrice * 100) / 100,
    feePercent: activePercent,
    platformFeeTnd,
    totalPaidTnd,
  };
}

function normalizeSettings(raw?: Partial<AppSettings> | null): AppSettings {
  const parsedFee = Number(raw?.escrow_fee_percent);
  return {
    admin_d17_phone: typeof raw?.admin_d17_phone === 'string' ? raw.admin_d17_phone.trim() : '',
    admin_edinar_card: typeof raw?.admin_edinar_card === 'string' ? raw.admin_edinar_card.trim() : '',
    admin_account_name:
      typeof raw?.admin_account_name === 'string' && raw.admin_account_name.trim()
        ? raw.admin_account_name.trim()
        : DEFAULT_APP_SETTINGS.admin_account_name,
    escrow_fee_percent: Number.isFinite(parsedFee) && parsedFee >= 0 && parsedFee <= 50 ? parsedFee : 5,
    whatsapp_number:
      cleanWhatsAppPhone(typeof raw?.whatsapp_number === 'string' ? raw.whatsapp_number : '') ||
      DEFAULT_APP_SETTINGS.whatsapp_number,
    telegram_handle:
      typeof raw?.telegram_handle === 'string' && raw.telegram_handle.trim()
        ? raw.telegram_handle.trim().startsWith('@')
          ? raw.telegram_handle.trim()
          : `@${raw.telegram_handle.trim()}`
        : DEFAULT_APP_SETTINGS.telegram_handle,
    telegram_group_url:
      getSafeTelegramGroupUrl(
        typeof raw?.telegram_group_url === 'string' ? raw.telegram_group_url : ''
      ) || DEFAULT_APP_SETTINGS.telegram_group_url,
    facebook_page_url:
      typeof raw?.facebook_page_url === 'string' ? raw.facebook_page_url.trim() : '',
    messenger_username:
      typeof raw?.messenger_username === 'string' ? raw.messenger_username.trim() : '',
    ntfy_topic:
      typeof raw?.ntfy_topic === 'string' && raw.ntfy_topic.trim()
        ? raw.ntfy_topic.trim()
        : DEFAULT_APP_SETTINGS.ntfy_topic,
    outreach_webhook_url:
      typeof raw?.outreach_webhook_url === 'string' ? raw.outreach_webhook_url.trim() : '',
    free_launch_mode: raw?.free_launch_mode === false ? false : true,
    custom_promo_url:
      typeof raw?.custom_promo_url === 'string' ? raw.custom_promo_url.trim().replace(/\/+$/, '') : '',
    updated_at: typeof raw?.updated_at === 'string' ? raw.updated_at : undefined,
  };
}

export function getStoredSettings(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_APP_SETTINGS;
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    return normalizeSettings(JSON.parse(raw) as Partial<AppSettings>);
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

function writeLocalSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<AppSettings>(SETTINGS_EVENT, { detail: settings }));
  }
}

export function subscribeSettings(listener: (settings: AppSettings) => void): () => void {
  const customHandler = (event: Event) => {
    const custom = event as CustomEvent<AppSettings>;
    listener(custom.detail ?? getStoredSettings());
  };
  const storageHandler = (e: StorageEvent) => {
    if (e.key === SETTINGS_STORAGE_KEY) listener(getStoredSettings());
  };
  window.addEventListener(SETTINGS_EVENT, customHandler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(SETTINGS_EVENT, customHandler);
    window.removeEventListener('storage', storageHandler);
  };
}

interface SettingsContextValue {
  settings: AppSettings;
  loading: boolean;
  saving: boolean;
  syncedWithSupabase: boolean;
  saveSettings: (patch: Partial<AppSettings>) => Promise<{ ok: boolean; syncedRemote: boolean }>;
  refreshSettings: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_APP_SETTINGS,
  loading: false,
  saving: false,
  syncedWithSupabase: false,
  saveSettings: async () => ({ ok: true, syncedRemote: false }),
  refreshSettings: async () => {},
});

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(() => getStoredSettings());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncedWithSupabase, setSyncedWithSupabase] = useState(false);

  const refreshSettings = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('app_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      if (!error && data) {
        const normalized = normalizeSettings(data as Partial<AppSettings>);
        setSettings(normalized);
        writeLocalSettings(normalized);
        setSyncedWithSupabase(true);
      }
    } catch {
      // Keep localStorage fallback silently
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeSettings(setSettings);
    void refreshSettings();
    return unsubscribe;
  }, [refreshSettings]);

  const saveSettings = useCallback(
    async (patch: Partial<AppSettings>): Promise<{ ok: boolean; syncedRemote: boolean }> => {
      setSaving(true);
      const next = normalizeSettings({
        ...getStoredSettings(),
        ...patch,
        updated_at: new Date().toISOString(),
      });

      writeLocalSettings(next);
      setSettings(next);

      let syncedRemote = false;
      if (isSupabaseConfigured && supabase) {
        try {
          const { error } = await supabase.from('app_settings').upsert({
            id: 1,
            admin_d17_phone: next.admin_d17_phone,
            admin_edinar_card: next.admin_edinar_card,
            admin_account_name: next.admin_account_name,
            escrow_fee_percent: next.escrow_fee_percent,
            whatsapp_number: next.whatsapp_number,
            telegram_handle: next.telegram_handle,
            ntfy_topic: next.ntfy_topic,
            outreach_webhook_url: next.outreach_webhook_url,
            updated_at: next.updated_at,
          });
          if (!error) {
            syncedRemote = true;
            setSyncedWithSupabase(true);
          }
        } catch {
          // Local save already succeeded
        }
      }

      setSaving(false);
      return { ok: true, syncedRemote };
    },
    []
  );

  return (
    <SettingsContext.Provider
      value={{ settings, loading, saving, syncedWithSupabase, saveSettings, refreshSettings }}
    >
      {children}
    </SettingsContext.Provider>
  );
};

export function useAppSettings(): SettingsContextValue {
  return useContext(SettingsContext);
}
