import React, { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../types/marketplace';

export const PWAInstallControl: React.FC<{ lang: Language }> = ({ lang }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleUniversalInstall = () => {
    if (isInstallable) {
      install();
    } else {
      alert(
        lang === 'ar'
          ? 'لتثبيت تطبيق تيكسيار (Texiar): افتح قائمة المتصفح (⋮ أو ⇧) واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'
          : 'Pour installer Texiar : ouvrez le menu de votre navigateur et choisissez "Installer l\'application" ou "Ajouter à l\'écran d\'accueil".'
      );
    }
  };

  return (
    <button
      type="button"
      onClick={handleUniversalInstall}
      className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold border border-[#0067C0]/40 dark:border-[#4CC2FF]/45 bg-[#0067C0] text-white dark:bg-[#4CC2FF] dark:text-[#0B192C] hover:bg-[#005A9E] dark:hover:bg-[#70CEFF] transition-colors whitespace-nowrap shrink-0 shadow-xs"
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span>
        {lang === 'ar' ? 'تثبيت التطبيق' : 'Installer l’App'}
      </span>
    </button>
  );

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold border border-[#0067C0]/30 dark:border-[#4CC2FF]/35 bg-[#0067C0]/[0.08] dark:bg-[#4CC2FF]/[0.12] text-[#0067C0] dark:text-[#4CC2FF] whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>{lang === 'ar' ? 'تثبيت آيفون' : 'App iOS'}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm fluent-card rounded-2xl p-6 space-y-4 bg-white dark:bg-[#2C2C2C]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {lang === 'ar' ? 'تثبيت قطعة تونس على الآيفون' : "Installer Qit'a TN sur iPhone"}
                  </h3>
                  <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5">
                    {lang === 'ar'
                      ? 'يعمل كتطبيق مستقل بملء الشاشة عبر Safari'
                      : 'Expérience plein écran native via Safari'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="space-y-3 text-sm text-[#3F3F46] dark:text-[#D4D4D8]">
                <li className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
                    <Share className="w-4 h-4" />
                  </span>
                  <span>
                    {lang === 'ar'
                      ? '1. اضغط على زر المشاركة (Share) أسفل شريط Safari.'
                      : '1. Appuyez sur le bouton Partager en bas de Safari.'}
                  </span>
                </li>
                <li className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
                    <PlusSquare className="w-4 h-4" />
                  </span>
                  <span>
                    {lang === 'ar'
                      ? '2. مرر للأسفل واختر «إضافة إلى الشاشة الرئيسية».'
                      : "2. Faites défiler et choisissez « Sur l'écran d'accueil »."}
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full h-11 rounded-lg text-sm font-semibold bg-[#0067C0] dark:bg-[#4CC2FF] text-white dark:text-[#0B192C]"
              >
                {lang === 'ar' ? 'فهمت' : 'Compris'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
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
