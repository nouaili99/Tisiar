import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  OUTREACH_AI_SYSTEM_PROMPT,
  OUTREACH_WEBHOOK_URL,
  TELEGRAM_HANDLE,
} from '../config/appConfig';
import { getStoredSettings, getTelegramUrl } from '../context/SettingsContext';
import {
  OperationType,
  auth,
  db,
  handleFirestoreOperationError,
  isFirebaseConfigured,
} from '../lib/firebase';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  getCachedShortUrl,
  getPlatformShortUrl,
  getPromoBaseOrigin,
  shortenPromoUrl,
} from './shortLinkService';

export type ProspectStatus =
  | 'new'
  | 'invited'
  | 'replied'
  | 'registered'
  | 'ignored'
  | 'do_not_contact';
export type ProspectCategory = 'ferraille' | 'dealer' | 'mechanic' | 'buyer' | 'facebook_group';

export type VerifiedContactChannel =
  | 'whatsapp_ok'
  | 'call_ok'
  | 'telegram_ok'
  | 'sms_ok'
  | 'bad_number';

export interface ProspectRecord {
  id: string;
  name: string;
  shopName: string;
  phone: string;
  governorate: string;
  specialtyBrands: string;
  category?: ProspectCategory;
  status: ProspectStatus;
  notes?: string;
  source?: string;
  nextFollowUpDate?: string;
  lastContactedAt?: string;
  verifiedChannel?: VerifiedContactChannel;
  createdAt: string;
}

export interface OutreachLogRecord {
  id: string;
  channel: 'webhook' | 'whatsapp' | 'telegram';
  recipientsCount: number;
  webhookUrl?: string;
  templateSnapshot: string;
  deliveryStatus: 'sent' | 'queued' | 'failed';
  errorMessage?: string;
  createdAt: string;
}

export interface OutreachFaqRule {
  id: string;
  topic: string;
  keywords: string[];
  answerAr: string;
  answerFr: string;
}

export interface DailySendLog {
  date: string; // YYYY-MM-DD
  count: number;
  limit: number;
}

export interface OutreachSnapshot {
  prospects: ProspectRecord[];
  logs: OutreachLogRecord[];
  inviteTemplate: string;
  categoryTemplates: Record<ProspectCategory, string[]>;
  dailySendLog: DailySendLog;
  webhookUrl: string;
  systemPrompt: string;
  faqRules: OutreachFaqRule[];
  lastCloudSyncAt?: string;
}

const STORAGE_KEY = 'qita_tn_outreach_v1';
const OUTREACH_EVENT = 'qita_tn:outreach-updated';
const FIRESTORE_COLLECTION = 'outreach_prospects';
export const DEFAULT_DAILY_SEND_LIMIT = 25;

