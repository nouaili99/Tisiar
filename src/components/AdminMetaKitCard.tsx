import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Inbox,
  KeyRound,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { getWhatsAppUrl, useAppSettings } from '../context/SettingsContext';
import { getPlatformShortUrl, getPromoBaseOrigin } from '../services/shortLinkService';
import { Language } from '../types/marketplace';

interface AdminMetaKitCardProps {
  lang: Language;
  adminToken?: string | null;
}

interface WaStatusInfo {
  configured: boolean;
  tokenConfigured?: boolean;
  tokenFormatValid?: boolean;
  tokenLiveValid?: boolean;
  tokenLiveError?: string;
  businessPhoneDisplay?: string;
  phoneIdConfigured?: boolean;
  phoneIdFormatValid?: boolean;
  verifyTokenConfigured?: boolean;
  appSecretConfigured?: boolean;
  templateConfigured?: boolean;
  templateMisconfigured?: boolean;
  domainVerificationConfigured?: boolean;
  autoReplyReady?: boolean;
  optOutCount?: number;
  inboxCount?: number;
  templateName?: string;
  templateLang?: string;
}

interface WaInboxMessage {
  id: string;
  from: string;
  text: string;
  repliedText?: string;
  optedOut?: boolean;
  receivedAt: string;
}

interface UrlCheckResult {
  key: string;
  ok: boolean;
  status: number;
}

