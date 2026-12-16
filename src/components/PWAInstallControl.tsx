import React from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../types/marketplace';

export const PWAInstallControl: React.FC<{ lang: Language }> = ({ lang }) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();

  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      try {
        const success = await install();
        if (success) return;
      } catch (err) {
        console.warn('Install trigger error:', err);
      }
    }
    // Always trigger modal so user sees steps or gets direct installation help
    window.dispatchEvent(new CustomEvent('texiar_open_pwa_modal'));
  };

  return (
    <button
      type="button"
      onClick={handleInstallClick}
      className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold border border-[#0067C0]/40 dark:border-[#4CC2FF]/45 bg-[#0067C0] text-white dark:bg-[#4CC2FF] dark:text-[#0B192C] hover:bg-[#005A9E] dark:hover:bg-[#70CEFF] transition-colors whitespace-nowrap shrink-0 shadow-xs cursor-pointer active:scale-[0.98]"
      title={lang === 'ar' ? 'تثبيت منصة تيكسيار كتطبيق' : 'Installer l’application Texiar'}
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
