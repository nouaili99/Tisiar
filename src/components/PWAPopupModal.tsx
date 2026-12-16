import React, { useEffect, useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, X, CheckCircle2, ShieldCheck, Zap } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../types/marketplace';
import { QitaLogoMark } from './BrandMark';

interface PWAPopupModalProps {
  lang: Language;
}

const STORAGE_KEY = 'texiar_pwa_dismissed';

export const PWAPopupModal: React.FC<PWAPopupModalProps> = ({ lang }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    // If already installed, never show
    if (isInstalled) {
      setIsOpen(false);
      return;
    }

    // Check if user previously dismissed
    try {
      const dismissed = window.localStorage.getItem(STORAGE_KEY);
      if (dismissed === 'true') {
        setIsOpen(false);
        return;
      }
    } catch {
      // Ignore
    }

    // Show popup after a brief moment when opening the app
    const timer = setTimeout(() => {
      setIsOpen(true);
    }, 800);

    return () => clearTimeout(timer);
  }, [isInstalled]);

  const handleDismiss = () => {
    setIsOpen(false);
    try {
      window.localStorage.setItem(STORAGE_KEY, 'true');
    } catch {
      // Ignore
    }
  };

  const handleInstallClick = async () => {
    if (isInstallable) {
      const success = await install();
      if (success) {
        setIsOpen(false);
        try {
          window.localStorage.setItem(STORAGE_KEY, 'true');
        } catch {
          // Ignore
        }
      }
    } else {
      if (isIOS) {
        // Show iOS instructions inside modal
      } else {
        alert(
          lang === 'ar'
            ? 'لتثبيت تيكسيار (Texiar): افتح قائمة متصفحك (⋮) ثم اضغط على «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'
            : 'Pour installer Texiar : ouvrez le menu de votre navigateur (⋮) et choisissez "Installer l\'application".'
        );
      }
    }
  };

  if (!isOpen || isInstalled) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-modal-title"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
      onClick={handleDismiss}
    >
      <div
        className="w-full max-w-md fluent-card rounded-2xl bg-white dark:bg-[#202020] border border-[#E2E8F0] dark:border-white/[0.12] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Banner */}
        <div className="relative bg-gradient-to-r from-[#0067C0] to-[#004B87] dark:from-[#0B192C] dark:to-[#1B3050] p-6 text-white text-center">
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
            className="absolute top-3 end-3 w-8 h-8 rounded-full bg-black/20 hover:bg-black/30 flex items-center justify-center text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="mx-auto w-16 h-16 rounded-2xl bg-white dark:bg-[#1B1B1B] shadow-lg flex items-center justify-center mb-3 p-2">
            <QitaLogoMark className="w-full h-full" />
          </div>

          <h2 id="pwa-modal-title" className="text-xl font-bold tracking-tight">
            {lang === 'ar' ? 'تثبيت منصة تيكسيار (Texiar)' : 'Installer la plateforme Texiar'}
          </h2>
          <p className="text-xs text-white/80 mt-1">
            {lang === 'ar'
              ? 'سوق قطع غيار السيارات المستعملة والفيراي · 24 ولاية تونسية'
              : 'Pièces auto d’occasion & Ferraille · 24 gouvernorats'}
          </p>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-3 text-start">
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F8FAFC] dark:bg-white/[0.04] border border-[#E2E8F0] dark:border-white/[0.06]">
              <Zap className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs font-semibold text-[#1B1B1B] dark:text-white">
                  {lang === 'ar' ? 'أداء فائق السرعة' : 'Ultra Rapide'}
                </h3>
                <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'يعمل كتطبيق مستقل بملء الشاشة' : 'Expérience plein écran'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F8FAFC] dark:bg-white/[0.04] border border-[#E2E8F0] dark:border-white/[0.06]">
              <ShieldCheck className="w-4 h-4 text-[#107C41] dark:text-[#6CCB5F] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs font-semibold text-[#1B1B1B] dark:text-white">
                  {lang === 'ar' ? 'تحديثات تلقائية' : 'Mises à jour auto'}
                </h3>
                <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'دائمًا أحدث نسخة فورياً' : 'Toujours à jour'}
                </p>
              </div>
            </div>
          </div>

          {isIOS ? (
            <div className="p-3.5 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 border border-[#0067C0]/20 dark:border-[#4CC2FF]/20 space-y-2">
              <p className="text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] flex items-center gap-2">
                <Smartphone className="w-4 h-4" />
                <span>{lang === 'ar' ? 'طريقة التثبيت على أجهزة آيفون (iOS):' : 'Instructions pour iPhone (iOS) :'}</span>
              </p>
              <ol className="text-xs text-[#3F3F46] dark:text-[#D4D4D8] space-y-1.5 ps-2">
                <li className="flex items-center gap-2">
                  <Share className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  <span>{lang === 'ar' ? '1. اضغط على زر المشاركة (Share) في Safari.' : '1. Appuyez sur Partager dans Safari.'}</span>
                </li>
                <li className="flex items-center gap-2">
                  <PlusSquare className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  <span>{lang === 'ar' ? '2. اختر «إضافة إلى الشاشة الرئيسية».' : '2. Choisissez «Sur l\'écran d\'accueil».'}</span>
                </li>
              </ol>
            </div>
          ) : (
            <p className="text-xs text-center text-[#525252] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'ثبت المنصة الآن على هاتفك أو حاسوبك لتصل إلى جميع قطع الغيار المستعملة والورشات بكل سهولة.'
                : 'Installez Texiar sur votre appareil pour accéder instantanément aux pièces d\'occasion et ateliers.'}
            </p>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleInstallClick}
              className="flex-1 h-11 px-5 inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] dark:hover:bg-[#70CEFF] text-white dark:text-[#0B192C] shadow-md transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>{lang === 'ar' ? 'تثبيت الآن' : 'Installer maintenant'}</span>
            </button>

            <button
              type="button"
              onClick={handleDismiss}
              className="h-11 px-5 inline-flex items-center justify-center rounded-xl text-sm font-medium border border-[#E2E8F0] dark:border-white/[0.12] bg-white/70 dark:bg-white/[0.04] text-[#525252] dark:text-[#D4D4D8] hover:bg-[#F1F5F9] dark:hover:bg-white/[0.08] transition-colors"
            >
              {lang === 'ar' ? 'لاحقاً (تخطي)' : 'Ignorer'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
