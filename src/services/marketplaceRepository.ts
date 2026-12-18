import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ASSET_IMAGES,
  LEGACY_SEED_AD_IDS,
  LEGACY_SEED_MERCHANT_IDS,
  LEGACY_SEED_QUOTE_IDS,
  LEGACY_SEED_REQUEST_IDS,
  SEED_MECHANICS,
  SEED_MERCHANTS,
} from '../data/seedData';
import {
  OperationType,
  db,
  handleFirestoreError,
  handleFirestoreOperationError,
  isFirebaseConfigured,
  isFirestoreUnavailable,
} from '../lib/firebase';
import { PlatformIconId, isValidPlatformIconId } from '../lib/brandIcon';
import { NtfyConfig, normalizeNtfyConfig } from '../lib/ntfy';
import {
  AdCampaign,
  AdPlacement,
  CreateMechanicInput,
  CreateQuoteInput,
  CreateRequestInput,
  MechanicServiceType,
  MechanicWorkshop,
  Merchant,
  MerchantTier,
  MonetizationConfig,
  PartQuote,
  PartRequest,
  VerificationStatus,
} from '../types/marketplace';

const LEGACY_STORAGE_KEYS = [
  'qita_tn_marketplace_v1',
  'qita_tn_marketplace_v2',
  'qita_tn_marketplace_v3',
  'qita_tn_marketplace_v4',
];
const STORAGE_KEY = 'qita_tn_marketplace_v5';

const legacyMerchantSet = new Set<string>(LEGACY_SEED_MERCHANT_IDS);
const legacyRequestSet = new Set<string>(LEGACY_SEED_REQUEST_IDS);
const legacyQuoteSet = new Set<string>(LEGACY_SEED_QUOTE_IDS);
const legacyAdSet = new Set<string>(LEGACY_SEED_AD_IDS);

export const DEFAULT_MONETIZATION_CONFIG: MonetizationConfig = {
  isCommercialActive: false, // 2-month free growth mode by default
  launchGraceDaysRemaining: 60,
  proSubscriptionEnabled: true,
  proMonthlyTnd: 79,
  leadCreditEnabled: true,
  leadFeeTnd: 1.5,
  escrowDeliveryEnabled: true,
  escrowFeeTnd: 3,
  featuredSpotEnabled: true,
  featuredWeeklyTnd: 29,
  projectedPayingMerchants: 45,
  projectedMonthlyOrders: 320,
};

export interface MarketplaceSnapshot {
  merchants: Merchant[];
  mechanics: MechanicWorkshop[];
  requests: PartRequest[];
  quotes: PartQuote[];
  monetization: MonetizationConfig;
  adCampaigns: AdCampaign[];
  activeIconId?: PlatformIconId;
  ntfyConfig?: NtfyConfig;
}

export interface CreateMerchantInput {
  nameAr: string;
  nameFr: string;
  type: Merchant['type'];
  governorateId: string;
  districtAr: string;
  districtFr: string;
  specialties: string[];
  phone: string;
  whatsapp: string;
  matriculeFiscal: string;
  verificationStatus: VerificationStatus;
  tier: MerchantTier;
}

export function sanitizeHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizeCloudImageUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:')) return undefined;
  if (trimmed.length > 512) return undefined;
  if (trimmed.startsWith('/')) return trimmed;
  return sanitizeHttpUrl(trimmed) ?? undefined;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string' && val.length > 0) {
    return val;
  }
  return new Date().toISOString();
}

export function loadMarketplaceSnapshot(): MarketplaceSnapshot {
  try {
    LEGACY_STORAGE_KEYS.forEach((k) => {
      try {
        window.localStorage.removeItem(k);
      } catch {
        // Ignore
      }
    });

    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        merchants: SEED_MERCHANTS,
        mechanics: SEED_MECHANICS,
        requests: [],
        quotes: [],
        monetization: DEFAULT_MONETIZATION_CONFIG,
        adCampaigns: [],
      };
    }
    const parsed = JSON.parse(raw) as Partial<MarketplaceSnapshot>;
    if (
      Array.isArray(parsed.merchants) &&
      Array.isArray(parsed.requests) &&
      Array.isArray(parsed.quotes)
    ) {
      const validMerchants = parsed.merchants.filter((m) => !legacyMerchantSet.has(m.id));
      const validMechanics = Array.isArray(parsed.mechanics) ? parsed.mechanics : [];
      return {
        merchants: validMerchants.length > 0 ? validMerchants : SEED_MERCHANTS,
        mechanics: validMechanics.length > 0 ? validMechanics : SEED_MECHANICS,
        requests: parsed.requests.filter((r) => !legacyRequestSet.has(r.id)),
        quotes: parsed.quotes.filter((q) => !legacyQuoteSet.has(q.id)),
        monetization: parsed.monetization
          ? { ...DEFAULT_MONETIZATION_CONFIG, ...parsed.monetization }
          : DEFAULT_MONETIZATION_CONFIG,
        adCampaigns: Array.isArray(parsed.adCampaigns)
          ? parsed.adCampaigns.filter((ad) => !legacyAdSet.has(ad.id))
          : [],
      };
    }
  } catch {
    // Fallback cleanly to authentic directory
  }
  return {
    merchants: SEED_MERCHANTS,
    mechanics: SEED_MECHANICS,
    requests: [],
    quotes: [],
    monetization: DEFAULT_MONETIZATION_CONFIG,
    adCampaigns: [],
  };
}

