import { getBrandById, getGovernorateLabel } from '../data/tunisiaCatalog';
import {
  showDeviceNotification,
} from './nativeNotifications';
import {
  Language,
  MechanicWorkshop,
  PartQuote,
  PartRequest,
} from '../types/marketplace';

export interface NtfyConfig {
  enabled: boolean;
  serverUrl: string;
  topic: string;
  notifyOnNewRequest: boolean;
  notifyOnNewQuote: boolean;
  notifyOnAcceptedQuote: boolean;
  notifyOnNewMechanic: boolean;
}

export const NTFY_TOPIC_PATTERN = '^[a-zA-Z0-9_\\-]{3,80}$';
const NTFY_TOPIC_REGEX = /^[a-zA-Z0-9_-]{3,80}$/;
const NTFY_STORAGE_KEY = 'texiar_ntfy_config_v1';
const NTFY_CHANGE_EVENT = 'texiar:ntfy-config-changed';

export const DEFAULT_NTFY_CONFIG: NtfyConfig = {
  enabled: true,
  serverUrl: 'https://ntfy.sh',
  topic: 'qitatn_tunis_alerts_2026',
  notifyOnNewRequest: true,
  notifyOnNewQuote: true,
  notifyOnAcceptedQuote: true,
  notifyOnNewMechanic: true,
};

export function sanitizeNtfyServerUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 240) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function sanitizeNtfyTopic(raw: string): string | null {
  const trimmed = raw.trim();
  if (!NTFY_TOPIC_REGEX.test(trimmed)) return null;
  return trimmed;
}

export function normalizeNtfyConfig(raw?: Partial<NtfyConfig> | null): NtfyConfig {
  const serverUrl =
    (typeof raw?.serverUrl === 'string' && sanitizeNtfyServerUrl(raw.serverUrl)) ||
    DEFAULT_NTFY_CONFIG.serverUrl;
  const topic =
    (typeof raw?.topic === 'string' && sanitizeNtfyTopic(raw.topic)) ||
    DEFAULT_NTFY_CONFIG.topic;

  return {
    enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : DEFAULT_NTFY_CONFIG.enabled,
    serverUrl,
    topic,
    notifyOnNewRequest:
      raw?.notifyOnNewRequest !== undefined
        ? Boolean(raw.notifyOnNewRequest)
        : DEFAULT_NTFY_CONFIG.notifyOnNewRequest,
    notifyOnNewQuote:
      raw?.notifyOnNewQuote !== undefined
        ? Boolean(raw.notifyOnNewQuote)
        : DEFAULT_NTFY_CONFIG.notifyOnNewQuote,
    notifyOnAcceptedQuote:
      raw?.notifyOnAcceptedQuote !== undefined
        ? Boolean(raw.notifyOnAcceptedQuote)
        : DEFAULT_NTFY_CONFIG.notifyOnAcceptedQuote,
    notifyOnNewMechanic:
      raw?.notifyOnNewMechanic !== undefined
        ? Boolean(raw.notifyOnNewMechanic)
        : DEFAULT_NTFY_CONFIG.notifyOnNewMechanic,
  };
}

export function getStoredNtfyConfig(): NtfyConfig {
  if (typeof window === 'undefined') return DEFAULT_NTFY_CONFIG;
  try {
    const raw = window.localStorage.getItem(NTFY_STORAGE_KEY);
    if (raw) {
      return normalizeNtfyConfig(JSON.parse(raw) as Partial<NtfyConfig>);
    }
  } catch {
    // Fallback to defaults
  }
  return DEFAULT_NTFY_CONFIG;
}

export function setStoredNtfyConfig(config: NtfyConfig): NtfyConfig {
  const normalized = normalizeNtfyConfig(config);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(NTFY_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage quota errors
    }
    window.dispatchEvent(new CustomEvent(NTFY_CHANGE_EVENT, { detail: normalized }));
  }
  return normalized;
}

export function buildNtfySubscribeUrls(config: NtfyConfig): {
  webUrl: string;
  appDeepLink: string;
} {
  const normalized = normalizeNtfyConfig(config);
  const encodedTopic = encodeURIComponent(normalized.topic);
  const webUrl = `${normalized.serverUrl}/${encodedTopic}`;

  let appDeepLink = `ntfy://ntfy.sh/${encodedTopic}`;
  try {
    const parsed = new URL(normalized.serverUrl);
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    appDeepLink = `ntfy://${parsed.host}${cleanPath}/${encodedTopic}`;
  } catch {
    // Keep default ntfy.sh deep link
  }

  return { webUrl, appDeepLink };
}

