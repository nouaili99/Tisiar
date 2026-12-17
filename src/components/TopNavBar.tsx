import React from 'react';
import { Globe, Moon, Sun } from 'lucide-react';
import { AppTab, Language, ThemeMode } from '../types/marketplace';
import { TranslationBundle } from '../i18n/translations';
import { QitaLogoMark } from './BrandMark';
import { PWAInstallControl } from './PWAInstallControl';

interface TopNavBarProps {
  lang: Language;
  theme: ThemeMode;
  activeTab: AppTab;
  t: TranslationBundle;
  onSelectTab: (tab: AppTab) => void;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onStartNewRequest: () => void;
  onOpenRulesModal: () => void;
  onOpenPwaModal: () => void;
}

export const TopNavBar: React.FC<TopNavBarProps> = ({
  lang,
  theme,
  activeTab,
  t,
  onSelectTab,
  onToggleLanguage,
  onToggleTheme,
  onStartNewRequest,
  onOpenRulesModal,
  onOpenPwaModal,
}) => {
  const navItems: { id: AppTab; label: string }[] = [
    { id: 'buyer', label: t.nav.buyer },
    { id: 'quotes', label: t.nav.quotes },
    { id: 'mechanics', label: t.nav.mechanics },
    { id: 'merchant', label: t.nav.merchant },
  ];

  const handleNavClick = (tab: AppTab) => {
    onSelectTab(tab);
  };

  return (
    <header className="sticky top-0 z-40 fluent-acrylic border-b border-[#E2E8F0] dark:border-white/[0.08]">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-6">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleNavClick('buyer')}
          className="flex items-center gap-2.5 sm:gap-3 text-start group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0067C0] dark:focus-visible:ring-[#4CC2FF] rounded-lg px-1 py-1 min-w-0 shrink"
        >
          <QitaLogoMark className="w-8 h-8 sm:w-10 sm:h-10 shrink-0 drop-shadow-sm" />
          <div className="flex flex-col min-w-0">
            <span className="text-sm sm:text-base font-bold tracking-tight text-[#1B1B1B] dark:text-[#F5F5F5] leading-tight truncate">
              {t.brandName}
            </span>
            <span className="hidden sm:block text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] leading-none mt-0.5 truncate">
              {lang === 'ar' ? 'سوق قطع الغيار المستعملة والفيراي · 24 ولاية' : 'Pièces auto d’occasion & Ferraille · 24 gouv.'}
            </span>
          </div>
        </button>

        {/* Zone 2: Clean single-line text navigation links (Desktop) */}
        <nav
          aria-label="Primary Navigation"
          className="hidden md:flex items-center gap-5 lg:gap-7 text-sm font-medium shrink-0"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`relative py-5 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0067C0] dark:focus-visible:ring-[#4CC2FF] rounded ${
                  isActive
                    ? 'text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                    : 'text-[#525252] dark:text-[#B3B3B3] hover:text-[#1B1B1B] dark:hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 inset-x-0 h-[2.5px] rounded-full bg-[#0067C0] dark:bg-[#4CC2FF]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Language, Theme, PWA Install & Primary CTA */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenRulesModal}
            className="hidden lg:inline-flex items-center justify-center h-9 px-3 text-xs font-medium rounded-lg border border-[#E2E8F0] dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.04] text-[#1B1B1B] dark:text-[#F5F5F5] hover:bg-white dark:hover:bg-white/[0.09] transition-colors whitespace-nowrap shrink-0"
          >
            {t.rulesModal.aboutBtn}
          </button>

          <PWAInstallControl lang={lang} onOpenModal={onOpenPwaModal} />

          <button
            type="button"
            onClick={onToggleLanguage}
            aria-label={lang === 'ar' ? 'Passer en Français' : 'التبديل إلى العربية'}
            className="h-9 min-w-[44px] px-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-lg border border-[#E2E8F0] dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.04] text-[#1B1B1B] dark:text-[#F5F5F5] hover:bg-white dark:hover:bg-white/[0.09] transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0067C0] dark:focus-visible:ring-[#4CC2FF]"
          >
            <Globe className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
            <span>{lang === 'ar' ? 'FR' : 'عربي'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? t.theme.toDark : t.theme.toLight}
            title={theme === 'light' ? t.theme.toDark : t.theme.toLight}
            className="h-9 w-9 min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.04] text-[#1B1B1B] dark:text-[#F5F5F5] hover:bg-white dark:hover:bg-white/[0.09] transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0067C0] dark:focus-visible:ring-[#4CC2FF]"
          >
            {theme === 'light' ? (
              <Moon className="w-4 h-4" />
            ) : (
              <Sun className="w-4 h-4 text-[#E5BD4B]" />
            )}
          </button>

          <button
            type="button"
            onClick={onStartNewRequest}
            className="hidden sm:inline-flex items-center justify-center h-9 px-4 text-xs font-semibold rounded-lg bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] dark:hover:bg-[#70CEFF] text-white dark:text-[#0B192C] transition-colors duration-150 shadow-xs whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0067C0] dark:focus-visible:ring-[#4CC2FF]"
          >
            {t.nav.newRequest}
          </button>
        </div>
      </div>
    </header>
  );
};
