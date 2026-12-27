import React from 'react';
import { MessageCircle, MessageSquare, Send, Sparkles } from 'lucide-react';
import {
  getMessengerUrl,
  getSafeTelegramGroupUrl,
  useAppSettings,
} from '../context/SettingsContext';
import { TELEGRAM_DIAG_BOT_URL, TELEGRAM_GROUP_URL } from '../config/appConfig';
import { getPlatformShortUrl } from '../services/shortLinkService';
import { Language } from '../types/marketplace';

interface TelegramBridgeButtonProps {
  lang: Language;
}

export const TelegramBridgeButton: React.FC<TelegramBridgeButtonProps> = ({ lang }) => {
  const { settings } = useAppSettings();
  const shortUrl = getPlatformShortUrl(settings.custom_promo_url);
  const waShareText =
    lang === 'ar'
      ? `السلام عليكم، شوف منصة Texiar لطلب قطع غيار السيارات والتشخيص الذكي بالصورة والصوت: ${shortUrl}\nأو مباشرة عبر بوت التشخيص: ${TELEGRAM_DIAG_BOT_URL}`
      : `Découvrez Texiar (${shortUrl}) pour demander vos pièces auto et diagnostiquer votre panne par photo/audio : ${TELEGRAM_DIAG_BOT_URL}`;
  const waShareHref = `https://wa.me/?text=${encodeURIComponent(waShareText)}`;

  const tgClubHref =
    getSafeTelegramGroupUrl(settings.telegram_group_url) || TELEGRAM_GROUP_URL;
  const messengerHref = getMessengerUrl(settings.messenger_username, settings.facebook_page_url);
  const waTitle =
    lang === 'ar'
      ? 'مشاركة عبر واتساب والتواصل المباشر'
      : 'Partager sur WhatsApp';
  const diagTitle =
    lang === 'ar'
      ? 'تشخيص عطل سيارتك الآن بالصورة أو الصوت على تليغرام (@Diagnostictexiar_bot)'
      : 'Diagnostiquer votre voiture par photo ou audio sur Telegram (@Diagnostictexiar_bot)';
  const tgTitle =
    lang === 'ar'
      ? 'انضم إلى مجموعة Texiar Club على تليغرام'
      : 'Rejoindre le groupe Telegram Club Texiar';
  const msgTitle =
    lang === 'ar' ? 'تواصل عبر ميسنجر' : 'Contacter via Messenger';

  return (
    <div className="fixed bottom-[72px] lg:bottom-5 end-3 sm:end-4 z-30 flex items-center gap-2">
      {/* Direct AI Diagnosis Bot on Telegram (works independently of Meta) */}
      <a
        href={TELEGRAM_DIAG_BOT_URL}
        target="_blank"
        rel="noopener noreferrer"
        title={diagTitle}
        aria-label={diagTitle}
        className="w-9 h-9 rounded-full inline-flex items-center justify-center bg-gradient-to-b from-[#0284C7] to-[#0369A1] hover:from-[#0369A1] hover:to-[#075985] text-white border border-white/25 shadow-md shadow-[#0284C7]/25 hover:scale-105 hover:shadow-lg transition-all duration-200 cursor-pointer shrink-0"
      >
        <Sparkles className="w-4 h-4 shrink-0" />
      </a>

      {/* Peer-to-Peer WhatsApp Share Button (no Meta API required) */}
      <a
        href={waShareHref}
        target="_blank"
        rel="noopener noreferrer"
        title={waTitle}
        aria-label={waTitle}
        className="w-9 h-9 rounded-full inline-flex items-center justify-center bg-gradient-to-b from-[#22C55E] to-[#15803D] hover:from-[#16A34A] hover:to-[#166534] text-white border border-white/25 shadow-md shadow-[#16A34A]/25 hover:scale-105 hover:shadow-lg transition-all duration-200 cursor-pointer shrink-0"
      >
        <MessageCircle className="w-4 h-4 shrink-0" />
      </a>

      {/* Optional Messenger Shortcut (shown only when explicitly configured) */}
      {messengerHref && (
        <a
          href={messengerHref}
          target="_blank"
          rel="noopener noreferrer"
          title={msgTitle}
          aria-label={msgTitle}
          className="w-9 h-9 rounded-full inline-flex items-center justify-center bg-gradient-to-b from-[#1877F2] to-[#0B57D0] hover:from-[#166FE5] hover:to-[#0842A0] text-white border border-white/25 shadow-md shadow-[#1877F2]/20 hover:scale-105 hover:shadow-lg transition-all duration-200 cursor-pointer shrink-0"
        >
          <MessageSquare className="w-4 h-4 shrink-0" />
        </a>
      )}

      {/* Public Community Group: Texiar Club on Telegram */}
      <a
        href={tgClubHref}
        target="_blank"
        rel="noopener noreferrer"
        title={tgTitle}
        aria-label={tgTitle}
        className="w-9 h-9 rounded-full inline-flex items-center justify-center btn-crystal-active shadow-md shadow-[#0284C7]/20 hover:scale-105 hover:shadow-lg transition-all duration-200 cursor-pointer shrink-0"
      >
        <Send className="w-4 h-4 shrink-0" />
      </a>
    </div>
  );
};
