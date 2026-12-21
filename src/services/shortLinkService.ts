import { getStoredSettings } from '../context/SettingsContext';

export const PUBLIC_SHARE_ORIGIN = 'https://qit-a-tn.ai.studio';
export const DEFAULT_PLATFORM_SHORT_URL = 'https://is.gd/HWcfFd';

const STORAGE_KEY = 'qita_tn_short_links_v1';
const SHORT_LINKS_EVENT = 'qita_tn:short-links-updated';

export type ShortLinkCache = Record<string, string>;

export interface ShortenResult {
  shortUrl: string;
  provider: string;
  cached: boolean;
  isShortened: boolean;
}

function sanitizeHttpBase(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return `${parsed.origin}${parsed.pathname === '/' ? '' : parsed.pathname}`;
  } catch {
    return null;
  }
}

export function getPromoBaseOrigin(customPromoUrl?: string): string {
  const settingsUrl =
    customPromoUrl !== undefined ? customPromoUrl : getStoredSettings().custom_promo_url;
  const safeCustom = sanitizeHttpBase(settingsUrl);
  if (safeCustom) return safeCustom;

  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin;
    const lower = origin.toLowerCase();
    // Never promote private dev preview, 404 ais-pre preview, or localhost links; always promote the live public share link
    if (
      lower.includes('ais-dev-') ||
      lower.includes('ais-pre-') ||
      lower.includes('localhost') ||
      lower.includes('127.0.0.1')
    ) {
      return PUBLIC_SHARE_ORIGIN;
    }
    return origin;
  }

  return PUBLIC_SHARE_ORIGIN;
}

export function getShortLinksSnapshot(): ShortLinkCache {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: ShortLinkCache = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && /^https?:\/\//i.test(v)) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveShortLinkCache(cache: ShortLinkCache): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent<ShortLinkCache>(SHORT_LINKS_EVENT, { detail: cache }));
}

export function subscribeShortLinks(listener: (cache: ShortLinkCache) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const customHandler = (event: Event) => {
    const custom = event as CustomEvent<ShortLinkCache>;
    listener(custom.detail ?? getShortLinksSnapshot());
  };
  const storageHandler = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) listener(getShortLinksSnapshot());
  };
  window.addEventListener(SHORT_LINKS_EVENT, customHandler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(SHORT_LINKS_EVENT, customHandler);
    window.removeEventListener('storage', storageHandler);
  };
}

export function getCachedShortUrl(longUrl: string): string | null {
  const key = longUrl.trim();
  if (!key) return null;
  const cache = getShortLinksSnapshot();
  return cache[key] ?? null;
}

export function getPlatformShortUrl(customPromoUrl?: string): string {
  const settingsUrl =
    customPromoUrl !== undefined ? customPromoUrl : getStoredSettings().custom_promo_url;
  const safeCustom = sanitizeHttpBase(settingsUrl);
  if (safeCustom) return safeCustom;

  const cache = getShortLinksSnapshot();
  const cachedRoot =
    cache[PUBLIC_SHARE_ORIGIN] || cache[`${PUBLIC_SHARE_ORIGIN}/`];
  if (cachedRoot && isAlreadyShortUrl(cachedRoot)) {
    return cachedRoot;
  }

  return DEFAULT_PLATFORM_SHORT_URL;
}

export function getShortOrDefaultUrl(longUrl: string): string {
  const cached = getCachedShortUrl(longUrl);
  if (cached) return cached;
  if (isAlreadyShortUrl(longUrl)) return longUrl;
  return getPlatformShortUrl();
}

let defaultShortPromise: Promise<string> | null = null;
export async function ensurePlatformShortUrl(): Promise<string> {
  const custom = sanitizeHttpBase(getStoredSettings().custom_promo_url);
  if (custom) return custom;

  const cache = getShortLinksSnapshot();
  const existing = cache[PUBLIC_SHARE_ORIGIN] || cache[`${PUBLIC_SHARE_ORIGIN}/`];
  if (existing && isAlreadyShortUrl(existing)) return existing;

  if (!defaultShortPromise) {
    defaultShortPromise = (async () => {
      try {
        const res = await fetch('/api/short-links/default');
        if (res.ok) {
          const data = (await res.json()) as { shortUrl?: string };
          if (data.shortUrl && /^https?:\/\//i.test(data.shortUrl)) {
            const next = getShortLinksSnapshot();
            next[PUBLIC_SHARE_ORIGIN] = data.shortUrl;
            next[`${PUBLIC_SHARE_ORIGIN}/`] = data.shortUrl;
            saveShortLinkCache(next);
            return data.shortUrl;
          }
        }
      } catch {
        // Ignore network errors
      }
      return DEFAULT_PLATFORM_SHORT_URL;
    })().finally(() => {
      defaultShortPromise = null;
    });
  }
  return defaultShortPromise;
}

