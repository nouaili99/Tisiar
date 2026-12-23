import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Link2,
  Loader2,
  Send,
  Settings,
} from 'lucide-react';
import { Language } from '../types/marketplace';

interface AdminTelegramQuickBarProps {
  lang: Language;
  adminToken?: string | null;
  onOpenSettings: () => void;
}

interface QuickTgStatus {
  tokenConfigured: boolean;
  webhookActive: boolean;
  webhookMatches: boolean;
  botUsername?: string;
}

export const AdminTelegramQuickBar: React.FC<AdminTelegramQuickBarProps> = ({
  lang,
  adminToken = null,
  onOpenSettings,
}) => {
  const isAr = lang === 'ar';
  const [status, setStatus] = useState<QuickTgStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    if (!adminToken) return;
    try {
      const res = await fetch('/api/telegram/status', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as QuickTgStatus;
        setStatus(data);
      }
    } catch {
      // Ignore transient load errors
    }
  }, [adminToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleQuickActivate = async () => {
    if (!adminToken) return;
    setBusy(true);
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
          text: isAr
            ? 'تم تفعيل Webhook تليغرام بنجاح! جرّب الآن في المجموعة: "مساعدة" أو "كيفاش نسجل؟".'
            : 'Webhook Telegram activé avec succès !',
        });
        await loadStatus();
      } else {
        setFeedback({
          ok: false,
          text:
            data.error === 'TELEGRAM_BOT_NOT_CONFIGURED'
              ? isAr
                ? 'أضف TELEGRAM_BOT_TOKEN في Secrets أولاً.'
                : 'Ajoutez TELEGRAM_BOT_TOKEN dans Secrets d’abord.'
              : isAr
                ? `تعذر التفعيل الآن: ${data.error || 'تحقق من التوكين'}`
                : `Échec : ${data.error || 'Vérifiez le jeton'}`,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  if (!adminToken || !status) return null;

  // Compact quiet badge when already connected cleanly
  if (status.webhookMatches && !feedback) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl border border-[#0F7B0F]/25 bg-[#0F7B0F]/[0.07] text-xs">
        <div className="flex items-center gap-2 font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            {isAr
              ? `بوت تليغرام متصل ومحمّي${status.botUsername ? ` (${status.botUsername})` : ''}`
              : `Bot Telegram connecté${status.botUsername ? ` (${status.botUsername})` : ''}`}
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="text-[11px] font-semibold text-[#0284C7] dark:text-[#7DD3FC] hover:underline inline-flex items-center gap-1 cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5" />
          <span>{isAr ? 'إعدادات تليغرام' : 'Paramètres Telegram'}</span>
        </button>
      </div>
    );
  }

  const hijacked = status.webhookActive && !status.webhookMatches;

  return (
    <div
      className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        hijacked
          ? 'border-[#C42B1C]/40 bg-[#C42B1C]/10'
          : 'border-[#0284C7]/35 bg-[#0284C7]/[0.08]'
      }`}
    >
      <div className="space-y-0.5 min-w-0">
        <div
          className={`text-xs font-bold flex items-center gap-1.5 ${
            hijacked
              ? 'text-[#C42B1C] dark:text-[#FF99A4]'
              : 'text-[#0284C7] dark:text-[#38BDF8]'
          }`}
        >
          {hijacked ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <Send className="w-4 h-4 shrink-0" />
          )}
          <span>
            {hijacked
              ? isAr
                ? 'بوت تليغرام مربوط بخدمة أخرى (مثل Manybot) — اضغط الزر لفصلها الآن!'
                : 'Bot Telegram relié à un autre service — cliquez pour corriger !'
              : isAr
                ? 'بوت تليغرام غير مفعّل بعد — اضغط الزر التالي لتفعيله في ثانية:'
                : 'Webhook Telegram non activé — cliquez ci-dessous :'}
          </span>
        </div>
        {feedback && (
          <div
            className={`text-[11px] font-semibold ${
              feedback.ok
                ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                : 'text-[#B45309] dark:text-[#FBBF24]'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => void handleQuickActivate()}
          disabled={busy || !status.tokenConfigured}
          className="h-9 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold bg-[#0284C7] hover:bg-[#0369A1] text-white transition-colors cursor-pointer disabled:opacity-50"
        >
          {busy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Link2 className="w-3.5 h-3.5" />
          )}
          <span>
            {isAr ? 'تفعيل Webhook تليغرام الآن' : 'Activer Webhook Telegram'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          className="btn-secondary !min-h-[36px] h-9 px-3 text-xs"
        >
          <Settings className="w-3.5 h-3.5" />
          <span>{isAr ? 'التفاصيل' : 'Détails'}</span>
        </button>
      </div>
    </div>
  );
};
