export const APP_CONFIG = {
  ADMIN_D17_PHONE: '', // Set live in Admin > Platform Settings
  ADMIN_EDINAR_CARD: '', // Set live in Admin > Platform Settings
  ADMIN_ACCOUNT_NAME: "Texiar - Admin",
  ESCROW_FEE_PERCENT: 5, // 5% safe transaction fee for inter-governorate sales
  TELEGRAM_HANDLE: '@Katounsi',
  TELEGRAM_URL: 'https://t.me/Katounsi',
  TELEGRAM_GROUP_URL: 'https://t.me/+tjbEBx6UM_4zZmU0',
  TELEGRAM_DIAG_BOT_HANDLE: '@Diagnostictexiar_bot',
  TELEGRAM_DIAG_BOT_URL: 'https://t.me/Diagnostictexiar_bot',
  TELEGRAM_CLUB_BOT_HANDLE: '@Cleubtexair_bot',
  TELEGRAM_CLUB_BOT_URL: 'https://t.me/Cleubtexair_bot',
  NTFY_SERVER_URL: 'https://ntfy.sh',
  NTFY_TOPIC: 'qita-tn-d17-alerts', // Customize to a private topic in Admin > Platform Settings
  OUTREACH_WEBHOOK_URL: '', // ready for Make / Zapier / n8n / WhatsApp API
} as const;

export const ADMIN_D17_PHONE = APP_CONFIG.ADMIN_D17_PHONE;
export const ADMIN_EDINAR_CARD = APP_CONFIG.ADMIN_EDINAR_CARD;
export const ADMIN_ACCOUNT_NAME = APP_CONFIG.ADMIN_ACCOUNT_NAME;
export const ESCROW_FEE_PERCENT = APP_CONFIG.ESCROW_FEE_PERCENT;
export const TELEGRAM_HANDLE = APP_CONFIG.TELEGRAM_HANDLE;
export const TELEGRAM_URL = APP_CONFIG.TELEGRAM_URL;
export const TELEGRAM_GROUP_URL = APP_CONFIG.TELEGRAM_GROUP_URL;
export const TELEGRAM_DIAG_BOT_HANDLE = APP_CONFIG.TELEGRAM_DIAG_BOT_HANDLE;
export const TELEGRAM_DIAG_BOT_URL = APP_CONFIG.TELEGRAM_DIAG_BOT_URL;
export const TELEGRAM_CLUB_BOT_HANDLE = APP_CONFIG.TELEGRAM_CLUB_BOT_HANDLE;
export const TELEGRAM_CLUB_BOT_URL = APP_CONFIG.TELEGRAM_CLUB_BOT_URL;
export const NTFY_SERVER_URL = APP_CONFIG.NTFY_SERVER_URL;
export const NTFY_TOPIC = APP_CONFIG.NTFY_TOPIC;
export const OUTREACH_WEBHOOK_URL = APP_CONFIG.OUTREACH_WEBHOOK_URL;

// Backwards-compatible alias for existing payment imports
export const PAYMENT_CONFIG = APP_CONFIG;

export const OUTREACH_AI_SYSTEM_PROMPT =
  "You are the official AI assistant for Texiar, speaking friendly Tunisian Arabic and French. Highlight how with Texiar a smartphone gains a whole new value ('أصبح لهاتفك قيمة أخرى')—turning any phone into a pocket car-fault & part diagnostician by photo, engine audio, or symptom description (free during the 2-month launch on the app and Texiar Club Telegram bot), while helping auto parts & ferraille merchants and mechanics register for the 2-month free trial or contact @Katounsi on Telegram.";

export function buildTelegramShareUrl(message?: string): string {
  const cleanMsg = message?.trim();
  if (!cleanMsg) return TELEGRAM_URL;
  return `${TELEGRAM_URL}?text=${encodeURIComponent(cleanMsg)}`;
}

export type BillingPlanId =
  | 'trial_30d'
  | 'standard_30d'
  | 'pro_30d'
  | 'credits_20'
  | 'diag_1'
  | 'diag_5'
  | 'diag_10';

export interface BillingPlanSpec {
  id: BillingPlanId;
  paymentType: 'subscription' | 'credits' | 'diagnostic';
  amountTnd: number;
  durationDays: number;
  creditsAdded: number;
  tierGranted?: 'trial' | 'standard' | 'pro';
  labelAr: string;
  labelFr: string;
  summaryAr: string;
  summaryFr: string;
  featuresAr: string[];
  featuresFr: string[];
  recommended?: boolean;
}

