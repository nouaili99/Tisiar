import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { CAR_BRANDS, TUNISIA_GOVERNORATES, getBrandById, getGovernorateLabel } from '../data/tunisiaCatalog';
import { ASSET_IMAGES } from '../data/seedData';
import {
  AppSettings,
  cleanWhatsAppPhone,
  getTelegramUrl,
  getWhatsAppUrl,
} from '../context/SettingsContext';
import {
  OperationType,
  auth,
  db,
  handleFirestoreOperationError,
  isFirebaseConfigured,
} from '../lib/firebase';
import {
  AdCampaign,
  AdPlacement,
  Language,
  MechanicWorkshop,
  Merchant,
  PartQuote,
  PartRequest,
} from '../types/marketplace';
import { ProspectRecord } from './outreachService';
import { MerchantSubscriptionRecord } from './billingService';
import { getCachedShortUrl, getPlatformShortUrl, getPromoBaseOrigin } from './shortLinkService';

export type AudienceSegmentId =
  | 'ferraille_merchants'
  | 'unverified_merchants'
  | 'mechanics_workshops'
  | 'open_requests_no_quotes'
  | 'prospects_pipeline';

export type PromoGoalId =
  | 'ai_phone_diagnosis'
  | 'merchant_trial_60d'
  | 'unanswered_request_push'
  | 'pro_d17_upgrade'
  | 'mechanics_growth'
  | 'escrow_trust_buyers';

export interface AutoPilotRules {
  enabled: boolean;
  autoDraftUnansweredRequests: boolean;
  autoFlagExpiringSubs: boolean;
  autoPrepareDailyPack: boolean;
  autoIncludeUtm: boolean;
  defaultPlacement: Exclude<AdPlacement, 'paused'>;
  expiryWarningDays: number;
}

export interface PromoDraftRecord {
  id: string;
  segment: AudienceSegmentId;
  goal: PromoGoalId;
  governorateId: string; // 'all' or governorate id
  brandId: string; // 'all' or brand id
  titleAr: string;
  titleFr: string;
  subtitleAr: string;
  subtitleFr: string;
  facebookTextAr: string;
  facebookTextFr: string;
  whatsappTextAr: string;
  whatsappTextFr: string;
  telegramTextAr: string;
  utmCampaign: string;
  targetUrl: string;
  imageUrl: string;
  suggestedPlacement: Exclude<AdPlacement, 'paused'>;
  targetCount: number;
  reasonAr: string;
  reasonFr: string;
  source: 'auto' | 'manual' | 'ai';
  status: 'queued' | 'published' | 'dismissed';
  createdAt: string;
}

export interface AutoPromoSnapshot {
  rules: AutoPilotRules;
  queue: PromoDraftRecord[];
  lastAutoRunAt: string | null;
}

export interface AudienceSegmentSummary {
  id: AudienceSegmentId;
  labelAr: string;
  labelFr: string;
  descriptionAr: string;
  descriptionFr: string;
  count: number;
}

const STORAGE_KEY = 'qita_tn_auto_promo_v1';
const AUTO_PROMO_EVENT = 'qita_tn:auto-promo-updated';

export const DEFAULT_AUTO_PILOT_RULES: AutoPilotRules = {
  enabled: true,
  autoDraftUnansweredRequests: true,
  autoFlagExpiringSubs: true,
  autoPrepareDailyPack: true,
  autoIncludeUtm: true,
  defaultPlacement: 'buyer_banner',
  expiryWarningDays: 7,
};

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function getBaseOrigin(): string {
  return getPromoBaseOrigin();
}

export function getAutoPromoSnapshot(): AutoPromoSnapshot {
  if (typeof window === 'undefined') {
    return { rules: DEFAULT_AUTO_PILOT_RULES, queue: [], lastAutoRunAt: null };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { rules: DEFAULT_AUTO_PILOT_RULES, queue: [], lastAutoRunAt: null };
    }
    const parsed = JSON.parse(raw) as Partial<AutoPromoSnapshot>;
    return {
      rules: {
        ...DEFAULT_AUTO_PILOT_RULES,
        ...(parsed.rules ?? {}),
      },
      queue: Array.isArray(parsed.queue) ? parsed.queue : [],
      lastAutoRunAt: typeof parsed.lastAutoRunAt === 'string' ? parsed.lastAutoRunAt : null,
    };
  } catch {
    return { rules: DEFAULT_AUTO_PILOT_RULES, queue: [], lastAutoRunAt: null };
  }
}

export function saveAutoPromoSnapshot(next: AutoPromoSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent(AUTO_PROMO_EVENT, { detail: next }));
}

export function subscribeAutoPromo(listener: (snap: AutoPromoSnapshot) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener(getAutoPromoSnapshot());
  window.addEventListener(AUTO_PROMO_EVENT, handler);
  return () => window.removeEventListener(AUTO_PROMO_EVENT, handler);
}

const PROMO_QUEUE_COLLECTION = 'auto_promo_queue';

function canAdminSyncFirestore(): boolean {
  return Boolean(isFirebaseConfigured && auth.currentUser);
}

function sanitizeDraftId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length >= 2 ? cleaned : `promo_${Date.now()}`;
}

function buildDraftFirestorePayload(draft: PromoDraftRecord): Record<string, unknown> {
  return {
    id: sanitizeDraftId(draft.id),
    segment: String(draft.segment).slice(0, 64),
    goal: String(draft.goal).slice(0, 64),
    governorateId: String(draft.governorateId).slice(0, 40),
    brandId: String(draft.brandId).slice(0, 40),
    titleAr: draft.titleAr.slice(0, 240),
    titleFr: draft.titleFr.slice(0, 240),
    subtitleAr: draft.subtitleAr.slice(0, 320),
    subtitleFr: draft.subtitleFr.slice(0, 320),
    facebookTextAr: draft.facebookTextAr.slice(0, 3000),
    facebookTextFr: draft.facebookTextFr.slice(0, 3000),
    whatsappTextAr: draft.whatsappTextAr.slice(0, 2000),
    whatsappTextFr: draft.whatsappTextFr.slice(0, 2000),
    telegramTextAr: draft.telegramTextAr.slice(0, 3000),
    utmCampaign: draft.utmCampaign.slice(0, 120),
    targetUrl: draft.targetUrl.slice(0, 512),
    imageUrl: draft.imageUrl.slice(0, 512),
    suggestedPlacement: draft.suggestedPlacement === 'quotes_banner' ? 'quotes_banner' : 'buyer_banner',
    targetCount: Math.max(0, Math.min(1000000, Math.floor(Number(draft.targetCount) || 0))),
    reasonAr: draft.reasonAr.slice(0, 400),
    reasonFr: draft.reasonFr.slice(0, 400),
    source: draft.source,
    status: draft.status,
    createdAtIso: draft.createdAt.slice(0, 40),
  };
}