export function saveMarketplaceSnapshot(snapshot: MarketplaceSnapshot): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildNewRequest(input: CreateRequestInput): PartRequest {
  const randomCode = Math.floor(4820 + Math.random() * 5000);
  const safeYear = Math.min(2030, Math.max(1975, Math.round(Number(input.year) || 2020)));
  const trimmedPart = input.partName.trim();
  const trimmedBuyer = input.buyerName.trim();
  return {
    id: `req-${Date.now()}`,
    referenceCode: `QT-26-${randomCode}`,
    brandId: input.brandId,
    model: input.model.trim() || 'Model',
    year: safeYear,
    fuelType: input.fuelType,
    engineSpec: input.engineSpec.trim(),
    partName: trimmedPart.length >= 2 ? trimmedPart : `${trimmedPart}..`.slice(0, 2),
    description: input.description.trim(),
    vin: input.vin?.trim().toUpperCase() || undefined,
    photoUrl: input.photoUrl,
    preferredCondition: input.preferredCondition,
    governorateId: input.governorateId,
    buyerName: trimmedBuyer.length >= 2 ? trimmedBuyer : `${trimmedBuyer}..`.slice(0, 2),
    buyerRole: input.buyerRole,
    buyerPhone: input.buyerPhone.trim(),
    createdAt: new Date().toISOString(),
    status: 'open',
  };
}

export function buildNewQuote(input: CreateQuoteInput): PartQuote {
  return {
    id: `q-${Date.now()}`,
    requestId: input.requestId,
    merchantId: input.merchantId,
    priceTnd: Math.max(1, Math.round(input.priceTnd)),
    condition: input.condition,
    partBrand: input.partBrand.trim() || 'OEM',
    warrantyDays: Math.min(3650, Math.max(0, Math.round(Number(input.warrantyDays) || 0))),
    deliveryOption: input.deliveryOption,
    deliveryFeeTnd: Math.max(0, Math.round(input.deliveryFeeTnd)),
    notesAr: input.notesAr.trim(),
    notesFr: input.notesFr.trim(),
    stockPhotoUrl: input.stockPhotoUrl,
    createdAt: new Date().toISOString(),
  };
}

export function buildNewMerchant(input: CreateMerchantInput): Merchant {
  const cleanDigits = input.whatsapp.replace(/\D/g, '');
  const formattedWa = cleanDigits.startsWith('216') ? cleanDigits : `216${cleanDigits}`;
  const rawFiscal = input.matriculeFiscal.trim();
  const safeFiscal = rawFiscal.length >= 5 ? rawFiscal : 'EN_COURS';
  const safeDistrictAr = input.districtAr.trim().length >= 2 ? input.districtAr.trim() : input.governorateId;
  const safeDistrictFr = (input.districtFr.trim().length >= 2 ? input.districtFr.trim() : safeDistrictAr);
  return {
    id: `m-${Date.now()}`,
    nameAr: input.nameAr.trim(),
    nameFr: input.nameFr.trim().length >= 2 ? input.nameFr.trim() : input.nameAr.trim(),
    type: input.type,
    governorateId: input.governorateId,
    districtAr: safeDistrictAr,
    districtFr: safeDistrictFr,
    specialties: input.specialties,
    phone: input.phone.trim(),
    whatsapp: formattedWa,
    matriculeFiscal: safeFiscal,
    verificationStatus: input.verificationStatus,
    tier: input.tier,
    trustScore: 5.0,
    completedDeals: 0,
    avgResponseMinutes: 10,
    joinedDate: new Date().toISOString().slice(0, 10),
  };
}