export function getTodayDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysDateStr(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const DEFAULT_INVITE_TEMPLATE = `عسلامة {{name}} 👋
معاك فريق منصة Texiar.
📱 بهذا التطبيق أصبح لهاتف الحريف والميكانيكي قيمة أخرى: يصوّر القطعة أو يسجّل صوت المحرك للذكاء الاصطناعي فيشخّص العطل وتوصلك أنت الطلبية واضحة وجاهزة!
نحبّوا ندعيوك تسجّل محلك المختص في {{specialty}} ({{governorate}}) مجاناً لمدة شهرين (60 يوم تجربة كاملة بلاش معاليم) بش توصلك طلبات حقيقية من 24 ولاية مباشرة على تليفونك.

🔗 رابط المنصة: {{url}}
أو ابعثلنا ميساج مباشرة على تليغرام: {{telegram}}

Bonjour {{name}}, avec Texiar ({{url}}), les clients diagnostiquent leur panne par photo/audio et vous envoient des demandes précises. Rejoignez gratuitement pendant 2 mois dans {{governorate}}.`;

export const DEFAULT_CATEGORY_TEMPLATES: Record<ProspectCategory, string[]> = {
  ferraille: [
    `عسلامة خويا {{name}} 👋
معاك إدارة منصة **Texiar**.
📱 بهذا التطبيق أصبح لهاتف الحريف قيمة أخرى: يصور القطعة التالفة أو يشخّص العطل وتوصلك أنت الطلبية واضحة ومشخّصة ({{specialty}}) في {{governorate}} و24 ولاية!
التسجيل حالياً **مجاني 100% لمدة شهرين** بلا أي معاليم أو اشتراكات.
🔗 رابط المنصة: {{url}}
وتواصل معنا على تليغرام: {{telegram}}`,
    `صباح الخير / عسلامة {{name}}،
أطلقنا منصة **Texiar** لربط محلات الفيراي مباشرة بالمشترين والميكانيكيين مع ميزة تشخيص القطعة بالصورة والصوت.
لمدة شهرين الأولين الخدمة **بلاش مصاريف** — سجّل {{shop}} المختص في {{specialty}} ({{governorate}}) وتلقى الطلبات على هاتفك: {{url}}`,
    `Bonjour {{name}},
Texiar transforme le téléphone des conducteurs en outil d’identification de pièces et vous envoie des demandes précises ({{specialty}}) dans {{governorate}}.
Lancement 100% gratuit pendant 2 mois (aucun frais).
🔗 Lien : {{url}} | Telegram : {{telegram}}`,
  ],
  dealer: [
    `عسلامة {{name}} 👋
منصة **Texiar** تحوّل هاتف الحريف لمشخّص أعطال ومحدّد للقطع بالصورة ورقم الشاسي، وتوصّلك أنت طلبات حقيقية لقطع الغيار الجديدة ({{specialty}}) في {{governorate}}.
التجربة الأولى **مجانية بالكامل لمدة شهرين دون أي معاليم**.
تنجم تسجّل محلك {{shop}} توا من هنا: {{url}}`,
    `Bonjour {{name}},
Rejoignez l'annuaire Texiar pour recevoir des demandes qualifiées par photo, audio et N° VIN ({{specialty}}) à {{governorate}}.
2 mois d'accès 100% gratuit sans commission.
🔗 Lien : {{url}} | Contact : {{telegram}}`,
  ],
  mechanic: [
    `عسلامة شاف {{name}} 👋
📱 والآن… مع تطبيق **Texiar** أصبح لهاتفك قيمة أخرى داخل الورشة!
تشخيص مبدئي للأعطال بالصورة أو صوت المحرك + مقارنة أسعار القطع من محلات الفيراي في دقائق + إدراج ورشتك {{shop}} في دليل {{governorate}} المعتمدة.
التسجيل والتشخيص **مجاني 100% لمدة شهرين** بلا معاليم: {{url}}`,
    `Bonjour {{name}},
Avec Texiar, votre téléphone devient un assistant de pré-diagnostic (photo & audio) et de recherche de pièces pour votre garage {{shop}} ({{governorate}}).
100% gratuit pendant 2 mois : {{url}} | Telegram : {{telegram}}`,
  ],
  buyer: [
    `عسلامة {{name}} 👋
📱 مع **Texiar** أصبح لهاتفك قيمة أخرى: صوّر القطعة المكسورة أو لمبة الطبلون، أو سجّل صوت المحرك، وخلي الذكاء الاصطناعي يشخّصلك العطل ويعطيك اسم القطعة الصحيحة ويجيبلك عروض المحلات في {{governorate}} و24 ولاية مجاناً خلال شهرين الانطلاقة!
جرّبها توا من هنا: {{url}}`,
    `Bonjour {{name}},
Avec Texiar, votre téléphone diagnostique votre panne par photo ou audio et compare gratuitement les devis (${'{{specialty}}'}) à {{governorate}} : {{url}}`,
  ],
  facebook_group: [
    `📱 والآن… بهذا التطبيق، أصبح لهاتفك قيمة أخرى! 🚗🔧
ما عادش تليفونك للمكالمات برك — اليوم يولّي خبير ميكانيك في جيبك!
📸 صوّر القطعة التالفة أو لمبة الطبلون
🎙️ أو سجّل صوت المحرك
🔍 وخلي منصة **Texiar** تشخّصلك العطل، تعطيك اسم القطعة بالعربي والفرنسي، وتربطك بمحلات الفيراي والورشات في {{governorate}} و24 ولاية!
✅ مجاني 100% لمدة شهرين (على الموقع وداخل بوت Texiar Club)!
📲 جرّبه بهاتفك الآن: {{url}}
تليغرام: {{telegram}}`,
    `أصحاب السيارات، محلات الفيراي، وورشات الميكانيك في {{governorate}}!
📱 مع **Texiar** أصبح لهاتفك قيمة أخرى: تشخيص أعطال بالصورة والصوت + طلب ومقارنة القطع في 24 ولاية.
✅ مجاني تماماً خلال فترة الإطلاق (شهرين) بدون أي معاليم!
🔗 رابط الدخول المباشر: {{url}}
Contact Telegram : {{telegram}}`,
  ],
};

export const DEFAULT_FAQ_RULES: OutreachFaqRule[] = [
  {
    id: 'faq_diagnosis',
    topic: 'AI Fault Diagnosis / التشخيص بالصورة والصوت',
    keywords: ['تشخيص', 'شخص', 'صورة', 'صوت', 'عطل', 'لمبة', 'طبلون', 'سكانار', 'diagnostic', 'voyant', 'bruit', 'photo', 'audio', '/diag'],
    answerAr:
      '📱 مع تطبيق Texiar أصبح لهاتفك قيمة أخرى! صوّر القطعة أو لمبة الطبلون أو سجّل صوت المحرك على المنصة أو في بوت Texiar Club (/diag) والذكاء الاصطناعي يشخّص العطل ويسمّي القطعة مجاناً خلال شهرين الانطلاقة (وبعدها 1 د.ت عبر D17). 🔗 https://is.gd/HWcfFd | @Katounsi',
    answerFr:
      "📱 Avec Texiar, votre téléphone devient un assistant diagnostic de poche ! Envoyez une photo, un audio moteur ou la description sur le site ou via /diag dans le bot Texiar Club (gratuit 2 mois, puis 1 TND via D17). 🔗 https://is.gd/HWcfFd | @Katounsi",
  },
  {
    id: 'faq_trial',
    topic: 'Free Trial / شهرين مجاني',
    keywords: ['مجاني', 'مجانا', 'بلاش', 'تجربة', 'شهرين', 'trial', 'gratuit', 'free', 'essai', '60'],
    answerAr:
      'مرحبا بيك في Texiar! حالياً التشخيص بالصورة والصوت واستقبال طلبات 24 ولاية مجاني بالكامل لمدة شهرين (60 يوم) باش تجرّب المنصة بكل أريحية. سجّل مباشرة عبر الرابط: https://is.gd/HWcfFd أو تواصل معنا على @Katounsi!',
    answerFr:
      "Bienvenue sur Texiar ! Le diagnostic photo/audio et l'accès aux demandes des 24 gouvernorats sont gratuits pendant 2 mois (60 jours). Inscrivez-vous ici : https://is.gd/HWcfFd ou écrivez-nous sur Telegram @Katounsi !",
  },
  {
    id: 'faq_d17',
    topic: 'D17 Payment / الدفع عبر D17',
    keywords: ['d17', 'دفع', 'فلوس', 'اشتراك', 'خلص', 'تحويل', 'دينار', 'paiement', 'abonnement', 'tarif', 'prix', 'standard', 'pro', '50', '90', '20', 'نقاط', 'crédit'],
    answerAr:
      'الدفع على منصة Texiar حصري عبر تطبيق D17 أو بطاقة e-Dinar: باقات التجار (50 د.ت/شهر قياسية، 90 د.ت موثّق Pro، أو 20 نقطة بـ 20 د.ت) — وبعد انتهاء الشهرين المجانيين، أكواد التشخيص بـ 1 د.ت/تشخيص أو 5 د.ت أو 10 د.ت صالحة على الموقع وبوت تليغرام! 🔗 https://is.gd/HWcfFd | @Katounsi',
    answerFr:
      "Le paiement se fait uniquement via D17 / e-Dinar : packs vendeurs (50 TND Standard, 90 TND Pro, 20 crédits à 20 TND) et codes diagnostic prépayés (1 TND / 5 TND / 10 TND après la période gratuite). 🔗 https://is.gd/HWcfFd | @Katounsi",
  },
  {
    id: 'faq_escrow',
    topic: 'Safe Escrow / الشراء المضمون',
    keywords: ['escrow', 'وساطة', 'مضمون', 'ضمان', 'شحن', 'ولاية', 'توصيل', 'نصب', 'ثقة', 'sécurisé', 'garantie', 'livraison', 'commission', '5%'],
    answerAr:
      'خدمة الشراء المضمون (Escrow D17) تحمي التاجر والمشتري معاً في البيع بين الولايات! المشتري يحوّل ثمن القطعة + 5% عمولة أمان للإدارة، وإحنا نأكّدولك إن الفلوس مؤمّنة باش تشحن القطعة وانت مطمئن. 🔗 https://is.gd/HWcfFd | للمساعدة: @Katounsi',
    answerFr:
      "Notre service Escrow-Lite D17 sécurise les ventes inter-gouvernorats ! L'acheteur règle la pièce + 5% de frais de sécurité à l'Admin. Nous bloquons les fonds puis vous confirmons l'expédition. 🔗 https://is.gd/HWcfFd | Support : @Katounsi",
  },
  {
    id: 'faq_verified',
    topic: 'Verified Badge / شارة التوثيق',
    keywords: ['شارة', 'موثق', 'توثيق', 'برو', 'badge', 'vérifié', 'verifie', 'trust', 'أولوية', 'priorité'],
    answerAr:
      'شارة «موثّق Pro» تعطي محلك مصداقية كبيرة قدام المشترين والميكانيكيين، وتخليك تطلع الأول في مقارنة الأسعار وتستقبل إشعارات الطلبات العاجلة قبل غيرك. 🔗 https://is.gd/HWcfFd | تواصل مع @Katounsi',
    answerFr:
      'Le badge « Vérifié Pro » renforce la confiance des acheteurs et garages, place vos devis en priorité et active les alertes urgentes. 🔗 https://is.gd/HWcfFd | Contact : @Katounsi',
  },
  {
    id: 'faq_contact',
    topic: 'Telegram & Support / التواصل المباشر',
    keywords: ['تليغرام', 'تليجرام', 'تواصل', 'رقم', 'واتساب', 'إدارة', 'ادارة', 'دعم', 'telegram', 'contact', 'katounsi', 'support', 'admin'],
    answerAr:
      'تقدر تتواصل مباشرة مع إدارة Texiar في أي وقت على تليغرام: https://t.me/Katounsi (@Katounsi) أو عبر المنصة: https://is.gd/HWcfFd ونجاوبوك بسرعة بالدارجة أو الفرنسية!',
    answerFr:
      "Vous pouvez contacter directement l'équipe Texiar sur Telegram : https://t.me/Katounsi (@Katounsi) ou accéder à la plateforme : https://is.gd/HWcfFd !",
  },
];

import { AUTHENTIC_TUNISIAN_PROSPECTS } from '../data/tunisianLeadsDirectory';

const LEGACY_DEMO_PROSPECT_IDS = new Set(['prosp_1', 'prosp_2', 'prosp_3', 'prosp_4']);
const INITIAL_DEMO_PROSPECTS: ProspectRecord[] = AUTHENTIC_TUNISIAN_PROSPECTS;

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeCategoryTemplates(
  raw?: Partial<Record<ProspectCategory, string[]>>
): Record<ProspectCategory, string[]> {
  const categories: ProspectCategory[] = ['ferraille', 'dealer', 'mechanic', 'buyer', 'facebook_group'];
  const out = {} as Record<ProspectCategory, string[]>;
  for (const cat of categories) {
    const arr = raw?.[cat];
    out[cat] =
      Array.isArray(arr) && arr.some((s) => typeof s === 'string' && s.trim())
        ? arr.filter((s) => typeof s === 'string' && s.trim())
        : [...DEFAULT_CATEGORY_TEMPLATES[cat]];
  }
  return out;
}

function normalizeDailySendLog(raw?: Partial<DailySendLog>): DailySendLog {
  const today = getTodayDateStr();
  const limit =
    typeof raw?.limit === 'number' && raw.limit >= 5 && raw.limit <= 200
      ? Math.round(raw.limit)
      : DEFAULT_DAILY_SEND_LIMIT;
  if (raw?.date === today && typeof raw?.count === 'number' && raw.count >= 0) {
    return { date: today, count: Math.round(raw.count), limit };
  }
  return { date: today, count: 0, limit };
}

function getDefaultSnapshot(): OutreachSnapshot {
  return {
    prospects: INITIAL_DEMO_PROSPECTS,
    logs: [],
    inviteTemplate: DEFAULT_INVITE_TEMPLATE,
    categoryTemplates: normalizeCategoryTemplates(),
    dailySendLog: normalizeDailySendLog(),
    webhookUrl: OUTREACH_WEBHOOK_URL,
    systemPrompt: OUTREACH_AI_SYSTEM_PROMPT,
    faqRules: DEFAULT_FAQ_RULES,
  };
}

export function getOutreachSnapshot(): OutreachSnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultSnapshot();
    const parsed = JSON.parse(raw) as Partial<OutreachSnapshot>;
    return {
      prospects: Array.isArray(parsed.prospects)
        ? parsed.prospects.filter((p) => !LEGACY_DEMO_PROSPECT_IDS.has(p.id))
        : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      inviteTemplate:
        typeof parsed.inviteTemplate === 'string' && parsed.inviteTemplate.trim()
          ? parsed.inviteTemplate
          : DEFAULT_INVITE_TEMPLATE,
      categoryTemplates: normalizeCategoryTemplates(parsed.categoryTemplates),
      dailySendLog: normalizeDailySendLog(parsed.dailySendLog),
      webhookUrl: typeof parsed.webhookUrl === 'string' ? parsed.webhookUrl : OUTREACH_WEBHOOK_URL,
      systemPrompt:
        typeof parsed.systemPrompt === 'string' && parsed.systemPrompt.trim()
          ? parsed.systemPrompt
          : OUTREACH_AI_SYSTEM_PROMPT,
      faqRules:
        Array.isArray(parsed.faqRules) && parsed.faqRules.length > 0
          ? parsed.faqRules
          : DEFAULT_FAQ_RULES,
      lastCloudSyncAt: typeof parsed.lastCloudSyncAt === 'string' ? parsed.lastCloudSyncAt : undefined,
    };
  } catch {
    return getDefaultSnapshot();
  }
}

