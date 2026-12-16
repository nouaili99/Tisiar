import React, { useState } from 'react';
import {
  Download,
  X,
  ShieldCheck,
  Zap,
  Sparkles,
  Share,
  Check,
  ExternalLink,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../types/marketplace';
import { QitaLogoMark } from './BrandMark';

interface InstallModalProps {
  lang: Language;
  isOpen: boolean;
  onClose: () => void;
}

export const InstallModal: React.FC<InstallModalProps> = ({
  lang,
  isOpen,
  onClose,
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [isInstalling, setIsInstalling] = useState(false);
  const [installedSuccess, setInstalledSuccess] = useState(false);
  const [iosNotice, setIosNotice] = useState(false);

  // If already installed as a standalone PWA, completely unmount and remove
  if (!isOpen || isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    setIsInstalling(true);
    setIosNotice(false);

    // If inside an iframe, browsers block beforeinstallprompt
    if (isInIframe) {
      setIsInstalling(false);
      return;
    }

    if (isIOS) {
      setIsInstalling(false);
      setIosNotice(true);
      return;
    }

    try {
      const success = await install();
      if (success) {
        setInstalledSuccess(true);
        setTimeout(() => {
          onClose();
        }, 1200);
      }
    } catch (err) {
      console.warn('Install trigger error:', err);
    } finally {
      setIsInstalling(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-title"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md my-auto rounded-3xl bg-white dark:bg-[#1E1E1E] border border-[#CBD5E1] dark:border-white/[0.12] shadow-2xl overflow-hidden transition-all text-[#1B1B1B] dark:text-[#F5F5F5]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Hero */}
        <div className="relative bg-gradient-to-br from-[#0067C0] via-[#005A9E] to-[#0A2540] dark:from-[#0B192C] dark:via-[#16325B] dark:to-[#1E427B] p-5 sm:p-6 text-white text-center">
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
            className="absolute top-3.5 end-3.5 w-8 h-8 rounded-full bg-black/25 hover:bg-black/40 flex items-center justify-center text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="mx-auto w-16 h-16 rounded-2xl bg-white dark:bg-[#151515] shadow-xl flex items-center justify-center mb-2.5 p-2.5 border border-white/20">
            <QitaLogoMark className="w-full h-full drop-shadow-sm" />
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-xs text-[11px] font-semibold text-white/95 mb-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#E5BD4B]" />
            <span>{lang === 'ar' ? 'تثبيت مباشر بنقرة واحدة' : 'Installation directe en 1 clic'}</span>
          </div>

          <h2 id="pwa-install-title" className="text-xl sm:text-2xl font-bold tracking-tight">
            {lang === 'ar' ? 'تثبيت منصة تيكسيار (Texiar)' : 'Installer l’application Texiar'}
          </h2>
          <p className="text-xs text-white/85 mt-1 font-medium max-w-xs mx-auto">
            {lang === 'ar'
              ? 'سوق قطع غيار السيارات المستعملة والفيراي · 24 ولاية تونسية'
              : 'Pièces auto d’occasion & Ferraille · 24 gouvernorats'}
          </p>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 space-y-4">
          {installedSuccess ? (
            <div className="py-6 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-full bg-[#107C41]/15 text-[#107C41] dark:text-[#6CCB5F] flex items-center justify-center">
                <Check className="w-8 h-8" />
              </div>
              <h3 className="text-base font-bold text-[#107C41] dark:text-[#6CCB5F]">
                {lang === 'ar' ? 'تم التثبيت بنجاح!' : 'Application installée avec succès !'}
              </h3>
              <p className="text-xs text-[#525252] dark:text-[#A3A3A3]">
                {lang === 'ar'
                  ? 'أصبحت المنصة متوفرة الآن كتطبيق مستقل على شاشة جهازك.'
                  : 'Texiar est installée et accessible sur votre écran d’accueil.'}
              </p>
            </div>
          ) : (
            <>
              {/* Feature Highlights */}
              <div className="grid grid-cols-2 gap-2.5 text-start">
                <div className="p-3 rounded-2xl bg-[#F8FAFC] dark:bg-white/[0.04] border border-[#E2E8F0] dark:border-white/[0.06] flex items-start gap-2.5">
                  <Zap className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold">{lang === 'ar' ? 'أداء فائق' : 'Ultra Rapide'}</p>
                    <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      {lang === 'ar' ? 'تشغيل فوري بملء الشاشة' : 'Plein écran autonome'}
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-[#F8FAFC] dark:bg-white/[0.04] border border-[#E2E8F0] dark:border-white/[0.06] flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#107C41] dark:text-[#6CCB5F] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold">{lang === 'ar' ? 'تحديث تلقائي' : 'Mise à jour auto'}</p>
                    <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      {lang === 'ar' ? 'أحدث العروض دائماً' : 'Toujours synchronisé'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Notice for preview iframe if applicable */}
              {isInIframe && (
                <div className="p-3 rounded-2xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 border border-[#0067C0]/20 dark:border-[#4CC2FF]/20 text-start text-xs space-y-1">
                  <p className="font-bold text-[#0067C0] dark:text-[#4CC2FF]">
                    {lang === 'ar' ? 'للتثبيت المباشر على جهازك:' : 'Pour installer directement :'}
                  </p>
                  <p className="text-[#334155] dark:text-[#CBD5E1] text-[11px]">
                    {lang === 'ar'
                      ? 'اضغط على الزر أدناه لفتح الرابط في متصفحك مباشرة ليعمل زر التثبيت بنقرة واحدة فوراً.'
                      : 'Ouvrez le lien dans votre navigateur pour activer le bouton d’installation directe.'}
                  </p>
                </div>
              )}

              {/* Notice for iOS Safari */}
              {(isIOS || iosNotice) && (
                <div className="p-3 rounded-2xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/10 border border-[#0067C0]/20 dark:border-[#4CC2FF]/20 text-start flex items-center gap-2.5">
                  <Share className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  <p className="text-xs text-[#1E293B] dark:text-[#F1F5F9]">
                    {lang === 'ar'
                      ? 'على آيفون: اضغط زر المشاركة (⎋) في Safari ثم «إضافة إلى الشاشة الرئيسية»'
                      : 'Sur iPhone : appuyez sur Partager (⎋) dans Safari puis « Sur l’écran d’accueil »'}
                  </p>
                </div>
              )}

              {/* Actions */}
              <div className="pt-2 space-y-2.5">
                {isInIframe ? (
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full h-12 px-6 inline-flex items-center justify-center gap-2.5 rounded-2xl text-sm font-bold bg-[#0067C0] hover:bg-[#005A9E] active:scale-[0.98] dark:bg-[#4CC2FF] dark:hover:bg-[#70CEFF] text-white dark:text-[#0B192C] shadow-lg shadow-[#0067C0]/20 transition-all cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    <span>
                      {lang === 'ar'
                        ? 'فتح في المتصفح للتثبيت المباشر'
                        : 'Ouvrir dans le navigateur'}
                    </span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={handleInstallClick}
                    disabled={isInstalling}
                    className="w-full h-12 px-6 inline-flex items-center justify-center gap-2.5 rounded-2xl text-sm font-bold bg-[#0067C0] hover:bg-[#005A9E] active:scale-[0.98] dark:bg-[#4CC2FF] dark:hover:bg-[#70CEFF] text-white dark:text-[#0B192C] shadow-lg shadow-[#0067C0]/20 transition-all cursor-pointer"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>
                      {isInstalling
                        ? lang === 'ar'
                          ? 'جارٍ التثبيت...'
                          : 'Installation...'
                        : lang === 'ar'
                        ? '⚡ تثبيت المنصة الآن مباشرة'
                        : '⚡ Installer l’application'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  className="w-full h-10 px-4 inline-flex items-center justify-center rounded-2xl text-xs font-semibold text-[#64748B] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  {lang === 'ar' ? 'لاحقاً (تخطي)' : 'Plus tard (ignorer)'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
