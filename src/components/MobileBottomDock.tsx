import React from 'react';
import { FileSearch, Hammer, Store, Wrench } from 'lucide-react';
import { TranslationBundle } from '../i18n/translations';
import { AppTab } from '../types/marketplace';

interface MobileBottomDockProps {
  activeTab: AppTab;
  t: TranslationBundle;
  onSelectTab: (tab: AppTab) => void;
}

export const MobileBottomDock: React.FC<MobileBottomDockProps> = ({
  activeTab,
  t,
  onSelectTab,
}) => {
  const items: { id: AppTab; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'buyer', label: t.nav.buyer, icon: Wrench },
    { id: 'quotes', label: t.nav.quotes, icon: FileSearch },
    { id: 'mechanics', label: t.nav.mechanics, icon: Hammer },
    { id: 'merchant', label: t.nav.merchant, icon: Store },
  ];

  return (
    <nav
      aria-label="Mobile Navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 fluent-acrylic border-t border-[#E2E8F0] dark:border-white/[0.08] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 h-[54px]">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 ${
                isActive
                  ? 'text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                  : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
              }`}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="text-[10px] leading-none truncate max-w-[92px] mt-0.5">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