function saveOutreachSnapshot(snap: OutreachSnapshot): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
  } catch {
    // Ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OUTREACH_EVENT, { detail: snap }));
  }
}

export function subscribeOutreach(listener: (snap: OutreachSnapshot) => void): () => void {
  const handler = (event: Event) => {
    const custom = event as CustomEvent<OutreachSnapshot>;
    listener(custom.detail ?? getOutreachSnapshot());
  };
  const storageHandler = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) listener(getOutreachSnapshot());
  };
  window.addEventListener(OUTREACH_EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(OUTREACH_EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}

// ==========================================
// Cloud Firestore Sync (Admin-Only PII CRM)
// ==========================================

function sanitizeIdForFirestore(rawId: string): string {
  const clean = rawId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return clean.length >= 2 ? clean : makeId('prosp');
}

function buildFirestorePayload(record: ProspectRecord) {
  const safeId = sanitizeIdForFirestore(record.id);
  const payload: Record<string, unknown> = {
    id: safeId,
    name: (record.name || 'Contact').slice(0, 140),
    shopName: (record.shopName || '').slice(0, 160),
    phone: (record.phone || '').slice(0, 260),
    governorate: (record.governorate || 'تونس').slice(0, 60),
    specialtyBrands: (record.specialtyBrands || 'Toutes marques').slice(0, 200),
    category: (record.category || 'ferraille') as ProspectCategory,
    status: record.status,
    createdAtIso: (record.createdAt || new Date().toISOString()).slice(0, 40),
  };
  if (record.notes && record.notes.trim()) {
    payload.notes = record.notes.trim().slice(0, 600);
  }
  if (record.source && record.source.trim()) {
    payload.source = record.source.trim().slice(0, 160);
  }
  if (record.nextFollowUpDate && record.nextFollowUpDate.trim()) {
    payload.nextFollowUpDate = record.nextFollowUpDate.trim().slice(0, 20);
  }
  if (record.lastContactedAt && record.lastContactedAt.trim()) {
    payload.lastContactedAt = record.lastContactedAt.trim().slice(0, 40);
  }
  if (record.verifiedChannel) {
    payload.verifiedChannel = record.verifiedChannel;
  }
  return { safeId, payload };
}

function canSyncFirestore(): boolean {
  return Boolean(isFirebaseConfigured && auth.currentUser);
}

async function upsertProspectInFirestore(record: ProspectRecord): Promise<void> {
  if (!canSyncFirestore()) return;
  const { safeId, payload } = buildFirestorePayload(record);
  const ref = doc(db, FIRESTORE_COLLECTION, safeId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const updatePayload: Record<string, unknown> = {
        ...payload,
        updatedAt: serverTimestamp(),
      };
      if (!record.verifiedChannel) {
        updatePayload.verifiedChannel = deleteField();
      }
      await updateDoc(ref, updatePayload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    try {
      handleFirestoreOperationError(err, OperationType.WRITE, `${FIRESTORE_COLLECTION}/${safeId}`);
    } catch {
      // Non-fatal fallback: local snapshot remains valid if user is not yet verified admin
    }
  }
}

async function removeProspectFromFirestore(id: string): Promise<void> {
  if (!canSyncFirestore()) return;
  const safeId = sanitizeIdForFirestore(id);
  const ref = doc(db, FIRESTORE_COLLECTION, safeId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    try {
      handleFirestoreOperationError(err, OperationType.DELETE, `${FIRESTORE_COLLECTION}/${safeId}`);
    } catch {
      // Non-fatal fallback
    }
  }
}

export async function loadProspectsFromFirestore(): Promise<{
  ok: boolean;
  count: number;
  mergedCount: number;
  error?: string;
}> {
  if (!isFirebaseConfigured) {
    return { ok: false, count: 0, mergedCount: 0, error: 'FIREBASE_NOT_CONFIGURED' };
  }
  if (!auth.currentUser) {
    return { ok: false, count: 0, mergedCount: 0, error: 'AUTH_REQUIRED' };
  }
  try {
    const q = query(collection(db, FIRESTORE_COLLECTION), limit(500));
    const snap = await getDocs(q);
    const cloudRecords: ProspectRecord[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      cloudRecords.push({
        id: String(d.id || docSnap.id),
        name: String(d.name || ''),
        shopName: String(d.shopName || ''),
        phone: String(d.phone || ''),
        governorate: String(d.governorate || 'تونس'),
        specialtyBrands: String(d.specialtyBrands || 'Toutes marques'),
        category: (d.category as ProspectCategory) || 'ferraille',
        status: (d.status as ProspectStatus) || 'new',
        notes: typeof d.notes === 'string' ? d.notes : undefined,
        source: typeof d.source === 'string' ? d.source : undefined,
        nextFollowUpDate:
          typeof d.nextFollowUpDate === 'string' ? d.nextFollowUpDate : undefined,
        lastContactedAt: typeof d.lastContactedAt === 'string' ? d.lastContactedAt : undefined,
        verifiedChannel:
          d.verifiedChannel === 'whatsapp_ok' ||
          d.verifiedChannel === 'call_ok' ||
          d.verifiedChannel === 'telegram_ok' ||
          d.verifiedChannel === 'sms_ok' ||
          d.verifiedChannel === 'bad_number'
            ? (d.verifiedChannel as VerifiedContactChannel)
            : undefined,
        createdAt:
          typeof d.createdAtIso === 'string' ? d.createdAtIso : new Date().toISOString(),
      });
    });

    const localSnap = getOutreachSnapshot();
    const byId = new Map<string, ProspectRecord>();
    for (const r of cloudRecords) byId.set(r.id, r);
    for (const local of localSnap.prospects) {
      if (!byId.has(local.id)) {
        byId.set(local.id, local);
      }
    }
    const merged = Array.from(byId.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    saveOutreachSnapshot({
      ...localSnap,
      prospects: merged,
      lastCloudSyncAt: new Date().toISOString(),
    });
    return { ok: true, count: cloudRecords.length, mergedCount: merged.length };
  } catch (err) {
    try {
      handleFirestoreOperationError(err, OperationType.LIST, FIRESTORE_COLLECTION);
    } catch {
      // Return friendly error
    }
    return {
      ok: false,
      count: 0,
      mergedCount: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function pushAllProspectsToFirestore(): Promise<{
  ok: boolean;
  pushed: number;
  error?: string;
}> {
  if (!isFirebaseConfigured) return { ok: false, pushed: 0, error: 'FIREBASE_NOT_CONFIGURED' };
  if (!auth.currentUser) return { ok: false, pushed: 0, error: 'AUTH_REQUIRED' };
  const snap = getOutreachSnapshot();
  let pushed = 0;
  try {
    for (const record of snap.prospects.slice(0, 300)) {
      await upsertProspectInFirestore(record);
      pushed += 1;
    }
    saveOutreachSnapshot({
      ...snap,
      lastCloudSyncAt: new Date().toISOString(),
    });
    return { ok: true, pushed };
  } catch (err) {
    return {
      ok: false,
      pushed,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

// ==========================================
// Daily Safe Manual Send Quota
// ==========================================

export function incrementDailySendCount(amount = 1): DailySendLog {
  const snap = getOutreachSnapshot();
  const current = normalizeDailySendLog(snap.dailySendLog);
  const next: DailySendLog = {
    ...current,
    date: getTodayDateStr(),
    count: current.count + Math.max(0, amount),
  };
  saveOutreachSnapshot({ ...snap, dailySendLog: next });
  return next;
}

export function updateDailySendLimit(limitValue: number): void {
  const snap = getOutreachSnapshot();
  const cleanLimit = Math.max(5, Math.min(200, Math.round(limitValue) || DEFAULT_DAILY_SEND_LIMIT));
  const current = normalizeDailySendLog(snap.dailySendLog);
  saveOutreachSnapshot({
    ...snap,
    dailySendLog: { ...current, limit: cleanLimit },
  });
}

// ==========================================
// Prospects CRUD
// ==========================================

export function addProspect(input: {
  name: string;
  shopName: string;
  phone: string;
  governorate: string;
  specialtyBrands: string;
  category?: ProspectCategory;
  source?: string;
  nextFollowUpDate?: string;
  notes?: string;
}): ProspectRecord {
  const snap = getOutreachSnapshot();
  const record: ProspectRecord = {
    id: makeId('prosp'),
    name: input.name.trim(),
    shopName: input.shopName.trim() || input.name.trim(),
    phone: input.phone.trim(),
    governorate: input.governorate.trim() || 'تونس',
    specialtyBrands: input.specialtyBrands.trim() || 'Toutes marques',
    category: input.category ?? 'ferraille',
    source: input.source?.trim() || undefined,
    nextFollowUpDate: input.nextFollowUpDate?.trim() || undefined,
    status: 'new',
    notes: input.notes?.trim() || undefined,
    createdAt: new Date().toISOString(),
  };

  const next: OutreachSnapshot = {
    ...snap,
    prospects: [record, ...snap.prospects],
  };
  saveOutreachSnapshot(next);

  void upsertProspectInFirestore(record);

  if (isSupabaseConfigured && supabase) {
    void supabase
      .from('prospects')
      .insert({
        name: record.name,
        shop_name: record.shopName,
        phone: record.phone,
        governorate: record.governorate,
        specialty_brands: record.specialtyBrands,
        status: record.status,
        notes: record.notes ?? null,
      })
      .then(() => undefined, () => undefined);
  }

  return record;
}

/**
 * Parses pasted CSV / semicolon / tab / pipe lines:
 * Format per line: Name, Shop, Phone, Governorate, Specialty, Notes, Source, FollowUpDate
 */
export function bulkImportProspects(
  rawText: string,
  defaultCategory: ProspectCategory = 'ferraille',
  defaultSource?: string
): { added: number; skipped: number } {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return { added: 0, skipped: 0 };

  const snap = getOutreachSnapshot();
  const existingPhones = new Set(snap.prospects.map((p) => p.phone.replace(/\D/g, '')));
  const newRecords: ProspectRecord[] = [];
  let skipped = 0;

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (lower.includes('phone') && (lower.includes('name') || lower.includes('shop'))) {
      skipped += 1;
      continue;
    }

    const parts = line.split(/[,\t;|]+/).map((p) => p.trim().replace(/^["']|["']$/g, ''));
    const name = parts[0] || '';
    const shopName = parts[1] || name;
    const phone = parts[2] || (parts[1] && /\d{8}/.test(parts[1]) ? parts[1] : '');
    const governorate = parts[3] || 'تونس';
    const specialtyBrands = parts[4] || 'Toutes marques';
    const notes = parts[5] || undefined;
    const source = parts[6] || defaultSource?.trim() || undefined;
    const nextFollowUpDate = parts[7] || undefined;

    const digits = phone.replace(/\D/g, '');
    if (
      name.length < 2 ||
      (defaultCategory !== 'facebook_group' && (digits.length < 8 || existingPhones.has(digits)))
    ) {
      skipped += 1;
      continue;
    }

    if (digits.length >= 8) existingPhones.add(digits);
    newRecords.push({
      id: makeId('prosp'),
      name,
      shopName: shopName === phone ? name : shopName,
      phone,
      governorate,
      specialtyBrands,
      category: defaultCategory,
      status: 'new',
      notes,
      source,
      nextFollowUpDate,
      createdAt: new Date().toISOString(),
    });
  }

  if (newRecords.length > 0) {
    saveOutreachSnapshot({
      ...snap,
      prospects: [...newRecords, ...snap.prospects],
    });

    for (const r of newRecords.slice(0, 100)) {
      void upsertProspectInFirestore(r);
    }

    if (isSupabaseConfigured && supabase) {
      void supabase
        .from('prospects')
        .insert(
          newRecords.map((r) => ({
            name: r.name,
            shop_name: r.shopName,
            phone: r.phone,
            governorate: r.governorate,
            specialty_brands: r.specialtyBrands,
            status: r.status,
          }))
        )
        .then(() => undefined, () => undefined);
    }
  }

  return { added: newRecords.length, skipped };
}

export function updateProspectFields(
  id: string,
  patch: Partial<
    Pick<
      ProspectRecord,
      | 'status'
      | 'notes'
      | 'category'
      | 'source'
      | 'nextFollowUpDate'
      | 'lastContactedAt'
      | 'verifiedChannel'
    >
  >
): void {
  const snap = getOutreachSnapshot();
  let updatedRecord: ProspectRecord | null = null;
  const nextProspects = snap.prospects.map((p) => {
    if (p.id !== id) return p;
    const merged: ProspectRecord = { ...p, ...patch };
    if (patch.notes !== undefined) {
      merged.notes = patch.notes.trim() || undefined;
    }
    if (patch.source !== undefined) {
      merged.source = patch.source.trim() || undefined;
    }
    if (patch.nextFollowUpDate !== undefined) {
      merged.nextFollowUpDate = patch.nextFollowUpDate.trim() || undefined;
    }
    if (patch.verifiedChannel !== undefined) {
      merged.verifiedChannel = patch.verifiedChannel || undefined;
    }
    if (patch.status === 'invited' || patch.status === 'replied') {
      merged.lastContactedAt = patch.lastContactedAt ?? new Date().toISOString();
    }
    if (patch.status === 'do_not_contact' || patch.status === 'registered') {
      merged.nextFollowUpDate = undefined;
    }
    updatedRecord = merged;
    return merged;
  });
  saveOutreachSnapshot({ ...snap, prospects: nextProspects });
  if (updatedRecord) {
    void upsertProspectInFirestore(updatedRecord);
  }
}

export function updateProspectStatus(id: string, status: ProspectStatus): void {
  const patch: Partial<ProspectRecord> = { status };
  if (status === 'invited') {
    // Helpful default follow-up reminder 3 days after invitation if none set
    const current = getOutreachSnapshot().prospects.find((p) => p.id === id);
    if (current && !current.nextFollowUpDate) {
      patch.nextFollowUpDate = addDaysDateStr(3);
    }
  }
  updateProspectFields(id, patch);
}

export function updateProspectNotes(id: string, notes: string): void {
  updateProspectFields(id, { notes });
}

export function updateProspectCategory(id: string, category: ProspectCategory): void {
  updateProspectFields(id, { category });
}

export function updateProspectSource(id: string, source: string): void {
  updateProspectFields(id, { source });
}

export function updateProspectFollowUp(id: string, dateStr: string): void {
  updateProspectFields(id, { nextFollowUpDate: dateStr });
}

export function updateProspectVerifiedChannel(
  id: string,
  channel: VerifiedContactChannel | ''
): void {
  updateProspectFields(id, {
    verifiedChannel: channel ? channel : undefined,
  });
}

export interface ChannelReliabilityAssessment {
  kind:
    | 'whatsapp_ok'
    | 'call_ok'
    | 'telegram_ok'
    | 'sms_ok'
    | 'bad_number'
    | 'telegram_auto'
    | 'starter_unverified'
    | 'landline_auto'
    | 'mobile_auto'
    | 'no_phone';
  labelAr: string;
  labelFr: string;
  hintAr: string;
  hintFr: string;
  toneClass: string;
  isVerified: boolean;
}

export const VERIFIED_CHANNEL_OPTIONS: Array<{
  value: VerifiedContactChannel;
  labelAr: string;
  labelFr: string;
}> = [
  { value: 'whatsapp_ok', labelAr: 'واتساب شغّال ✓', labelFr: 'WhatsApp OK ✓' },
  { value: 'call_ok', labelAr: 'مكالمة فقط ✓', labelFr: 'Appel seul ✓' },
  { value: 'telegram_ok', labelAr: 'تليغرام شغّال ✓', labelFr: 'Telegram OK ✓' },
  { value: 'sms_ok', labelAr: 'رسالة قصيرة ✓', labelFr: 'SMS OK ✓' },
  { value: 'bad_number', labelAr: 'رقم خاطئ', labelFr: 'Numéro invalide' },
];

export function assessProspectContactChannel(
  p: Pick<ProspectRecord, 'id' | 'phone' | 'source' | 'verifiedChannel'>
): ChannelReliabilityAssessment {
  if (p.verifiedChannel === 'whatsapp_ok') {
    return {
      kind: 'whatsapp_ok',
      labelAr: 'واتساب موثّق',
      labelFr: 'WhatsApp vérifié',
      hintAr: 'مجرّب ومؤكّد على واتساب',
      hintFr: 'Confirmé fonctionnel sur WhatsApp',
      toneClass: 'text-[#0F7B0F] dark:text-[#6CCB5F]',
      isVerified: true,
    };
  }
  if (p.verifiedChannel === 'telegram_ok') {
    return {
      kind: 'telegram_ok',
      labelAr: 'تليغرام موثّق',
      labelFr: 'Telegram vérifié',
      hintAr: 'مجرّب ومؤكّد على تليغرام',
      hintFr: 'Confirmé fonctionnel sur Telegram',
      toneClass: 'text-[#0284C7] dark:text-[#7DD3FC]',
      isVerified: true,
    };
  }
  if (p.verifiedChannel === 'call_ok') {
    return {
      kind: 'call_ok',
      labelAr: 'مكالمة فقط',
      labelFr: 'Appel seul',
      hintAr: 'يجاوب على الاتصال الهاتفي فقط',
      hintFr: 'Répond par appel téléphonique',
      toneClass: 'text-[#0067C0] dark:text-[#4CC2FF]',
      isVerified: true,
    };
  }
  if (p.verifiedChannel === 'sms_ok') {
    return {
      kind: 'sms_ok',
      labelAr: 'رسالة قصيرة موثّقة',
      labelFr: 'SMS vérifié',
      hintAr: 'مجرّب ومؤكّد عبر رسالة قصيرة',
      hintFr: 'Confirmé joignable par SMS',
      toneClass: 'text-[#0E7490] dark:text-[#67E8F9]',
      isVerified: true,
    };
  }
  if (p.verifiedChannel === 'bad_number') {
    return {
      kind: 'bad_number',
      labelAr: 'رقم خاطئ',
      labelFr: 'Numéro erroné',
      hintAr: 'الرقم لا يعمل أو ليس لصاحب المحل',
      hintFr: 'Numéro hors service ou erroné',
      toneClass: 'text-[#B91C1C] dark:text-[#FCA5A5]',
      isVerified: true,
    };
  }

  const src = (p.source || '').toLowerCase();
  const isTelegramLead =
    p.id.startsWith('tg_') ||
    src.includes('telegram') ||
    src.includes('تيليغرام') ||
    src.includes('تليغرام');
  if (isTelegramLead) {
    return {
      kind: 'telegram_auto',
      labelAr: 'تليغرام موثوق',
      labelFr: 'Telegram fiable',
      hintAr: 'تواصل معنا من قبل عبر تليغرام',
      hintFr: 'A déjà interagi via Telegram',
      toneClass: 'text-[#0284C7] dark:text-[#7DD3FC]',
      isVerified: false,
    };
  }

  const isStarter = p.id.startsWith('lead_fer_') || p.id.startsWith('lead_mech_');
  if (isStarter) {
    return {
      kind: 'starter_unverified',
      labelAr: 'غير متثبّت منه',
      labelFr: 'À vérifier',
      hintAr: 'من الدليل المبدئي — جرّب الرقم قبل ما تعتمد عليه',
      hintFr: 'Annuaire de départ — à tester avant usage',
      toneClass: 'text-[#B45309] dark:text-[#FCD34D]',
      isVerified: false,
    };
  }

  let digits = (p.phone || '').replace(/\D/g, '');
  if (digits.startsWith('00216')) digits = digits.slice(5);
  else if (digits.startsWith('216') && digits.length >= 11) digits = digits.slice(3);

  if (digits.length >= 8) {
    const first = digits.slice(-8)[0];
    if (first === '7') {
      return {
        kind: 'landline_auto',
        labelAr: 'هاتف قار (مكالمة)',
        labelFr: 'Fixe (appel)',
        hintAr: 'رقم قار تونسي — للاتصال المباشر فقط',
        hintFr: 'Ligne fixe tunisienne — appel direct uniquement',
        toneClass: 'text-[#0369A1] dark:text-[#7DD3FC]',
        isVerified: false,
      };
    }
    if (first === '2' || first === '4' || first === '5' || first === '9') {
      return {
        kind: 'mobile_auto',
        labelAr: 'جوّال (غير مجرّب)',
        labelFr: 'Mobile (non testé)',
        hintAr: 'رقم جوّال تونسي — مكالمة أو رسالة وغالباً واتساب',
        hintFr: 'Mobile tunisien — appel, SMS ou WhatsApp probable',
        toneClass: 'text-[#475569] dark:text-[#CBD5E1]',
        isVerified: false,
      };
    }
  }

  return {
    kind: 'no_phone',
    labelAr: 'بلا رقم صالح',
    labelFr: 'Sans n° valide',
    hintAr: 'لا يوجد رقم هاتف تونسي صالح (8 أرقام)',
    hintFr: 'Aucun numéro tunisien valide (8 chiffres)',
    toneClass: 'text-[#94A3B8] dark:text-[#9CA3AF]',
    isVerified: false,
  };
}

export function syncPlatformAudienceToProspects(params: {
  merchants: Array<{
    nameAr: string;
    nameFr: string;
    type: 'dealer' | 'ferraille' | 'hybrid';
    phone: string;
    whatsapp?: string;
    governorateId: string;
    specialties: string[];
    verificationStatus: string;
  }>;
  mechanics: Array<{
    workshopNameAr: string;
    workshopNameFr: string;
    phone: string;
    whatsapp?: string;
    governorateId: string;
    specialtyBrands: string[];
    verificationStatus: string;
  }>;
  requests: Array<{
    buyerName: string;
    buyerPhone: string;
    governorateId: string;
    brandId: string;
    partName: string;
  }>;
  govLabelResolver: (govId: string) => string;
}): { added: number } {
  const snap = getOutreachSnapshot();
  const normalizePhone = (raw: string) => (raw || '').replace(/\D/g, '').slice(-8);
  const existing = new Set(snap.prospects.map((p) => normalizePhone(p.phone)));
  const addedRecords: ProspectRecord[] = [];
  const now = new Date().toISOString();

  for (const m of params.merchants) {
    const rawPhone = m.whatsapp || m.phone;
    const key = normalizePhone(rawPhone);
    if (key.length < 8 || existing.has(key)) continue;
    existing.add(key);
    addedRecords.push({
      id: makeId('prosp'),
      name: m.nameAr || m.nameFr,
      shopName: m.nameFr || m.nameAr,
      phone: rawPhone,
      governorate: params.govLabelResolver(m.governorateId),
      specialtyBrands: m.specialties.join(', ') || 'Toutes marques',
      category: m.type === 'dealer' ? 'dealer' : 'ferraille',
      source: 'المنصة مباشرة',
      status: m.verificationStatus === 'verified' ? 'registered' : 'new',
      createdAt: now,
    });
  }

  for (const w of params.mechanics) {
    const rawPhone = w.whatsapp || w.phone;
    const key = normalizePhone(rawPhone);
    if (key.length < 8 || existing.has(key)) continue;
    existing.add(key);
    addedRecords.push({
      id: makeId('prosp'),
      name: w.workshopNameAr || w.workshopNameFr,
      shopName: w.workshopNameFr || w.workshopNameAr,
      phone: rawPhone,
      governorate: params.govLabelResolver(w.governorateId),
      specialtyBrands: w.specialtyBrands.join(', ') || 'Toutes marques',
      category: 'mechanic',
      source: 'المنصة مباشرة',
      status: w.verificationStatus === 'verified' ? 'registered' : 'new',
      createdAt: now,
    });
  }

  for (const r of params.requests) {
    const key = normalizePhone(r.buyerPhone);
    if (key.length < 8 || existing.has(key)) continue;
    existing.add(key);
    addedRecords.push({
      id: makeId('prosp'),
      name: r.buyerName || 'حريف Texiar',
      shopName: r.partName || 'طلب قطعة غيار',
      phone: r.buyerPhone,
      governorate: params.govLabelResolver(r.governorateId),
      specialtyBrands: r.brandId,
      category: 'buyer',
      source: 'طلب قطعة على المنصة',
      status: 'new',
      notes: `طلب: ${r.partName}`,
      createdAt: now,
    });
  }

  if (addedRecords.length > 0) {
    saveOutreachSnapshot({
      ...snap,
      prospects: [...addedRecords, ...snap.prospects],
    });
    for (const r of addedRecords.slice(0, 100)) {
      void upsertProspectInFirestore(r);
    }
  }

  return { added: addedRecords.length };
}

export function buildProspectsCsv(prospects: ProspectRecord[]): string {
  const escape = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;
  const header = [
    'Name',
    'Shop_or_Group',
    'Phone',
    'Governorate',
    'Specialty',
    'Category',
    'Status',
    'Source',
    'NextFollowUp',
    'Notes',
  ];
  const rows = prospects.map((p) => [
    escape(p.name),
    escape(p.shopName),
    escape(p.phone),
    escape(p.governorate),
    escape(p.specialtyBrands),
    escape(p.category || 'ferraille'),
    escape(p.status),
    escape(p.source || ''),
    escape(p.nextFollowUpDate || ''),
    escape(p.notes || ''),
  ]);
  return '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export function deleteProspect(id: string): void {
  const snap = getOutreachSnapshot();
  saveOutreachSnapshot({
    ...snap,
    prospects: snap.prospects.filter((p) => p.id !== id),
  });
  void removeProspectFromFirestore(id);
}

export function updateOutreachConfig(patch: {
  inviteTemplate?: string;
  categoryTemplates?: Record<ProspectCategory, string[]>;
  webhookUrl?: string;
  systemPrompt?: string;
  faqRules?: OutreachFaqRule[];
}): void {
  const snap = getOutreachSnapshot();
  saveOutreachSnapshot({
    ...snap,
    ...patch,
  });
}

export function buildTrackedCampaignUrl(source: string, campaign = 'manual_outreach'): string {
  const origin = getPromoBaseOrigin();
  const cleanSrc =
    source
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_\-\s]/gu, '')
      .replace(/\s+/g, '_') || 'manual';
  const cleanCmp =
    campaign
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_\-]/g, '_') || 'manual_outreach';
  return `${origin}/?utm_source=${encodeURIComponent(cleanSrc)}&utm_campaign=${encodeURIComponent(cleanCmp)}`;
}

export function renderInviteTemplate(
  template: string,
  prospect: Pick<ProspectRecord, 'name' | 'shopName' | 'governorate' | 'specialtyBrands' | 'source' | 'category'>
): string {
  const liveTg = getTelegramUrl(getStoredSettings().telegram_handle);
  const trackedUrl = buildTrackedCampaignUrl(
    prospect.source || prospect.category || 'whatsapp',
    'free_launch'
  );
  const displayUrl = getCachedShortUrl(trackedUrl) || getPlatformShortUrl();
  const hasUrlPlaceholder = /\{\{\s*url\s*\}\}/i.test(template);
  const rendered = template
    .replace(/\{\{\s*name\s*\}\}/gi, prospect.name || prospect.shopName)
    .replace(/\{\{\s*shop\s*\}\}/gi, prospect.shopName || prospect.name)
    .replace(/\{\{\s*governorate\s*\}\}/gi, prospect.governorate)
    .replace(/\{\{\s*specialty\s*\}\}/gi, prospect.specialtyBrands)
    .replace(/\{\{\s*telegram\s*\}\}/gi, liveTg)
    .replace(/\{\{\s*url\s*\}\}/gi, displayUrl);

  // Guarantee every welcome/invite message (even custom-edited or legacy cached templates) carries the short platform link
  if (hasUrlPlaceholder || /https?:\/\/is\.gd\/|https?:\/\/tinyurl\.com\//i.test(rendered) || rendered.includes(displayUrl)) {
    return rendered;
  }
  return `${rendered.trim()}\n🔗 ${displayUrl}`;
}

export function getCategoryTemplateVariant(
  snap: OutreachSnapshot,
  category: ProspectCategory,
  variantIndex = 0
): string {
  const list = snap.categoryTemplates?.[category];
  if (list && list.length > 0) {
    return list[Math.abs(variantIndex) % list.length];
  }
  return snap.inviteTemplate || DEFAULT_INVITE_TEMPLATE;
}

export function buildProspectWhatsAppUrl(prospect: ProspectRecord, template: string): string {
  let cleanDigits = prospect.phone.replace(/\D/g, '');
  if (cleanDigits.startsWith('00')) cleanDigits = cleanDigits.slice(2);
  const intlPhone =
    cleanDigits.length === 8
      ? `216${cleanDigits}`
      : cleanDigits.length >= 9
        ? cleanDigits
        : '';
  const msg = renderInviteTemplate(template, prospect);
  return intlPhone
    ? `https://wa.me/${intlPhone}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

export async function getWhatsAppApiStatus(): Promise<{
  configured: boolean;
  templateName: string;
  templateLang: string;
}> {
  try {
    const res = await fetch('/api/whatsapp/status?verify=1');
    if (res.ok) {
      const data = (await res.json()) as {
        configured?: boolean;
        tokenLiveValid?: boolean;
        templateName?: string;
        templateLang?: string;
      };
      return {
        configured: Boolean(data.configured && data.tokenLiveValid !== false),
        templateName: data.templateName || '',
        templateLang: data.templateLang || 'ar',
      };
    }
  } catch {
    // Ignore network errors
  }
  return { configured: false, templateName: '', templateLang: 'ar' };
}

export async function sendOutreachBatch(params: {
  prospectIds?: string[];
  template?: string;
  webhookUrl?: string;
  useWhatsAppTemplate?: boolean;
  whatsAppTemplateName?: string;
  whatsAppTemplateLang?: string;
  preferBuiltinWhatsApp?: boolean;
  adminToken?: string | null;
}): Promise<{
  ok: boolean;
  sentCount: number;
  mode: 'whatsapp_api' | 'webhook' | 'queued';
  error?: string;
}> {
  const snap = getOutreachSnapshot();
  const liveSettings = getStoredSettings();
  const activeTemplate = (params.template ?? snap.inviteTemplate).trim();
  const activeWebhook = (
    params.webhookUrl?.trim() ||
    liveSettings.outreach_webhook_url?.trim() ||
    snap.webhookUrl?.trim() ||
    OUTREACH_WEBHOOK_URL
  ).trim();
  const liveTelegramUrl = getTelegramUrl(liveSettings.telegram_handle);

  // Strictly skip opted-out ('do_not_contact') contacts
  const targets = (
    params.prospectIds?.length
      ? snap.prospects.filter((p) => params.prospectIds!.includes(p.id))
      : snap.prospects.filter((p) => p.status === 'new')
  ).filter((p) => p.status !== 'do_not_contact');

  if (targets.length === 0) {
    return { ok: false, sentCount: 0, mode: 'queued', error: 'NO_TARGETS' };
  }

  // Pre-shorten tracked campaign links for this batch so automated outreach uses real is.gd short URLs
  const uniqueTrackedUrls = Array.from(
    new Set(
      targets.map((p) => buildTrackedCampaignUrl(p.source || p.category || 'whatsapp', 'free_launch'))
    )
  ).slice(0, 5);
  await Promise.all(
    uniqueTrackedUrls.map((u) => shortenPromoUrl(u, { preferExternal: true }))
  );

  const messages = targets.map((p) => ({
    id: p.id,
    name: p.name,
    shopName: p.shopName,
    phone: p.phone,
    governorate: p.governorate,
    specialtyBrands: p.specialtyBrands,
    message: renderInviteTemplate(activeTemplate, p),
  }));

  let deliveryStatus: 'sent' | 'queued' | 'failed' = 'queued';
  let mode: 'whatsapp_api' | 'webhook' | 'queued' = 'queued';
  let sentCount = targets.length;
  let errorMessage: string | undefined;

  const authHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(params.adminToken ? { Authorization: `Bearer ${params.adminToken}` } : {}),
  };

  if (params.preferBuiltinWhatsApp) {
    mode = 'whatsapp_api';
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          recipients: messages,
          useTemplate: Boolean(params.useWhatsAppTemplate && params.whatsAppTemplateName?.trim()),
          templateName: params.whatsAppTemplateName?.trim() || '',
          templateLang: params.whatsAppTemplateLang || 'ar',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        sentCount?: number;
        error?: string;
      };
      if (res.ok && data.ok) {
        deliveryStatus = 'sent';
        sentCount = Number(data.sentCount ?? targets.length);
      } else {
        deliveryStatus = 'failed';
        sentCount = 0;
        errorMessage = data.error || `HTTP_${res.status}`;
      }
    } catch (err) {
      deliveryStatus = 'failed';
      sentCount = 0;
      errorMessage = err instanceof Error ? err.message : String(err);
    }
  } else if (activeWebhook) {
    mode = 'webhook';
    try {
      const res = await fetch('/api/outreach-webhook', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          webhookUrl: activeWebhook,
          platform: "Texiar",
          telegram: liveTelegramUrl,
          recipients: messages,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        deliveryStatus = 'sent';
      } else {
        deliveryStatus = 'failed';
        sentCount = 0;
        errorMessage = data.error || `HTTP_${res.status}`;
      }
    } catch (err) {
      deliveryStatus = 'failed';
      sentCount = 0;
      errorMessage = err instanceof Error ? err.message : String(err);
    }
  }

  const nowIso = new Date().toISOString();
  const targetIds = new Set(targets.map((t) => t.id));
  const logEntry: OutreachLogRecord = {
    id: makeId('log'),
    channel: mode === 'webhook' ? 'webhook' : 'whatsapp',
    recipientsCount: targets.length,
    webhookUrl: mode === 'webhook' ? activeWebhook || undefined : undefined,
    templateSnapshot: activeTemplate.slice(0, 260),
    deliveryStatus,
    errorMessage,
    createdAt: nowIso,
  };

  const nextProspects = snap.prospects.map((p) =>
    targetIds.has(p.id) && deliveryStatus !== 'failed'
      ? {
          ...p,
          status: 'invited' as ProspectStatus,
          lastContactedAt: nowIso,
          nextFollowUpDate: p.nextFollowUpDate || addDaysDateStr(3),
        }
      : p
  );

  saveOutreachSnapshot({
    ...snap,
    inviteTemplate: activeTemplate,
    webhookUrl: activeWebhook,
    prospects: nextProspects,
    logs: [logEntry, ...snap.logs].slice(0, 50),
  });

  if (deliveryStatus !== 'failed') {
    for (const p of nextProspects.filter((item) => targetIds.has(item.id)).slice(0, 50)) {
      void upsertProspectInFirestore(p);
    }
  }

  if (isSupabaseConfigured && supabase) {
    void supabase
      .from('outreach_logs')
      .insert({
        channel: logEntry.channel,
        recipients_count: logEntry.recipientsCount,
        webhook_url: logEntry.webhookUrl ?? null,
        template_snapshot: logEntry.templateSnapshot,
        delivery_status: logEntry.deliveryStatus,
        error_message: logEntry.errorMessage ?? null,
      })
      .then(() => undefined, () => undefined);
  }

  return {
    ok: deliveryStatus !== 'failed',
    sentCount: deliveryStatus === 'failed' ? 0 : sentCount,
    mode,
    error: errorMessage,
  };
}

function matchFaqFallback(
  question: string,
  faqRules: OutreachFaqRule[],
  lang: 'ar' | 'fr'
): string {
  const q = question.toLowerCase();
  const isFrench =
    lang === 'fr' && !/[\u0600-\u06FF]/.test(question)
      ? true
      : /\b(bonjour|salut|prix|gratuit|essai|comment|merci|escrow|d17|badge|telegram|compte)\b/i.test(q);

  let bestRule: OutreachFaqRule | null = null;
  let bestScore = 0;

  for (const rule of faqRules) {
    let score = 0;
    for (const kw of rule.keywords) {
      if (kw && q.includes(kw.toLowerCase())) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestRule = rule;
    }
  }

  const live = getStoredSettings();
  const liveHandle = live.telegram_handle || TELEGRAM_HANDLE;
  const liveTgUrl = getTelegramUrl(liveHandle);
  const shortPlatformUrl = getPlatformShortUrl(live.custom_promo_url);
  const isFreeLaunch = live.free_launch_mode !== false;

  if (bestRule) {
    if (isFreeLaunch && (bestRule.id === 'faq_d17' || bestRule.id === 'faq_escrow')) {
      return isFrench
        ? `Excellente nouvelle : Texiar est actuellement 100% gratuit pendant toute la phase de lancement (2 mois) — aucuns frais de service, aucun abonnement ni commission ! 🔗 ${shortPlatformUrl} | Telegram : ${liveHandle}.`
        : `خبر ممتاز: منصة Texiar مجانية بالكامل 100% خلال فترة الإطلاق (شهرين كاملين) — لا توجد أي معاليم خدمة أو اشتراكات أو عمولات حالياً! 🔗 ${shortPlatformUrl} | تليغرام: ${liveHandle}.`;
    }
    if (isFreeLaunch && bestRule.id === 'faq_verified') {
      return isFrench
        ? `La vérification de votre compte vendeur est 100% gratuite pendant la phase de lancement ! 🔗 ${shortPlatformUrl} | Telegram : ${liveHandle}.`
        : `توثيق محلك مجاني بالكامل خلال فترة الإطلاق دون أي معاليم! 🔗 ${shortPlatformUrl} | تليغرام: ${liveHandle}.`;
    }
    const rawRuleAnswer = isFrench ? bestRule.answerFr : bestRule.answerAr;
    return /https?:\/\/is\.gd\/|https?:\/\/tinyurl\.com\//i.test(rawRuleAnswer) ||
      rawRuleAnswer.includes(shortPlatformUrl)
      ? rawRuleAnswer
      : `${rawRuleAnswer}\n🔗 ${shortPlatformUrl}`;
  }

  return isFrench
    ? isFreeLaunch
      ? `Merci pour votre message ! Texiar est 100% gratuit pendant la phase de lancement (2 mois) sans aucuns frais de service. 🔗 ${shortPlatformUrl} | Telegram : ${liveHandle}.`
      : `Merci pour votre message ! Texiar vous offre 2 mois d'essai gratuit pour recevoir des demandes de pièces partout en Tunisie. 🔗 ${shortPlatformUrl} | Telegram : ${liveHandle}.`
    : isFreeLaunch
      ? `أهلاً بيك في منصة Texiar! المنصة مجانية بالكامل حالياً خلال فترة الإطلاق (شهرين) بدون أي معاليم أو اشتراكات. 🔗 ${shortPlatformUrl} | تليغرام: ${liveHandle}.`
      : `أهلاً بيك في منصة Texiar! عندك حالياً تجربة مجانية لمدة شهرين باش توصلك طلبات قطع الغيار من 24 ولاية. 🔗 ${shortPlatformUrl} | تليغرام: ${liveHandle}.`;
}

export async function askOutreachAiAssistant(params: {
  question: string;
  systemPrompt?: string;
  faqRules?: OutreachFaqRule[];
  lang: 'ar' | 'fr';
}): Promise<{ reply: string; source: 'gemini' | 'faq_local' }> {
  const snap = getOutreachSnapshot();
  const systemPrompt = params.systemPrompt ?? snap.systemPrompt;
  const faqRules = params.faqRules ?? snap.faqRules;
  const faqContext = faqRules
    .map((r) => `Topic: ${r.topic}\nAR: ${r.answerAr}\nFR: ${r.answerFr}`)
    .join('\n\n');

  const live = getStoredSettings();
  const liveHandle = live.telegram_handle || TELEGRAM_HANDLE;
  const liveTgUrl = getTelegramUrl(liveHandle);
  const shortPlatformUrl = getPlatformShortUrl(live.custom_promo_url);
  const isFreeLaunch = live.free_launch_mode !== false;
  const liveContext = [
    isFreeLaunch
      ? 'IMPORTANT POLICY: The platform is currently in a 2-month 100% FREE launch phase. Do NOT ask users for money, do NOT mention subscriptions, D17 fees, or Escrow commissions right now. Focus only on free registration, real spare-part requests, and direct WhatsApp/phone contact.'
      : `Escrow safe fee percent: ${live.escrow_fee_percent}%`,
    `Official Short Platform Link (always include in greetings/invitations): ${shortPlatformUrl}`,
    `Official Admin Telegram (all admin support & urgent contact): ${liveHandle} (${liveTgUrl})`,
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const res = await fetch('/api/outreach-ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: params.question.trim(),
        systemPrompt: `${systemPrompt}\n\nCurrent Live Platform Settings:\n${liveContext}\n\nEditable Platform FAQ Knowledge Base:\n${faqContext}`,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; reply?: string };
      if (data.ok && typeof data.reply === 'string' && data.reply.trim()) {
        const rawReply = data.reply.trim();
        const finalReply = /https?:\/\//i.test(rawReply)
          ? rawReply
          : `${rawReply}\n🔗 ${shortPlatformUrl}`;
        return { reply: finalReply, source: 'gemini' };
      }
    }
  } catch {
    // Graceful fallback to editable local FAQ matcher
  }

  return {
    reply: matchFaqFallback(params.question, faqRules, params.lang),
    source: 'faq_local',
  };
}