export function buildNewMechanic(input: CreateMechanicInput): MechanicWorkshop {
  const cleanDigits = input.whatsapp.replace(/\D/g, '');
  const formattedWa = cleanDigits.startsWith('216') ? cleanDigits : `216${cleanDigits}`;
  const rawFiscal = input.matriculeFiscal.trim();
  const safeFiscal = rawFiscal.length >= 5 ? rawFiscal : 'EN_COURS';
  const safeDistrictAr = input.districtAr.trim().length >= 2 ? input.districtAr.trim() : input.governorateId;
  const safeDistrictFr = (input.districtFr.trim().length >= 2 ? input.districtFr.trim() : safeDistrictAr);
  return {
    id: `mech-${Date.now()}`,
    workshopNameAr: input.workshopNameAr.trim(),
    workshopNameFr:
      input.workshopNameFr.trim().length >= 2 ? input.workshopNameFr.trim() : input.workshopNameAr.trim(),
    governorateId: input.governorateId,
    districtAr: safeDistrictAr,
    districtFr: safeDistrictFr,
    specialtyBrands: input.specialtyBrands,
    services: input.services.length > 0 ? input.services : ['general_mechanics'],
    phone: input.phone.trim(),
    whatsapp: formattedWa,
    matriculeFiscal: safeFiscal,
    hasDiagnosticTool: input.hasDiagnosticTool,
    emergencyRoadside: input.emergencyRoadside,
    verificationStatus: input.verificationStatus,
    rating: 5.0,
    completedInstallations: 0,
    joinedDate: new Date().toISOString().slice(0, 10),
  };
}

export function updateMechanicVerification(
  mechanics: MechanicWorkshop[],
  mechanicId: string,
  verificationStatus: VerificationStatus
): MechanicWorkshop[] {
  return mechanics.map((m) =>
    m.id === mechanicId ? { ...m, verificationStatus } : m
  );
}

export function formatRelativeTime(isoDate: string, lang: 'ar' | 'fr'): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) {
    return lang === 'ar' ? `منذ ${mins} دق` : `il y a ${mins} min`;
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return lang === 'ar' ? `منذ ${hours} س` : `il y a ${hours} h`;
  }
  const days = Math.floor(hours / 24);
  return lang === 'ar' ? `منذ ${days} يوم` : `il y a ${days} j`;
}

export function formatTnd(amount: number, lang: 'ar' | 'fr'): string {
  const formatted = new Intl.NumberFormat('fr-TN').format(amount);
  return lang === 'ar' ? `${formatted} د.ت` : `${formatted} TND`;
}

export function updateMerchantVerification(
  merchants: Merchant[],
  merchantId: string,
  verificationStatus: VerificationStatus
): Merchant[] {
  return merchants.map((m) =>
    m.id === merchantId ? { ...m, verificationStatus } : m
  );
}

export function toggleMerchantTier(
  merchants: Merchant[],
  merchantId: string
): Merchant[] {
  return merchants.map((m) => {
    if (m.id !== merchantId) return m;
    const nextTier: MerchantTier = m.tier === 'pro' ? 'standard' : 'pro';
    return { ...m, tier: nextTier };
  });
}

// ============================================================================
// Live Firebase Firestore Sync (Zero-SQL Automatic Cloud Persistence)
// ============================================================================

