import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Unlink,
} from 'lucide-react';
import { getTelegramUrl } from '../context/SettingsContext';
import { Language } from '../types/marketplace';

interface TelegramRoleInfo {
  role: 'main' | 'club' | 'diag';
  configured: boolean;
  dedicatedTokenConfigured: boolean;
  usesFallback: boolean;
  botReady: boolean;
  botUsername?: string;
  botName?: string;
  targetWebhookUrl: string;
  webhookUrl?: string;
  webhookActive: boolean;
  webhookMatches: boolean;
  pendingUpdateCount?: number;
  lastErrorMessage?: string;
  error?: string;
}

interface TelegramBotStatus {
  ok: boolean;
  tokenConfigured: boolean;
  chatIdConfigured: boolean;
  botReady: boolean;
  botUsername?: string;
  botName?: string;
  targetWebhookUrl: string;
  webhookUrl?: string;
  webhookActive: boolean;
  webhookMatches: boolean;
  pendingUpdateCount?: number;
  lastErrorMessage?: string;
  clubUrl?: string;
  clubTitle?: string;
  clubChatIdConfigured?: boolean;
  error?: string;
  dedicatedBotsCount?: number;
  readyBotsCount?: number;
  bots?: {
    main: TelegramRoleInfo;
    club: TelegramRoleInfo;
    diag: TelegramRoleInfo;
  };
}

interface AdminTelegramBotCardProps {
  lang: Language;
  adminToken?: string | null;
  telegramHandle?: string;
}

