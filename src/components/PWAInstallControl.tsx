import React from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../types/marketplace';

interface PWAInstallControlProps {
  lang: Language;
  onOpenModal: () => void;
}

export const PWAInstallControl: React.FC<PWAInstallControlProps> = ({ lang, onOpenModal }) => {
  const { isInstallable, isInstalled, isInIframe, install } = usePWAInstall();

  // If already running inside installed standalone app, hide button
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    // If not in iframe and directly installable, trigger native prompt immediately!
    if (!isInIframe && isInstallable) {
      try {
        const success = await install();
        if (success) return;
      } catch (err) {
        console.warn('Direct install error:', err);
      }
    }
    // Otherwise open the direct install modal
    onOpenModal();
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className="h-9 px-3 sm:px-3.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold border border-[#0067C0]/40 dark:border-[#4CC2FF]/45 bg-[#0067C0] text-white dark:bg-[#4CC2FF] dark:text-[#0B192C] hover:bg-[#005A9E] dark:hover:bg-[#70CEFF] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
      title={lang === 'ar' ? 'تثبيت تطبيق تيكسيار مباشرة' : 'Installer l’application Texiar'}
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span>{lang === 'ar' ? 'تثبيت التطبيق' : 'Installer l’App'}</span>
    </button>
  );
};

export const OfflineIndicator: React.FC<{ lang: Language }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 md:bottom-4 start-4 z-50 flex items-center gap-2 rounded-lg bg-[#B45309] px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {lang === 'ar'
          ? 'وضع عدم الاتصال — يتم استخدام البيانات المحفوظة'
          : 'Mode hors ligne — données locales actives'}
      </span>
    </div>
  );
};