export function isOwnPromoUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.host.toLowerCase();
    const shareHost = new URL(PUBLIC_SHARE_ORIGIN).host.toLowerCase();
    const custom = sanitizeHttpBase(getStoredSettings().custom_promo_url);
    const customHost = custom ? new URL(custom).host.toLowerCase() : '';
    const curHost = typeof window !== 'undefined' ? window.location.host.toLowerCase() : '';
    return (
      host === shareHost ||
      host.endsWith('.ai.studio') ||
      host.includes('.run.app') ||
      (customHost !== '' && host === customHost) ||
      (curHost !== '' && host === curHost)
    );
  } catch {
    return false;
  }
}

export function isAlreadyShortUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    return host === 'is.gd' || host === 'tinyurl.com' || parsed.pathname.startsWith('/s/');
  } catch {
    return false;
  }
}

export async function shortenPromoUrl(
  rawUrl: string,
  options?: { alias?: string; preferExternal?: boolean; forceRefresh?: boolean }
): Promise<ShortenResult> {
  const cleanUrl = rawUrl.trim();
  if (!cleanUrl) {
    return { shortUrl: rawUrl, provider: 'none', cached: false, isShortened: false };
  }

  if (isAlreadyShortUrl(cleanUrl)) {
    return { shortUrl: cleanUrl, provider: 'already-short', cached: true, isShortened: true };
  }

  if (!options?.forceRefresh) {
    const cached = getCachedShortUrl(cleanUrl);
    if (cached) {
      return { shortUrl: cached, provider: 'cache', cached: true, isShortened: true };
    }
  }

  // Normalize private dev preview origins to public share origin before shortening
  let urlToShorten = cleanUrl;
  try {
    const parsed = new URL(cleanUrl);
    if (
      parsed.hostname.includes('ais-dev-') ||
      parsed.hostname.includes('ais-pre-') ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1'
    ) {
      const publicOrigin = getPromoBaseOrigin();
      urlToShorten = `${publicOrigin}${parsed.pathname || '/'}${parsed.search || ''}${parsed.hash || ''}`;
    }
  } catch {
    // Keep as-is
  }

  try {
    const res = await fetch('/api/short-links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: urlToShorten,
        external: options?.preferExternal !== false,
        alias: options?.alias || undefined,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        shortUrl?: string;
        provider?: string;
      };
      if (data.shortUrl && /^https?:\/\//i.test(data.shortUrl)) {
        const cache = getShortLinksSnapshot();
        cache[cleanUrl] = data.shortUrl;
        if (urlToShorten !== cleanUrl) {
          cache[urlToShorten] = data.shortUrl;
        }
        saveShortLinkCache(cache);
        return {
          shortUrl: data.shortUrl,
          provider: data.provider || 'local',
          cached: false,
          isShortened: data.shortUrl.length < cleanUrl.length || isAlreadyShortUrl(data.shortUrl),
        };
      }
    }
  } catch {
    // Fallback cleanly below
  }

  return { shortUrl: cleanUrl, provider: 'fallback', cached: false, isShortened: false };
}

export async function shortenUrlsInText(text: string): Promise<{
  text: string;
  replacedCount: number;
  lastShortUrl: string | null;
}> {
  if (!text) return { text, replacedCount: 0, lastShortUrl: null };
  const matches = text.match(/https?:\/\/[^\s"'<>]+/g);
  if (!matches || matches.length === 0) {
    return { text, replacedCount: 0, lastShortUrl: null };
  }

  const unique = Array.from(new Set(matches));
  let updated = text;
  let replacedCount = 0;
  let lastShortUrl: string | null = null;

  for (const url of unique) {
    if (!isOwnPromoUrl(url) || isAlreadyShortUrl(url)) continue;
    const res = await shortenPromoUrl(url, { preferExternal: true });
    if (res.shortUrl && res.shortUrl !== url) {
      updated = updated.split(url).join(res.shortUrl);
      replacedCount += 1;
      lastShortUrl = res.shortUrl;
    }
  }

  return { text: updated, replacedCount, lastShortUrl };
}
