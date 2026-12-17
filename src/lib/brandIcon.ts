import { useEffect, useState } from 'react';

export type PlatformIconId = 'gear' | 'turbo' | 'piston' | 'crest';

export interface PlatformIconOption {
  id: PlatformIconId;
  src: string;
  labelAr: string;
  labelFr: string;
  descAr: string;
  descFr: string;
}

export const DEFAULT_PLATFORM_ICON_ID: PlatformIconId = 'gear';
const ICON_STORAGE_KEY = 'texiar_platform_icon_id';
const ICON_CHANGE_EVENT = 'texiar:platform-icon-changed';

export const PLATFORM_ICON_OPTIONS: PlatformIconOption[] = [
  {
    id: 'gear',
    src: '/texiar-icon-gear.png',
    labelAr: 'الترس الياقوتي الرسمي',
    labelFr: 'Engrenage Saphir Officiel',
    descAr: 'زجاج أزرق مضيء مع ترس تيتانيوم وقلب ذهبي',
    descFr: 'Verre saphir 3D avec engrenage titane',
  },
  {
    id: 'turbo',
    src: '/texiar-icon-turbo.png',
    labelAr: 'التوربو الفولاذي الداكن',
    labelFr: 'Turbine Titane Obsidienne',
    descAr: 'عنفة توربو ثلاثية الأبعاد بإطار داكن وحلقة فيروزية',
    descFr: 'Turbine 3D sur verre sombre et halo cyan',
  },
  {
    id: 'piston',
    src: '/texiar-icon-piston.png',
    labelAr: 'المكبس الميكانيكي الملكي',
    labelFr: 'Piston & Roulement Royal',
    descAr: 'مكبس محرك دقيق مع رولمان مضيء باللون الأزرق',
    descFr: 'Piston usiné 3D et roulement lumineux',
  },
  {
    id: 'crest',
    src: '/texiar-icon-crest.png',
    labelAr: 'محور الدقة الماسي',
    labelFr: 'Moyeu Optique Platine',
    descAr: 'محور بلاتيني ثلاثي الأبعاد مع حلقة تشخيص ضوئية',
    descFr: 'Moyeu platine 3D avec anneau optique',
  },
];

export function isValidPlatformIconId(value: unknown): value is PlatformIconId {
  return value === 'gear' || value === 'turbo' || value === 'piston' || value === 'crest';
}

export function getPlatformIconOption(id?: PlatformIconId | null): PlatformIconOption {
  return (
    PLATFORM_ICON_OPTIONS.find((opt) => opt.id === id) ??
    PLATFORM_ICON_OPTIONS[0]
  );
}

export function getStoredPlatformIconId(): PlatformIconId {
  if (typeof window === 'undefined') return DEFAULT_PLATFORM_ICON_ID;
  try {
    const saved = window.localStorage.getItem(ICON_STORAGE_KEY);
    if (isValidPlatformIconId(saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_PLATFORM_ICON_ID;
}

export function applyPlatformIconToDocument(iconId: PlatformIconId): void {
  if (typeof document === 'undefined') return;
  const option = getPlatformIconOption(iconId);
  const iconLinks = document.querySelectorAll<HTMLLinkElement>(
    'link[rel="icon"][type="image/png"], link[rel="apple-touch-icon"]'
  );
  iconLinks.forEach((link) => {
    link.href = option.src;
  });
}

export function setStoredPlatformIconId(iconId: PlatformIconId): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ICON_STORAGE_KEY, iconId);
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new CustomEvent(ICON_CHANGE_EVENT, { detail: iconId }));
  }
  applyPlatformIconToDocument(iconId);
}

export function useActivePlatformIcon(): PlatformIconOption {
  const [iconId, setIconId] = useState<PlatformIconId>(() => getStoredPlatformIconId());

  useEffect(() => {
    applyPlatformIconToDocument(iconId);
    const onIconChange = (e: Event) => {
      const next = (e as CustomEvent<PlatformIconId>).detail;
      if (isValidPlatformIconId(next)) {
        setIconId(next);
      } else {
        setIconId(getStoredPlatformIconId());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === ICON_STORAGE_KEY && isValidPlatformIconId(e.newValue)) {
        setIconId(e.newValue);
        applyPlatformIconToDocument(e.newValue);
      }
    };
    window.addEventListener(ICON_CHANGE_EVENT, onIconChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ICON_CHANGE_EVENT, onIconChange);
      window.removeEventListener('storage', onStorage);
    };
  }, [iconId]);

  return getPlatformIconOption(iconId);
}
