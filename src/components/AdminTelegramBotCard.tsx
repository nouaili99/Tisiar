import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Link2,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Unlink,
  AlertTriangle,
} from 'lucide-react';
import { Language } from '../types/marketplace';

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
  error?: string;
}

interface AdminTelegramBotCardProps {
  lang: Language;
  adminToken?: string | null;
}

export const AdminTelegramBotCard: React.FC<AdminTelegramBotCardProps> = ({
  lang,
  adminToken = null,
}) => {
  const [status, setStatus] = useState<TelegramBotStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [action, setAction] = useState<'setup' | 'remove' | 'test' | null>(null);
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

  const isAr = lang === 'ar';

  return (
    <div className="fluent-card rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0284C7] dark:text-[#38BDF8]">
            <Send className="w-4 h-4 shrink-0" />
            <span>
              {isAr
                ? 'بوت تليغرام الآلي — مباشرةً على منصتك بدون Vercel'
                : 'Bot Telegram automatique — hébergé ici sans Vercel'}
            </span>
          </div>
          <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {isAr
              ? 'ربط Webhook تليغرام بضغطة واحدة وحماية مشفّرة'
              : 'Connexion Webhook Telegram en 1 clic'}
          </h3>
          <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
            {isAr
              ? 'يستقبل رسائل وأوامر تليغرام (/report و /id) مباشرةً على خادم قطعتك بتوقيع أمان تلقائي — لا تحتاج Vercel ولا إعدادات خارجية معقدة.'
              : 'Reçoit les messages et commandes (/report, /id) directement sur ce serveur avec signature sécurisée automatique — aucun besoin de Vercel.'}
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

      {/* Status indicators */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="p-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] space-y-1">
          <div className="text-[#5C5C5C] dark:text-[#A3A3A3]">
            {isAr ? 'توكين البوت' : 'Jeton du bot'}
          </div>
          <div className="font-bold flex items-center gap-1.5 text-[#1B1B1B] dark:text-[#F5F5F5]">
            {status?.tokenConfigured ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F]" />
                <span>{status.botUsername || (isAr ? 'مضبوط' : 'Configuré')}</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FBBF24]" />
                <span>{isAr ? 'ناقص (TELEGRAM_BOT_TOKEN)' : 'Manquant'}</span>
              </>
            )}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] space-y-1">
          <div className="text-[#5C5C5C] dark:text-[#A3A3A3]">
            {isAr ? 'رقم محادثة المالك' : 'ID du propriétaire'}
          </div>
          <div className="font-bold flex items-center gap-1.5 text-[#1B1B1B] dark:text-[#F5F5F5]">
            {status?.chatIdConfigured ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F]" />
                <span>{isAr ? 'مضبوط' : 'Configuré'}</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FBBF24]" />
                <span>{isAr ? 'ناقص (TELEGRAM_CHAT_ID)' : 'Manquant'}</span>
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
                <ShieldCheck className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F]" />
                <span>{isAr ? 'متصل ومحمّي' : 'Connecté & sécurisé'}</span>
              </>
            ) : (
              <>
                <Unlink className="w-3.5 h-3.5 text-[#5C5C5C] dark:text-[#A3A3A3]" />
                <span>{isAr ? 'غير مربوط بعد' : 'Non relié'}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 3 Simple Steps */}
      <div className="p-3.5 rounded-xl bg-[#0284C7]/[0.06] dark:bg-[#38BDF8]/[0.07] border border-[#0284C7]/20 text-xs space-y-1.5 text-[#1B1B1B] dark:text-[#E5E5E5]">
        <div className="font-bold text-[#0284C7] dark:text-[#38BDF8]">
          {isAr ? 'ماذا تفعل في تليغرام الآن؟ (3 خطوات سريعة)' : 'Que faire dans Telegram ? (3 étapes)'}
        </div>
        <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed text-[#3B3B3B] dark:text-[#D4D4D4]">
          <li>
            {isAr
              ? 'افتح @BotFather وأرسل /newbot لتأخذ التوكين ثم أضفه في Secrets باسم TELEGRAM_BOT_TOKEN.'
              : 'Ouvrez @BotFather, envoyez /newbot et ajoutez le jeton dans TELEGRAM_BOT_TOKEN.'}
          </li>
          <li>
            {isAr
              ? 'افتح @userinfobot ليعطيك رقمك ثم أضفه باسم TELEGRAM_CHAT_ID (ولا تنس الضغط على Start في بوتك).'
              : 'Ouvrez @userinfobot pour récupérer votre ID et ajoutez-le dans TELEGRAM_CHAT_ID (appuyez sur Start dans votre bot).'}
          </li>
          <li>
            {isAr
              ? 'انشر التطبيق (Publish) ثم اضغط زر «تفعيل Webhook تليغرام» أسفله — وانتهى الأمر!'
              : 'Publiez l’application puis cliquez sur « Activer Webhook Telegram » ci-dessous.'}
          </li>
        </ol>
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
