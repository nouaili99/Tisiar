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

  // If already running inside installed standalone app, hide completely
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    // If browser supports direct 1-click install (not in iframe and prompt is ready)
    if (!isInIframe && isInstallable) {
      try {
        const success = await install();
        if (success) return;
      } catch (err) {
        console.warn('Direct install trigger error:', err);
      }
    }
    // Otherwise open the install modal
    onOpenModal();
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className="h-9 px-2.5 sm:px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold border border-[#E2E8F0] dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.04] text-[#1B1B1B] dark:text-[#F5F5F5] hover:bg-white dark:hover:bg-white/[0.09] hover:border-[#0067C0]/35 dark:hover:border-[#4CC2FF]/35 active:scale-[0.98] transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0067C0] dark:focus-visible:ring-[#4CC2FF] cursor-pointer"
      title={lang === 'ar' ? 'تثبيت تطبيق تيكسيار' : 'Installer l’application Texiar'}
      aria-label={lang === 'ar' ? 'تثبيت تطبيق تيكسيار' : 'Installer l’application Texiar'}
    >
      <Download className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
      <span className="sm:hidden">{lang === 'ar' ? 'تثبيت' : 'Installer'}</span>
      <span className="hidden sm:inline">
        {lang === 'ar' ? 'تثبيت التطبيق' : 'Installer l’App'}
      </span>
    </button>
  );
};

export const OfflineIndicator: React.FC<{ lang: Language }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-16 md:bottom-4 start-4 z-50 max-w-[calc(100vw-2rem)] flex items-center gap-2 rounded-lg border border-amber-500/30 bg-[#B45309] px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">
        {lang === 'ar'
          ? 'وضع عدم الاتصال — يتم استخدام البيانات المحفوظة'
          : 'Mode hors ligne — données locales actives'}
      </span>
    </div>
  );
};