export const AdminTelegramBotCard: React.FC<AdminTelegramBotCardProps> = ({
  lang,
  adminToken = null,
  telegramHandle = '@Katounsi',
}) => {
  const [status, setStatus] = useState<TelegramBotStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [action, setAction] = useState<'setup' | 'remove' | 'test' | 'broadcast' | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    try {
      const res = await fetch('/api/telegram/status', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as TelegramBotStatus;
        setStatus(data);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleCopyWebhookUrl = async () => {
    const url = status?.targetWebhookUrl || 'https://qit-a-tn.ai.studio/api/telegram/webhook';
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleSetupWebhook = async () => {
    if (!adminToken) return;
    setAction('setup');
    setFeedback(null);
    try {
      const res = await fetch('/api/telegram/webhook/setup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ role: 'all' }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        setFeedback({
          ok: true,
          text:
            lang === 'ar'
              ? 'تم ربط Webhook تليغرام بمنصتك مباشرةً بنجاح! لا تحتاج Vercel نهائياً.'
              : 'Webhook Telegram relié directement à votre plateforme sans Vercel !',
        });
        await loadStatus();
      } else {
        setFeedback({
          ok: false,
          text:
            data.error === 'TELEGRAM_BOT_NOT_CONFIGURED'
              ? lang === 'ar'
                ? 'أضف أولاً TELEGRAM_BOT_TOKEN في الأسرار (Secrets) ثم أعد المحاولة.'
                : 'Ajoutez d’abord TELEGRAM_BOT_TOKEN dans Secrets puis réessayez.'
              : lang === 'ar'
                ? `تعذر الربط الآن: ${data.error || 'تحقق من صحة التوكين'}`
                : `Échec de connexion : ${data.error || 'Vérifiez le jeton'}`,
        });
      }
    } finally {
      setAction(null);
    }
  };

  const handleRemoveWebhook = async () => {
    if (!adminToken) return;
    setAction('remove');
    setFeedback(null);
    try {
      const res = await fetch('/api/telegram/webhook/remove', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        setFeedback({
          ok: true,
          text:
            lang === 'ar'
              ? 'تم فصل Webhook تليغرام بنجاح.'
              : 'Webhook Telegram déconnecté.',
        });
        await loadStatus();
      }
    } finally {
      setAction(null);
    }
  };

  const handleSendTest = async () => {
    if (!adminToken) return;
    setAction('test');
    setFeedback(null);
    try {
      const res = await fetch('/api/telegram/test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        setFeedback({
          ok: true,
          text:
            lang === 'ar'
              ? 'تم إرسال رسالة الاختبار! تحقق من تليغرام الآن.'
              : 'Message de test envoyé ! Vérifiez Telegram.',
        });
      } else {
        setFeedback({
          ok: false,
          text:
            data.error === 'TELEGRAM_BOT_NOT_CONFIGURED'
              ? lang === 'ar'
                ? 'تأكد من ضبط TELEGRAM_BOT_TOKEN و TELEGRAM_CHAT_ID ثم اضغط Start داخل البوت.'
                : 'Vérifiez TELEGRAM_BOT_TOKEN et TELEGRAM_CHAT_ID puis appuyez sur Start dans le bot.'
              : lang === 'ar'
                ? `تعذر الإرسال: ${data.error || 'اضغط Start في البوت أولاً'}`
                : `Échec d’envoi : ${data.error || 'Appuyez d’abord sur Start'}`,
        });
      }
    } finally {
      setAction(null);
    }
  };

  const handleBroadcastDailyTip = async () => {
    if (!adminToken) return;
    setAction('broadcast');
    setFeedback(null);
    try {
      const res = await fetch('/api/telegram/broadcast-daily-tip', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        sentTo?: 'club' | 'owner';
        error?: string;
      };
      if (res.ok && data.ok) {
        setFeedback({
          ok: true,
          text:
            data.sentTo === 'club'
              ? lang === 'ar'
                ? 'تم نشر نصيحة التشخيص اليومية تلقائياً داخل مجموعة Texiar Club!'
                : 'Conseil diagnostic du jour publié dans le groupe Texiar Club !'
              : lang === 'ar'
                ? 'تم إرسال نصيحة اليوم لحسابك الخاص (اكتب /club داخل مجموعة Texiar Club لربط البث المباشر للمجموعة).'
                : 'Conseil envoyé sur votre chat admin (tapez /club dans le groupe pour l’y diffuser directement).',
        });
      } else {
        setFeedback({
          ok: false,
          text:
            lang === 'ar'
              ? `تعذر بث نصيحة اليوم: ${data.error || 'تأكد من ضبط البوت'}`
              : `Échec de diffusion : ${data.error || 'Vérifiez le bot'}`,
        });
      }
    } finally {
      setAction(null);
    }
  };

  const isAr = lang === 'ar';
  const cleanBotUser = status?.botUsername ? status.botUsername.replace(/^@+/, '') : '';
  const botDirectUrl = cleanBotUser ? `https://t.me/${cleanBotUser}` : '';
  const displayWebhookUrl =
    status?.targetWebhookUrl || 'https://qit-a-tn.ai.studio/api/telegram/webhook';

  return (
    <div className="fluent-card rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0284C7] dark:text-[#38BDF8]">
            <Send className="w-4 h-4 shrink-0" />
            <span>
              {isAr
                ? 'إعدادات تليغرام وبوت الإدارة الآلي — بدون Vercel'
                : 'Paramètres Telegram & Bot Admin — sans Vercel'}
            </span>
          </div>
          <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {isAr
              ? 'ملخص إعدادات تليغرام وربط Webhook بضغطة واحدة'
              : 'Résumé des paramètres Telegram & Webhook en 1 clic'}
          </h3>
          <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
            {isAr
              ? 'كل إعدادات بوت تليغرام وحسابك والـ Webhook الآمن ظاهرة هنا مباشرةً (مع حماية كاملة للأسرار).'
              : 'Tous les paramètres du bot Telegram, du compte admin et du Webhook sécurisé sont centralisés ici.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading || !adminToken}
          className="btn-secondary !min-h-[34px] h-9 px-3 text-xs self-start shrink-0"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          <span>{isAr ? 'تحديث الحالة' : 'Actualiser'}</span>
        </button>
      </div>

      {/* Complete Telegram Settings Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div className="p-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] space-y-1">
          <div className="text-[#5C5C5C] dark:text-[#A3A3A3]">
            {isAr ? 'حساب المالك المباشر' : 'Compte Admin direct'}
          </div>
          <a
            href={getTelegramUrl(telegramHandle)}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold inline-flex items-center gap-1.5 text-[#0284C7] dark:text-[#7DD3FC] hover:underline"
            dir="ltr"
          >
            <span>{telegramHandle}</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        </div>

        <div className="p-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] space-y-1">
          <div className="text-[#5C5C5C] dark:text-[#A3A3A3]">
            {isAr ? 'توكين البوت (TELEGRAM_BOT_TOKEN)' : 'Jeton (TELEGRAM_BOT_TOKEN)'}
          </div>
          <div className="font-bold flex items-center gap-1.5 text-[#1B1B1B] dark:text-[#F5F5F5]">
            {status?.tokenConfigured ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0" />
                {botDirectUrl ? (
                  <a
                    href={botDirectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#0284C7] dark:text-[#7DD3FC] hover:underline truncate"
                    dir="ltr"
                  >
                    <span>{status.botUsername}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ) : (
                  <span>{isAr ? 'مضبوط' : 'Configuré'}</span>
                )}
              </>
            ) : (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FBBF24] shrink-0" />
                <span>{isAr ? 'ناقص' : 'Manquant'}</span>
              </>
            )}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] space-y-1">
          <div className="text-[#5C5C5C] dark:text-[#A3A3A3]">
            {isAr ? 'رقم المحادثة (TELEGRAM_CHAT_ID)' : 'ID (TELEGRAM_CHAT_ID)'}
          </div>
          <div className="font-bold flex items-center gap-1.5 text-[#1B1B1B] dark:text-[#F5F5F5]">
            {status?.chatIdConfigured ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0" />
                <span>{isAr ? 'مضبوط' : 'Configuré'}</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FBBF24] shrink-0" />
                <span>{isAr ? 'ناقص' : 'Manquant'}</span>
              </>
            )}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] space-y-1">
          <div className="text-[#5C5C5C] dark:text-[#A3A3A3]">
            {isAr ? 'حالة الـ Webhook' : 'Statut Webhook'}
          </div>
          <div className="font-bold flex items-center gap-1.5 text-[#1B1B1B] dark:text-[#F5F5F5]">
            {status?.webhookMatches ? (
              <>
                <ShieldCheck className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0" />
                <span>{isAr ? 'متصل ومحمّي' : 'Connecté & sécurisé'}</span>
              </>
            ) : (
              <>
                <Unlink className="w-3.5 h-3.5 text-[#5C5C5C] dark:text-[#A3A3A3] shrink-0" />
                <span>{isAr ? 'غير مربوط بعد' : 'Non relié'}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 3-Bot Distribution Status (Owner / Club / AI Diagnosis) */}
      {status?.bots && (
        <div className="space-y-2">
          <div className="text-xs font-bold text-[#0F172A] dark:text-[#F8FAFC] flex items-center justify-between gap-2">
            <span>
              {isAr
                ? 'توزيع البوتات الثلاثة على المنصة (من الإعدادات السرية Secrets فقط)'
                : 'Répartition des 3 bots Telegram (via Secrets serveur uniquement)'}
            </span>
            <span className="text-[11px] font-semibold text-[#0284C7] dark:text-[#7DD3FC]">
              {isAr
                ? `${status.dedicatedBotsCount ?? 0}/3 مخصص`
                : `${status.dedicatedBotsCount ?? 0}/3 dédiés`}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
            {(
              [
                {
                  key: 'main' as const,
                  titleAr: '1. بوت المالك والتنبيهات',
                  titleFr: '1. Bot Admin & Alertes',
                  envName: 'TELEGRAM_BOT_TOKEN',
                  descAr: 'التقارير، المنشور اليومي، والتنبيهات العاجلة',
                  descFr: 'Rapports, posts quotidiens & alertes',
                },
                {
                  key: 'club' as const,
                  titleAr: '2. بوت Texiar Club',
                  titleFr: '2. Bot Texiar Club',
                  envName: 'TELEGRAM_CLUB_BOT_TOKEN',
                  descAr: 'الترحيب بأعضاء المجموعة والنصائح اليومية',
                  descFr: 'Accueil du groupe & conseils du jour',
                },
                {
                  key: 'diag' as const,
                  titleAr: '3. بوت التشخيص الذكي',
                  titleFr: '3. Bot Diagnostic IA',
                  envName: 'TELEGRAM_DIAG_BOT_TOKEN',
                  descAr: 'تحليل الصور والأصوات وأكواد التشخيص',
                  descFr: 'Analyse photo/audio & codes pass',
                },
              ] as const
            ).map((item) => {
              const info = status.bots![item.key];
              const cleanUser = info.botUsername ? info.botUsername.replace(/^@+/, '') : '';
              return (
                <div
                  key={item.key}
                  className="p-3 rounded-xl border border-[#CBD5E1] dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.03] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                      {isAr ? item.titleAr : item.titleFr}
                    </span>
                    {info.dedicatedTokenConfigured && info.webhookMatches ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0" />
                    ) : info.usesFallback ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#7DD3FC] shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FBBF24] shrink-0" />
                    )}
                  </div>
                  <div className="text-[11px] text-[#334155] dark:text-[#CBD5E1]">
                    {isAr ? item.descAr : item.descFr}
                  </div>
                  <div
                    className="font-mono-tabular text-[10px] font-semibold text-[#475569] dark:text-[#94A3B8] truncate"
                    dir="ltr"
                  >
                    {item.envName}
                  </div>
                  <div className="pt-0.5 text-[11px] font-semibold flex items-center justify-between gap-2">
                    {info.dedicatedTokenConfigured ? (
                      cleanUser ? (
                        <a
                          href={`https://t.me/${cleanUser}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#0284C7] dark:text-[#7DD3FC] hover:underline truncate"
                          dir="ltr"
                        >
                          {info.botUsername}
                        </a>
                      ) : (
                        <span className="text-[#0F7B0F] dark:text-[#6CCB5F]">
                          {isAr ? 'توكين مخصص' : 'Dédié'}
                        </span>
                      )
                    ) : info.usesFallback ? (
                      <span className="text-[#0284C7] dark:text-[#7DD3FC]">
                        {isAr ? 'يستعمل البوت الرئيسي احتياطياً' : 'Utilise le bot principal'}
                      </span>
                    ) : (
                      <span className="text-[#B45309] dark:text-[#FBBF24]">
                        {isAr ? 'غير مضبوط بعد' : 'Non configuré'}
                      </span>
                    )}
                    <span className="text-[10px] text-[#475569] dark:text-[#CBD5E1]">
                      {info.webhookMatches
                        ? isAr
                          ? 'متصل'
                          : 'Actif'
                        : info.dedicatedTokenConfigured && info.error
                          ? isAr
                            ? 'توكين غير صالح'
                            : 'Invalide'
                          : isAr
                            ? 'غير مربوط'
                            : 'Inactif'}
                    </span>
                  </div>
                  {info.dedicatedTokenConfigured && info.error && (
                    <div className="text-[10px] text-[#C42B1C] dark:text-[#FF99A4] truncate" dir="ltr">
                      {info.error}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {status?.webhookActive && !status.webhookMatches && (
        <div className="p-3 rounded-xl border border-[#C42B1C]/35 bg-[#C42B1C]/10 text-xs text-[#C42B1C] dark:text-[#FF99A4] space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {isAr
                ? 'تنبيه مهم: البوت مربوط حالياً بخدمة أخرى (مثل Manybot)!'
                : 'Attention : le bot est actuellement relié à un autre service (ex: Manybot) !'}
            </span>
          </div>
          <div className="text-[11px] leading-relaxed">
            {isAr
              ? 'اضغط زر «تفعيل Webhook تليغرام بضغطة واحدة» أسفله لفصله وربطه بمنصتك. وإذا عادت الخدمة الأخرى للرد، اعمل Revoke للتوكين من @BotFather وحدّث TELEGRAM_BOT_TOKEN في Secrets.'
              : 'Cliquez sur « Activer Webhook Telegram » ci-dessous pour remplacer l’autre service.'}
          </div>
          {status.webhookUrl && (
            <div className="font-mono-tabular text-[10px] opacity-80 truncate" dir="ltr">
              {status.webhookUrl}
            </div>
          )}
        </div>
      )}

      {/* Webhook URL Row */}
      <div className="p-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/60 dark:bg-white/[0.02] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="min-w-0 space-y-0.5">
          <div className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
            {isAr
              ? 'رابط Webhook الآمن على منصتك (يُضبط تلقائياً بدون Vercel):'
              : 'URL Webhook sécurisée (configurée automatiquement sans Vercel) :'}
          </div>
          <div
            className="font-mono-tabular text-[11px] text-[#1B1B1B] dark:text-[#E5E5E5] truncate"
            dir="ltr"
          >
            {displayWebhookUrl}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleCopyWebhookUrl()}
          className="btn-secondary !min-h-[30px] h-8 px-2.5 text-[11px] self-start sm:self-center shrink-0"
        >
          {copiedUrl ? (
            <Check className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F]" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
          <span>{copiedUrl ? (isAr ? 'تم النسخ' : 'Copié') : isAr ? 'نسخ الرابط' : 'Copier'}</span>
        </button>
      </div>

      {/* Available Bot Commands */}
      <div className="p-3.5 rounded-xl bg-[#0284C7]/[0.06] dark:bg-[#38BDF8]/[0.07] border border-[#0284C7]/20 text-xs space-y-1.5 text-[#1B1B1B] dark:text-[#E5E5E5]">
        <div className="font-bold text-[#0284C7] dark:text-[#38BDF8]">
          {isAr ? 'أوامر البوت بعد التفعيل' : 'Commandes du bot après activation'}
        </div>
        <ul className="space-y-1 text-[11px] leading-relaxed text-[#3B3B3B] dark:text-[#D4D4D4]">
          <li>
            <span className="font-mono-tabular font-bold" dir="ltr">
              /start
            </span>{' '}
            — {isAr ? 'رسالة الترحيب وتفعيل وصول التنبيهات لحسابك.' : 'Message de bienvenue et activation.'}
          </li>
          <li>
            <span className="font-mono-tabular font-bold" dir="ltr">
              /daily
            </span>{' '}
            — {isAr ? 'يرسل لك منشور فيسبوك يومي جديد جاهز للنسخ (للمالك فقط).' : 'Post Facebook quotidien prêt (admin).'}
          </li>
          <li>
            <span className="font-mono-tabular font-bold" dir="ltr">
              /report
            </span>{' '}
            — {isAr ? 'يرسل لك فوراً تقرير ذكاء اصطناعي بحالة المنصة (للمالك فقط).' : 'Rapport IA en direct (admin uniquement).'}
          </li>
          <li>
            <span className="font-mono-tabular font-bold" dir="ltr">
              /club
            </span>{' '}
            — {isAr ? 'يعرض دليل Texiar Club داخل المجموعة (مع ترحيب تلقائي بالجدد).' : 'Guide du club Texiar dans le groupe.'}
          </li>
          <li>
            <span className="font-mono-tabular font-bold" dir="ltr">
              /ask
            </span>{' '}
            — {isAr ? 'يسأل مساعد النادي بالذكاء الاصطناعي داخل المجموعة دون إزعاج النقاش.' : 'Pose une question à l’assistant IA du club.'}
          </li>
          <li>
            <span className="font-mono-tabular font-bold" dir="ltr">
              /id
            </span>{' '}
            — {isAr ? 'يعرض رقم محادثتك (TELEGRAM_CHAT_ID).' : 'Affiche votre TELEGRAM_CHAT_ID.'}
          </li>
        </ul>
      </div>

      {/* 1-click actions */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => void handleSetupWebhook()}
          disabled={action !== null || !status?.tokenConfigured}
          className="h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0284C7] hover:bg-[#0369A1] text-white transition-colors cursor-pointer disabled:opacity-50"
        >
          {action === 'setup' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Link2 className="w-3.5 h-3.5" />
          )}
          <span>
            {status?.webhookMatches
              ? isAr
                ? 'إعادة ربط Webhook تليغرام'
                : 'Re-lier Webhook Telegram'
              : isAr
                ? 'تفعيل Webhook تليغرام بضغطة واحدة'
                : 'Activer Webhook Telegram (1 clic)'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void handleSendTest()}
          disabled={action !== null || !status?.tokenConfigured || !status?.chatIdConfigured}
          className="btn-secondary h-10 px-3.5 text-xs disabled:opacity-50"
        >
          {action === 'test' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Send className="w-3.5 h-3.5" />
          )}
          <span>{isAr ? 'إرسال رسالة اختبار' : 'Envoyer un test'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleBroadcastDailyTip()}
          disabled={action !== null || !status?.tokenConfigured || !status?.chatIdConfigured}
          className="h-10 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors cursor-pointer disabled:opacity-50"
        >
          {action === 'broadcast' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          <span>
            {isAr
              ? status?.clubChatIdConfigured
                ? 'نشر نصيحة اليوم في النادي'
                : 'توليد وإرسال نصيحة اليوم'
              : 'Diffuser conseil IA du jour'}
          </span>
        </button>

        {status?.clubUrl && (
          <a
            href={status.clubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary h-10 px-3.5 text-xs inline-flex items-center gap-1.5 border-[#0284C7]/40 text-[#0284C7] dark:text-[#7DD3FC]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>
              {isAr
                ? `Texiar Club (${status.clubTitle || 'مربوط'})`
                : `Club (${status.clubTitle || 'lié'})`}
            </span>
          </a>
        )}

        {botDirectUrl && (
          <a
            href={botDirectUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary h-10 px-3.5 text-xs inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{isAr ? `فتح البوت (${status?.botUsername})` : `Ouvrir ${status?.botUsername}`}</span>
          </a>
        )}

        {status?.webhookActive && (
          <button
            type="button"
            onClick={() => void handleRemoveWebhook()}
            disabled={action !== null}
            className="btn-secondary h-10 px-3 text-xs text-[#C42B1C] dark:text-[#FF99A4] disabled:opacity-50"
          >
            {action === 'remove' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Unlink className="w-3.5 h-3.5" />
            )}
            <span>{isAr ? 'فصل Webhook' : 'Déconnecter'}</span>
          </button>
        )}
      </div>

      {status?.error && (
        <div className="p-2.5 rounded-lg bg-[#C42B1C]/10 border border-[#C42B1C]/25 text-[11px] text-[#C42B1C] dark:text-[#FF99A4]">
          {isAr ? 'خطأ اتصال بتليغرام: ' : 'Erreur Telegram : '}
          <span dir="ltr">{status.error}</span>
        </div>
      )}

      {status?.lastErrorMessage && (
        <div className="p-2.5 rounded-lg bg-[#B45309]/10 border border-[#B45309]/25 text-[11px] text-[#B45309] dark:text-[#FBBF24]">
          {isAr ? 'ملاحظة من تليغرام: ' : 'Note Telegram : '}
          <span dir="ltr">{status.lastErrorMessage}</span>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold ${
            feedback.ok
              ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
              : 'border-[#B45309]/30 bg-[#B45309]/10 text-[#B45309] dark:text-[#FBBF24]'
          }`}
        >
          {feedback.text}
        </div>
      )}
    </div>
  );
};