async function syncAutoPromoRulesToFirestore(
  rules: AutoPilotRules,
  lastAutoRunAt: string | null
): Promise<void> {
  if (!canAdminSyncFirestore()) return;
  try {
    const payload: Record<string, unknown> = {
      enabled: Boolean(rules.enabled),
      autoDraftUnansweredRequests: Boolean(rules.autoDraftUnansweredRequests),
      autoFlagExpiringSubs: Boolean(rules.autoFlagExpiringSubs),
      autoPrepareDailyPack: Boolean(rules.autoPrepareDailyPack),
      autoIncludeUtm: Boolean(rules.autoIncludeUtm),
      defaultPlacement: rules.defaultPlacement === 'quotes_banner' ? 'quotes_banner' : 'buyer_banner',
      expiryWarningDays: Math.max(1, Math.min(90, Math.floor(Number(rules.expiryWarningDays) || 7))),
      updatedAt: serverTimestamp(),
    };
    if (lastAutoRunAt) payload.lastAutoRunAt = lastAutoRunAt.slice(0, 40);
    await setDoc(doc(db, 'platform_settings', 'auto_promo'), payload);
  } catch (err) {
    try {
      handleFirestoreOperationError(err, OperationType.WRITE, 'platform_settings/auto_promo');
    } catch {
      // Non-fatal fallback
    }
  }
}

async function syncDraftToFirestore(draft: PromoDraftRecord): Promise<void> {
  if (!canAdminSyncFirestore()) return;
  const id = sanitizeDraftId(draft.id);
  const payload = buildDraftFirestorePayload(draft);
  const ref = doc(db, PROMO_QUEUE_COLLECTION, id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    try {
      handleFirestoreOperationError(err, OperationType.WRITE, `${PROMO_QUEUE_COLLECTION}/${id}`);
    } catch {
      // Non-fatal fallback
    }
  }
}

async function deleteDraftFromFirestore(draftId: string): Promise<void> {
  if (!canAdminSyncFirestore()) return;
  const id = sanitizeDraftId(draftId);
  try {
    await deleteDoc(doc(db, PROMO_QUEUE_COLLECTION, id));
  } catch (err) {
    try {
      handleFirestoreOperationError(err, OperationType.DELETE, `${PROMO_QUEUE_COLLECTION}/${id}`);
    } catch {
      // Non-fatal fallback
    }
  }
}

export async function loadAutoPromoFromFirestore(): Promise<{
  ok: boolean;
  queueCount: number;
}> {
  if (!canAdminSyncFirestore()) return { ok: false, queueCount: 0 };
  try {
    const [settingsSnap, queueSnap] = await Promise.all([
      getDoc(doc(db, 'platform_settings', 'auto_promo')),
      getDocs(query(collection(db, PROMO_QUEUE_COLLECTION), limit(60))),
    ]);
    const local = getAutoPromoSnapshot();
    let nextRules = local.rules;
    let nextLastRun = local.lastAutoRunAt;

    if (settingsSnap.exists()) {
      const sd = settingsSnap.data() as Record<string, unknown>;
      nextRules = {
        enabled: typeof sd.enabled === 'boolean' ? sd.enabled : local.rules.enabled,
        autoDraftUnansweredRequests:
          typeof sd.autoDraftUnansweredRequests === 'boolean'
            ? sd.autoDraftUnansweredRequests
            : local.rules.autoDraftUnansweredRequests,
        autoFlagExpiringSubs:
          typeof sd.autoFlagExpiringSubs === 'boolean'
            ? sd.autoFlagExpiringSubs
            : local.rules.autoFlagExpiringSubs,
        autoPrepareDailyPack:
          typeof sd.autoPrepareDailyPack === 'boolean'
            ? sd.autoPrepareDailyPack
            : local.rules.autoPrepareDailyPack,
        autoIncludeUtm:
          typeof sd.autoIncludeUtm === 'boolean'
            ? sd.autoIncludeUtm
            : local.rules.autoIncludeUtm,
        defaultPlacement:
          sd.defaultPlacement === 'quotes_banner' ? 'quotes_banner' : 'buyer_banner',
        expiryWarningDays:
          typeof sd.expiryWarningDays === 'number'
            ? sd.expiryWarningDays
            : local.rules.expiryWarningDays,
      };
      if (typeof sd.lastAutoRunAt === 'string') {
        nextLastRun = sd.lastAutoRunAt;
      }
    }

    const byId = new Map<string, PromoDraftRecord>();
    for (const q of local.queue) byId.set(q.id, q);
    queueSnap.forEach((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      const id = String(d.id || docSnap.id);
      byId.set(id, {
        id,
        segment: (d.segment as AudienceSegmentId) || 'ferraille_merchants',
        goal: (d.goal as PromoGoalId) || 'merchant_trial_60d',
        governorateId: String(d.governorateId || 'all'),
        brandId: String(d.brandId || 'all'),
        titleAr: String(d.titleAr || ''),
        titleFr: String(d.titleFr || ''),
        subtitleAr: String(d.subtitleAr || ''),
        subtitleFr: String(d.subtitleFr || ''),
        facebookTextAr: String(d.facebookTextAr || ''),
        facebookTextFr: String(d.facebookTextFr || ''),
        whatsappTextAr: String(d.whatsappTextAr || ''),
        whatsappTextFr: String(d.whatsappTextFr || ''),
        telegramTextAr: String(d.telegramTextAr || ''),
        utmCampaign: String(d.utmCampaign || 'auto_promo'),
        targetUrl: String(d.targetUrl || ''),
        imageUrl: String(d.imageUrl || ''),
        suggestedPlacement:
          d.suggestedPlacement === 'quotes_banner' ? 'quotes_banner' : 'buyer_banner',
        targetCount: Math.max(0, Math.floor(Number(d.targetCount ?? 0))),
        reasonAr: String(d.reasonAr || ''),
        reasonFr: String(d.reasonFr || ''),
        source: (d.source as PromoDraftRecord['source']) || 'auto',
        status: (d.status as PromoDraftRecord['status']) || 'queued',
        createdAt:
          typeof d.createdAtIso === 'string' ? d.createdAtIso : new Date().toISOString(),
      });
    });

    const mergedQueue = Array.from(byId.values())
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 30);

    saveAutoPromoSnapshot({
      rules: nextRules,
      queue: mergedQueue,
      lastAutoRunAt: nextLastRun,
    });
    return { ok: true, queueCount: queueSnap.size };
  } catch (err) {
    try {
      handleFirestoreOperationError(err, OperationType.LIST, PROMO_QUEUE_COLLECTION);
    } catch {
      // Non-fatal fallback
    }
    return { ok: false, queueCount: 0 };
  }
}