export async function fetchFirestoreSnapshot(
  isAdminAuthenticated = false
): Promise<Partial<MarketplaceSnapshot> | null> {
  if (!isFirebaseConfigured) return null;

  let merchants: Merchant[] | undefined;
  let mechanics: MechanicWorkshop[] | undefined;
  let requests: PartRequest[] | undefined;
  let quotes: PartQuote[] | undefined;
  let adCampaigns: AdCampaign[] | undefined;
  let monetization: MonetizationConfig | undefined;
  let activeIconId: PlatformIconId | undefined;
  let ntfyConfig: NtfyConfig | undefined;

  try {
    const merchantsSnap = await getDocs(
      query(collection(db, 'merchants'), orderBy('trustScore', 'desc'), limit(50))
    );
    merchants = merchantsSnap.docs
      .filter((d) => !legacyMerchantSet.has(d.id))
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          nameAr: String(data.nameAr ?? ''),
          nameFr: String(data.nameFr ?? ''),
          type: data.type as Merchant['type'],
          governorateId: String(data.governorateId ?? 'tunis'),
          districtAr: String(data.districtAr ?? ''),
          districtFr: String(data.districtFr ?? ''),
          specialties: Array.isArray(data.specialties) ? data.specialties.map(String) : [],
          phone: String(data.phone ?? ''),
          whatsapp: String(data.whatsapp ?? ''),
          matriculeFiscal: String(data.matriculeFiscal ?? ''),
          verificationStatus: data.verificationStatus as VerificationStatus,
          tier: data.tier as MerchantTier,
          trustScore: Number(data.trustScore ?? 5.0),
          completedDeals: Number(data.completedDeals ?? 0),
          avgResponseMinutes: Number(data.avgResponseMinutes ?? 10),
          joinedDate: String(data.joinedDate ?? ''),
        };
      });
  } catch (error) {
    if (isFirestoreUnavailable(error)) {
      console.warn('[Firestore Offline] merchants collection unavailable, using local cache.');
    } else {
      handleFirestoreError(error, OperationType.LIST, 'merchants');
    }
  }

  try {
    const reqSnap = await getDocs(
      query(collection(db, 'part_requests'), orderBy('createdAt', 'desc'), limit(50))
    );
    requests = reqSnap.docs
      .filter((d) => !legacyRequestSet.has(d.id))
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          referenceCode: String(data.referenceCode ?? ''),
          brandId: String(data.brandId ?? 'peugeot'),
          model: String(data.model ?? ''),
          year: Number(data.year ?? 2020),
          fuelType: data.fuelType as PartRequest['fuelType'],
          engineSpec: String(data.engineSpec ?? ''),
          partName: String(data.partName ?? ''),
          description: String(data.description ?? ''),
          vin: typeof data.vin === 'string' ? data.vin : undefined,
          photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : undefined,
          preferredCondition: data.preferredCondition as PartRequest['preferredCondition'],
          governorateId: String(data.governorateId ?? 'tunis'),
          buyerName: String(data.buyerName ?? ''),
          buyerRole: data.buyerRole as PartRequest['buyerRole'],
          buyerPhone: '+216 •• ••• •••',
          createdAt: toIsoString(data.createdAt),
          status: data.status as PartRequest['status'],
          acceptedQuoteId:
            typeof data.acceptedQuoteId === 'string' ? data.acceptedQuoteId : undefined,
        };
      });
  } catch (error) {
    if (isFirestoreUnavailable(error)) {
      console.warn('[Firestore Offline] part_requests collection unavailable, using local cache.');
    } else {
      handleFirestoreError(error, OperationType.LIST, 'part_requests');
    }
  }

  try {
    const quotesSnap = await getDocs(
      query(collection(db, 'part_quotes'), orderBy('createdAt', 'desc'), limit(100))
    );
    quotes = quotesSnap.docs
      .filter((d) => !legacyQuoteSet.has(d.id))
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          requestId: String(data.requestId ?? ''),
          merchantId: String(data.merchantId ?? ''),
          priceTnd: Number(data.priceTnd ?? 0),
          condition: data.condition as PartQuote['condition'],
          partBrand: String(data.partBrand ?? ''),
          warrantyDays: Number(data.warrantyDays ?? 0),
          deliveryOption: data.deliveryOption as PartQuote['deliveryOption'],
          deliveryFeeTnd: Number(data.deliveryFeeTnd ?? 0),
          notesAr: String(data.notesAr ?? ''),
          notesFr: String(data.notesFr ?? ''),
          stockPhotoUrl:
            typeof data.stockPhotoUrl === 'string' ? data.stockPhotoUrl : undefined,
          createdAt: toIsoString(data.createdAt),
        };
      });
  } catch (error) {
    if (isFirestoreUnavailable(error)) {
      console.warn('[Firestore Offline] part_quotes collection unavailable, using local cache.');
    } else {
      handleFirestoreError(error, OperationType.LIST, 'part_quotes');
    }
  }

  try {
    const adsQuery = isAdminAuthenticated
      ? query(collection(db, 'ad_campaigns'), limit(50))
      : query(
          collection(db, 'ad_campaigns'),
          where('placement', 'in', ['buyer_banner', 'quotes_banner']),
          limit(20)
        );
    const adsSnap = await getDocs(adsQuery);
    adCampaigns = adsSnap.docs
      .filter((d) => !legacyAdSet.has(d.id))
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          titleAr: String(data.titleAr ?? ''),
          titleFr: String(data.titleFr ?? ''),
          subtitleAr: String(data.subtitleAr ?? ''),
          subtitleFr: String(data.subtitleFr ?? ''),
          imageUrl: String(data.imageUrl ?? ASSET_IMAGES.adVinPrecision),
          targetUrl: String(data.targetUrl ?? 'https://qitatn.tn'),
          placement: data.placement as AdPlacement,
          utmCampaign: String(data.utmCampaign ?? 'launch_tn'),
          clicks: Number(data.clicks ?? 0),
          createdAt: toIsoString(data.createdAt),
        };
      });
  } catch (error) {
    if (isFirestoreUnavailable(error)) {
      console.warn('[Firestore Offline] ad_campaigns collection unavailable, using local cache.');
    } else {
      handleFirestoreError(error, OperationType.LIST, 'ad_campaigns');
    }
  }

  if (isAdminAuthenticated) {
    try {
      const settingsSnap = await getDoc(doc(db, 'platform_settings', 'monetization'));
      if (settingsSnap.exists()) {
        const data = settingsSnap.data();
        monetization = {
          isCommercialActive: Boolean(data.isCommercialActive),
          launchGraceDaysRemaining: Number(data.launchGraceDaysRemaining ?? 60),
          proSubscriptionEnabled: Boolean(data.proSubscriptionEnabled),
          proMonthlyTnd: Number(data.proMonthlyTnd ?? 79),
          leadCreditEnabled: Boolean(data.leadCreditEnabled),
          leadFeeTnd: Number(data.leadFeeTnd ?? 1.5),
          escrowDeliveryEnabled: Boolean(data.escrowDeliveryEnabled),
          escrowFeeTnd: Number(data.escrowFeeTnd ?? 3),
          featuredSpotEnabled: Boolean(data.featuredSpotEnabled),
          featuredWeeklyTnd: Number(data.featuredWeeklyTnd ?? 29),
          projectedPayingMerchants: Number(data.projectedPayingMerchants ?? 45),
          projectedMonthlyOrders: Number(data.projectedMonthlyOrders ?? 320),
        };
      }
    } catch (error) {
      if (isFirestoreUnavailable(error)) {
        console.warn(
          '[Firestore Offline] platform_settings/monetization unavailable, using local cache.'
        );
      } else {
        handleFirestoreError(error, OperationType.GET, 'platform_settings/monetization');
      }
    }
  }

  try {
    const mechanicsQuery = isAdminAuthenticated
      ? query(collection(db, 'mechanics'), limit(100))
      : query(
          collection(db, 'mechanics'),
          where('verificationStatus', '==', 'verified'),
          limit(100)
        );
    const mechanicsSnap = await getDocs(mechanicsQuery);
    mechanics = mechanicsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        workshopNameAr: String(data.workshopNameAr ?? ''),
        workshopNameFr: String(data.workshopNameFr ?? ''),
        governorateId: String(data.governorateId ?? 'tunis'),
        districtAr: String(data.districtAr ?? ''),
        districtFr: String(data.districtFr ?? ''),
        specialtyBrands: Array.isArray(data.specialtyBrands)
          ? data.specialtyBrands.map(String)
          : [],
        services: Array.isArray(data.services)
          ? (data.services.map(String) as MechanicServiceType[])
          : ['general_mechanics'],
        phone: String(data.phone ?? ''),
        whatsapp: String(data.whatsapp ?? ''),
        matriculeFiscal: String(data.matriculeFiscal ?? 'EN_COURS'),
        hasDiagnosticTool: Boolean(data.hasDiagnosticTool),
        emergencyRoadside: Boolean(data.emergencyRoadside),
        verificationStatus: data.verificationStatus as VerificationStatus,
        rating: Number(data.rating ?? 5.0),
        completedInstallations: Number(data.completedInstallations ?? 0),
        joinedDate: String(data.joinedDate ?? ''),
      };
    });
  } catch (error) {
    if (isFirestoreUnavailable(error)) {
      console.warn('[Firestore Offline] mechanics collection unavailable, using local cache.');
    } else {
      handleFirestoreError(error, OperationType.LIST, 'mechanics');
    }
  }

  try {
    const brandingSnap = await getDoc(doc(db, 'platform_settings', 'branding'));
    if (brandingSnap.exists()) {
      const iconVal = brandingSnap.data()?.activeIconId;
      if (isValidPlatformIconId(iconVal)) {
        activeIconId = iconVal;
      }
    }
  } catch (error) {
    if (isFirestoreUnavailable(error)) {
      console.warn('[Firestore Offline] platform_settings/branding unavailable, using local preference.');
    }
  }

  try {
    const ntfySnap = await getDoc(doc(db, 'platform_settings', 'notifications'));
    if (ntfySnap.exists()) {
      ntfyConfig = normalizeNtfyConfig(ntfySnap.data() as Partial<NtfyConfig>);
    }
  } catch (error) {
    if (isFirestoreUnavailable(error)) {
      console.warn('[Firestore Offline] platform_settings/notifications unavailable, using local config.');
    }
  }

  const hasRealMerchantsInCloud = Boolean(
    merchants && merchants.some((m) => m.id.startsWith('real-merch-'))
  );
  const hasRealMechanicsInCloud = Boolean(
    mechanics && mechanics.some((w) => w.id.startsWith('real-mech-'))
  );

  const effectiveMerchants =
    merchants && merchants.length > 0 && hasRealMerchantsInCloud
      ? merchants
      : merchants && merchants.length > 0
        ? [
            ...SEED_MERCHANTS,
            ...merchants.filter((m) => !SEED_MERCHANTS.some((s) => s.id === m.id)),
          ]
        : SEED_MERCHANTS;

  const effectiveMechanics =
    mechanics && mechanics.length > 0 && hasRealMechanicsInCloud
      ? mechanics
      : mechanics && mechanics.length > 0
        ? [
            ...SEED_MECHANICS,
            ...mechanics.filter((w) => !SEED_MECHANICS.some((s) => s.id === w.id)),
          ]
        : SEED_MECHANICS;

  return {
    merchants: effectiveMerchants,
    mechanics: effectiveMechanics,
    requests,
    quotes,
    adCampaigns,
    monetization,
    activeIconId,
    ntfyConfig,
  };
}

