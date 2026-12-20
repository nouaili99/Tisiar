import {
  OUTREACH_AI_SYSTEM_PROMPT,
  OUTREACH_WEBHOOK_URL,
  TELEGRAM_HANDLE,
} from '../config/appConfig';
import { getStoredSettings, getTelegramUrl } from '../context/SettingsContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type ProspectStatus = 'new' | 'invited' | 'replied' | 'registered' | 'ignored';

export interface ProspectRecord {
  id: string;
  name: string;
  shopName: string;
  phone: string;
  governorate: string;
  specialtyBrands: string;
  status: ProspectStatus;
  notes?: string;
  lastContactedAt?: string;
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

export interface OutreachSnapshot {
  prospects: ProspectRecord[];
  logs: OutreachLogRecord[];
  inviteTemplate: string;
  webhookUrl: string;
  systemPrompt: string;
  faqRules: OutreachFaqRule[];
}

const STORAGE_KEY = 'qita_tn_outreach_v1';
const OUTREACH_EVENT = 'qita_tn:outreach-updated';

export const DEFAULT_INVITE_TEMPLATE = `عسلامة {{name}} 👋
معاك فريق منصة قطعة تونس (Qit'a TN).
نحبّوا ندعيوك تسجّل محلك المختص في {{specialty}} ({{governorate}}) مجاناً لمدة شهرين (60 يوم تجربة كاملة بلاش مصاريف) بش توصلك طلبات حقيقية من الحرفاء في 24 ولاية مباشرة على تليفونك.

سجّل الآن أو ابعثلنا ميساج مباشرة على تليغرام:
{{telegram}}

Bonjour {{name}}, rejoignez Qit'a TN ({{telegram}}) gratuitement pendant 2 mois pour recevoir des demandes de pièces réelles dans {{governorate}}.`;

export const DEFAULT_FAQ_RULES: OutreachFaqRule[] = [
  {
    id: 'faq_trial',
    topic: 'Free Trial / شهرين مجاني',
    keywords: ['مجاني', 'مجانا', 'بلاش', 'تجربة', 'شهرين', 'trial', 'gratuit', 'free', 'essai', '60'],
    answerAr:
      'مرحبا بيك في قطعة تونس! حالياً عندك تجربة مجانية لمدة شهرين (60 يوم) باش تستقبل طلبات حقيقية من 24 ولاية وتجرّب المنصة بكل أريحية. باش تفعّل حسابك الآن ابعثلنا اسم المحل والولاية على تليغرام @Katounsi أو سجّل مباشرة في المنصة!',
    answerFr:
      "Bienvenue sur Qit'a TN ! Vous bénéficiez de 2 mois d'essai gratuit (60 jours) pour recevoir des demandes réelles sur les 24 gouvernorats. Écrivez-nous sur Telegram @Katounsi ou inscrivez-vous directement sur la plateforme !",
  },
  {
    id: 'faq_d17',
    topic: 'D17 Payment / الدفع عبر D17',
    keywords: ['d17', 'دفع', 'فلوس', 'اشتراك', 'خلص', 'تحويل', 'دينار', 'paiement', 'abonnement', 'tarif', 'prix', 'standard', 'pro', '50', '90', '20', 'نقاط', 'crédit'],
    answerAr:
      'الدفع على منصة قطعة تونس حصري عبر تطبيق D17 أو بطاقة e-Dinar: الباقة القياسية 50 د.ت/شهر، باقة موثّق Pro بـ 90 د.ت/شهر (شارة ذهبية + أولوية الطلبات)، أو شحن 20 نقطة بـ 20 د.ت لكشف أرقام المشترين. بعد التحويل ترفع صورة الوصل ورقم العملية وتتفعل الباقة في وقت قياسي. لأي استفسار: @Katounsi',
    answerFr:
      "Le paiement se fait uniquement via D17 / e-Dinar : Standard 50 TND/mois, Vérifié Pro 90 TND/mois (badge Or + priorité), ou Pack 20 crédits à 20 TND. Importez simplement la capture du reçu et la référence dans votre espace Vendeur. Besoin d'aide ? Contactez @Katounsi.",
  },
  {
    id: 'faq_escrow',
    topic: 'Safe Escrow / الشراء المضمون',
    keywords: ['escrow', 'وساطة', 'مضمون', 'ضمان', 'شحن', 'ولاية', 'توصيل', 'نصب', 'ثقة', 'sécurisé', 'garantie', 'livraison', 'commission', '5%'],
    answerAr:
      'خدمة الشراء المضمون (Escrow D17) تحمي التاجر والمشتري معاً في البيع بين الولايات! المشتري يحوّل ثمن القطعة + 5% عمولة أمان للإدارة، وإحنا نأكّدولك إن الفلوس مؤمّنة باش تشحن القطعة وانت مطمئن. أول ما يتأكد الاستلام نحولولك مستحقاتك فوراً عبر D17. للمساعدة: @Katounsi',
    answerFr:
      "Notre service Escrow-Lite D17 sécurise les ventes inter-gouvernorats ! L'acheteur règle la pièce + 5% de frais de sécurité à l'Admin. Nous bloquons les fonds puis vous confirmons l'expédition. Dès réception validée, votre paiement vous est libéré immédiatement. Support : @Katounsi.",
  },
  {
    id: 'faq_verified',
    topic: 'Verified Badge / شارة التوثيق',
    keywords: ['شارة', 'موثق', 'توثيق', 'برو', 'badge', 'vérifié', 'verifie', 'trust', 'أولوية', 'priorité'],
    answerAr:
      'شارة «موثّق Pro» تعطي محلك مصداقية كبيرة قدام المشترين والميكانيكيين، وتخليك تطلع الأول في مقارنة الأسعار وتستقبل إشعارات الطلبات العاجلة قبل غيرك. تقدر تطلب التفعيل من تبويب الفوترة أو تتواصل مع @Katounsi.',
    answerFr:
      'Le badge « Vérifié Pro » renforce la confiance des acheteurs et garages, place vos devis en priorité et active les alertes urgentes. Activez-le depuis votre onglet Facturation ou via @Katounsi.',
  },
  {
    id: 'faq_contact',
    topic: 'Telegram & Support / التواصل المباشر',
    keywords: ['تليغرام', 'تليجرام', 'تواصل', 'رقم', 'واتساب', 'إدارة', 'ادارة', 'دعم', 'telegram', 'contact', 'katounsi', 'support', 'admin'],
    answerAr:
      'تقدر تتواصل مباشرة مع إدارة قطعة تونس في أي وقت على تليغرام: https://t.me/Katounsi (@Katounsi) ونجاوبوك بسرعة بالدارجة أو الفرنسية!',
    answerFr:
      "Vous pouvez contacter directement l'équipe Qit'a TN à tout moment sur Telegram : https://t.me/Katounsi (@Katounsi) !",
  },
];

const INITIAL_DEMO_PROSPECTS: ProspectRecord[] = [
  {
    id: 'prosp_1',
    name: 'كريم بن سالم',
    shopName: 'فيراي بن سالم لقطع الغيار',
    phone: '+216 98 412 310',
    governorate: 'بن عروس',
    specialtyBrands: 'Peugeot, Renault, Citroën',
    status: 'new',
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 18).toISOString(),
  },
  {
    id: 'prosp_2',
    name: 'مهدي الطرابلسي',
    shopName: 'الطرابلسي أوتو بياس',
    phone: '+216 55 204 881',
    governorate: 'صفاقس',
    specialtyBrands: 'Volkswagen, Audi, Seat',
    status: 'invited',
    lastContactedAt: new Date(Date.now() - 1000 * 60 * 60 * 6).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 30).toISOString(),
  },
  {
    id: 'prosp_3',
    name: 'سفيان الغربي',
    shopName: 'الغربي فيراي الساحل',
    phone: '+216 22 771 905',
    governorate: 'سوسة',
    specialtyBrands: 'Hyundai, Kia, Toyota',
    status: 'replied',
    notes: 'مهتم بالتجربة المجانية لمدة شهرين',
    lastContactedAt: new Date(Date.now() - 1000 * 60 * 90).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
  },
  {
    id: 'prosp_4',
    name: 'أمين الجلاصي',
    shopName: 'دار الغيار الشمالي',
    phone: '+216 50 618 442',
    governorate: 'أريانة',
    specialtyBrands: 'BMW, Mercedes, Fiat',
    status: 'new',
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 12).toISOString(),
  },
];

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function getDefaultSnapshot(): OutreachSnapshot {
  return {
    prospects: INITIAL_DEMO_PROSPECTS,
    logs: [],
    inviteTemplate: DEFAULT_INVITE_TEMPLATE,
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
      prospects: Array.isArray(parsed.prospects) ? parsed.prospects : INITIAL_DEMO_PROSPECTS,
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      inviteTemplate:
        typeof parsed.inviteTemplate === 'string' && parsed.inviteTemplate.trim()
          ? parsed.inviteTemplate
          : DEFAULT_INVITE_TEMPLATE,
      webhookUrl: typeof parsed.webhookUrl === 'string' ? parsed.webhookUrl : OUTREACH_WEBHOOK_URL,
      systemPrompt:
        typeof parsed.systemPrompt === 'string' && parsed.systemPrompt.trim()
          ? parsed.systemPrompt
          : OUTREACH_AI_SYSTEM_PROMPT,
      faqRules:
        Array.isArray(parsed.faqRules) && parsed.faqRules.length > 0
          ? parsed.faqRules
          : DEFAULT_FAQ_RULES,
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

export function addProspect(input: {
  name: string;
  shopName: string;
  phone: string;
  governorate: string;
  specialtyBrands: string;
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
    status: 'new',
    notes: input.notes?.trim() || undefined,
    createdAt: new Date().toISOString(),
  };

  const next: OutreachSnapshot = {
    ...snap,
    prospects: [record, ...snap.prospects],
  };
  saveOutreachSnapshot(next);

  // Best-effort Supabase sync if configured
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
 * Format per line: Name, Shop, Phone, Governorate, Specialty
 */
export function bulkImportProspects(rawText: string): { added: number; skipped: number } {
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
    // Skip obvious CSV header rows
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

    const digits = phone.replace(/\D/g, '');
    if (name.length < 2 || digits.length < 8 || existingPhones.has(digits)) {
      skipped += 1;
      continue;
    }

    existingPhones.add(digits);
    newRecords.push({
      id: makeId('prosp'),
      name,
      shopName: shopName === phone ? name : shopName,
      phone,
      governorate,
      specialtyBrands,
      status: 'new',
      createdAt: new Date().toISOString(),
    });
  }

  if (newRecords.length > 0) {
    saveOutreachSnapshot({
      ...snap,
      prospects: [...newRecords, ...snap.prospects],
    });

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

export function updateProspectStatus(id: string, status: ProspectStatus): void {
  const snap = getOutreachSnapshot();
  const nextProspects = snap.prospects.map((p) =>
    p.id === id
      ? {
          ...p,
          status,
          lastContactedAt: status === 'invited' || status === 'replied' ? new Date().toISOString() : p.lastContactedAt,
        }
      : p
  );
  saveOutreachSnapshot({ ...snap, prospects: nextProspects });
}

export function deleteProspect(id: string): void {
  const snap = getOutreachSnapshot();
  saveOutreachSnapshot({
    ...snap,
    prospects: snap.prospects.filter((p) => p.id !== id),
  });
}

export function updateOutreachConfig(patch: {
  inviteTemplate?: string;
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

export function renderInviteTemplate(
  template: string,
  prospect: Pick<ProspectRecord, 'name' | 'shopName' | 'governorate' | 'specialtyBrands'>
): string {
  const liveTg = getTelegramUrl(getStoredSettings().telegram_handle);
  return template
    .replace(/\{\{\s*name\s*\}\}/gi, prospect.name || prospect.shopName)
    .replace(/\{\{\s*shop\s*\}\}/gi, prospect.shopName || prospect.name)
    .replace(/\{\{\s*governorate\s*\}\}/gi, prospect.governorate)
    .replace(/\{\{\s*specialty\s*\}\}/gi, prospect.specialtyBrands)
    .replace(/\{\{\s*telegram\s*\}\}/gi, liveTg);
}

export function buildProspectWhatsAppUrl(prospect: ProspectRecord, template: string): string {
  const cleanDigits = prospect.phone.replace(/\D/g, '');
  const intlPhone = cleanDigits.startsWith('216') ? cleanDigits : `216${cleanDigits}`;
  const msg = renderInviteTemplate(template, prospect);
  return `https://wa.me/${intlPhone}?text=${encodeURIComponent(msg)}`;
}

export async function getWhatsAppApiStatus(): Promise<{
  configured: boolean;
  templateName: string;
  templateLang: string;
}> {
  try {
    const res = await fetch('/api/whatsapp/status');
    if (res.ok) {
      const data = (await res.json()) as {
        configured?: boolean;
        templateName?: string;
        templateLang?: string;
      };
      return {
        configured: Boolean(data.configured),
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

  const targets = params.prospectIds?.length
    ? snap.prospects.filter((p) => params.prospectIds!.includes(p.id))
    : snap.prospects.filter((p) => p.status === 'new');

  if (targets.length === 0) {
    return { ok: false, sentCount: 0, mode: 'queued', error: 'NO_TARGETS' };
  }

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

  // Prefer built-in Meta WhatsApp Cloud API when explicitly requested or configured without webhook
  if (params.preferBuiltinWhatsApp) {
    mode = 'whatsapp_api';
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhookUrl: activeWebhook,
          platform: "Qit'a TN",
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
      ? { ...p, status: 'invited' as ProspectStatus, lastContactedAt: nowIso }
      : p
  );

  saveOutreachSnapshot({
    ...snap,
    inviteTemplate: activeTemplate,
    webhookUrl: activeWebhook,
    prospects: nextProspects,
    logs: [logEntry, ...snap.logs].slice(0, 50),
  });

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
  const isFreeLaunch = live.free_launch_mode !== false;

  if (bestRule) {
    if (isFreeLaunch && (bestRule.id === 'faq_d17' || bestRule.id === 'faq_escrow')) {
      return isFrench
        ? `Excellente nouvelle : Qit'a TN est actuellement 100% gratuit pendant toute la phase de lancement (2 mois) — aucuns frais de service, aucun abonnement ni commission ! Inscrivez-vous ou contactez-nous directement sur Telegram : ${liveTgUrl} (${liveHandle}).`
        : `خبر ممتاز: منصة قطعة تونس (Qit'a TN) مجانية بالكامل 100% خلال فترة الإطلاق (شهرين كاملين) — لا توجد أي معاليم خدمة أو اشتراكات أو عمولات حالياً! تواصل معنا مباشرة عبر تليغرام: ${liveTgUrl} (${liveHandle}).`;
    }
    if (isFreeLaunch && bestRule.id === 'faq_verified') {
      return isFrench
        ? `La vérification de votre compte vendeur est 100% gratuite pendant la phase de lancement ! Il suffit de nous envoyer le nom de votre boutique et votre gouvernorat sur Telegram : ${liveTgUrl} (${liveHandle}).`
        : `توثيق محلك مجاني بالكامل خلال فترة الإطلاق دون أي معاليم! يكفي إرسال اسم المحل والولاية عبر تليغرام: ${liveTgUrl} (${liveHandle}).`;
    }
    return isFrench ? bestRule.answerFr : bestRule.answerAr;
  }

  return isFrench
    ? isFreeLaunch
      ? `Merci pour votre message ! Qit'a TN est 100% gratuit pendant la phase de lancement (2 mois) sans aucuns frais de service. Contact direct Telegram : ${liveTgUrl} (${liveHandle}).`
      : `Merci pour votre message ! Qit'a TN vous offre 2 mois d'essai gratuit pour recevoir des demandes de pièces partout en Tunisie, avec paiement D17 et service Escrow sécurisé (${live.escrow_fee_percent}%). Pour vous inscrire ou poser une question précise, contactez-nous directement sur Telegram : ${liveTgUrl} (${liveHandle}).`
    : isFreeLaunch
      ? `أهلاً بيك في منصة قطعة تونس (Qit'a TN)! المنصة مجانية بالكامل حالياً خلال فترة الإطلاق (شهرين) بدون أي معاليم أو اشتراكات. سجّل الآن أو تواصل معنا مباشرة على تليغرام: ${liveTgUrl} (${liveHandle}).`
      : `أهلاً بيك في منصة قطعة تونس (Qit'a TN)! عندك حالياً تجربة مجانية لمدة شهرين باش توصلك طلبات قطع الغيار من 24 ولاية، مع دفع حصري عبر D17 وخدمة شراء مضمون (Escrow ${live.escrow_fee_percent}%). سجّل الآن أو تواصل معنا مباشرة على تليغرام: ${liveTgUrl} (${liveHandle}).`;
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
  const isFreeLaunch = live.free_launch_mode !== false;
  const liveContext = [
    isFreeLaunch
      ? 'IMPORTANT POLICY: The platform is currently in a 2-month 100% FREE launch phase. Do NOT ask users for money, do NOT mention subscriptions, D17 fees, or Escrow commissions right now. Focus only on free registration, real spare-part requests, and direct WhatsApp/phone contact.'
      : `Escrow safe fee percent: ${live.escrow_fee_percent}%`,
    `Official Telegram: ${liveHandle} (${liveTgUrl})`,
    live.whatsapp_number ? `Official WhatsApp: +${live.whatsapp_number.replace(/\D/g, '')}` : '',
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
        return { reply: data.reply.trim(), source: 'gemini' };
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
