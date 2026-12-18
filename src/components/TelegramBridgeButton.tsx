import React from 'react';
import { MessageCircle, Send } from 'lucide-react';
import {
  getTelegramUrl,
  getWhatsAppUrl,
  useAppSettings,
} from '../context/SettingsContext';
import { Language } from '../types/marketplace';

interface TelegramBridgeButtonProps {
  lang: Language;
}

export const TelegramBridgeButton: React.FC<TelegramBridgeButtonProps> = ({ lang }) => {
  const { settings } = useAppSettings();
  const waHref = getWhatsAppUrl(
    settings.whatsapp_number,
    lang === 'ar'
      ? "السلام عليكم، أتواصل معكم بخصوص طلب قطعة غيار عبر منصة قطعة تونس (Qit'a TN)."
      : "Bonjour, je vous contacte via Qit'a TN concernant une pièce automobile."
  );
  const tgHref = getTelegramUrl(settings.telegram_handle);
  const waTitle =
    lang === 'ar'
      ? 'تواصل مباشر عبر واتساب (القناة الرئيسية)'
      : 'Contact direct WhatsApp (principal)';
  const tgTitle =
    lang === 'ar'
      ? `تواصل مباشر / قناة الطلبات عبر تليغرام (${settings.telegram_handle})`
      : `Telegram (${settings.telegram_handle})`;

  return (
    <div className="fixed bottom-[76px] lg:bottom-5 end-4 z-30 flex items-center gap-2 max-w-[calc(100vw-2rem)]">
      {/* Primary Quick-Contact: WhatsApp (Green Fluent) */}
      <a
        href={waHref}
        target="_blank"
        rel="noopener noreferrer"
        title={waTitle}
        aria-label={waTitle}
        className="inline-flex items-center gap-2 h-11 px-3.5 sm:px-4 rounded-2xl bg-gradient-to-b from-[#22C55E] to-[#15803D] hover:from-[#16A34A] hover:to-[#166534] text-white border border-white/30 shadow-lg shadow-[#16A34A]/30 hover:shadow-xl transition-all duration-200 cursor-pointer shrink-0"
      >
        <span className="w-6 h-6 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
          <MessageCircle className="w-3.5 h-3.5" />
        </span>
        <span className="text-xs font-bold whitespace-nowrap">
          {lang === 'ar' ? 'واتساب' : 'WhatsApp'}
        </span>
      </a>

      {/* Secondary Companion: Telegram @Katounsi */}
      <a
        href={tgHref}
        target="_blank"
        rel="noopener noreferrer"
        title={tgTitle}
        aria-label={tgTitle}
        className="inline-flex items-center gap-1.5 h-11 px-3 sm:px-3.5 rounded-2xl btn-crystal-active shadow-lg shadow-[#0284C7]/25 hover:shadow-xl transition-all duration-200 cursor-pointer shrink-0"
      >
        <Send className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline text-xs font-bold whitespace-nowrap" dir="ltr">
          {settings.telegram_handle}
        </span>
      </a>
    </div>
  );
};