export async function syncFullDirectoryToFirestore(
  merchantsList: Merchant[],
  mechanicsList: MechanicWorkshop[]
): Promise<{ merchantsCount: number; mechanicsCount: number; addedCount: number }> {
  if (!isFirebaseConfigured) {
    return { merchantsCount: 0, mechanicsCount: 0, addedCount: 0 };
  }

  const [existingMerchantsSnap, existingMechanicsSnap] = await Promise.all([
    getDocs(query(collection(db, 'merchants'), limit(250))),
    getDocs(query(collection(db, 'mechanics'), limit(250))),
  ]);

  const existingMerchantIds = new Set(existingMerchantsSnap.docs.map((d) => d.id));
  const existingMechanicIds = new Set(existingMechanicsSnap.docs.map((d) => d.id));

  const batch = writeBatch(db);
  let addedMerchants = 0;
  let addedMechanics = 0;

  merchantsList.forEach((m) => {
    if (existingMerchantIds.has(m.id)) return;
    addedMerchants += 1;
    batch.set(doc(db, 'merchants', m.id), {
      id: m.id,
      nameAr: m.nameAr.slice(0, 140),
      nameFr: m.nameFr.slice(0, 140),
      type: m.type,
      governorateId: m.governorateId,
      districtAr: m.districtAr.slice(0, 120),
      districtFr: m.districtFr.slice(0, 120),
      specialties: m.specialties.slice(0, 25),
      phone: m.phone.slice(0, 32),
      whatsapp: m.whatsapp.slice(0, 24),
      matriculeFiscal: (m.matriculeFiscal.trim().length >= 5 ? m.matriculeFiscal.trim() : 'EN_COURS').slice(0, 40),
      verificationStatus: m.verificationStatus,
      tier: m.tier,
      trustScore: Math.min(5, Math.max(0, Number(m.trustScore) || 5)),
      completedDeals: Math.max(0, Math.round(Number(m.completedDeals) || 0)),
      avgResponseMinutes: Math.min(1440, Math.max(1, Math.round(Number(m.avgResponseMinutes) || 10))),
      joinedDate: m.joinedDate.slice(0, 20),
      createdAt: serverTimestamp(),
    });
  });

  mechanicsList.forEach((w) => {
    if (existingMechanicIds.has(w.id)) return;
    addedMechanics += 1;
    batch.set(doc(db, 'mechanics', w.id), {
      id: w.id,
      workshopNameAr: w.workshopNameAr.slice(0, 140),
      workshopNameFr: w.workshopNameFr.slice(0, 140),
      governorateId: w.governorateId,
      districtAr: w.districtAr.slice(0, 120),
      districtFr: w.districtFr.slice(0, 120),
      specialtyBrands: w.specialtyBrands.slice(0, 25),
      services: (w.services.length > 0 ? w.services : ['general_mechanics']).slice(0, 12),
      phone: w.phone.slice(0, 32),
      whatsapp: w.whatsapp.slice(0, 24),
      matriculeFiscal: (w.matriculeFiscal.trim().length >= 5 ? w.matriculeFiscal.trim() : 'EN_COURS').slice(0, 40),
      hasDiagnosticTool: Boolean(w.hasDiagnosticTool),
      emergencyRoadside: Boolean(w.emergencyRoadside),
      verificationStatus: w.verificationStatus,
      rating: Math.min(5, Math.max(0, Number(w.rating) || 5)),
      completedInstallations: Math.max(0, Math.round(Number(w.completedInstallations) || 0)),
      joinedDate: w.joinedDate.slice(0, 20),
      createdAt: serverTimestamp(),
    });
  });

  if (addedMerchants + addedMechanics > 0) {
    await batch.commit();
  }

  return {
    merchantsCount: merchantsList.length,
    mechanicsCount: mechanicsList.length,
    addedCount: addedMerchants + addedMechanics,
  };
}

