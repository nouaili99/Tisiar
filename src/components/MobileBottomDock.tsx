import React from 'react';
import { FileSearch, Hammer, Plus, Store, Wrench } from 'lucide-react';
import { TranslationBundle } from '../i18n/translations';
import { AppTab, Language } from '../types/marketplace';

interface MobileBottomDockProps {
  lang: Language;
  activeTab: AppTab;
  t: TranslationBundle;
  onSelectTab: (tab: AppTab) => void;
  onStartNewRequest: () => void;
}

export const MobileBottomDock: React.FC<MobileBottomDockProps> = ({
  lang,
  activeTab,
  t,
  onSelectTab,
  onStartNewRequest,
}) => {
  const leftItems: { id: AppTab; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'buyer', label: t.nav.buyer, icon: Wrench },
    { id: 'quotes', label: t.nav.quotes, icon: FileSearch },
  ];

  const rightItems: { id: AppTab; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'mechanics', label: t.nav.mechanics, icon: Hammer },
    { id: 'merchant', label: t.nav.merchant, icon: Store },
  ];

  const renderTab = (item: { id: AppTab; label: string; icon: React.FC<{ className?: string }> }) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectTab(item.id)}
        aria-current={isActive ? 'page' : undefined}
        className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors duration-150 active:scale-[0.94] cursor-pointer ${
          isActive
            ? 'text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
            : 'text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#1B1B1B] dark:hover:text-white'
        }`}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute top-0 inset-x-3 h-[2.5px] rounded-b-full bg-[#0067C0] dark:bg-[#4CC2FF]"
          />
        )}
        <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
        <span className="text-[11px] leading-none truncate max-w-[74px]">
          {item.label}
        </span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Mobile Navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 fluent-acrylic border-t border-[#E2E8F0] dark:border-white/[0.1] pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(0,0,0,0.04)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.35)]"
    >
      <div className="grid grid-cols-5 items-center h-[60px] px-1">
        {leftItems.map(renderTab)}

        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={onStartNewRequest}
            aria-label={t.nav.newRequest}
            className="btn-primary !w-11 !h-11 !min-h-0 !p-0 !rounded-2xl"
            title={lang === 'ar' ? 'طلب قطعة جديدة' : 'Nouvelle demande'}
          >
            <Plus className="w-5 h-5 stroke-[2.6]" />
          </button>
        </div>

        {rightItems.map(renderTab)}
      </div>
    </nav>
  );
};
