import React from 'react';
import { Check, CloudUpload, Palette, Sparkles } from 'lucide-react';
import {
  PLATFORM_ICON_OPTIONS,
  PlatformIconId,
  getPlatformIconOption,
} from '../lib/brandIcon';
import { Language } from '../types/marketplace';

interface AdminIconStudioProps {
  lang: Language;
  activeIconId: PlatformIconId;
  isFirebaseAdmin: boolean;
  onSelectIcon: (iconId: PlatformIconId) => void;
}

export const AdminIconStudio: React.FC<AdminIconStudioProps> = ({
  lang,
  activeIconId,
  isFirebaseAdmin,
  onSelectIcon,
}) => {
  const activeOption = getPlatformIconOption(activeIconId);

  return (
    <section className="fluent-card rounded-xl p-6 sm:p-8 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
            <Palette className="w-4 h-4" />
            <span>
              {lang === 'ar'
                ? 'استوديو الهوية البصرية · Windows 11 3D'
                : 'Studio Identité Visuelle · Windows 11 3D'}
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {lang === 'ar'
              ? 'اختيار وتغيير أيقونة المنصة الرسمية'
              : 'Choisir l’icône officielle de la plateforme'}
          </h2>
          <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
            {lang === 'ar'
              ? 'اختر من بين 4 أيقونات ثلاثية الأبعاد عالية الدقة؛ يتم تحديث الشريط العلوي، التذييل، نافذة التثبيت، وأيقونة المتصفح فورًا.'
              : 'Sélectionnez l’une des 4 icônes 3D Fluent ; la barre de navigation, le pied de page, la fenêtre d’installation et le favicon se mettent à jour instantanément.'}
          </p>
        </div>

        <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-black/[0.025] dark:bg-white/[0.04] border border-[#E2E8F0] dark:border-white/[0.08] shrink-0">
          <img
            src={activeOption.src}
            alt=""
            aria-hidden="true"
            className="w-11 h-11 object-contain drop-shadow-md shrink-0"
          />
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-[#0067C0] dark:text-[#4CC2FF] flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              <span>{lang === 'ar' ? 'الأيقونة المفعّلة الآن' : 'Icône active'}</span>
            </div>
            <div className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5] truncate">
              {lang === 'ar' ? activeOption.labelAr : activeOption.labelFr}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {PLATFORM_ICON_OPTIONS.map((option, idx) => {
          const isSelected = option.id === activeIconId;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onSelectIcon(option.id)}
              aria-pressed={isSelected}
              className={`group relative text-start rounded-xl p-4 border transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0067C0] dark:focus-visible:ring-[#4CC2FF] ${
                isSelected
                  ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.1] shadow-sm'
                  : 'border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.025] hover:border-[#0067C0]/45 dark:hover:border-[#4CC2FF]/45 hover:bg-white dark:hover:bg-white/[0.05]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-[11px] font-mono-tabular font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                  #{idx + 1}
                </span>
                {isSelected ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-[#0067C0] dark:bg-[#4CC2FF] text-white dark:text-[#0B192C]">
                    <Check className="w-3 h-3" />
                    <span>{lang === 'ar' ? 'مفعّلة' : 'Active'}</span>
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF] opacity-0 group-hover:opacity-100 transition-opacity">
                    {lang === 'ar' ? 'تفعيل' : 'Appliquer'}
                  </span>
                )}
              </div>

              <div className="h-28 rounded-xl bg-gradient-to-b from-black/[0.025] to-black/[0.05] dark:from-white/[0.03] dark:to-white/[0.01] border border-black/[0.05] dark:border-white/[0.06] flex items-center justify-center p-3 mb-3.5">
                <img
                  src={option.src}
                  alt={lang === 'ar' ? option.labelAr : option.labelFr}
                  draggable={false}
                  className="w-20 h-20 object-contain drop-shadow-md transition-transform duration-200 group-hover:scale-105 select-none"
                />
              </div>

              <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] truncate">
                {lang === 'ar' ? option.labelAr : option.labelFr}
              </h3>
              <p className="mt-1 text-xs text-[#5C5C5C] dark:text-[#A3A3A3] line-clamp-2 leading-relaxed">
                {lang === 'ar' ? option.descAr : option.descFr}
              </p>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2 text-xs text-[#5C5C5C] dark:text-[#A3A3A3] pt-1">
        <CloudUpload
          className={`w-4 h-4 shrink-0 ${
            isFirebaseAdmin
              ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
              : 'text-[#0067C0] dark:text-[#4CC2FF]'
          }`}
        />
        <span>
          {isFirebaseAdmin
            ? lang === 'ar'
              ? 'المزامنة السحابية مفعّلة: اختيار الأيقونة يُحفظ فورًا في السحابة ليظهر لجميع زوار المنصة.'
              : 'Synchronisation cloud active : l’icône choisie est enregistrée pour tous les visiteurs.'
            : lang === 'ar'
              ? 'يُطبّق التغيير فورًا على هذا الجهاز؛ ولحفظه وتعميمه سحابيًا لجميع الزوار اضغط «تأكيد Google لحفظ التعديلات سحابيًا» بالأعلى.'
              : 'Appliquée immédiatement sur cet appareil ; connectez Google Admin ci-dessus pour l’appliquer à tous les visiteurs.'}
        </span>
      </div>
    </section>
  );
};