export function updateAutoPilotRules(patch: Partial<AutoPilotRules>): AutoPromoSnapshot {
  const current = getAutoPromoSnapshot();
  const next: AutoPromoSnapshot = {
    ...current,
    rules: { ...current.rules, ...patch },
  };
  saveAutoPromoSnapshot(next);
  void syncAutoPromoRulesToFirestore(next.rules, next.lastAutoRunAt);
  return next;
}

export function updatePromoDraftStatus(
  draftId: string,
  status: PromoDraftRecord['status']
): AutoPromoSnapshot {
  const current = getAutoPromoSnapshot();
  let updatedItem: PromoDraftRecord | null = null;
  const next: AutoPromoSnapshot = {
    ...current,
    queue: current.queue.map((item) => {
      if (item.id !== draftId) return item;
      updatedItem = { ...item, status };
      return updatedItem;
    }),
  };
  saveAutoPromoSnapshot(next);
  if (updatedItem) void syncDraftToFirestore(updatedItem);
  return next;
}

export function deletePromoDraft(draftId: string): AutoPromoSnapshot {
  const current = getAutoPromoSnapshot();
  const next: AutoPromoSnapshot = {
    ...current,
    queue: current.queue.filter((item) => item.id !== draftId),
  };
  saveAutoPromoSnapshot(next);
  void deleteDraftFromFirestore(draftId);
  return next;
}

export function prependPromoDraft(draft: PromoDraftRecord): AutoPromoSnapshot {
  const current = getAutoPromoSnapshot();
  const next: AutoPromoSnapshot = {
    ...current,
    queue: [draft, ...current.queue].slice(0, 30),
  };
  saveAutoPromoSnapshot(next);
  void syncDraftToFirestore(draft);
  return next;
}

export function computeAudienceSegments(params: {
  merchants: Merchant[];
  mechanics: MechanicWorkshop[];
  requests: PartRequest[];
  quotes: PartQuote[];
  prospects: ProspectRecord[];
}): AudienceSegmentSummary[] {
  const quotedReqIds = new Set(params.quotes.map((q) => q.requestId));
  const openUnansweredCount = params.requests.filter(
    (r) => r.status === 'open' && !quotedReqIds.has(r.id)
  ).length;
  const unverifiedMerchantsCount = params.merchants.filter(
    (m) => m.verificationStatus === 'pending'
  ).length;
  const newOrInvitedProspects = params.prospects.filter(
    (p) => p.status === 'new' || p.status === 'invited'
  ).length;

  return [
    {
      id: 'open_requests_no_quotes',
      labelAr: 'طلبات قطع بدون عروض',
      labelFr: 'Demandes sans devis',
      descriptionAr: 'طلبات مفتوحة تنتظر تجاراً — مثالية للإشهار الفوري الموجّه',
      descriptionFr: 'Demandes ouvertes à pousser immédiatement aux vendeurs',
      count: openUnansweredCount,
    },
    {
      id: 'prospects_pipeline',
      labelAr: 'تجار مستهدفون للاستقطاب',
      labelFr: 'Prospects à convertir',
      descriptionAr: 'أرقام محلات فيراي وقطع غيار جديدة أو بانتظار المتابعة',
      descriptionFr: 'Marchands & ferrailles nouveaux ou en relance',
      count: newOrInvitedProspects,
    },
    {
      id: 'ferraille_merchants',
      labelAr: 'التجار المسجلون بالمنصة',
      labelFr: 'Vendeurs inscrits',
      descriptionAr: 'شبكة محلات الفيراي والوكلاء لعروض الترقية والباقات',
      descriptionFr: 'Réseau actif pour les offres Pro & D17',
      count: params.merchants.length,
    },
    {
      id: 'unverified_merchants',
      labelAr: 'حسابات بانتظار التوثيق',
      labelFr: 'Comptes à vérifier',
      descriptionAr: 'تجار جدد يمكن تنشيطهم وتذكيرهم بإكمال التوثيق',
      descriptionFr: 'Nouveaux comptes en attente de validation',
      count: unverifiedMerchantsCount,
    },
    {
      id: 'mechanics_workshops',
      labelAr: 'ورشات الميكانيك',
      labelFr: 'Garages & mécaniciens',
      descriptionAr: 'الورشات المعتمدة وشركاء التركيب في 24 ولاية',
      descriptionFr: 'Réseau de garages partenaires sur 24 gouvernorats',
      count: params.mechanics.length,
    },
  ];
}

export function buildUtmLink(
  source: string,
  campaign: string,
  includeUtm: boolean
): string {
  const base = getBaseOrigin();
  const full = !includeUtm
    ? base
    : `${base}/?utm_source=${encodeURIComponent(source)}&utm_medium=auto_promo&utm_campaign=${encodeURIComponent(campaign.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_') || 'auto_promo')}`;
  return getCachedShortUrl(full) || getPlatformShortUrl();
}

