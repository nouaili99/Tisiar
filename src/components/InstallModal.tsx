import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Share,
  ShieldCheck,
  Smartphone,
  X,
  Zap,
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
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [shortShareUrl, setShortShareUrl] = useState<string | null>(null);

  const cleanAppUrl =
    typeof window !== 'undefined' ? window.location.origin : '/';

  useEffect(() => {
    if (!isOpen || isInstalled || shortShareUrl) return;
    if (typeof window === 'undefined' || !cleanAppUrl.includes('.run.app')) return;

    let active = true;
    fetch('/api/short-links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: cleanAppUrl, external: true }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { shortUrl?: string } | null) => {
        if (active && data?.shortUrl) {
          setShortShareUrl(data.shortUrl);
        }
      })
      .catch(() => {
        // Ignore network errors and use cleanAppUrl
      });

    return () => {
      active = false;
    };
  }, [isOpen, isInstalled, shortShareUrl, cleanAppUrl]);

  if (!isOpen || isInstalled) {
    return null;
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shortShareUrl || cleanAppUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleInstallClick = async () => {
    setIsInstalling(true);
    setStatusFeedback(null);

    if (isInIframe) {
      setIsInstalling(false);
      setStatusFeedback(
        lang === 'ar'
          ? 'المتصفح يمنع التثبيت المباشر من داخل نافذة المعاينة. افتح الرابط في المتصفح الخارجي لتثبيت التطبيق بنقرة واحدة.'
          : 'L’installation directe est bloquée dans l’aperçu. Ouvrez le lien dans votre navigateur externe pour installer en 1 clic.'
      );
      return;
    }

    if (isIOS) {
      setIsInstalling(false);
      setStatusFeedback(
        lang === 'ar'
          ? 'على أجهزة آيفون (iOS): اضغط زر المشاركة في Safari ثم اختر «إضافة إلى الشاشة الرئيسية».'
          : 'Sur iPhone (iOS) : appuyez sur Partager dans Safari puis « Sur l’écran d’accueil ».'
      );
      return;
    }

    try {
      const success = await install();
      if (success) {
        setInstalledSuccess(true);
        setTimeout(() => {
          onClose();
        }, 1200);
      } else {
        setStatusFeedback(
          lang === 'ar'
            ? 'أطلق التثبيت مباشرة من متصفحك: في Chrome أو Edge اضغط أيقونة التثبيت (⊕) في شريط العنوان بالأعلى، أو افتح القائمة (⋮) ثم اختر «تثبيت التطبيق».'
            : 'Installez directement depuis le navigateur : dans Chrome/Edge, cliquez sur l’icône (⊕) dans la barre d’adresse ou le menu (⋮) → « Installer l’application ».'
        );
      }
    } catch (err) {
      console.warn('Install trigger error:', err);
      setStatusFeedback(
        lang === 'ar'
          ? 'تعذر إطلاق التثبيت التلقائي. يرجى فتح الرابط في المتصفح الخارجي.'
          : 'Échec de l’invite automatique. Veuillez ouvrir le lien dans votre navigateur externe.'
      );
    } finally {
      setIsInstalling(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-title"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md my-auto fluent-card rounded-2xl bg-white dark:bg-[#242424] border border-[#E2E8F0] dark:border-white/[0.08] p-6 space-y-5 shadow-2xl text-[#1B1B1B] dark:text-[#F5F5F5]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header matching RulesModal & AdminAuthGateModal */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <QitaLogoMark className="w-12 h-12 shrink-0 drop-shadow-md" />
            <div className="min-w-0">
              <h2
                id="pwa-install-title"
                className="text-base sm:text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5] truncate"
              >
                {lang === 'ar' ? 'تثبيت تطبيق تيكسيار (Texiar)' : 'Installer l’application Texiar'}
              </h2>
              <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5 truncate">
                {lang === 'ar'
                  ? 'وصول مباشر من شاشة جهازك · 24 ولاية تونسية'
                  : 'Accès direct depuis l’écran d’accueil · 24 gouvernorats'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.08] text-[#5C5C5C] dark:text-[#A3A3A3] shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {installedSuccess ? (
          <div className="py-5 text-center space-y-2.5">
            <div className="w-12 h-12 mx-auto rounded-full bg-[#107C41]/12 text-[#107C41] dark:text-[#6CCB5F] flex items-center justify-center">
              <Check className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-[#107C41] dark:text-[#6CCB5F]">
              {lang === 'ar' ? 'تم التثبيت بنجاح' : 'Application installée avec succès'}
            </h3>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'أصبحت المنصة متوفرة الآن كتطبيق مستقل على جهازك.'
                : 'Texiar est maintenant accessible sur votre écran d’accueil.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Unboxed benefit rows with clean hairline separation */}
            <div className="divide-y divide-[#E2E8F0] dark:divide-white/[0.08] text-start">
              <div className="py-2.5 flex items-start gap-3">
                <Zap className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {lang === 'ar' ? 'تشغيل سريع بملء الشاشة' : 'Lancement rapide plein écran'}
                  </p>
                  <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5">
                    {lang === 'ar'
                      ? 'تجربة تطبيق أصلي خالية من أشرطة المتصفح'
                      : 'Expérience applicative autonome sans barre d’adresse'}
                  </p>
                </div>
              </div>

              <div className="py-2.5 flex items-start gap-3">
                <Smartphone className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {lang === 'ar' ? 'وصول فوري لطلبات القطع' : 'Accès instantané aux devis'}
                  </p>
                  <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5">
                    {lang === 'ar'
                      ? 'متابعة العروض والورشات مباشرة من سطح المكتب أو الهاتف'
                      : 'Suivez vos demandes et ateliers depuis votre écran d’accueil'}
                  </p>
                </div>
              </div>

              <div className="py-2.5 flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {lang === 'ar' ? 'مزامنة وتحديث تلقائي' : 'Synchronisation automatique'}
                  </p>
                  <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5">
                    {lang === 'ar'
                      ? 'يعمل بسلاسة مع أحدث أسعار التجار وبياناتك المحفوظة'
                      : 'Toujours à jour avec les derniers devis et vos données locales'}
                  </p>
                </div>
              </div>
            </div>

            {(statusFeedback || isInIframe || isIOS || !isInstallable) && (
              <div className="p-3 rounded-xl bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08] border border-[#0067C0]/20 dark:border-[#4CC2FF]/20 text-start text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                  {isIOS ? (
                    <Share className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {isInIframe
                      ? lang === 'ar'
                        ? 'مطلوب الفتح في نافذة المتصفح'
                        : 'Ouverture dans le navigateur requise'
                      : lang === 'ar'
                      ? 'طريقة التثبيت'
                      : 'Installation'}
                  </span>
                </div>
                <p className="text-[#3F3F46] dark:text-[#D4D4D8] text-[11px] leading-relaxed">
                  {statusFeedback ||
                    (isInIframe
                      ? lang === 'ar'
                        ? 'المتصفحات تمنع التثبيت من داخل نافذة المعاينة. افتح الرابط في المتصفح الخارجي (Chrome أو Safari) أو انسخ الرابط ثم ثبّت التطبيق.'
                        : 'Les navigateurs bloquent l’installation dans un aperçu intégré. Ouvrez le lien dans Chrome ou Safari pour installer l’application.'
                      : isIOS
                      ? lang === 'ar'
                        ? 'على أجهزة آيفون (Safari): اضغط زر المشاركة بالأسفل ثم اختر «إضافة إلى الشاشة الرئيسية».'
                        : 'Sur iPhone (Safari) : appuyez sur Partager puis « Sur l’écran d’accueil ».'
                      : lang === 'ar'
                      ? 'في Chrome أو Edge: اضغط زر التثبيت أدناه، أو اختر أيقونة التثبيت (⊕) في شريط العنوان / القائمة (⋮) ← «تثبيت التطبيق».'
                      : 'Dans Chrome ou Edge : cliquez ci-dessous ou utilisez l’icône (⊕) dans la barre d’adresse / menu (⋮) → « Installer l’application ».')}
                </p>
              </div>
            )}

            {/* Actions */}
            <div className="pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08] space-y-2.5">
              {isInIframe ? (
                <a
                  href={cleanAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary w-full h-10 px-4 text-xs sm:text-sm"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'فتح في المتصفح الخارجي للتثبيت'
                      : 'Ouvrir dans le navigateur pour installer'}
                  </span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={handleInstallClick}
                  disabled={isInstalling}
                  className="btn-primary w-full h-10 px-4 text-xs sm:text-sm disabled:opacity-60"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>
                    {isInstalling
                      ? lang === 'ar'
                        ? 'جارٍ التثبيت...'
                        : 'Installation...'
                      : lang === 'ar'
                      ? 'تثبيت المنصة الآن'
                      : 'Installer l’application'}
                  </span>
                </button>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="btn-secondary flex-1 h-9 min-h-[36px] px-3 text-xs"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F]" />
                      <span className="text-[#0F7B0F] dark:text-[#6CCB5F] font-semibold">
                        {lang === 'ar' ? 'تم نسخ الرابط' : 'Lien copié'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      <span>{lang === 'ar' ? 'نسخ رابط المنصة' : 'Copier le lien'}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="btn-secondary h-9 min-h-[36px] px-4 text-xs"
                >
                  {lang === 'ar' ? 'لاحقاً' : 'Plus tard'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