export const BILLING_PLANS: BillingPlanSpec[] = [
  {
    id: 'trial_30d',
    paymentType: 'subscription',
    amountTnd: 0,
    durationDays: 30,
    creditsAdded: 0,
    tierGranted: 'trial',
    labelAr: 'الباقة التجريبية',
    labelFr: 'Essai gratuit',
    summaryAr: '30 يومًا مجانًا عند الانضمام أو بالتفعيل اليدوي من الإدارة',
    summaryFr: '30 jours gratuits activés par défaut ou manuellement par l’Admin',
    featuresAr: [
      'استقبال طلبات القطع في ولايتك',
      'إرسال عروض الأسعار للعملاء',
      'تفعيل فوري لمدة 30 يومًا',
    ],
    featuresFr: [
      'Accès aux demandes de votre gouvernorat',
      'Envoi de devis aux acheteurs',
      'Activation 30 jours',
    ],
  },
  {
    id: 'standard_30d',
    paymentType: 'subscription',
    amountTnd: 50,
    durationDays: 30,
    creditsAdded: 0,
    tierGranted: 'standard',
    labelAr: 'الباقة القياسية',
    labelFr: 'Standard',
    summaryAr: '50 د.ت / شهر عبر D17 فقط',
    summaryFr: '50 TND / mois via D17 uniquement',
    featuresAr: [
      'وصول غير محدود لطلبات 24 ولاية',
      'ظهور متجر موثّق في مقارنة الأسعار',
      'دعم البيع المضمون (Escrow D17)',
    ],
    featuresFr: [
      'Accès illimité aux 24 gouvernorats',
      'Profil vendeur actif dans les devis',
      'Éligible au paiement Escrow D17',
    ],
  },
  {
    id: 'pro_30d',
    paymentType: 'subscription',
    amountTnd: 90,
    durationDays: 30,
    creditsAdded: 0,
    tierGranted: 'pro',
    labelAr: 'باقة موثّق Pro',
    labelFr: 'Vérifié Pro',
    summaryAr: '90 د.ت / شهر — شارة ذهبية/خضراء وأولوية الطلبات',
    summaryFr: '90 TND / mois — Badge Or/Émeraude & priorité',
    featuresAr: [
      'شارة «موثّق Pro» ذهبية/زمردية بارزة',
      'أولوية استقبال وتنبيهات الطلبات العاجلة',
      'ترتيب متقدم في نتائج بحث المشترين',
    ],
    featuresFr: [
      'Badge « Vérifié Pro » Or / Émeraude',
      'Priorité sur les demandes urgentes',
      'Classement prioritaire chez les acheteurs',
    ],
    recommended: true,
  },
  {
    id: 'credits_20',
    paymentType: 'credits',
    amountTnd: 20,
    durationDays: 0,
    creditsAdded: 20,
    labelAr: 'باقة شحن النقاط',
    labelFr: 'Pack Crédits',
    summaryAr: '20 د.ت = 20 نقطة لكشف أرقام هواتف المشترين',
    summaryFr: '20 TND = 20 crédits pour débloquer les téléphones',
    featuresAr: [
      '20 عملية كشف رقم هاتف عميل مباشرة',
      'لا تنتهي صلاحيتها بانتهاء الشهر',
      'مثالية للمبيعات الفورية السريعة',
    ],
    featuresFr: [
      '20 déblocages directs de numéros clients',
      'Crédits cumulables sans expiration mensuelle',
      'Idéal pour les ventes rapides',
    ],
  },
];

export const DIAGNOSTIC_PASS_PACKS: BillingPlanSpec[] = [
  {
    id: 'diag_1',
    paymentType: 'diagnostic',
    amountTnd: 1,
    durationDays: 0,
    creditsAdded: 1,
    labelAr: 'كود تشخيص واحد (1 د.ت)',
    labelFr: '1 Diagnostic IA (1 TND)',
    summaryAr: '1 د.ت عبر D17 = كود تشخيص صالح للموقع وبوت Texiar Club',
    summaryFr: '1 TND via D17 = 1 diagnostic Web + Bot Texiar Club',
    featuresAr: ['تشخيص بالصورة والصوت والوصف', 'صالح في الموقع وتليغرام'],
    featuresFr: ['Photo, audio & description', 'Valable sur le site et Telegram'],
  },
  {
    id: 'diag_5',
    paymentType: 'diagnostic',
    amountTnd: 5,
    durationDays: 0,
    creditsAdded: 5,
    labelAr: 'باقة 5 تشخيصات (5 د.ت)',
    labelFr: 'Pack 5 Diagnostics (5 TND)',
    summaryAr: '5 د.ت عبر D17 = 5 تشخيصات بدون تاريخ انتهاء',
    summaryFr: '5 TND via D17 = 5 diagnostics sans expiration',
    featuresAr: ['5 تشخيصات ذكية كاملة', 'صالح على الويب وتليغرام'],
    featuresFr: ['5 diagnostics IA complets', 'Web + Bot Texiar Club'],
    recommended: true,
  },
  {
    id: 'diag_10',
    paymentType: 'diagnostic',
    amountTnd: 10,
    durationDays: 0,
    creditsAdded: 10,
    labelAr: 'باقة 10 تشخيصات للمحترفين (10 د.ت)',
    labelFr: 'Pack 10 Diagnostics Pro (10 TND)',
    summaryAr: '10 د.ت عبر D17 = 10 تشخيصات للميكانيكي والسائق',
    summaryFr: '10 TND via D17 = 10 diagnostics pour garages & conducteurs',
    featuresAr: ['10 تشخيصات ذكية', 'توصيل فوري للكود'],
    featuresFr: ['10 diagnostics IA', 'Code utilisable immédiatement'],
  },
];

export function getBillingPlanById(planId: string): BillingPlanSpec | undefined {
  return (
    BILLING_PLANS.find((p) => p.id === planId) ||
    DIAGNOSTIC_PASS_PACKS.find((p) => p.id === planId)
  );
}

export function calculateEscrowBreakdown(partPriceTnd: number): {
  partPriceTnd: number;
  platformFeeTnd: number;
  totalPaidTnd: number;
} {
  const safePrice = Math.max(0, Number(partPriceTnd) || 0);
  const platformFeeTnd = Math.round(safePrice * (ESCROW_FEE_PERCENT / 100) * 100) / 100;
  const totalPaidTnd = Math.round((safePrice + platformFeeTnd) * 100) / 100;
  return {
    partPriceTnd: Math.round(safePrice * 100) / 100,
    platformFeeTnd,
    totalPaidTnd,
  };
}
