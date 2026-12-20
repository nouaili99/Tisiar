import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { Language } from '../types/marketplace';

interface AdminMetaKitCardProps {
  lang: Language;
}

interface WaStatusInfo {
  configured: boolean;
  verifyTokenConfigured?: boolean;
  domainVerificationConfigured?: boolean;
  autoReplyReady?: boolean;
  optOutCount?: number;
  inboxCount?: number;
  templateName?: string;
}

interface UrlCheckResult {
  key: string;
  ok: boolean;
  status: number;
}

export const AdminMetaKitCard: React.FC<AdminMetaKitCardProps> = ({ lang }) => {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://qitatn.tn';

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
  ];

  const metaTemplateBodyAr = `عسلامة {{1}} 👋
معاك فريق منصة قطعة تونس (Qit'a TN).
نحبّوا ندعيوك تسجّل محلك في {{2}} المختص في {{3}} مجاناً لمدة شهرين (60 يوم) لاستقبال طلبات حقيقية لقطع الغيار مباشرة على هاتفك.

للإلغاء أرسل STOP.`;

  const metaTemplateBodyFr = `Bonjour {{1}},
L'équipe Qit'a TN vous invite à inscrire votre boutique à {{2}} (spécialité : {{3}}) gratuitement pendant 2 mois (60 jours) pour recevoir des demandes réelles de pièces auto.

Répondez STOP pour vous désinscrire.`;

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [waStatus, setWaStatus] = useState<WaStatusInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkResults, setCheckResults] = useState<Record<string, UrlCheckResult>>({});
  const [generatedToken, setGeneratedToken] = useState('');
  const [downloadingIcon, setDownloadingIcon] = useState(false);

  const loadStatus = async () => {
    try {
      const res = await fetch('/api/whatsapp/status');
      if (res.ok) {
        setWaStatus((await res.json()) as WaStatusInfo);
      }
    } catch {
      // Ignore network errors
    }
  };

  useEffect(() => {
    void loadStatus();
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
    await loadStatus();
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
        ctx.fillText('QT', 512, 512);
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png', 1)
      );
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'qita-tn-meta-icon-1024.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setDownloadingIcon(false);
    }
  };

  return (
    <section className="fluent-card rounded-2xl p-5 sm:p-6 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
            <ShieldCheck className="w-4 h-4" />
            <span>
              {lang === 'ar'
                ? 'حقيبة جاهزية Meta وواتساب الكاملة'
                : 'Kit de conformité Meta & WhatsApp'}
            </span>
          </div>
          <h3 className="text-base sm:text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {lang === 'ar'
              ? 'كل ما تطلبه Meta — جاهز للنسخ والفحص الفوري'
              : 'Tous les éléments requis par Meta — prêts à copier'}
          </h3>
          <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
            {lang === 'ar'
              ? 'الروابط تتحدث تلقائياً عند نقل المنصة لأي نطاق خاص (مثل qitatn.tn).'
              : 'Les URLs s’adaptent automatiquement à votre domaine personnalisé.'}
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
            <span>{lang === 'ar' ? 'فحص الروابط مباشرة' : 'Tester les URLs'}</span>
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
              ok: waStatus.configured,
              labelAr: 'مفاتيح Meta WhatsApp',
              labelFr: 'Tokens Meta WhatsApp',
              subAr: waStatus.configured ? 'جاهز للإرسال الآلي' : 'تضاف في Secrets',
              subFr: waStatus.configured ? 'Prêt' : 'À ajouter (Secrets)',
            },
            {
              ok: Boolean(waStatus.verifyTokenConfigured),
              labelAr: 'Verify Token للـ Webhook',
              labelFr: 'Verify Token Webhook',
              subAr: waStatus.verifyTokenConfigured ? 'مفعّل' : 'أنشئه أدناه وأضفه',
              subFr: waStatus.verifyTokenConfigured ? 'Actif' : 'À configurer',
            },
            {
              ok: Boolean(waStatus.autoReplyReady),
              labelAr: 'الرد التلقائي بالذكاء الاصطناعي',
              labelFr: 'Réponse auto IA',
              subAr: waStatus.autoReplyReady ? 'نشط على واتساب' : 'ينتظر الربط',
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
              className="p-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.03] space-y-1"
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
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              dir="ltr"
              value={generatedToken}
              className="flex-1 h-9 px-3 rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] text-xs font-mono"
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
            ? 'انسخ نفس الرمز وضعه في مكانين: داخل إعدادات الأسرار باسم WHATSAPP_VERIFY_TOKEN وفي لوحة Meta تحت WhatsApp ← Configuration.'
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