export interface NtfyPublishPayload {
  title: string;
  message: string;
  priority?: 1 | 2 | 3 | 4 | 5;
  tags?: string[];
  clickUrl?: string;
  config?: NtfyConfig;
  type?: 'request' | 'quote' | 'accepted' | 'mechanic' | 'test';
}

export async function publishNtfyNotification(
  payload: NtfyPublishPayload
): Promise<{ ok: boolean; error?: string; inAppDelivered?: boolean }> {
  const cfg = normalizeNtfyConfig(payload.config ?? getStoredNtfyConfig());
  const safeServer = sanitizeNtfyServerUrl(cfg.serverUrl) || DEFAULT_NTFY_CONFIG.serverUrl;
  const safeTopic = sanitizeNtfyTopic(cfg.topic) || DEFAULT_NTFY_CONFIG.topic;

  // 1. Deliver immediately to Device & In-App Notification Center
  void showDeviceNotification({
    title: payload.title,
    message: payload.message,
    url: payload.clickUrl,
    type: payload.type || 'test',
  });

  // 2. Dispatch to server-side notification proxy endpoint (/api/notify)
  // If the shared server IP hits ntfy.sh's daily quota (429), fall back to a direct browser JSON POST.
  let proxyError: string | undefined;
  try {
    const res = await fetch('/api/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        topic: safeTopic,
        title: payload.title.trim().slice(0, 140),
        message: payload.message.trim().slice(0, 1500),
        priority: payload.priority ?? 3,
        tags: payload.tags && payload.tags.length > 0 ? payload.tags : ['wrench', 'car'],
        serverUrl: safeServer,
        clickUrl: payload.clickUrl,
      }),
    });

    if (res.ok) {
      return { ok: true, inAppDelivered: true };
    }
    const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
    proxyError = errJson?.error || `HTTP ${res.status}`;
  } catch (err) {
    proxyError = err instanceof Error ? err.message : String(err);
  }

  // 3. Direct browser fallback (uses user's own IP & safe UTF-8 JSON body for Arabic titles)
  try {
    const directPayload: Record<string, unknown> = {
      topic: safeTopic,
      title: payload.title.trim().slice(0, 140),
      message: payload.message.trim().slice(0, 1500),
      priority: payload.priority ?? 3,
      tags: payload.tags && payload.tags.length > 0 ? payload.tags : ['wrench', 'car'],
    };
    if (payload.clickUrl) {
      directPayload.click = payload.clickUrl;
    }
    const directRes = await fetch(`${safeServer}/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(directPayload),
    });
    if (directRes.ok) {
      return { ok: true, inAppDelivered: true };
    }
    return {
      ok: false,
      error: proxyError || `HTTP ${directRes.status}`,
      inAppDelivered: true,
    };
  } catch (err) {
    return {
      ok: false,
      error: proxyError || (err instanceof Error ? err.message : String(err)),
      inAppDelivered: true,
    };
  }
}

function getAppClickUrl(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.location.origin;
}

export function notifyNewPartRequest(
  req: PartRequest,
  lang: Language,
  config?: NtfyConfig
): void {
  const cfg = normalizeNtfyConfig(config ?? getStoredNtfyConfig());
  if (!cfg.enabled || !cfg.notifyOnNewRequest) return;

  const brand = getBrandById(req.brandId);
  const brandName = lang === 'ar' ? brand?.arName ?? req.brandId : brand?.name ?? req.brandId;
  const govName = getGovernorateLabel(req.governorateId, lang);

  const title =
    lang === 'ar'
      ? `طلب قطعة جديد · ${brandName} ${req.model} (${req.year})`
      : `Nouvelle demande · ${brandName} ${req.model} (${req.year})`;

  const vinPart = req.vin ? ` · VIN: ${req.vin}` : '';
  const message =
    lang === 'ar'
      ? `القطعة: ${req.partName}\nالولاية: ${govName} · صاحب الطلب: ${req.buyerName}\nالمرجع: ${req.referenceCode}${vinPart}`
      : `Pièce : ${req.partName}\nGouvernorat : ${govName} · Client : ${req.buyerName}\nRéf : ${req.referenceCode}${vinPart}`;

  void publishNtfyNotification({
    title,
    message,
    priority: 4,
    tags: ['car', 'wrench', 'loudspeaker'],
    clickUrl: getAppClickUrl(),
    config: cfg,
    type: 'request',
  });
}

export function notifyNewPartQuote(
  quote: PartQuote,
  req: PartRequest | undefined,
  merchantName: string,
  lang: Language,
  config?: NtfyConfig
): void {
  const cfg = normalizeNtfyConfig(config ?? getStoredNtfyConfig());
  if (!cfg.enabled || !cfg.notifyOnNewQuote) return;

  const refLabel = req?.referenceCode ?? quote.requestId;
  const partLabel = req?.partName ? ` (${req.partName})` : '';

  const title =
    lang === 'ar'
      ? `عرض سعر جديد · ${quote.priceTnd} د.ت`
      : `Nouveau devis · ${quote.priceTnd} TND`;

  const message =
    lang === 'ar'
      ? `التاجر: ${merchantName}\nالطلب: ${refLabel}${partLabel}\nالماركة: ${quote.partBrand} · الضمان: ${quote.warrantyDays} يوم`
      : `Vendeur : ${merchantName}\nDemande : ${refLabel}${partLabel}\nMarque : ${quote.partBrand} · Garantie : ${quote.warrantyDays} j`;

  void publishNtfyNotification({
    title,
    message,
    priority: 3,
    tags: ['money_with_wings', 'white_check_mark'],
    clickUrl: getAppClickUrl(),
    config: cfg,
    type: 'quote',
  });
}

export function notifyQuoteAccepted(
  req: PartRequest | undefined,
  quote: PartQuote | undefined,
  merchantName: string,
  lang: Language,
  config?: NtfyConfig
): void {
  const cfg = normalizeNtfyConfig(config ?? getStoredNtfyConfig());
  if (!cfg.enabled || !cfg.notifyOnAcceptedQuote) return;

  const refLabel = req?.referenceCode ?? '';
  const priceText = quote ? `${quote.priceTnd} ${lang === 'ar' ? 'د.ت' : 'TND'}` : '';

  const title =
    lang === 'ar'
      ? `تم قبول عرض سعر ${refLabel ? `· ${refLabel}` : ''}`.trim()
      : `Devis accepté ${refLabel ? `· ${refLabel}` : ''}`.trim();

  const message =
    lang === 'ar'
      ? `اختار المشتري عرض ${merchantName}${priceText ? ` بقيمة ${priceText}` : ''}${req?.partName ? ` لقطعة: ${req.partName}` : ''}.`
      : `L'acheteur a retenu l'offre de ${merchantName}${priceText ? ` (${priceText})` : ''}${req?.partName ? ` pour : ${req.partName}` : ''}.`;

  void publishNtfyNotification({
    title,
    message,
    priority: 4,
    tags: ['tada', 'handshake'],
    clickUrl: getAppClickUrl(),
    config: cfg,
    type: 'accepted',
  });
}

export function notifyNewMechanicWorkshop(
  workshop: MechanicWorkshop,
  lang: Language,
  config?: NtfyConfig
): void {
  const cfg = normalizeNtfyConfig(config ?? getStoredNtfyConfig());
  if (!cfg.enabled || !cfg.notifyOnNewMechanic) return;

  const govName = getGovernorateLabel(workshop.governorateId, lang);
  const name = lang === 'ar' ? workshop.workshopNameAr : workshop.workshopNameFr;

  const title =
    lang === 'ar'
      ? `تسجيل ورشة جديدة · ${name}`
      : `Nouveau garage inscrit · ${name}`;

  const message =
    lang === 'ar'
      ? `الولاية: ${govName} (${workshop.districtAr})\nالحالة: ${workshop.verificationStatus === 'verified' ? 'مفعل' : 'بانتظار التوثيق'}`
      : `Gouvernorat : ${govName} (${workshop.districtFr})\nStatut : ${workshop.verificationStatus === 'verified' ? 'Vérifié' : 'En attente'}`;

  void publishNtfyNotification({
    title,
    message,
    priority: 3,
    tags: ['tools', 'mechanic'],
    clickUrl: getAppClickUrl(),
    config: cfg,
    type: 'mechanic',
  });
}