export function generateTargetedPromoDraft(params: {
  segment: AudienceSegmentId;
  goal: PromoGoalId;
  governorateId: string;
  brandId: string;
  settings: AppSettings;
  requests: PartRequest[];
  quotes: PartQuote[];
  merchants: Merchant[];
  mechanics: MechanicWorkshop[];
  prospects: ProspectRecord[];
  includeUtm?: boolean;
  defaultPlacement?: Exclude<AdPlacement, 'paused'>;
  source?: 'auto' | 'manual';
  reasonAr?: string;
  reasonFr?: string;
}): PromoDraftRecord {
  const includeUtm = params.includeUtm ?? true;
  const govLabelAr =
    params.governorateId === 'all'
      ? 'كل ولايات تونس (24 ولاية)'
      : getGovernorateLabel(params.governorateId, 'ar');
  const govLabelFr =
    params.governorateId === 'all'
      ? 'Toute la Tunisie (24 gouvernorats)'
      : getGovernorateLabel(params.governorateId, 'fr');

  const brandObj = params.brandId === 'all' ? null : getBrandById(params.brandId);
  const brandLabelAr = brandObj ? brandObj.arName : 'جميع ماركات السيارات';
  const brandLabelFr = brandObj ? brandObj.name : 'Toutes marques';

  const tgHandle = params.settings.telegram_handle || '@Katounsi';
  const tgUrl = getTelegramUrl(tgHandle);
  const feePct = params.settings.escrow_fee_percent ?? 5;
  const isFreeLaunch = params.settings.free_launch_mode !== false;

  const utmCampaign = `${params.goal}_${params.governorateId}_${params.brandId}`;
  const fbLink = buildUtmLink('facebook', utmCampaign, includeUtm);
  const waLink = buildUtmLink('whatsapp', utmCampaign, includeUtm);

  const segments = computeAudienceSegments({
    merchants: params.merchants,
    mechanics: params.mechanics,
    requests: params.requests,
    quotes: params.quotes,
    prospects: params.prospects,
  });
  const targetCount = segments.find((s) => s.id === params.segment)?.count ?? 0;

  const quotedIds = new Set(params.quotes.map((q) => q.requestId));
  const matchingOpenRequest = params.requests.find(
    (r) =>
      r.status === 'open' &&
      !quotedIds.has(r.id) &&
      (params.governorateId === 'all' || r.governorateId === params.governorateId) &&
      (params.brandId === 'all' || r.brandId === params.brandId)
  );

  let titleAr = '';
  let titleFr = '';
  let subtitleAr = '';
  let subtitleFr = '';
  let facebookTextAr = '';
  let facebookTextFr = '';
  let whatsappTextAr = '';
  let whatsappTextFr = '';
  let imageUrl: string = ASSET_IMAGES.adMerchantNetwork;
  let suggestedPlacement: Exclude<AdPlacement, 'paused'> =
    params.defaultPlacement ?? 'buyer_banner';

  switch (params.goal) {
    case 'ai_phone_diagnosis': {
      titleAr = `📱 والآن… بهذا التطبيق أصبح لهاتفك قيمة أخرى!`;
      titleFr = `📱 Et maintenant, votre téléphone prend une toute autre valeur !`;
      subtitleAr = `حوّل هاتفك لمشخّص أعطال بالصورة والصوت مجاناً لمدة شهرين`;
      subtitleFr = `Diagnostic auto IA par photo & audio — gratuit pendant 2 mois`;
      facebookTextAr = `📱 والآن… بهذا التطبيق، أصبح لهاتفك قيمة أخرى!\nما عادش التليفون للمكالمات والفيسبوك برك — اليوم يولّي في يدك خبير ميكانيك وسكانار جيب ذكي!\n\n📸 صوّر القطعة التالفة أو لمبة الطبلون\n🎙️ أو سجّل صوت المحرك والطقطقة\n🔍 وخلي **Texiar** يشخّصلك العطل، يسمّيلك القطعة الصحيحة بالعربي والفرنسي (${brandLabelAr})، ويجيبلك عروض التجار في ${govLabelAr} و24 ولاية!\n\n🎁 مجاني 100% خلال شهرين الانطلاقة على الموقع وداخل بوت Texiar Club!\n📲 جرّبه بهاتفك الآن:\n${fbLink}\n📞 إدارة المنصة: ${tgHandle}`;
      facebookTextFr = `📱 Et maintenant, avec Texiar, votre téléphone prend une toute autre valeur !\nPlus qu’un simple smartphone : il devient votre assistant diagnostic auto de poche !\n\n📸 Photographiez la pièce ou le voyant\n🎙️ Enregistrez le bruit du moteur\n🔍 Texiar identifie la panne, donne le nom exact de la pièce (${brandLabelFr}) et vous connecte aux vendeurs de ${govLabelFr} !\n\n🎁 100% gratuit pendant les 2 mois de lancement (Web & bot Texiar Club) :\n${fbLink}`;
      whatsappTextAr = `📱 عسلامة! مع تطبيق Texiar أصبح لهاتفك قيمة أخرى:\nصوّر القطعة المكسورة ولا سجّل صوت المحرك بهاتفك، والتطبيق يشخّصلك العطل ويعطيك اسم القطعة ويجيبلك عروض التجار في ${govLabelAr} مجاناً لمدة شهرين!\nجرّبه توا من هنا:\n${waLink}`;
      whatsappTextFr = `📱 Avec Texiar, votre smartphone devient un outil de diagnostic auto par photo et audio (gratuit 2 mois) pour identifier vos pièces ${brandLabelFr} à ${govLabelFr} : ${waLink}`;
      imageUrl = ASSET_IMAGES.promoMechanicDiag;
      suggestedPlacement = 'buyer_banner';
      break;
    }
    case 'unanswered_request_push': {
      const partLineAr = matchingOpenRequest
        ? `مثال طلب حالي: ${matchingOpenRequest.partName} (${matchingOpenRequest.model} ${matchingOpenRequest.year})`
        : `طلبات حقيقية على قطع ${brandLabelAr}`;
      const partLineFr = matchingOpenRequest
        ? `Ex. demande active : ${matchingOpenRequest.partName} (${matchingOpenRequest.model} ${matchingOpenRequest.year})`
        : `Demandes réelles pour ${brandLabelFr}`;
      titleAr = `🚨 مطلوب قطع غيار الآن في ${govLabelAr}`;
      titleFr = `🚨 Demandes de pièces actives — ${govLabelFr}`;
      subtitleAr = `أرسل سعرك مباشرة للمشتري عبر Texiar (${brandLabelAr})`;
      subtitleFr = `Envoyez votre devis direct aux acheteurs sur Texiar`;
      facebookTextAr = `🚨 أصحاب محلات الفيراي وقطع الغيار في ${govLabelAr}!\nيوجد حالياً طلبات حقيقية تبحث عن قطع ${brandLabelAr}.\n${partLineAr}\n\n✅ التسجيل مجاني لمدة شهرين\n✅ التواصل مباشرة مع المشتري بدون وسطاء\n📲 ادخل قدّم سعرك الآن:\n${fbLink}\nأو تواصل معنا على تليغرام: ${tgHandle}`;
      facebookTextFr = `🚨 Vendeurs & ferrailles à ${govLabelFr} !\nDes acheteurs recherchent actuellement des pièces (${brandLabelFr}).\n${partLineFr}\n\n✅ 2 mois gratuits\n✅ Devis direct sans intermédiaire\n📲 Répondez ici : ${fbLink}\nSupport : ${tgHandle}`;
      whatsappTextAr = `عسلامة خويا 👋 فما طلبات قطع غيار جديدة في ${govLabelAr} (${brandLabelAr}).\n${partLineAr}\nادخل ابعث سعرك للمشتري مباشرة:\n${waLink}`;
      whatsappTextFr = `Bonjour ! Nouvelles demandes de pièces à ${govLabelFr} (${brandLabelFr}). ${partLineFr}. Envoyez votre devis ici : ${waLink}`;
      imageUrl = ASSET_IMAGES.adVinPrecision;
      suggestedPlacement = 'quotes_banner';
      break;
    }
    case 'pro_d17_upgrade': {
      titleAr = `⭐ شارة «موثّق Pro» لتجار ${govLabelAr}`;
      titleFr = `⭐ Badge « Vérifié Pro » — ${govLabelFr}`;
      subtitleAr = `أولوية الطلبات العاجلة بـ 90 د.ت/شهر عبر D17 فقط`;
      subtitleFr = `Priorité sur les demandes urgentes — 90 TND/mois via D17`;
      facebookTextAr = `🚀 ضاعف مبيعات محلك في ${govLabelAr} مع باقة «موثّق Pro» على Texiar!\n\n✨ شارة ذهبية ترفع ثقة الحرفاء\n⚡ أولوية استقبال طلبات ${brandLabelAr}\n💳 الدفع سهل وحصري عبر D17 أو بطاقة e-Dinar\n📲 فعّل حسابك الآن:\n${fbLink}`;
      facebookTextFr = `🚀 Boostez vos ventes à ${govLabelFr} avec le badge « Vérifié Pro » Texiar !\n\n✨ Badge Or de confiance\n⚡ Priorité sur les demandes ${brandLabelFr}\n💳 Paiement simple via D17 / e-Dinar (90 TND/mois)\n📲 Activer ici : ${fbLink}`;
      whatsappTextAr = `مرحبا 👋 حبّينا نقترح عليك ترقية حسابك في Texiar لباقة «موثّق Pro» (90 د.ت/شهر عبر D17) باش توصلك طلبات ${brandLabelAr} في ${govLabelAr} قبل غيرك وتطلع الأول في مقارنة الأسعار!\n${waLink}`;
      whatsappTextFr = `Bonjour ! Passez au badge Vérifié Pro sur Texiar (90 TND/mois via D17) pour recevoir en priorité les demandes ${brandLabelFr} à ${govLabelFr}. ${waLink}`;
      imageUrl = ASSET_IMAGES.hero;
      suggestedPlacement = 'quotes_banner';
      break;
    }
    case 'mechanics_growth': {
      titleAr = `🔧 ورشتك + هاتفك = قيمة أخرى في ${govLabelAr}`;
      titleFr = `🔧 Votre garage + votre téléphone — ${govLabelFr}`;
      subtitleAr = `انضم لدليل الميكانيكيين مع تشخيص ذكي للأعطال بالصورة والصوت`;
      subtitleFr = `Annuaire certifié & pré-diagnostic IA par photo et audio`;
      facebookTextAr = `🔧 شاف الورشة والميكانيكي في ${govLabelAr}!\n📱 والآن… بهذا التطبيق أصبح لهاتفك قيمة أخرى في ورشتك:\n\n🤖 تشخيص مبدئي للأعطال بالصورة وصوت المحرك (مجاني لمدة شهرين)\n🔎 مطابقة القطع برقم الشاسي (VIN) من محلات 24 ولاية\n✅ ظهور بارز في دليل الورشات الموثّقة\n📲 سجّل ورشتك مجاناً الآن:\n${fbLink}`;
      facebookTextFr = `🔧 Chef d'atelier à ${govLabelFr} — votre téléphone devient un assistant de diagnostic et d'achat de pièces !\n✅ Pré-diagnostic IA photo/audio gratuit 2 mois\n✅ Devis rapides pour vos pièces (${brandLabelFr})\n📲 Inscrivez votre atelier : ${fbLink}`;
      whatsappTextAr = `عسلامة معلم 👋 بهذا التطبيق أصبح لهاتفك قيمة أخرى في الورشة: تشخيص أعطال بالصورة والصوت + طلب قطع من 24 ولاية + إدراج ورشتك في ${govLabelAr} مجاناً لمدة شهرين!\n${waLink}`;
      whatsappTextFr = `Bonjour ! Avec Texiar, votre téléphone devient un outil diagnostic photo/audio + comparateur de pièces à ${govLabelFr} (gratuit 2 mois) : ${waLink}`;
      imageUrl = ASSET_IMAGES.adMerchantNetwork;
      suggestedPlacement = 'buyer_banner';
      break;
    }
    case 'escrow_trust_buyers': {
      titleAr = `🛡️ اشترِ قطعتك بأمان في ${govLabelAr} (Escrow D17)`;
      titleFr = `🛡️ Achetez vos pièces en toute sécurité (${govLabelFr})`;
      subtitleAr = `فلوسك محمية لدى المنصة حتى تستلم القطعة وتثبت منها`;
      subtitleFr = `Fonds protégés via Escrow D17 jusqu'à réception validée`;
      facebookTextAr = `🚗 تلوج على قطعة غيار ${brandLabelAr} في ${govLabelAr} وخايف من النصب أو الغلط؟\nمع Texiar:\n\n📱 شخّص العطل بصورة أو صوت من هاتفك\n🔎 ابعث رقم الشاسيه (VIN) واحصل على عدة أسعار من تجار موثقين\n🛡️ خدمة الشراء المضمون (Escrow D17) بعمولة أمان ${feePct}% فقط — فلوسك ما تخرج للتاجر إلا بعد ما تستلم!\n📲 اطلب قطعتك الآن:\n${fbLink}`;
      facebookTextFr = `🚗 Vous cherchez une pièce ${brandLabelFr} à ${govLabelFr} ?\nSur Texiar :\n\n📱 Pré-diagnostic photo/audio + N° châssis (VIN)\n🛡️ Paiement Escrow D17 sécurisé (frais ${feePct}%) : le vendeur est payé après réception !\n📲 Publiez votre demande : ${fbLink}`;
      whatsappTextAr = `السلام عليكم 🚗 لو تلوج على قطعة ${brandLabelAr} في ${govLabelAr}، شخّص العطل وابعث طلبك على Texiar مع حماية الشراء المضمون (Escrow D17):\n${waLink}`;
      whatsappTextFr = `Bonjour ! Diagnostiquez et comparez les devis pour ${brandLabelFr} à ${govLabelFr} avec paiement sécurisé Escrow D17 sur Texiar : ${waLink}`;
      imageUrl = ASSET_IMAGES.adVinPrecision;
      suggestedPlacement = 'buyer_banner';
      break;
    }
    case 'merchant_trial_60d':
    default: {
      titleAr = `🔥 شهرين مجاناً لتجار قطع الغيار في ${govLabelAr}`;
      titleFr = `🔥 2 mois gratuits pour vendeurs — ${govLabelFr}`;
      subtitleAr = `استقبل طلبات ${brandLabelAr} مشخصة وجاهزة من 24 ولاية`;
      subtitleFr = `Recevez des demandes ${brandLabelFr} qualifiées sur les 24 gouvernorats`;
      facebookTextAr = isFreeLaunch
        ? `📢 أصحاب محلات الفيراي وقطع الغيار في ${govLabelAr}!\n📱 والآن بهذا التطبيق أصبح لهاتف الحريف قيمة أخرى: يصورلك القطعة التالفة أو يشخّص العطل بالذكاء الاصطناعي ويبعثلك الطلب جاهز!\n\nمنصة Texiar مفتوحة الآن **مجاناً 100% لمدة شهرين** لاستقبال طلبات قطع ${brandLabelAr} من 24 ولاية.\n✅ بلا معاليم وبلا عمولات — تواصل مباشر على الهاتف والواتساب.\n\n📲 سجّل محلك الآن:\n${fbLink}\n📞 تواصل مباشر: ${tgHandle}`
        : `📢 أصحاب محلات الفيراي وقطع الغيار في ${govLabelAr}!\n\nمنصة Texiar تمنحكم **شهرين كاملين مجاناً (60 يوم)** لاستقبال طلبات جاهزة ومشخصة بالصورة والـ VIN لقطع ${brandLabelAr}.\n✅ لا عمولة خلال التجربة ✅ تواصل مباشر مع الحريف ✅ بيع مضمون عبر D17\n\n📲 سجّل محلك الآن:\n${fbLink}\n📞 تواصل مباشر: ${tgHandle}`;
      facebookTextFr = isFreeLaunch
        ? `📢 Offre lancement vendeurs & ferrailles à ${govLabelFr} !\n📱 Avec Texiar, le client diagnostique sa panne par photo/audio et vous envoie une demande claire avec N° VIN !\n\nTexiar est **100% gratuit pendant 2 mois** pour recevoir des demandes réelles (${brandLabelFr}).\n📲 Inscription : ${fbLink} | Support : ${tgHandle}`
        : `📢 Offre spéciale vendeurs & ferrailles à ${govLabelFr} !\nRejoignez Texiar et profitez de **2 mois gratuits (60 jours)** pour recevoir des demandes qualifiées par photo/VIN (${brandLabelFr}).\n📲 Inscription : ${fbLink} | Support : ${tgHandle}`;
      whatsappTextAr = `عسلامة خويا 👋 معاك فريق Texiar.\nبهذا التطبيق أصبح لهاتف الحريف قيمة أخرى: يصور القطعة ولا يشخص العطل ويبعثلك الطلب جاهز! سجّل محلك في ${govLabelAr} (${brandLabelAr}) مجاناً 100% لمدة شهرين:\n${waLink}\nأو راسلنا: ${tgHandle}`;
      whatsappTextFr = `Bonjour ! Rejoignez Texiar gratuitement pendant 2 mois à ${govLabelFr} pour recevoir des demandes qualifiées (${brandLabelFr}). Inscription : ${waLink}`;
      imageUrl = ASSET_IMAGES.adMerchantNetwork;
      suggestedPlacement = 'buyer_banner';
      break;
    }
  }

  const telegramTextAr = `${titleAr}\n\n${facebookTextAr}\n\n📲 تليغرام الإدارة: ${tgUrl} (${tgHandle})`;

  return {
    id: makeId('promo'),
    segment: params.segment,
    goal: params.goal,
    governorateId: params.governorateId,
    brandId: params.brandId,
    titleAr,
    titleFr,
    subtitleAr,
    subtitleFr,
    facebookTextAr,
    facebookTextFr,
    whatsappTextAr,
    whatsappTextFr,
    telegramTextAr,
    utmCampaign,
    targetUrl: fbLink,
    imageUrl,
    suggestedPlacement,
    targetCount,
    reasonAr:
      params.reasonAr ||
      `إشهار موجّه نحو ${govLabelAr} — ${brandLabelAr}`,
    reasonFr:
      params.reasonFr ||
      `Campagne ciblée : ${govLabelFr} — ${brandLabelFr}`,
    source: params.source ?? 'manual',
    status: 'queued',
    createdAt: new Date().toISOString(),
  };
}

