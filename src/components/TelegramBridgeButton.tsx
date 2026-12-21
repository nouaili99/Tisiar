import React from 'react';
import { MessageSquare, Send } from 'lucide-react';
import {
  getMessengerUrl,
  getTelegramUrl,
  useAppSettings,
} from '../context/SettingsContext';
import { getPlatformShortUrl } from '../services/shortLinkService';
import { Language } from '../types/marketplace';

interface TelegramBridgeButtonProps {
  lang: Language;
}

export const TelegramBridgeButton: React.FC<TelegramBridgeButtonProps> = ({ lang }) => {
  const { settings } = useAppSettings();
  const shortUrl = getPlatformShortUrl(settings.custom_promo_url);
  const prefill =
    lang === 'ar'
      ? `السلام عليكم، أتواصل مع إدارة منصة قطعة تونس (Qit'a TN): ${shortUrl}`
      : `Bonjour, je contacte l'équipe Qit'a TN (${shortUrl}).`;
  const tgHref = getTelegramUrl(settings.telegram_handle, prefill);
  const messengerHref = getMessengerUrl(settings.messenger_username, settings.facebook_page_url);
  const tgTitle =
    lang === 'ar'
      ? `تواصل مباشر مع الإدارة عبر تليغرام (${settings.telegram_handle})`
      : `Contacter l'admin sur Telegram (${settings.telegram_handle})`;
  const msgTitle =
    lang === 'ar' ? 'تواصل عبر ميسنجر' : 'Contacter via Messenger';

  return (
    <div className="fixed bottom-[76px] lg:bottom-5 end-4 z-30 flex items-center gap-2 max-w-[calc(100vw-2rem)]">
      {/* Primary Owner Quick-Contact: Telegram (@Katounsi) */}
      <a
        href={tgHref}
        target="_blank"
        rel="noopener noreferrer"
        title={tgTitle}
        aria-label={tgTitle}
        className="inline-flex items-center gap-2 h-11 px-3.5 sm:px-4 rounded-2xl btn-crystal-active shadow-lg shadow-[#0284C7]/25 hover:shadow-xl transition-all duration-200 cursor-pointer shrink-0"
      >
        <span className="w-6 h-6 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
          <Send className="w-3.5 h-3.5" />
        </span>
        <span className="text-xs font-bold whitespace-nowrap">
          {lang === 'ar' ? 'تليغرام الإدارة' : 'Telegram'}
        </span>
        <span className="hidden sm:inline text-xs font-semibold opacity-90 whitespace-nowrap" dir="ltr">
          {settings.telegram_handle}
        </span>
      </a>

      {/* Optional Messenger Shortcut (shown only when explicitly configured) */}
      {messengerHref && (
        <a
          href={messengerHref}
          target="_blank"
          rel="noopener noreferrer"
          title={msgTitle}
          aria-label={msgTitle}
          className="inline-flex items-center gap-1.5 h-11 px-3 rounded-2xl bg-gradient-to-b from-[#1877F2] to-[#0B57D0] hover:from-[#166FE5] hover:to-[#0842A0] text-white border border-white/25 shadow-lg shadow-[#1877F2]/25 hover:shadow-xl transition-all duration-200 cursor-pointer shrink-0"
        >
          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline text-xs font-bold whitespace-nowrap">
            {lang === 'ar' ? 'ميسنجر' : 'Messenger'}
          </span>
        </a>
      )}
    </div>
  );
};
