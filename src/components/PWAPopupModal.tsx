import React, { useEffect, useState } from 'react';
import {
  Download,
  PlusSquare,
  Share,
  Smartphone,
  X,
  ShieldCheck,
  Zap,
  Copy,
  Check,
  ExternalLink,
  Laptop,
  HelpCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../types/marketplace';
import { QitaLogoMark } from './BrandMark';

interface PWAPopupModalProps {
  lang: Language;
  forceOpen?: boolean;
  onCloseForce?: () => void;
}

const STORAGE_KEY_DISMISSED = 'texiar_pwa_dismissed';
const STORAGE_KEY_INSTALLED = 'texiar_pwa_installed';

export const PWAPopupModal: React.FC<PWAPopupModalProps> = ({
  lang,
  forceOpen = false,
  onCloseForce,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [isOpen, setIsOpen] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [activeTab, setActiveTab] = useState<'android' | 'ios' | 'desktop'>('android');
  const [copied, setCopied] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);

  // Automatically determine default guide tab based on device
  useEffect(() => {
    if (isIOS) {
      setActiveTab('ios');
    } else if (isAndroid) {
      setActiveTab('android');
    } else {
      setActiveTab('desktop');
    }
  }, [isIOS, isAndroid]);

  useEffect(() => {
    // If user clicked manually from TopNavBar or elsewhere
    if (forceOpen) {
      setIsOpen(true);
      return;
    }

    // Check if previously installed
    try {
      const alreadyInstalled =
        isInstalled || window.localStorage.getItem(STORAGE_KEY_INSTALLED) === 'true';
      if (alreadyInstalled) {
        setIsOpen(false);
        return;
      }

      // Check if previously dismissed by user
      const dismissed = window.localStorage.getItem(STORAGE_KEY_DISMISSED);
      if (dismissed === 'true') {
        setIsOpen(false);
        return;
      }
    } catch {
      // Ignore localStorage errors
    }

    // Auto-open on first load after short delay
    const timer = setTimeout(() => {
      setIsOpen(true);
    }, 700);

    return () => clearTimeout(timer);
  }, [forceOpen, isInstalled]);

  // Listen to custom event to open modal on demand
  useEffect(() => {
    const handleOpenEvent = () => {
      setIsOpen(true);
      setShowGuide(false);
    };
    window.addEventListener('texiar_open_pwa_modal', handleOpenEvent);
    return () => window.removeEventListener('texiar_open_pwa_modal', handleOpenEvent);
  }, []);

  const handleDismiss = () => {
    setIsOpen(false);
    setShowGuide(false);
    onCloseForce?.();
    try {
      window.localStorage.setItem(STORAGE_KEY_DISMISSED, 'true');
    } catch {
      // Ignore
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleInstallClick = async () => {
    setIsInstalling(true);

    if (isInstallable) {
      try {
        const success = await install();
        if (success) {
          setIsOpen(false);
          setShowGuide(false);
          onCloseForce?.();
          return;
        }
      } catch (err) {
        console.warn('Install trigger error:', err);
      } finally {
        setIsInstalling(false);
      }
    } else {
      setIsInstalling(false);
    }

    // If native prompt wasn't triggered or supported in current context (e.g. inside iframe or iOS Safari),
    // immediately expand the interactive guide so the user has clear, instant visual steps!
    setShowGuide(true);
  };

  if (!isOpen) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-modal-title"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={handleDismiss}
    >
      <div
        className="w-full max-w-md my-auto fluent-card rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E2E8F0] dark:border-white/[0.12] shadow-2xl overflow-hidden transition-all duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Banner */}
        <div className="relative bg-gradient-to-r from-[#0067C0] via-[#005A9E] to-[#003B6B] dark:from-[#0B192C] dark:via-[#132A4A] dark:to-[#1B3A64] p-5 sm:p-6 text-white text-center">
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
            className="absolute top-3 end-3 w-8 h-8 rounded-full bg-black/20 hover:bg-black/35 flex items-center justify-center text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="mx-auto w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white dark:bg-[#181818] shadow-md flex items-center justify-center mb-2.5 p-2 border border-white/20">
            <QitaLogoMark className="w-full h-full" />
          </div>

          <h2 id="pwa-modal-title" className="text-lg sm:text-xl font-bold tracking-tight">
            {lang === 'ar' ? 'تثبيت منصة تيكسيار (Texiar)' : 'Installer la plateforme Texiar'}
          </h2>
          <p className="text-xs text-white/85 mt-1 font-medium">
            {lang === 'ar'
              ? 'سوق قطع غيار السيارات المستعملة والفيراي · 24 ولاية تونسية'
              : 'Pièces auto d’occasion & Ferraille · 24 gouvernorats'}
          </p>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 space-y-4">
          {/* Quick value badges */}
          <div className="grid grid-cols-2 gap-2.5 text-start">
            <div className="flex items-start gap-2 p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-white/[0.04] border border-[#E2E8F0] dark:border-white/[0.06]">
              <Zap className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs font-semibold text-[#1B1B1B] dark:text-white">
                  {lang === 'ar' ? 'أداء فائق السرعة' : 'Ultra Rapide'}
                </h3>
                <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3] leading-tight">
                  {lang === 'ar' ? 'يعمل كتطبيق مستقل بملء الشاشة' : 'Plein écran fluide'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2 p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-white/[0.04] border border-[#E2E8F0] dark:border-white/[0.06]">
              <ShieldCheck className="w-4 h-4 text-[#107C41] dark:text-[#6CCB5F] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-xs font-semibold text-[#1B1B1B] dark:text-white">
                  {lang === 'ar' ? 'تحديثات تلقائية' : 'Mises à jour auto'}
                </h3>
                <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3] leading-tight">
                  {lang === 'ar' ? 'تجديد فوري لكافة القطع' : 'Toujours synchronisé'}
                </p>
              </div>
            </div>
          </div>

          {/* Interactive Install Guide (always accessible and expandable) */}
          {showGuide ? (
            <div className="space-y-3 p-3.5 rounded-xl bg-[#F1F5F9] dark:bg-white/[0.05] border border-[#CBD5E1] dark:border-white/[0.1] text-start">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-white/[0.08] pb-2">
                <span className="text-xs font-bold text-[#1B1B1B] dark:text-white flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  {lang === 'ar' ? 'طريقة التثبيت السريعة حسب جهازك:' : 'Guide d’installation rapide :'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] flex items-center gap-0.5"
                >
                  <ChevronUp className="w-3 h-3" />
                  {lang === 'ar' ? 'طي الدليل' : 'Réduire'}
                </button>
              </div>

              {/* OS Tabs */}
              <div className="flex rounded-lg bg-black/[0.05] dark:bg-black/30 p-1 gap-1 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab('android')}
                  className={`flex-1 py-1.5 px-2 rounded-md font-semibold text-center transition-all ${
                    activeTab === 'android'
                      ? 'bg-white dark:bg-[#2C2C2C] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                      : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  {lang === 'ar' ? '📱 أندرويد' : '📱 Android'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('ios')}
                  className={`flex-1 py-1.5 px-2 rounded-md font-semibold text-center transition-all ${
                    activeTab === 'ios'
                      ? 'bg-white dark:bg-[#2C2C2C] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                      : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  {lang === 'ar' ? '🍎 آيفون (iOS)' : '🍎 iPhone (iOS)'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('desktop')}
                  className={`flex-1 py-1.5 px-2 rounded-md font-semibold text-center transition-all ${
                    activeTab === 'desktop'
                      ? 'bg-white dark:bg-[#2C2C2C] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                      : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  {lang === 'ar' ? '💻 حاسوب' : '💻 PC / Mac'}
                </button>
              </div>

              {/* Tab Contents */}
              {activeTab === 'android' && (
                <div className="space-y-2 text-xs text-[#334155] dark:text-[#CBD5E1] pt-1">
                  <div className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#0067C0]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center font-bold shrink-0 text-[11px]">
                      1
                    </span>
                    <span>
                      {lang === 'ar'
                        ? 'اضغط على زر القائمة (⋮) بأعلى أو أسفل متصفح Chrome.'
                        : 'Appuyez sur le menu (⋮) en haut ou en bas de Chrome.'}
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#0067C0]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center font-bold shrink-0 text-[11px]">
                      2
                    </span>
                    <span>
                      {lang === 'ar'
                        ? 'اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'
                        : 'Choisissez « Installer l\'application » ou « Ajouter à l\'écran d\'accueil ».'}
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#107C41]/15 text-[#107C41] dark:text-[#6CCB5F] flex items-center justify-center font-bold shrink-0 text-[11px]">
                      ✓
                    </span>
                    <span>
                      {lang === 'ar'
                        ? 'سيظهر تطبيق تيكسيار كأيقونة على هاتفك ليعمل فورياً!'
                        : 'L’icône Texiar s’ajoute directement à vos applications !'}
                    </span>
                  </div>
                </div>
              )}

              {activeTab === 'ios' && (
                <div className="space-y-2 text-xs text-[#334155] dark:text-[#CBD5E1] pt-1">
                  <div className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#0067C0]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center font-bold shrink-0 text-[11px]">
                      1
                    </span>
                    <span>
                      {lang === 'ar'
                        ? 'اضغط على زر المشاركة (Share ⎋) في شريط Safari بالأسفل.'
                        : 'Appuyez sur le bouton Partager (⎋) en bas de Safari.'}
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#0067C0]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center font-bold shrink-0 text-[11px]">
                      2
                    </span>
                    <span>
                      {lang === 'ar'
                        ? 'مرر للأسفل واضغط «إضافة إلى الشاشة الرئيسية» (Sur l\'écran d\'accueil).'
                        : 'Faites défiler et appuyez sur « Sur l\'écran d\'accueil ».'}
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#107C41]/15 text-[#107C41] dark:text-[#6CCB5F] flex items-center justify-center font-bold shrink-0 text-[11px]">
                      ✓
                    </span>
                    <span>
                      {lang === 'ar'
                        ? 'اضغط «إضافة» وستحصل على تجربة تطبيق أصيل كامل الشاشة.'
                        : 'Appuyez sur « Ajouter » pour lancer l’application plein écran.'}
                    </span>
                  </div>
                </div>
              )}

              {activeTab === 'desktop' && (
                <div className="space-y-2 text-xs text-[#334155] dark:text-[#CBD5E1] pt-1">
                  <div className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#0067C0]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center font-bold shrink-0 text-[11px]">
                      1
                    </span>
                    <span>
                      {lang === 'ar'
                        ? 'اضغط على أيقونة التثبيت (🖥️ أو ⊕) بجانب شريط العنوان في Chrome/Edge.'
                        : 'Cliquez sur l\'icône d\'installation (⊕) dans la barre d\'adresse.'}
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#0067C0]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center font-bold shrink-0 text-[11px]">
                      2
                    </span>
                    <span>
                      {lang === 'ar'
                        ? 'اضغط «تثبيت» للتشغيل في نافذة مستقلة وسريعة.'
                        : 'Cliquez sur « Installer » pour lancer dans une fenêtre dédiée.'}
                    </span>
                  </div>
                </div>
              )}

              {/* Direct Link Copier */}
              <div className="pt-2 flex items-center gap-2 border-t border-[#E2E8F0] dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="flex-1 h-9 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold border border-[#CBD5E1] dark:border-white/[0.1] bg-white dark:bg-[#2C2C2C] text-[#1E293B] dark:text-[#F1F5F9] hover:bg-[#F8FAFC] dark:hover:bg-white/[0.08] transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#107C41] dark:text-[#6CCB5F]" />
                      <span className="text-[#107C41] dark:text-[#6CCB5F]">
                        {lang === 'ar' ? 'تم نسخ الرابط!' : 'Lien copié !'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      <span>{lang === 'ar' ? 'نسخ رابط المنصة للمتصفح' : 'Copier le lien pour Safari/Chrome'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="text-center">
              <p className="text-xs text-[#525252] dark:text-[#A3A3A3] leading-relaxed">
                {lang === 'ar'
                  ? 'ثبّت منصة تيكسيار الآن على هاتفك أو حاسوبك لتصل مباشرة إلى كافة قطع الغيار المستعملة والورشات بدون الحاجة لمتجر التطبيقات.'
                  : 'Installez Texiar sur votre écran d’accueil pour un accès instantané aux pièces d’occasion et ateliers sans passer par les stores.'}
              </p>

              <button
                type="button"
                onClick={() => setShowGuide(true)}
                className="mt-2 text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline inline-flex items-center gap-1"
              >
                <span>{lang === 'ar' ? 'كيفية التثبيت اليدوي على الهاتف؟' : 'Comment installer manuellement ?'}</span>
                <ChevronDown className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleInstallClick}
              disabled={isInstalling}
              className="flex-1 h-11 px-5 inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold bg-[#0067C0] hover:bg-[#005A9E] active:scale-[0.98] dark:bg-[#4CC2FF] dark:hover:bg-[#70CEFF] text-white dark:text-[#0B192C] shadow-md transition-all cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>
                {isInstallable
                  ? lang === 'ar'
                    ? 'تثبيت المنصة الآن'
                    : 'Installer l’application'
                  : lang === 'ar'
                  ? 'طريقة التثبيت السريع'
                  : 'Guide d’installation'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDismiss}
              className="h-11 px-5 inline-flex items-center justify-center rounded-xl text-sm font-medium border border-[#E2E8F0] dark:border-white/[0.12] bg-white/70 dark:bg-white/[0.04] text-[#525252] dark:text-[#D4D4D8] hover:bg-[#F1F5F9] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              {lang === 'ar' ? 'لاحقاً (تخطي)' : 'Plus tard'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