export function runAutonomousPromoScan(params: {
  requests: PartRequest[];
  quotes: PartQuote[];
  merchants: Merchant[];
  mechanics: MechanicWorkshop[];
  prospects: ProspectRecord[];
  settings: AppSettings;
}): AutoPromoSnapshot {
  const current = getAutoPromoSnapshot();
  const quotedIds = new Set(params.quotes.map((q) => q.requestId));
  const newDrafts: PromoDraftRecord[] = [];
  const existingKeys = new Set(
    current.queue.filter((q) => q.status === 'queued').map((q) => `${q.goal}|${q.governorateId}|${q.brandId}`)
  );

  const pushUnique = (draft: PromoDraftRecord) => {
    const key = `${draft.goal}|${draft.governorateId}|${draft.brandId}`;
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      newDrafts.push(draft);
    }
  };

  // 1. Auto-target open spare part requests that have 0 quotes yet
  if (current.rules.autoDraftUnansweredRequests) {
    const unanswered = params.requests.filter((r) => r.status === 'open' && !quotedIds.has(r.id));
    if (unanswered.length > 0) {
      const topReq = unanswered[0];
      pushUnique(
        generateTargetedPromoDraft({
          segment: 'open_requests_no_quotes',
          goal: 'unanswered_request_push',
          governorateId: topReq.governorateId,
          brandId: topReq.brandId,
          settings: params.settings,
          requests: params.requests,
          quotes: params.quotes,
          merchants: params.merchants,
          mechanics: params.mechanics,
          prospects: params.prospects,
          includeUtm: current.rules.autoIncludeUtm,
          defaultPlacement: current.rules.defaultPlacement,
          source: 'auto',
          reasonAr: `توليد تلقائي: يوجد ${unanswered.length} طلب بدون عروض (أبرزها ${topReq.partName})`,
          reasonFr: `Auto : ${unanswered.length} demande(s) sans devis (ex : ${topReq.partName})`,
        })
      );
    }
  }

  // 2. Auto-prepare daily targeted promo pack for top demand or prospects
  if (current.rules.autoPrepareDailyPack) {
    const topGov =
      params.requests[0]?.governorateId ||
      TUNISIA_GOVERNORATES[0]?.id ||
      'tunis';
    const topBrand =
      params.requests[0]?.brandId ||
      CAR_BRANDS[0]?.id ||
      'peugeot';

    pushUnique(
      generateTargetedPromoDraft({
        segment: 'prospects_pipeline',
        goal: 'merchant_trial_60d',
        governorateId: topGov,
        brandId: topBrand,
        settings: params.settings,
        requests: params.requests,
        quotes: params.quotes,
        merchants: params.merchants,
        mechanics: params.mechanics,
        prospects: params.prospects,
        includeUtm: current.rules.autoIncludeUtm,
        defaultPlacement: current.rules.defaultPlacement,
        source: 'auto',
        reasonAr: 'حملة يومية تلقائية لاستقطاب تجار جدد (شهرين مجاناً)',
        reasonFr: 'Campagne quotidienne auto — recrutement vendeurs (2 mois gratuits)',
      })
    );

    if (params.settings.free_launch_mode !== false) {
      pushUnique(
        generateTargetedPromoDraft({
          segment: 'prospects_pipeline',
          goal: 'ai_phone_diagnosis',
          governorateId: 'all',
          brandId: topBrand,
          settings: params.settings,
          requests: params.requests,
          quotes: params.quotes,
          merchants: params.merchants,
          mechanics: params.mechanics,
          prospects: params.prospects,
          includeUtm: current.rules.autoIncludeUtm,
          defaultPlacement: current.rules.defaultPlacement,
          source: 'auto',
          reasonAr: 'حملة «للهاتف قيمة أخرى»: ترويج التشخيص الذكي بالصورة والصوت مجاناً لمدة شهرين',
          reasonFr: 'Campagne « Nouvelle valeur au téléphone » — diagnostic IA photo/audio gratuit 2 mois',
        })
      );
      pushUnique(
        generateTargetedPromoDraft({
          segment: 'mechanics_workshops',
          goal: 'mechanics_growth',
          governorateId: topGov,
          brandId: topBrand,
          settings: params.settings,
          requests: params.requests,
          quotes: params.quotes,
          merchants: params.merchants,
          mechanics: params.mechanics,
          prospects: params.prospects,
          includeUtm: current.rules.autoIncludeUtm,
          defaultPlacement: current.rules.defaultPlacement,
          source: 'auto',
          reasonAr: 'حملة مجانية تلقائية لضم ورشات الميكانيك دون أي معاليم',
          reasonFr: 'Campagne gratuite auto — recrutement de garages',
        })
      );
    } else {
      pushUnique(
        generateTargetedPromoDraft({
          segment: 'ferraille_merchants',
          goal: 'escrow_trust_buyers',
          governorateId: 'all',
          brandId: 'all',
          settings: params.settings,
          requests: params.requests,
          quotes: params.quotes,
          merchants: params.merchants,
          mechanics: params.mechanics,
          prospects: params.prospects,
          includeUtm: current.rules.autoIncludeUtm,
          defaultPlacement: current.rules.defaultPlacement,
          source: 'auto',
          reasonAr: 'ترويج تلقائي لخدمة الشراء المضمون (Escrow D17) لزيادة ثقة المشترين',
          reasonFr: 'Promotion auto Escrow D17 pour rassurer les acheteurs',
        })
      );
    }
  }

  const next: AutoPromoSnapshot = {
    ...current,
    queue: [...newDrafts, ...current.queue].slice(0, 30),
    lastAutoRunAt: new Date().toISOString(),
  };
  saveAutoPromoSnapshot(next);
  if (newDrafts.length > 0) {
    for (const d of newDrafts) void syncDraftToFirestore(d);
    void syncAutoPromoRulesToFirestore(next.rules, next.lastAutoRunAt);
  }
  return next;
}

