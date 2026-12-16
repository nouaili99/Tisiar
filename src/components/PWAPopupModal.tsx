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
  Sparkles,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../types/marketplace';
import { QitaLogoMark } from './BrandMark';

interface PWAPopupModalProps {
  lang: Language;
  isOpen: boolean;
  onClose: () => void;
}

export const PWAPopupModal: React.FC<PWAPopupModalProps> = ({
  lang,
  isOpen,
  onClose,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [activeTab, setActiveTab] = useState<'android' | 'ios' | 'desktop'>('android');
  const [copied, setCopied] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);

  // Auto-detect user device to select the most relevant tab
  useEffect(() => {
    if (isIOS) {
      setActiveTab('ios');
    } else if (isAndroid) {
      setActiveTab('android');
    } else {
      setActiveTab('desktop');
    }
  }, [isIOS, isAndroid]);

  if (!isOpen) {
    return null;
  }

  const handleCopyLink = async () => {
    try {
      const url = window.location.origin || window.location.href;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    }
  };

  const handleDirectInstall = async () => {
    if (isInstallable) {
      setIsInstalling(true);
      try {
        const success = await install();
        if (success) {
          onClose();
          return;
        }
      } catch (err) {
        console.warn('Install trigger error:', err);
      } finally {
        setIsInstalling(false);
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-dialog-title"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg my-auto rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#CBD5E1] dark:border-white/[0.12] shadow-2xl overflow-hidden transition-all text-[#1B1B1B] dark:text-[#F5F5F5]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Hero */}
        <div className="relative bg-gradient-to-br from-[#0067C0] via-[#005A9E] to-[#0B192C] dark:from-[#0B192C] dark:via-[#152E52] dark:to-[#1B3A64] p-5 sm:p-6 text-white text-center">
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
            className="absolute top-3 end-3 w-8 h-8 rounded-full bg-black/25 hover:bg-black/40 flex items-center justify-center text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="mx-auto w-16 h-16 rounded-2xl bg-white dark:bg-[#151515] shadow-lg flex items-center justify-center mb-3 p-2 border border-white/20">
            <QitaLogoMark className="w-full h-full drop-shadow-sm" />
          </div>

          <h2 id="pwa-dialog-title" className="text-xl sm:text-2xl font-bold tracking-tight">
            {lang === 'ar' ? 'تثبيت منصة تيكسيار (Texiar)' : 'Installer la plateforme Texiar'}
          </h2>
          <p className="text-xs text-white/90 mt-1 font-medium max-w-sm mx-auto">
            {lang === 'ar'
              ? 'سوق قطع غيار السيارات المستعملة والفيراي الأول في تونس · 24 ولاية'
              : 'La 1ère plateforme de pièces auto d’occasion & ferraille en Tunisie · 24 gouv.'}
          </p>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 space-y-4">
          {/* Native Install CTA if browser is ready */}
          {isInstallable && (
            <div className="p-3.5 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-start">
                <Sparkles className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                <div>
                  <p className="text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
                    {lang === 'ar' ? 'متصفحك يدعم التثبيت المباشر بنقرة واحدة!' : 'Installation directe disponible !'}
                  </p>
                  <p className="text-[11px] text-[#525252] dark:text-[#CBD5E1]">
                    {lang === 'ar' ? 'اضغط الزر لإضافة المنصة فوراً إلى شاشتك' : 'Ajoutez l’app en 1 clic'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDirectInstall}
                disabled={isInstalling}
                className="w-full sm:w-auto h-10 px-5 inline-flex items-center justify-center gap-2 rounded-lg text-xs font-bold bg-[#0067C0] hover:bg-[#005A9E] active:scale-95 dark:bg-[#4CC2FF] dark:hover:bg-[#70CEFF] text-white dark:text-[#0B192C] shadow-md transition-all cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>{lang === 'ar' ? 'تثبيت بنقرة واحدة' : 'Installer en 1 clic'}</span>
              </button>
            </div>
          )}

          {/* Quick Value Cards */}
          <div className="grid grid-cols-2 gap-2.5 text-start">
            <div className="p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-white/[0.04] border border-[#E2E8F0] dark:border-white/[0.06] flex items-start gap-2">
              <Zap className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold">{lang === 'ar' ? 'سرعة فائقة' : 'Ultra Rapide'}</p>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  {lang === 'ar' ? 'تطبيق مستقل بدون متصفح' : 'Plein écran fluide'}
                </p>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-white/[0.04] border border-[#E2E8F0] dark:border-white/[0.06] flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#107C41] dark:text-[#6CCB5F] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold">{lang === 'ar' ? 'تحديث تلقائي' : 'Mises à jour'}</p>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  {lang === 'ar' ? 'أحدث العروض دائماً' : 'Offres en temps réel'}
                </p>
              </div>
            </div>
          </div>

          {/* Step-by-Step Instructions per Device */}
          <div className="rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-white/[0.03] overflow-hidden">
            {/* Device Switcher Tabs */}
            <div className="flex border-b border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.03] dark:bg-black/20 p-1 gap-1 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('android')}
                className={`flex-1 py-2 px-2.5 rounded-lg font-semibold text-center transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activeTab === 'android'
                    ? 'bg-white dark:bg-[#2C2C2C] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#1E293B] dark:hover:text-white'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'أندرويد (Chrome)' : 'Android'}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('ios')}
                className={`flex-1 py-2 px-2.5 rounded-lg font-semibold text-center transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activeTab === 'ios'
                    ? 'bg-white dark:bg-[#2C2C2C] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#1E293B] dark:hover:text-white'
                }`}
              >
                <Share className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'آيفون (Safari)' : 'iPhone (iOS)'}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('desktop')}
                className={`flex-1 py-2 px-2.5 rounded-lg font-semibold text-center transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  activeTab === 'desktop'
                    ? 'bg-white dark:bg-[#2C2C2C] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                    : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#1E293B] dark:hover:text-white'
                }`}
              >
                <Laptop className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'الكمبيوتر' : 'PC / Mac'}</span>
              </button>
            </div>

            {/* Instruction Details */}
            <div className="p-4 text-start">
              {activeTab === 'android' && (
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-[#0067C0] text-white flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                      1
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-[#1B1B1B] dark:text-white">
                        {lang === 'ar'
                          ? 'افتح قائمة المتصفح (الثلاث نقاط ⋮)'
                          : 'Ouvrez le menu du navigateur (les 3 points ⋮)'}
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        {lang === 'ar'
                          ? 'موجودة أعلى أو أسفل شاشة المتصفح (Chrome أو Samsung Internet).'
                          : 'Situé en haut à droite ou en bas de Chrome.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-[#0067C0] text-white flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                      2
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-[#1B1B1B] dark:text-white">
                        {lang === 'ar'
                          ? 'اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»'
                          : 'Choisissez « Installer l’application » ou « Sur l’écran d’accueil »'}
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        {lang === 'ar'
                          ? 'سيتم تنزيل الأيقونة مباشرة لفتح التطبيق دون متصفح.'
                          : 'Texiar sera accessible comme une vraie application.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'ios' && (
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-[#0067C0] text-white flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                      1
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-[#1B1B1B] dark:text-white">
                        {lang === 'ar'
                          ? 'اضغط زر المشاركة (Share ⎋) في Safari'
                          : 'Appuyez sur le bouton Partager (⎋) dans Safari'}
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        {lang === 'ar'
                          ? 'المربع الذي يحتوي على سهم يشير للأعلى أسفل شاشة Safari.'
                          : 'Icône en forme de carré avec flèche montante.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-[#0067C0] text-white flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                      2
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-[#1B1B1B] dark:text-white">
                        {lang === 'ar'
                          ? 'مرر للأسفل واختر «إضافة إلى الشاشة الرئيسية»'
                          : 'Défilez et appuyez sur « Sur l’écran d’accueil »'}
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        {lang === 'ar'
                          ? 'ثم اضغط «إضافة (Add)» لتثبيت أيقونة تيكسيار.'
                          : 'Puis confirmez avec « Ajouter » en haut à droite.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'desktop' && (
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-[#0067C0] text-white flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                      1
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-[#1B1B1B] dark:text-white">
                        {lang === 'ar'
                          ? 'انقر على أيقونة التثبيت (⊕ أو 🖥️) في شريط العنوان'
                          : 'Cliquez sur l’icône d’installation (⊕) dans la barre d’adresse'}
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        {lang === 'ar'
                          ? 'في أقصى يمين أو يسار شريط الروابط في Chrome أو Microsoft Edge.'
                          : 'Disponible dans la barre d’URL de Google Chrome ou Edge.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-[#0067C0] text-white flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                      2
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-[#1B1B1B] dark:text-white">
                        {lang === 'ar' ? 'انقر على زر «تثبيت»' : 'Cliquez sur « Installer »'}
                      </p>
                      <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                        {lang === 'ar'
                          ? 'ستفتح المنصة في نافذة برنامج مستقلة وخفيفة.'
                          : 'Texiar s’ouvrira dans sa propre fenêtre bureau.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Link Copy Helper */}
            <div className="p-3 bg-white dark:bg-[#252525] border-t border-[#E2E8F0] dark:border-white/[0.08] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex-1 h-9 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold border border-[#CBD5E1] dark:border-white/[0.1] bg-[#F8FAFC] dark:bg-white/[0.06] text-[#1E293B] dark:text-[#F1F5F9] hover:bg-white dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#107C41] dark:text-[#6CCB5F]" />
                    <span className="text-[#107C41] dark:text-[#6CCB5F] font-bold">
                      {lang === 'ar' ? 'تم نسخ الرابط بنجاح!' : 'Lien copié avec succès !'}
                    </span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>
                      {lang === 'ar' ? 'نسخ رابط المنصة للمتصفح' : 'Copier le lien pour Safari / Chrome'}
                    </span>
                  </>
                )}
              </button>

              <a
                href={typeof window !== 'undefined' ? window.location.href : '/'}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/[0.08] dark:hover:bg-[#4CC2FF]/[0.1] transition-colors"
                title={lang === 'ar' ? 'فتح في المتصفح المباشر' : 'Ouvrir dans le navigateur'}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {lang === 'ar' ? 'فتح بالمتصفح' : 'Navigateur'}
                </span>
              </a>
            </div>
          </div>

          {/* Action Footer */}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-5 inline-flex items-center justify-center rounded-xl text-xs font-semibold border border-[#CBD5E1] dark:border-white/[0.12] bg-[#F1F5F9] dark:bg-white/[0.05] text-[#475569] dark:text-[#CBD5E1] hover:bg-[#E2E8F0] dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
            >
              {lang === 'ar' ? 'لاحقاً (إغلاق)' : 'Plus tard'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