export const AdminMetaKitCard: React.FC<AdminMetaKitCardProps> = ({
  lang,
  adminToken = null,
}) => {
  const { settings } = useAppSettings();
  const origin = getPromoBaseOrigin(settings.custom_promo_url);

  const metaUrls = [
    {
      key: 'website',
      labelAr: 'رابط المنصة (Website / App Domain)',
      labelFr: 'URL du site (Website / App Domain)',
      url: origin,
      testPath: '/',
    },
    {
      key: 'privacy',
      labelAr: 'سياسة الخصوصية (Privacy Policy URL)',
      labelFr: 'Politique de confidentialité',
      url: `${origin}/privacy`,
      testPath: '/privacy',
    },
    {
      key: 'terms',
      labelAr: 'شروط الاستخدام (Terms of Service URL)',
      labelFr: 'Conditions d’utilisation',
      url: `${origin}/terms`,
      testPath: '/terms',
    },
    {
      key: 'deletion',
      labelAr: 'حذف البيانات (Data Deletion URL)',
      labelFr: 'Suppression des données',
      url: `${origin}/data-deletion`,
      testPath: '/data-deletion',
    },
    {
      key: 'webhook',
      labelAr: 'رابط Webhook لواتساب (Callback URL)',
      labelFr: 'Callback URL WhatsApp Webhook',
      url: `${origin}/api/whatsapp/webhook`,
      testPath: '/api/whatsapp/status',
    },
    {
      key: 'wa_entry_link',
      labelAr: 'رابط الدخول الآمن لواتساب (يفتح نافذة الرد الآلي 24س في منشورات فيسبوك)',
      labelFr: 'Lien d’entrée WhatsApp IA (ouvre la fenêtre 24h)',
      url: getWhatsAppUrl(
        settings.whatsapp_number,
        'عسلامة Texiar! أريد تشخيص عطل سيارتي بالصورة أو الصوت أو طلب قطعة غيار.'
      ),
      testPath: '/api/whatsapp/status',
    },
  ];

  const shortPlatformUrl = getPlatformShortUrl(settings.custom_promo_url);

  const metaTemplateBodyAr = `عسلامة {{1}} 👋
معاك فريق منصة Texiar — التطبيق اللي يعطي للهاتف قيمة أخرى لتشخيص أعطال السيارات بالصورة والصوت وتحديد القطع.
نحبّوا ندعيوك تسجّل محلك في {{2}} المختص في {{3}} مجاناً لمدة شهرين (60 يوم) لاستقبال طلبات حقيقية ومشخّصة مباشرة على هاتفك.

🔗 رابط المنصة: ${shortPlatformUrl}
للإلغاء أرسل STOP.`;

  const metaTemplateBodyFr = `Bonjour {{1}},
L'équipe Texiar vous invite à inscrire votre boutique à {{2}} (spécialité : {{3}}) gratuitement pendant 2 mois (60 jours) pour recevoir des demandes qualifiées par diagnostic photo/audio et N° VIN.

🔗 Lien : ${shortPlatformUrl}
Répondez STOP pour vous désinscrire.`;

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [waStatus, setWaStatus] = useState<WaStatusInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkResults, setCheckResults] = useState<Record<string, UrlCheckResult>>({});
  const [generatedToken, setGeneratedToken] = useState('');
  const [downloadingIcon, setDownloadingIcon] = useState(false);

  // Live Test Send state (leave blank so owner enters personal test number, not the business line itself)
  const [testPhone, setTestPhone] = useState('');
  const [sendingTest, setSendingTest] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Live Inbox state
  const [inboxMessages, setInboxMessages] = useState<WaInboxMessage[]>([]);
  const [loadingInbox, setLoadingInbox] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);

  const loadStatus = async (verifyLive = false) => {
    try {
      const res = await fetch(
        verifyLive ? '/api/whatsapp/status?verify=1' : '/api/whatsapp/status',
        { cache: 'no-store' }
      );
      if (res.ok) {
        setWaStatus((await res.json()) as WaStatusInfo);
      }
    } catch {
      // Ignore network errors
    }
  };

  useEffect(() => {
    void loadStatus(true);
  }, []);

  const handleCopy = (key: string, text: string) => {
    try {
      void navigator.clipboard?.writeText(text);
    } catch {
      // Ignore clipboard failures
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const handleRunLiveChecks = async () => {
    setChecking(true);
    const next: Record<string, UrlCheckResult> = {};
    await Promise.all(
      metaUrls.map(async (item) => {
        try {
          const res = await fetch(item.testPath, { cache: 'no-store' });
          next[item.key] = { key: item.key, ok: res.ok, status: res.status };
        } catch {
          next[item.key] = { key: item.key, ok: false, status: 0 };
        }
      })
    );
    setCheckResults(next);
    await loadStatus(true);
    setChecking(false);
  };

  const handleGenerateVerifyToken = () => {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    const token =
      'qitatn_' +
      Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 32);
    setGeneratedToken(token);
  };

  const handleSendTestMessage = async () => {
    if (!adminToken) {
      setTestFeedback({
        ok: false,
        text:
          lang === 'ar'
            ? 'يرجى تسجيل الدخول للإدارة أولاً.'
            : 'Connexion admin requise.',
      });
      return;
    }
    setSendingTest(true);
    setTestFeedback(null);
    try {
      const res = await fetch('/api/whatsapp/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          phone: testPhone,
          templateName: waStatus?.templateName || undefined,
          templateLang: waStatus?.templateLang || 'ar',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        to?: string;
      };
      if (res.ok && data.ok) {
        setTestFeedback({
          ok: true,
          text:
            lang === 'ar'
              ? `تم إرسال رسالة الاختبار بنجاح إلى +${data.to || testPhone.replace(/\D/g, '')}`
              : `Message test envoyé vers +${data.to || testPhone.replace(/\D/g, '')}`,
        });
      } else if (data.error === 'WHATSAPP_ENV_MISSING') {
        setTestFeedback({
          ok: false,
          text:
            lang === 'ar'
              ? 'أضف WHATSAPP_TOKEN و WHATSAPP_PHONE_NUMBER_ID في Settings → Secrets أولاً ثم أعد المحاولة.'
              : 'Ajoutez WHATSAPP_TOKEN et WHATSAPP_PHONE_NUMBER_ID dans Settings → Secrets.',
        });
      } else if (data.error === 'INVALID_PHONE') {
        setTestFeedback({
          ok: false,
          text:
            lang === 'ar'
              ? 'أدخل رقم هاتف تونسي صحيح (8 أرقام أو بصيغة 216XXXXXXXX).'
              : 'Saisissez un numéro tunisien valide.',
        });
      } else if (
        typeof data.error === 'string' &&
        /cannot parse access token|invalid oauth access token|error validating access token|session has expired/i.test(
          data.error
        )
      ) {
        setTestFeedback({
          ok: false,
          text:
            lang === 'ar'
              ? 'رمز WHATSAPP_TOKEN في الأسرار غير صالح أو منتهي الصلاحية. انسخ رمز وصول System User يبدأ بـ (EAA...) من Meta بدون كلمة Bearer أو فراغات، حدّثه في Settings → Secrets ثم أعد النشر (Publish)، وجرّب الإرسال لرقمك الشخصي.'
              : 'Le jeton WHATSAPP_TOKEN est invalide ou expiré. Copiez un System User Token (commençant par EAA...) dans Settings → Secrets puis republiez.',
        });
      } else if (
        typeof data.error === 'string' &&
        /131030|not in allowed list|131047|re-engagement|24 hours/i.test(data.error)
      ) {
        setTestFeedback({
          ok: false,
          text:
            lang === 'ar'
              ? 'مفتاح Meta يعمل! لكن قبل موافقة Meta على القالب: أضف الرقم في قائمة أرقام الاختبار داخل Meta أو أرسل منه رسالة «السلام عليكم» لرقم العمل أولاً ثم أعد المحاولة.'
              : 'Votre clé Meta fonctionne ! Ajoutez ce numéro en testeur Meta ou envoyez d’abord un message vers le numéro WhatsApp Business.',
        });
      } else if (
        typeof data.error === 'string' &&
        /does not exist|unsupported post request/i.test(data.error)
      ) {
        setTestFeedback({
          ok: false,
          text:
            lang === 'ar'
              ? 'القيمة الموضوعة في WHATSAPP_PHONE_NUMBER_ID هي رقم هاتف وليست معرّف Meta! انسخ الرقم الطويل (حوالي 15 رقماً) تحت «Identifiant du numéro de téléphone / Phone number ID» في صفحة WhatsApp ← API Setup وضعه في Settings → Secrets ثم اضغط Publish.'
              : 'WHATSAPP_PHONE_NUMBER_ID contient un numéro de téléphone au lieu du Phone Number ID Meta (~15 chiffres dans API Setup). Corrigez-le dans Settings → Secrets puis republiez.',
        });
      } else {
        setTestFeedback({
          ok: false,
          text:
            lang === 'ar'
              ? `تعذّر الإرسال (${data.error || `HTTP ${res.status}`}).`
              : `Échec (${data.error || `HTTP ${res.status}`}).`,
        });
      }
    } catch {
      setTestFeedback({
        ok: false,
        text: lang === 'ar' ? 'خطأ في الاتصال بالخادم.' : 'Erreur réseau.',
      });
    } finally {
      setSendingTest(false);
    }
  };

  const handleLoadInbox = async () => {
    if (!adminToken) {
      setInboxError(lang === 'ar' ? 'سجّل دخول الإدارة لعرض الرسائل.' : 'Connexion admin requise.');
      return;
    }
    setLoadingInbox(true);
    setInboxError(null);
    try {
      const res = await fetch('/api/whatsapp/inbox', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        messages?: WaInboxMessage[];
        error?: string;
      };
      if (res.ok && data.ok) {
        setInboxMessages(Array.isArray(data.messages) ? data.messages : []);
        await loadStatus();
      } else {
        setInboxError(data.error || `HTTP ${res.status}`);
      }
    } catch {
      setInboxError(lang === 'ar' ? 'تعذّر جلب صندوق الوارد.' : 'Erreur réseau.');
    } finally {
      setLoadingInbox(false);
    }
  };

  const handleDownloadMetaIcon = async () => {
    setDownloadingIcon(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 1024;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Opaque Fluent blue gradient background (Meta requires no transparency)
      const grad = ctx.createLinearGradient(0, 0, 1024, 1024);
      grad.addColorStop(0, '#0078D4');
      grad.addColorStop(1, '#003E7E');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 1024);

      const loadImg = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });

      try {
        const iconImg = await loadImg('/texiar-icon.png');
        const pad = 128;
        ctx.drawImage(iconImg, pad, pad, 1024 - pad * 2, 1024 - pad * 2);
      } catch {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 260px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('TX', 512, 512);
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png', 1)
      );
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'texiar-meta-icon-1024.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setDownloadingIcon(false);
    }
  };

  const tokenIsActuallyValid = Boolean(
    waStatus?.tokenConfigured &&
      waStatus?.tokenFormatValid !== false &&
      waStatus?.tokenLiveValid !== false
  );

  const phoneIdIsActuallyValid = Boolean(
    waStatus?.phoneIdConfigured && waStatus?.phoneIdFormatValid !== false
  );

  const secretChecklist = [
    {
      name: 'WHATSAPP_TOKEN',
      required: true,
      ready: tokenIsActuallyValid,
      descAr:
        waStatus?.tokenLiveValid === true && waStatus.businessPhoneDisplay
          ? `متصل فعلياً برقم ${waStatus.businessPhoneDisplay}`
          : waStatus?.tokenConfigured && !tokenIsActuallyValid
            ? 'مضاف لكن غير صالح أو منتهٍ — استبدله برمز EAA... كامل من Meta'
            : 'رمز الوصول الدائم من Meta (System User Token يبدأ بـ EAA...)',
      descFr:
        waStatus?.tokenLiveValid === true && waStatus.businessPhoneDisplay
          ? `Connecté (${waStatus.businessPhoneDisplay})`
          : waStatus?.tokenConfigured && !tokenIsActuallyValid
            ? 'Configuré mais invalide/expiré — remplacez par un jeton EAA...'
            : 'Jeton d’accès permanent Meta (EAA...)',
    },
    {
      name: 'WHATSAPP_PHONE_NUMBER_ID',
      required: true,
      ready: phoneIdIsActuallyValid,
      descAr:
        waStatus?.phoneIdConfigured && !phoneIdIsActuallyValid
          ? 'خطأ: أُلصق رقم هاتف (+216) بدل Phone Number ID الطويل (15 رقماً من Meta API Setup)'
          : 'معرّف رقم واتساب للأعمال داخل لوحة Meta (15 رقماً تحت API Setup)',
      descFr:
        waStatus?.phoneIdConfigured && !phoneIdIsActuallyValid
          ? 'Erreur : numéro saisi au lieu du Phone Number ID Meta (~15 chiffres)'
          : 'ID du numéro WhatsApp Business (~15 chiffres)',
    },
    {
      name: 'WHATSAPP_VERIFY_TOKEN',
      required: true,
      ready: Boolean(waStatus?.verifyTokenConfigured),
      descAr: 'رمز التحقق للـ Webhook (يمكن توليده أدناه)',
      descFr: 'Jeton de vérification du Webhook',
    },
    {
      name: 'WHATSAPP_APP_SECRET',
      required: true,
      ready: Boolean(waStatus?.appSecretConfigured),
      descAr: 'مفتاح توقيع الأمان لحماية Webhook من الطلبات المزوّرة',
      descFr: 'Clé secrète de signature HMAC du Webhook',
    },
    {
      name: 'WHATSAPP_TEMPLATE_NAME',
      required: false,
      ready: Boolean(waStatus?.templateConfigured),
      descAr: waStatus?.templateMisconfigured
        ? 'تنبيه: وُضعت قيمة غير صالحة في خانات القالب (معرّف أو رمز) — امسح WHATSAPP_TEMPLATE_NAME و WHATSAPP_TEMPLATE_LANG حالياً'
        : 'اسم قالب الرسالة بعد موافقة Meta (للمراسلة الأولى)',
      descFr: waStatus?.templateMisconfigured
        ? 'Alerte : valeur invalide détectée — videz WHATSAPP_TEMPLATE_NAME et WHATSAPP_TEMPLATE_LANG'
        : 'Nom du modèle Meta approuvé (optionnel)',
    },
    {
      name: 'META_DOMAIN_VERIFICATION',
      required: false,
      ready: Boolean(waStatus?.domainVerificationConfigured),
      descAr: 'رمز توثيق النطاق من Meta (يُضاف تلقائياً للصفحة الرئيسية)',
      descFr: 'Code de vérification de domaine Meta (optionnel)',
    },
  ];

  const waBusinessGreetingAr = `مرحباً بك في Texiar 🚗
تشخيص عطل سيارتك بالصورة أو الصوت وطلب قطع الغيار متاح الآن فوراً عبر:
🔧 بوت التشخيص الذكي (تليغرام): https://t.me/Diagnostictexiar_bot
🌐 المنصة مباشرة: ${origin}
للتواصل مع الإدارة: @Katounsi`;

  const waBusinessGreetingFr = `Bienvenue chez Texiar 🚗
Diagnostiquez votre panne par photo ou audio et demandez vos pièces auto immédiatement :
🔧 Bot Diagnostic IA (Telegram) : https://t.me/Diagnostictexiar_bot
🌐 Plateforme : ${origin}
Contact admin : @Katounsi`;

  return (
    <section className="fluent-card rounded-2xl p-5 sm:p-6 space-y-6">
      {/* Recommended Zero-Meta Solution: Normal WhatsApp Business Greeting + Telegram AI Bot */}
      <div className="p-4 sm:p-5 rounded-xl border border-[#0284C7]/30 bg-[#0284C7]/[0.06] dark:bg-[#38BDF8]/[0.08] space-y-3.5">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-[#0284C7] dark:text-[#7DD3FC]">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>
              {lang === 'ar'
                ? 'الحل الجاهز الآن (بلا حساب Meta وبلا Webhook)'
                : 'Solution active dès maintenant (sans Meta API)'}
            </span>
          </div>
          <h3 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
            {lang === 'ar'
              ? 'رد تلقائي على WhatsApp Business العادي + بوت التشخيص @Diagnostictexiar_bot'
              : 'Message d’accueil WhatsApp Business + Bot @Diagnostictexiar_bot'}
          </h3>
          <p className="text-xs text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
            {lang === 'ar'
              ? 'في تطبيق WhatsApp Business على هاتفك: افتح Business tools ← Greeting message، وفعّل الرسالة التالية لتحويل كل زبون مباشرةً لبوت التشخيص الذكي والمنصة مجاناً.'
              : 'Dans l’application WhatsApp Business : Business tools → Greeting message, puis collez ce message.'}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {[
            {
              key: 'wa_biz_ar',
              title: lang === 'ar' ? 'رسالة الترحيب (عربي)' : 'Message d’accueil (AR)',
              body: waBusinessGreetingAr,
              dir: 'rtl' as const,
            },
            {
              key: 'wa_biz_fr',
              title: lang === 'ar' ? 'رسالة الترحيب (فرنسي)' : 'Message d’accueil (FR)',
              body: waBusinessGreetingFr,
              dir: 'ltr' as const,
            },
          ].map((msg) => (
            <div
              key={msg.key}
              className="p-3.5 rounded-xl border border-[#CBD5E1] dark:border-white/[0.12] bg-white/90 dark:bg-[#18181B] space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  {msg.title}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(msg.key, msg.body)}
                  className="btn-secondary !min-h-[28px] h-7 !px-2.5 text-[11px] shrink-0"
                >
                  {copiedKey === msg.key ? (
                    <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedKey === msg.key
                      ? lang === 'ar'
                        ? 'تم النسخ'
                        : 'Copié'
                      : lang === 'ar'
                        ? 'نسخ'
                        : 'Copier'}
                  </span>
                </button>
              </div>
              <pre
                dir={msg.dir}
                className="whitespace-pre-wrap font-sans text-xs text-[#1E293B] dark:text-[#E2E8F0] leading-relaxed"
              >
                {msg.body}
              </pre>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-[#475569] dark:text-[#CBD5E1]">
            <ShieldCheck className="w-4 h-4" />
            <span>
              {lang === 'ar'
                ? 'ربط Meta Cloud API (مؤجّل مؤقتاً / اختياري)'
                : 'Meta Cloud API (en pause / optionnel)'}
            </span>
          </div>
          <h3 className="text-base sm:text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {lang === 'ar'
              ? 'إعدادات Meta محفوظة وجاهزة وقت تسترجع حسابك'
              : 'Configuration Meta conservée pour plus tard'}
          </h3>
          <p className="text-xs text-[#475569] dark:text-[#CBD5E1]">
            {lang === 'ar'
              ? 'لا توقف المنصة على ميتا: كل الروابط والـ Webhook مهيّأة هنا، ويمكنك إضافة الرمز الدائم لاحقاً في Settings → Secrets متى عاد حسابك.'
              : 'La plateforme fonctionne sans Meta. Vous pourrez ajouter le jeton permanent plus tard dans Settings → Secrets.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleRunLiveChecks()}
            className="btn-secondary h-9 px-3.5 text-xs disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>{lang === 'ar' ? 'فحص الروابط والحالة' : 'Tester les URLs'}</span>
          </button>

          <button
            type="button"
            disabled={downloadingIcon}
            onClick={() => void handleDownloadMetaIcon()}
            className="btn-primary h-9 px-3.5 text-xs disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {downloadingIcon
                ? '...'
                : lang === 'ar'
                  ? 'تحميل أيقونة Meta (1024×1024)'
                  : 'Icône Meta 1024×1024 PNG'}
            </span>
          </button>
        </div>
      </div>

      {/* Live Readiness Indicators */}
      {waStatus && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {[
            {
              ok: Boolean(
                waStatus.configured && tokenIsActuallyValid && phoneIdIsActuallyValid
              ),
              labelAr: 'إرسال Meta WhatsApp',
              labelFr: 'Envoi Meta WhatsApp',
              subAr:
                waStatus.configured && tokenIsActuallyValid && phoneIdIsActuallyValid
                  ? 'متصل وجاهز'
                  : waStatus.phoneIdConfigured && !phoneIdIsActuallyValid
                    ? 'صحّح WHATSAPP_PHONE_NUMBER_ID'
                    : /logged out|expired|invalidating|session/i.test(waStatus.tokenLiveError || '')
                      ? 'الجلسة انتهت — ولّد Permanent Token من System Users'
                      : waStatus.tokenConfigured && !tokenIsActuallyValid
                        ? 'استبدل WHATSAPP_TOKEN برمز EAA دائم'
                        : 'ينتظر المفاتيح',
              subFr:
                waStatus.configured && tokenIsActuallyValid && phoneIdIsActuallyValid
                  ? 'Prêt'
                  : waStatus.phoneIdConfigured && !phoneIdIsActuallyValid
                    ? 'Phone Number ID invalide'
                    : /logged out|expired|invalidating|session/i.test(waStatus.tokenLiveError || '')
                      ? 'Session expirée — créez un jeton permanent'
                      : waStatus.tokenConfigured && !tokenIsActuallyValid
                        ? 'Jeton EAA invalide'
                        : 'En attente',
            },
            {
              ok: Boolean(waStatus.verifyTokenConfigured && waStatus.appSecretConfigured),
              labelAr: 'أمان الـ Webhook',
              labelFr: 'Sécurité Webhook',
              subAr:
                waStatus.verifyTokenConfigured && waStatus.appSecretConfigured
                  ? 'توقيع وتحقق مفعّلان'
                  : 'أضف Verify و App Secret',
              subFr:
                waStatus.verifyTokenConfigured && waStatus.appSecretConfigured
                  ? 'Signature active'
                  : 'À compléter',
            },
            {
              ok: Boolean(waStatus.autoReplyReady),
              labelAr: 'الرد التلقائي الذكي',
              labelFr: 'Réponse auto IA',
              subAr: waStatus.autoReplyReady ? 'نشط على واتساب' : 'يتفعّل بعد الربط',
              subFr: waStatus.autoReplyReady ? 'Actif' : 'En attente',
            },
            {
              ok: true,
              labelAr: 'حماية إلغاء الاشتراك (STOP)',
              labelFr: 'Protection Opt-out (STOP)',
              subAr: `${waStatus.optOutCount ?? 0} مستبعد · ${waStatus.inboxCount ?? 0} وارد`,
              subFr: `${waStatus.optOutCount ?? 0} STOP · ${waStatus.inboxCount ?? 0} reçu(s)`,
            },
          ].map((stat) => (
            <div
              key={stat.labelAr}
              className="p-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.03] space-y-1 min-w-0"
            >
              <div className="flex items-center gap-1.5 font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {stat.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FBBF24] shrink-0" />
                )}
                <span className="truncate">{lang === 'ar' ? stat.labelAr : stat.labelFr}</span>
              </div>
              <div className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar' ? stat.subAr : stat.subFr}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Server Secrets Checklist (Names only — zero secret inputs in UI!) */}
      <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-black/[0.015] dark:bg-white/[0.025] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            <KeyRound className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <span>
              {lang === 'ar'
                ? 'قائمة المتغيرات الأمنية المطلوبة في Settings → Secrets'
                : 'Checklist Settings → Secrets (Serveur)'}
            </span>
          </div>
          <span className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
            {secretChecklist.filter((s) => s.ready).length} / {secretChecklist.length}{' '}
            {lang === 'ar' ? 'مضاف' : 'configurés'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {secretChecklist.map((item) => (
            <div
              key={item.name}
              className="p-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white dark:bg-[#1E1E20] flex items-center justify-between gap-2 min-w-0"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  {item.ready ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0" />
                  ) : (
                    <XCircle
                      className={`w-3.5 h-3.5 shrink-0 ${
                        item.required
                          ? 'text-[#B45309] dark:text-[#FBBF24]'
                          : 'text-[#64748B] dark:text-[#94A3B8]'
                      }`}
                    />
                  )}
                  <code dir="ltr" className="text-[11px] font-mono font-bold truncate">
                    {item.name}
                  </code>
                </div>
                <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? item.descAr : item.descFr}{' '}
                  {!item.required && (
                    <span className="opacity-75">
                      ({lang === 'ar' ? 'اختياري' : 'optionnel'})
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(item.name, item.name)}
                className="btn-secondary !min-h-[28px] h-7 !px-2 text-[10px] shrink-0"
                title={lang === 'ar' ? 'نسخ اسم المتغير' : 'Copier le nom'}
              >
                {copiedKey === item.name ? (
                  <Check className="w-3 h-3 text-[#0F7B0F]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Live Test Message & Incoming Inbox */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Test Send */}
        <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/75 dark:bg-white/[0.03] space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>
              {lang === 'ar'
                ? 'اختبار إرسال رسالة واتساب مباشرة'
                : 'Envoyer un message WhatsApp test'}
            </span>
          </div>
          <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
            {lang === 'ar'
              ? 'أدخل رقم هاتف آخر للتجربة (وليس رقم العمل نفسه) واضغط إرسال للتأكد أن الربط يعمل فعلياً.'
              : 'Saisissez un autre numéro personnel (pas le numéro Business) pour tester l’envoi.'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="tel"
              dir="ltr"
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              placeholder="216XXXXXXXX"
              className="flex-1 min-w-[150px] h-9 px-3 rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] text-xs font-mono"
            />
            <button
              type="button"
              disabled={sendingTest || !testPhone.trim()}
              onClick={() => void handleSendTestMessage()}
              className="btn-primary !min-h-[36px] h-9 !px-3.5 text-xs shrink-0 disabled:opacity-60"
            >
              {sendingTest ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{lang === 'ar' ? 'إرسال اختبار' : 'Tester'}</span>
            </button>
          </div>
          {testFeedback && (
            <p
              className={`text-xs font-semibold ${
                testFeedback.ok
                  ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                  : 'text-[#B45309] dark:text-[#FBBF24]'
              }`}
            >
              {testFeedback.text}
            </p>
          )}
        </div>

        {/* Incoming Replies & STOP Log */}
        <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/75 dark:bg-white/[0.03] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
              <Inbox className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'ar'
                  ? `صندوق الوارد وردود البوت (${inboxMessages.length})`
                  : `Boîte de réception Webhook (${inboxMessages.length})`}
              </span>
            </div>
            <button
              type="button"
              disabled={loadingInbox}
              onClick={() => void handleLoadInbox()}
              className="btn-crystal-soft !min-h-[30px] h-7 !px-2.5 text-[11px] disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 ${loadingInbox ? 'animate-spin' : ''}`} />
              <span>{lang === 'ar' ? 'تحديث' : 'Actualiser'}</span>
            </button>
          </div>
          {inboxError && (
            <p className="text-[11px] font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
              {inboxError}
            </p>
          )}
          {inboxMessages.length === 0 ? (
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              {lang === 'ar'
                ? 'لا توجد رسائل واردة بعد. بعد ربط الـ Webhook ستظهر هنا ردود التجار وطلبات STOP والردود الآلية.'
                : 'Aucun message reçu pour le moment.'}
            </p>
          ) : (
            <div className="max-h-48 overflow-y-auto space-y-2 pe-1">
              {inboxMessages.map((msg) => (
                <div
                  key={msg.id}
                  className="p-2.5 rounded-lg border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.025] text-[11px] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span dir="ltr" className="font-mono font-bold text-[#1B1B1B] dark:text-white">
                      +{msg.from}
                    </span>
                    <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                      {msg.optedOut
                        ? lang === 'ar'
                          ? 'STOP · تم الاستبعاد'
                          : 'STOP'
                        : new Date(msg.receivedAt).toLocaleTimeString(
                            lang === 'ar' ? 'ar-TN' : 'fr-FR',
                            { hour: '2-digit', minute: '2-digit' }
                          )}
                    </span>
                  </div>
                  <p className="text-[#334155] dark:text-[#E2E8F0]">{msg.text}</p>
                  {msg.repliedText && (
                    <p className="text-[#0F7B0F] dark:text-[#6CCB5F] text-[10px]">
                      ↳ {msg.repliedText}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Copy-Paste URLs for Meta App Dashboard */}
      <div className="space-y-2.5">
        {metaUrls.map((item) => {
          const check = checkResults[item.key];
          return (
            <div
              key={item.key}
              className="p-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-black/[0.015] dark:bg-white/[0.025] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  <span>{lang === 'ar' ? item.labelAr : item.labelFr}</span>
                  {check && (
                    <span
                      className={`text-[10px] font-bold ${
                        check.ok
                          ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                          : 'text-[#B91C1C] dark:text-[#FCA5A5]'
                      }`}
                    >
                      {check.ok ? `✓ HTTP ${check.status}` : `✗ ${check.status || 'ERR'}`}
                    </span>
                  )}
                </div>
                <p
                  dir="ltr"
                  className="text-xs font-mono text-[#0369A1] dark:text-[#7DD3FC] truncate"
                >
                  {item.url}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {item.key !== 'webhook' && (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-8 px-2.5 inline-flex items-center justify-center rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] text-[#525252] dark:text-[#CCCCCC] hover:text-[#0067C0]"
                    aria-label={lang === 'ar' ? 'فتح الرابط' : 'Ouvrir'}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleCopy(item.key, item.url)}
                  className="btn-secondary !min-h-[32px] h-8 !px-3 text-xs"
                >
                  {copiedKey === item.key ? (
                    <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedKey === item.key
                      ? lang === 'ar'
                        ? 'تم النسخ'
                        : 'Copié'
                      : lang === 'ar'
                        ? 'نسخ'
                        : 'Copier'}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Verify Token Generator */}
      <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.03] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            <KeyRound className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <span>
              {lang === 'ar'
                ? 'مولّد رمز التحقق للـ Webhook (WHATSAPP_VERIFY_TOKEN)'
                : 'Générateur de WHATSAPP_VERIFY_TOKEN'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleGenerateVerifyToken}
            className="btn-crystal-soft !min-h-[32px] h-8 !px-3 text-xs"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'توليد رمز آمن' : 'Générer'}</span>
          </button>
        </div>
        {generatedToken && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              readOnly
              dir="ltr"
              value={generatedToken}
              className="flex-1 min-w-[160px] h-9 px-3 rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] text-xs font-mono"
            />
            <button
              type="button"
              onClick={() => handleCopy('verify_token', generatedToken)}
              className="btn-primary !min-h-[36px] h-9 !px-3 text-xs shrink-0"
            >
              {copiedKey === 'verify_token' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{lang === 'ar' ? 'نسخ' : 'Copier'}</span>
            </button>
          </div>
        )}
        <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
          {lang === 'ar'
            ? 'انسخ نفس الرمز وضعه في مكانين: داخل Settings → Secrets باسم WHATSAPP_VERIFY_TOKEN وفي لوحة Meta تحت WhatsApp ← Configuration.'
            : 'Collez ce même jeton dans Secrets (WHATSAPP_VERIFY_TOKEN) et dans Meta WhatsApp → Configuration.'}
        </p>
      </div>

      {/* Ready-to-Submit Meta WhatsApp Message Template */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {[
          {
            key: 'tpl_ar',
            title: lang === 'ar' ? 'قالب رسالة Meta جاهز (عربي — ar)' : 'Modèle Meta prêt (Arabe — ar)',
            body: metaTemplateBodyAr,
            dir: 'rtl' as const,
          },
          {
            key: 'tpl_fr',
            title: lang === 'ar' ? 'قالب رسالة Meta جاهز (فرنسي — fr)' : 'Modèle Meta prêt (Français — fr)',
            body: metaTemplateBodyFr,
            dir: 'ltr' as const,
          },
        ].map((tpl) => (
          <div
            key={tpl.key}
            className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.03] space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
                {tpl.title}
              </span>
              <button
                type="button"
                onClick={() => handleCopy(tpl.key, tpl.body)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B1B1B] dark:text-white hover:underline cursor-pointer"
              >
                {copiedKey === tpl.key ? (
                  <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === tpl.key ? (lang === 'ar' ? 'تم النسخ' : 'Copié') : lang === 'ar' ? 'نسخ' : 'Copier'}</span>
              </button>
            </div>
            <pre
              dir={tpl.dir}
              className="whitespace-pre-wrap font-sans text-xs text-[#333333] dark:text-[#D4D4D4] leading-relaxed"
            >
              {tpl.body}
            </pre>
          </div>
        ))}
      </div>
    </section>
  );
};