export async function enhancePromoDraftWithAi(
  draft: PromoDraftRecord,
  lang: Language,
  settings: AppSettings
): Promise<{ ok: boolean; draft: PromoDraftRecord; source: 'gemini' | 'template' }> {
  const tgHandle = settings.telegram_handle || '@Katounsi';
  const promptText =
    lang === 'ar'
      ? `اكتب إعلاناً مبدعاً وقصيراً بالدارجة التونسية النظيفة لمنصة Texiar يدمج فكرة: "والآن بهذا التطبيق أصبح لهاتفك قيمة أخرى — صوّر القطعة أو سجّل صوت المحرك للتشخيص الذكي الفوري مجاناً لمدة شهرين". الهدف: ${draft.titleAr}. الرابط: ${draft.targetUrl}. تليغرام: ${tgHandle}. نسبة ضمان Escrow: ${settings.escrow_fee_percent}%. لا تستخدم علامات تنسيق معقدة.`
      : `Rédige une courte publicité créative en français simple (Tunisie) pour Texiar intégrant l'idée « Avec cette application, votre téléphone prend une toute autre valeur » (diagnostic auto par photo & audio gratuit pendant 2 mois). Objectif : ${draft.titleFr}. Lien : ${draft.targetUrl}. Telegram : ${tgHandle}.`;

  try {
    const res = await fetch('/api/outreach-ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: promptText,
        systemPrompt:
          "You are Texiar's master Tunisian growth copywriter. Craft captivating, trustworthy ad copy centered on the idea that your smartphone now has a whole new value (pocket AI car fault diagnosis by photo/audio + instant spare parts offers across 24 governorates, free for 2 months on web and Texiar Club Telegram bot). Return only the ad text.",
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; reply?: string };
      if (data.ok && typeof data.reply === 'string' && data.reply.trim()) {
        const rawReply = data.reply.trim();
        const shortUrl = draft.targetUrl || getPlatformShortUrl();
        const cleanReply = /https?:\/\//i.test(rawReply) ? rawReply : `${rawReply}\n🔗 ${shortUrl}`;
        const updated: PromoDraftRecord = {
          ...draft,
          source: 'ai',
          facebookTextAr: lang === 'ar' ? cleanReply : draft.facebookTextAr,
          whatsappTextAr: lang === 'ar' ? cleanReply : draft.whatsappTextAr,
          telegramTextAr: lang === 'ar' ? cleanReply : draft.telegramTextAr,
          facebookTextFr: lang === 'fr' ? cleanReply : draft.facebookTextFr,
          whatsappTextFr: lang === 'fr' ? cleanReply : draft.whatsappTextFr,
        };
        return { ok: true, draft: updated, source: 'gemini' };
      }
    }
  } catch {
    // Graceful fallback to template text
  }
  return { ok: false, draft, source: 'template' };
}