export async function syncCreateMerchantToFirestore(m: Merchant): Promise<void> {
  if (!isFirebaseConfigured) return;
  const path = `merchants/${m.id}`;
  try {
    await setDoc(doc(db, 'merchants', m.id), {
      id: m.id,
      nameAr: m.nameAr.slice(0, 140),
      nameFr: m.nameFr.slice(0, 140),
      type: m.type,
      governorateId: m.governorateId,
      districtAr: m.districtAr.slice(0, 120),
      districtFr: m.districtFr.slice(0, 120),
      specialties: m.specialties.slice(0, 25),
      phone: m.phone.slice(0, 32),
      whatsapp: m.whatsapp.slice(0, 24),
      matriculeFiscal: m.matriculeFiscal.slice(0, 40),
      verificationStatus: m.verificationStatus,
      tier: m.tier,
      trustScore: m.trustScore,
      completedDeals: m.completedDeals,
      avgResponseMinutes: m.avgResponseMinutes,
      joinedDate: m.joinedDate,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreOperationError(error, OperationType.CREATE, path);
  }
}

export async function syncCreateMechanicToFirestore(m: MechanicWorkshop): Promise<void> {
  if (!isFirebaseConfigured) return;
  const path = `mechanics/${m.id}`;
  try {
    await setDoc(doc(db, 'mechanics', m.id), {
      id: m.id,
      workshopNameAr: m.workshopNameAr.slice(0, 140),
      workshopNameFr: m.workshopNameFr.slice(0, 140),
      governorateId: m.governorateId,
      districtAr: m.districtAr.slice(0, 120),
      districtFr: m.districtFr.slice(0, 120),
      specialtyBrands: m.specialtyBrands.slice(0, 25),
      services: m.services.slice(0, 12),
      phone: m.phone.slice(0, 32),
      whatsapp: m.whatsapp.slice(0, 24),
      matriculeFiscal: m.matriculeFiscal.slice(0, 40),
      hasDiagnosticTool: m.hasDiagnosticTool,
      emergencyRoadside: m.emergencyRoadside,
      verificationStatus: m.verificationStatus,
      rating: m.rating,
      completedInstallations: m.completedInstallations,
      joinedDate: m.joinedDate,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreOperationError(error, OperationType.CREATE, path);
  }
}

export async function syncMechanicStatusToFirestore(
  mechanicId: string,
  verificationStatus: VerificationStatus
): Promise<void> {
  if (!isFirebaseConfigured) return;
  const path = `mechanics/${mechanicId}`;
  try {
    await updateDoc(doc(db, 'mechanics', mechanicId), {
      verificationStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreOperationError(error, OperationType.UPDATE, path);
  }
}

export async function syncRequestToFirestore(req: PartRequest): Promise<void> {
  if (!isFirebaseConfigured) return;
  const path = `part_requests/${req.id}`;
  try {
    const batch = writeBatch(db);
    const publicPayload: Record<string, unknown> = {
      id: req.id,
      referenceCode: req.referenceCode,
      brandId: req.brandId,
      model: req.model.slice(0, 80),
      year: req.year,
      fuelType: req.fuelType,
      engineSpec: req.engineSpec.slice(0, 80),
      partName: req.partName.slice(0, 160),
      description: req.description.slice(0, 800),
      preferredCondition: req.preferredCondition,
      governorateId: req.governorateId,
      buyerName: req.buyerName.slice(0, 100),
      buyerRole: req.buyerRole,
      status: 'open',
      createdAt: serverTimestamp(),
    };
    if (req.vin) publicPayload.vin = req.vin.slice(0, 17);
    const safePhoto = sanitizeCloudImageUrl(req.photoUrl);
    if (safePhoto) publicPayload.photoUrl = safePhoto;

    batch.set(doc(db, 'part_requests', req.id), publicPayload);
    batch.set(doc(db, 'part_requests', req.id, 'private', 'contact'), {
      buyerPhone: req.buyerPhone.slice(0, 32),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreOperationError(error, OperationType.CREATE, path);
  }
}

export async function syncQuoteToFirestore(quote: PartQuote): Promise<void> {
  if (!isFirebaseConfigured) return;
  const path = `part_quotes/${quote.id}`;
  try {
    const payload: Record<string, unknown> = {
      id: quote.id,
      requestId: quote.requestId,
      merchantId: quote.merchantId,
      priceTnd: quote.priceTnd,
      condition: quote.condition,
      partBrand: quote.partBrand.slice(0, 100),
      warrantyDays: quote.warrantyDays,
      deliveryOption: quote.deliveryOption,
      deliveryFeeTnd: quote.deliveryFeeTnd,
      notesAr: quote.notesAr.slice(0, 500),
      notesFr: quote.notesFr.slice(0, 500),
      createdAt: serverTimestamp(),
    };
    const safeStockPhoto = sanitizeCloudImageUrl(quote.stockPhotoUrl);
    if (safeStockPhoto) payload.stockPhotoUrl = safeStockPhoto;

    await setDoc(doc(db, 'part_quotes', quote.id), payload);
  } catch (error) {
    handleFirestoreOperationError(error, OperationType.CREATE, path);
  }
}

export async function syncAcceptQuoteToFirestore(
  requestId: string,
  quoteId: string
): Promise<void> {
  if (!isFirebaseConfigured) return;
  const path = `part_requests/${requestId}`;
  try {
    await updateDoc(doc(db, 'part_requests', requestId), {
      status: 'awarded',
      acceptedQuoteId: quoteId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'not-found') {
      console.warn(`[Firestore] Request ${requestId} exists only locally; skipping cloud update.`);
      return;
    }
    handleFirestoreOperationError(error, OperationType.UPDATE, path);
  }
}

export async function syncMerchantStatusToFirestore(
  merchantId: string,
  patch: { verificationStatus?: VerificationStatus; tier?: MerchantTier }
): Promise<void> {
  if (!isFirebaseConfigured) return;
  const path = `merchants/${merchantId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.verificationStatus) payload.verificationStatus = patch.verificationStatus;
    if (patch.tier) payload.tier = patch.tier;
    await updateDoc(doc(db, 'merchants', merchantId), payload);
  } catch (error) {
    handleFirestoreOperationError(error, OperationType.UPDATE, path);
  }
}

export async function syncAdCampaignToFirestore(
  ad: AdCampaign,
  isNew: boolean
): Promise<void> {
  if (!isFirebaseConfigured) return;
  const path = `ad_campaigns/${ad.id}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'ad_campaigns', ad.id), {
        id: ad.id,
        titleAr: ad.titleAr.slice(0, 180),
        titleFr: ad.titleFr.slice(0, 180),
        subtitleAr: ad.subtitleAr.slice(0, 240),
        subtitleFr: ad.subtitleFr.slice(0, 240),
        imageUrl: sanitizeCloudImageUrl(ad.imageUrl) ?? ASSET_IMAGES.adVinPrecision,
        targetUrl: sanitizeHttpUrl(ad.targetUrl) ?? 'https://qitatn.tn',
        placement: ad.placement,
        utmCampaign: ad.utmCampaign.slice(0, 100),
        clicks: ad.clicks,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'ad_campaigns', ad.id), {
        placement: ad.placement,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreOperationError(error, OperationType.WRITE, path);
  }
}

export async function syncTrackAdClickToFirestore(campaignId: string): Promise<void> {
  if (!isFirebaseConfigured) return;
  const path = `ad_campaigns/${campaignId}`;
  try {
    await updateDoc(doc(db, 'ad_campaigns', campaignId), {
      clicks: increment(1),
    });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'not-found') {
      return;
    }
    handleFirestoreOperationError(error, OperationType.UPDATE, path);
  }
}

export async function syncMonetizationToFirestore(
  config: MonetizationConfig
): Promise<void> {
  if (!isFirebaseConfigured) return;
  const path = 'platform_settings/monetization';
  try {
    await setDoc(doc(db, 'platform_settings', 'monetization'), {
      ...config,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreOperationError(error, OperationType.WRITE, path);
  }
}

export async function syncBrandingIconToFirestore(
  activeIconId: PlatformIconId
): Promise<void> {
  if (!isFirebaseConfigured) return;
  const path = 'platform_settings/branding';
  try {
    await setDoc(doc(db, 'platform_settings', 'branding'), {
      activeIconId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreOperationError(error, OperationType.WRITE, path);
  }
}

export async function syncNtfyConfigToFirestore(config: NtfyConfig): Promise<void> {
  if (!isFirebaseConfigured) return;
  const path = 'platform_settings/notifications';
  const normalized = normalizeNtfyConfig(config);
  try {
    await setDoc(doc(db, 'platform_settings', 'notifications'), {
      enabled: normalized.enabled,
      serverUrl: normalized.serverUrl,
      topic: normalized.topic,
      notifyOnNewRequest: normalized.notifyOnNewRequest,
      notifyOnNewQuote: normalized.notifyOnNewQuote,
      notifyOnAcceptedQuote: normalized.notifyOnAcceptedQuote,
      notifyOnNewMechanic: normalized.notifyOnNewMechanic,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreOperationError(error, OperationType.WRITE, path);
  }
}

export async function purgeLegacySeedDataFromFirestore(): Promise<void> {
  if (!isFirebaseConfigured) return;

  try {
    const batch = writeBatch(db);
    LEGACY_SEED_QUOTE_IDS.forEach((id) => {
      batch.delete(doc(db, 'part_quotes', id));
    });
    LEGACY_SEED_REQUEST_IDS.forEach((id) => {
      batch.delete(doc(db, 'part_requests', id, 'private', 'contact'));
      batch.delete(doc(db, 'part_requests', id));
    });
    LEGACY_SEED_MERCHANT_IDS.forEach((id) => {
      batch.delete(doc(db, 'merchants', id));
    });
    LEGACY_SEED_AD_IDS.forEach((id) => {
      batch.delete(doc(db, 'ad_campaigns', id));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreOperationError(error, OperationType.DELETE, 'purge_legacy_seed_data');
  }
}
