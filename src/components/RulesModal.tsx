import React from 'react';
import { CheckSquare, FileText, ShieldCheck, X } from 'lucide-react';
import { TranslationBundle } from '../i18n/translations';
import { Language } from '../types/marketplace';

interface RulesModalProps {
  lang: Language;
  t: TranslationBundle;
  isOpen: boolean;
  onClose: () => void;
  onAccept?: () => void;
  requireAcceptance?: boolean;
  accepted?: boolean;
  onToggleAccepted?: (val: boolean) => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({
  lang,
  t,
  isOpen,
  onClose,
  onAccept,
  requireAcceptance = false,
  accepted = false,
  onToggleAccepted,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto fluent-card rounded-2xl bg-white dark:bg-[#242424] p-6 sm:p-8 space-y-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {t.rulesModal.title}
              </h2>
              <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5">
                {t.rulesModal.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4 text-xs sm:text-sm text-[#3F3F46] dark:text-[#D4D4D8] leading-relaxed">
          <div className="p-4 rounded-xl bg-black/[0.02] dark:bg-white/[0.025] border border-[#E2E8F0] dark:border-white/[0.08] space-y-3">
            <p>{t.rulesModal.terms1}</p>
            <p>{t.rulesModal.terms2}</p>
            <p>{t.rulesModal.terms3}</p>
            <p>{t.rulesModal.terms4}</p>
          </div>

          {requireAcceptance && onToggleAccepted && (
            <label className="flex items-center gap-3 p-3.5 rounded-xl border border-[#0067C0]/30 dark:border-[#4CC2FF]/35 bg-[#0067C0]/[0.05] dark:bg-[#4CC2FF]/[0.08] cursor-pointer">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => onToggleAccepted(e.target.checked)}
                className="w-4 h-4 accent-[#0067C0] rounded"
              />
              <span className="text-xs sm:text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {t.rulesModal.agreeCheckbox}
              </span>
            </label>
          )}
        </div>

        <div className="pt-4 border-t border-[#E2E8F0] dark:border-white/[0.08] flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-5 rounded-lg text-xs sm:text-sm font-semibold bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] text-white dark:text-[#0B192C]"
          >
            {lang === 'ar' ? 'إغلاق ومتابعة' : 'Fermer & Continuer'}
          </button>
        </div>
      </div>
    </div>
  );
};