export function buildAdCampaignFromPromo(
  draft: PromoDraftRecord,
  placement: Exclude<AdPlacement, 'paused'>
): AdCampaign {
  return {
    id: `ad-auto-${Date.now()}`,
    titleAr: draft.titleAr,
    titleFr: draft.titleFr,
    subtitleAr: draft.subtitleAr,
    subtitleFr: draft.subtitleFr,
    imageUrl: draft.imageUrl,
    targetUrl: draft.targetUrl,
    placement,
    utmCampaign: draft.utmCampaign,
    clicks: 0,
    createdAt: new Date().toISOString(),
  };
}

export function getExpiringSubscriptions(params: {
  merchants: Merchant[];
  subscriptions: Record<string, MerchantSubscriptionRecord>;
  warningDays: number;
}): Array<{ merchant: Merchant; sub: MerchantSubscriptionRecord; daysLeft: number }> {
  const now = Date.now();
  const maxMs = Math.max(1, params.warningDays) * 24 * 60 * 60 * 1000;
  return params.merchants
    .map((merchant) => {
      const sub = params.subscriptions[merchant.id];
      if (!sub || sub.status === 'suspended') return null;
      const expiryMs = new Date(sub.expires_at).getTime();
      const diffMs = expiryMs - now;
      if (diffMs > maxMs) return null;
      const daysLeft = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
      return { merchant, sub, daysLeft };
    })
    .filter((item): item is { merchant: Merchant; sub: MerchantSubscriptionRecord; daysLeft: number } => item !== null)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export function buildSubscriptionRenewalWhatsAppUrl(
  merchant: Merchant,
  daysLeft: number,
  settings: AppSettings
): string {
  const cleanPhone = cleanWhatsAppPhone(merchant.whatsapp || merchant.phone);
  const d17Info = settings.admin_d17_phone ? ` (${settings.admin_d17_phone})` : '';
  const tgHandle = settings.telegram_handle || '@Katounsi';
  const shortUrl = getPlatformShortUrl(settings.custom_promo_url);
  const msg =
    daysLeft <= 0
      ? `عسلامة ${merchant.nameAr} 👋 اشتراكك في منصة Texiar انتهت صلاحيته. باش تواصل استقبال طلبات قطع الغيار دون انقطاع، جدّد باقتك الآن عبر D17${d17Info} (القياسية 50 د.ت / موثّق Pro بـ 90 د.ت).\n🔗 ${shortUrl} | للمساعدة: ${tgHandle}`
      : `عسلامة ${merchant.nameAr} 👋 تذكير ودي من إدارة Texiar: باقي ${daysLeft} يوم على انتهاء اشتراكك. تقدر تجدّد مبكراً عبر D17${d17Info} باش ما تفوتك حتى طلبية في ولايتك!\n🔗 ${shortUrl} | للمساعدة: ${tgHandle}`;
  return getWhatsAppUrl(cleanPhone, msg);
}
