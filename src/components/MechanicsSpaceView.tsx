import React, { useMemo, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  ExternalLink,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Star,
  Wrench,
  X,
} from 'lucide-react';
import { FounderCardModal } from './FounderCardModal';
import { getTelegramUrl, getWhatsAppUrl, useAppSettings } from '../context/SettingsContext';
import { getPlatformShortUrl } from '../services/shortLinkService';
import {
  CAR_BRANDS,
  TUNISIA_GOVERNORATES,
  getBrandById,
  getGovernorateLabel,
} from '../data/tunisiaCatalog';
import { TranslationBundle } from '../i18n/translations';
import {
  CreateMechanicInput,
  Language,
  MechanicServiceType,
  MechanicWorkshop,
  Merchant,
} from '../types/marketplace';

const ALL_MECHANIC_SERVICES: MechanicServiceType[] = [
  'general_mechanics',
  'diagnostics_scanner',
  'auto_electric',
  'ac_cooling',
  'suspension_brakes',
  'bodywork',
  'pre_purchase_check',
  'roadside_sos',
];

interface MechanicsSpaceViewProps {
  lang: Language;
  t: TranslationBundle;
  mechanics: MechanicWorkshop[];
  merchants?: Merchant[];
  onRegisterMechanic: (input: CreateMechanicInput) => void;
  onOrderPartAsMechanic: (workshop?: MechanicWorkshop) => void;
}

export const MechanicsSpaceView: React.FC<MechanicsSpaceViewProps> = ({
  lang,
  t,
  mechanics,
  merchants = [],
  onRegisterMechanic,
  onOrderPartAsMechanic,
}) => {
  const { settings: liveSettings } = useAppSettings();
  const [searchQuery, setSearchQuery] = useState('');
  const [govFilter, setGovFilter] = useState('all');
  const [brandFilter, setBrandFilter] = useState('all');
  const [serviceFilter, setServiceFilter] = useState<'all' | MechanicServiceType>('all');
  const [onlyDiagnostic, setOnlyDiagnostic] = useState(false);
  const [onlyRoadside, setOnlyRoadside] = useState(false);

  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [submissionSuccess, setSubmissionSuccess] = useState(false);
  const [founderCardOpen, setFounderCardOpen] = useState(false);
  const [lastRegisteredPartner, setLastRegisteredPartner] = useState<{
    name: string;
    govId: string;
  } | null>(null);
  const [contactWorkshop, setContactWorkshop] = useState<MechanicWorkshop | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Registration form state
  const [workshopNameAr, setWorkshopNameAr] = useState('');
  const [workshopNameFr, setWorkshopNameFr] = useState('');
  const [regGovId, setRegGovId] = useState('tunis');
  const [regDistrict, setRegDistrict] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regFiscal, setRegFiscal] = useState('');
  const [regBrands, setRegBrands] = useState<string[]>(['peugeot', 'renault', 'volkswagen']);
  const [regServices, setRegServices] = useState<MechanicServiceType[]>([
    'general_mechanics',
    'diagnostics_scanner',
  ]);
  const [regHasDiag, setRegHasDiag] = useState(true);
  const [regHasSos, setRegHasSos] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  const verifiedMechanics = useMemo(
    () => mechanics.filter((m) => m.verificationStatus === 'verified'),
    [mechanics]
  );

  const filteredMechanics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return verifiedMechanics.filter((m) => {
      if (govFilter !== 'all' && m.governorateId !== govFilter) return false;
      if (brandFilter !== 'all' && !m.specialtyBrands.includes(brandFilter)) return false;
      if (serviceFilter !== 'all' && !m.services.includes(serviceFilter)) return false;
      if (onlyDiagnostic && !m.hasDiagnosticTool) return false;
      if (onlyRoadside && !m.emergencyRoadside) return false;
      if (q) {
        const govLabelAr = getGovernorateLabel(m.governorateId, 'ar');
        const govLabelFr = getGovernorateLabel(m.governorateId, 'fr');
        const hay = `${m.workshopNameAr} ${m.workshopNameFr} ${m.districtAr} ${m.districtFr} ${govLabelAr} ${govLabelFr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    verifiedMechanics,
    govFilter,
    brandFilter,
    serviceFilter,
    onlyDiagnostic,
    onlyRoadside,
    searchQuery,
  ]);

  const handleToggleBrand = (id: string) => {
    setRegBrands((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 8) return prev;
      return [...prev, id];
    });
  };

  const handleToggleService = (svc: MechanicServiceType) => {
    setRegServices((prev) =>
      prev.includes(svc) ? prev.filter((item) => item !== svc) : [...prev, svc]
    );
  };

  const handleSubmitRegistration = (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    const digits = regPhone.replace(/\D/g, '');
    if (workshopNameAr.trim().length < 2 || digits.length < 8 || regServices.length === 0) {
      setRegError(t.mechanics.validationError);
      return;
    }

    const formattedPhone = digits.startsWith('216')
      ? `+${digits.slice(0, 3)} ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8, 11)}`
      : `+216 ${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 8)}`;

    onRegisterMechanic({
      workshopNameAr: workshopNameAr.trim(),
      workshopNameFr: workshopNameFr.trim() || workshopNameAr.trim(),
      governorateId: regGovId,
      districtAr: regDistrict.trim() || getGovernorateLabel(regGovId, 'ar'),
      districtFr: regDistrict.trim() || getGovernorateLabel(regGovId, 'fr'),
      specialtyBrands: regBrands.length > 0 ? regBrands : ['peugeot', 'renault'],
      services: regServices,
      phone: formattedPhone.trim(),
      whatsapp: digits.startsWith('216') ? digits : `216${digits}`,
      matriculeFiscal: regFiscal.trim() || 'EN_COURS',
      hasDiagnosticTool: regHasDiag,
      emergencyRoadside: regHasSos,
      verificationStatus: 'pending',
    });

    setLastRegisteredPartner({
      name: workshopNameAr.trim() || workshopNameFr.trim(),
      govId: regGovId,
    });
    setWorkshopNameAr('');
    setWorkshopNameFr('');
    setRegDistrict('');
    setRegPhone('');
    setRegFiscal('');
    setShowRegisterModal(false);
    setSubmissionSuccess(true);
  };

  const handleCopyPhone = (phone: string) => {
    navigator.clipboard?.writeText(phone).catch(() => {});
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 1800);
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setGovFilter('all');
    setBrandFilter('all');
    setServiceFilter('all');
    setOnlyDiagnostic(false);
    setOnlyRoadside(false);
  };

  const buildWhatsappHref = (workshop: MechanicWorkshop) => {
    const cleanWa = workshop.whatsapp.replace(/\D/g, '');
    const name = lang === 'ar' ? workshop.workshopNameAr : workshop.workshopNameFr;
    const shortUrl = getPlatformShortUrl(liveSettings.custom_promo_url);
    const msg =
      lang === 'ar'
        ? `السلام عليكم ${name}، تواصلت معكم عبر منصة Texiar بخصوص خدمة ميكانيك / تركيب قطعة غيار: ${shortUrl}`
        : `Bonjour ${name}, je vous contacte via Texiar (${shortUrl}) concernant un diagnostic ou le montage d'une pièce.`;
    return `https://wa.me/${cleanWa}?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Header Banner */}
      <section className="fluent-card rounded-xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-3xl">
          <p className="text-xs sm:text-sm font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
            {t.mechanics.kicker}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {t.mechanics.title}
          </h1>
          <p className="text-sm text-[#5C5C5C] dark:text-[#A3A3A3] leading-relaxed">
            {t.mechanics.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setFounderCardOpen(true)}
            className="h-11 px-4 inline-flex items-center gap-2 rounded-lg text-sm font-semibold border border-[#D4DBE4] dark:border-white/[0.12] bg-white/75 dark:bg-white/[0.04] text-[#1B1B1B] dark:text-[#F5F5F5] hover:bg-white dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Award className="w-4 h-4 text-[#C59B27]" />
            <span>{lang === 'ar' ? 'بطاقة الشريك المؤسس' : 'Carte Fondateur'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOrderPartAsMechanic()}
            className="h-11 px-5 inline-flex items-center gap-2 rounded-lg text-sm font-semibold border border-[#D4DBE4] dark:border-white/[0.12] bg-white/75 dark:bg-white/[0.04] text-[#1B1B1B] dark:text-[#F5F5F5] hover:bg-white dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap"
          >
            <Wrench className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <span>{t.mechanics.orderPartForWorkshopBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSubmissionSuccess(false);
              setShowRegisterModal(true);
            }}
            className="btn-primary h-11 px-5 text-sm"
          >
            <Plus className="w-4 h-4" />
            <span>{t.mechanics.registerWorkshopBtn}</span>
          </button>
        </div>
      </section>

      {/* Pending Submission Confirmation Notice */}
      {submissionSuccess && (
        <div className="fluent-card rounded-xl p-4 sm:p-5 border border-[#0F7B0F]/30 bg-[#0F7B0F]/[0.06] dark:bg-[#6CCB5F]/[0.08] flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0 mt-0.5" />
            <div className="space-y-2">
              <h2 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {t.mechanics.pendingNoticeTitle}
              </h2>
              <p className="text-xs sm:text-sm text-[#3F3F46] dark:text-[#D4D4D8]">
                {t.mechanics.pendingNoticeDesc}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={getWhatsAppUrl(
                    liveSettings.whatsapp_number,
                    `مرحباً فريق Texiar، قمت بتسجيل ورشة ميكانيك جديدة على المنصة وأرغب في تأكيد التوثيق: ${getPlatformShortUrl(liveSettings.custom_promo_url)}`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 bg-gradient-to-b from-[#22C55E] to-[#15803D] hover:from-[#16A34A] hover:to-[#166534] text-white"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{lang === 'ar' ? 'تأكيد عبر واتساب' : 'WhatsApp'}</span>
                </a>
                <a
                  href={getTelegramUrl(
                    liveSettings.telegram_handle,
                    `مرحباً فريق Texiar (${liveSettings.telegram_handle})، قمت بتسجيل ورشة ميكانيك جديدة على المنصة وأرغب في تأكيد التوثيق: ${getPlatformShortUrl(liveSettings.custom_promo_url)}`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-crystal-soft !min-h-[32px] h-8 !px-3 rounded-lg text-xs inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? `تليغرام ${liveSettings.telegram_handle}`
                      : `Telegram ${liveSettings.telegram_handle}`}
                  </span>
                </a>
                <button
                  type="button"
                  onClick={() => setFounderCardOpen(true)}
                  className="h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 bg-[#0067C0] hover:bg-[#0056A3] text-white cursor-pointer"
                >
                  <Award className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'تنزيل بطاقة «شريك مؤسس» لورشتك'
                      : 'Télécharger votre Carte Fondateur'}
                  </span>
                </button>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubmissionSuccess(false)}
            className="p-1.5 rounded-lg text-[#5C5C5C] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <section className="fluent-card rounded-xl p-4 sm:p-5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#71717A] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.mechanics.searchPlaceholder}
              className="w-full h-10 ps-9 pe-3 text-xs sm:text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
            />
          </div>

          <select
            value={govFilter}
            onChange={(e) => setGovFilter(e.target.value)}
            className="h-10 px-3 text-xs sm:text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
          >
            <option value="all">{t.mechanics.filterAllGovs}</option>
            {TUNISIA_GOVERNORATES.map((gov) => (
              <option key={gov.id} value={gov.id}>
                {gov[lang]}
              </option>
            ))}
          </select>

          <select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="h-10 px-3 text-xs sm:text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
          >
            <option value="all">{t.mechanics.filterAllBrands}</option>
            {CAR_BRANDS.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {lang === 'ar' ? `${brand.arName} (${brand.name})` : brand.name}
              </option>
            ))}
          </select>

          <select
            value={serviceFilter}
            onChange={(e) => setServiceFilter(e.target.value as 'all' | MechanicServiceType)}
            className="h-10 px-3 text-xs sm:text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
          >
            <option value="all">{t.mechanics.filterAllServices}</option>
            {ALL_MECHANIC_SERVICES.map((svc) => (
              <option key={svc} value={svc}>
                {t.mechanics.services[svc]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyDiagnostic((v) => !v)}
              className={`h-8 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium border transition-colors ${
                onlyDiagnostic
                  ? 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                  : 'border-[#E2E8F0] dark:border-white/[0.1] text-[#525252] dark:text-[#B3B3B3]'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>{t.mechanics.filterDiagnosticOnly}</span>
            </button>

            <button
              type="button"
              onClick={() => setOnlyRoadside((v) => !v)}
              className={`h-8 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium border transition-colors ${
                onlyRoadside
                  ? 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                  : 'border-[#E2E8F0] dark:border-white/[0.1] text-[#525252] dark:text-[#B3B3B3]'
              }`}
            >
              <Siren className="w-3.5 h-3.5" />
              <span>{t.mechanics.filterEmergencyOnly}</span>
            </button>
          </div>

          <div className="text-xs font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3]">
            <strong className="text-[#1B1B1B] dark:text-white">{filteredMechanics.length}</strong>{' '}
            {t.mechanics.workshopsCount}
          </div>
        </div>
      </section>

      {/* Workshops Grid or Clean Empty State */}
      {filteredMechanics.length === 0 ? (
        <section className="fluent-card rounded-xl p-8 sm:p-12 text-center max-w-2xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] mx-auto flex items-center justify-center">
            <Wrench className="w-6 h-6" />
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {t.mechanics.emptyTitle}
          </h2>
          <p className="text-sm text-[#5C5C5C] dark:text-[#A3A3A3] leading-relaxed">
            {verifiedMechanics.length === 0 ? t.mechanics.emptyDesc : t.mechanics.emptyFilterDesc}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {verifiedMechanics.length > 0 && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="h-10 px-4 rounded-lg text-xs font-semibold border border-[#D4DBE4] dark:border-white/[0.12] hover:bg-black/[0.03] dark:hover:bg-white/[0.06]"
              >
                {t.mechanics.resetFilters}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowRegisterModal(true)}
              className="btn-primary h-10 px-5 text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.mechanics.registerWorkshopBtn}</span>
            </button>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredMechanics.map((workshop) => {
            const name = lang === 'ar' ? workshop.workshopNameAr : workshop.workshopNameFr;
            const district = lang === 'ar' ? workshop.districtAr : workshop.districtFr;
            const govLabel = getGovernorateLabel(workshop.governorateId, lang);

            return (
              <article
                key={workshop.id}
                className="fluent-card rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Title + Verified + Rating */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5] truncate">
                        {name}
                      </h3>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                        <MapPin className="w-3.5 h-3.5 shrink-0 text-[#0067C0] dark:text-[#4CC2FF]" />
                        <span className="truncate">
                          {govLabel} · {district}
                        </span>
                      </div>
                    </div>

                    <div className="text-end shrink-0">
                      <div className="inline-flex items-center gap-1 text-xs font-mono-tabular font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        <Star className="w-3.5 h-3.5 fill-[#C59B27] text-[#C59B27]" />
                        <span>{workshop.rating.toFixed(1)}</span>
                      </div>
                      <div className="text-[11px] font-semibold text-[#0F7B0F] dark:text-[#6CCB5F] inline-flex items-center gap-1 justify-end mt-0.5 block">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{t.mechanics.verifiedBadge}</span>
                      </div>
                    </div>
                  </div>

                  {/* Services & Capabilities (unboxed middot-separated) */}
                  <div className="border-t border-[#E2E8F0] dark:border-white/[0.08] pt-3 space-y-2 text-xs">
                    <div className="text-[#3F3F46] dark:text-[#D4D4D8] leading-relaxed">
                      {workshop.services.map((svc) => t.mechanics.services[svc]).join(' · ')}
                    </div>

                    {(workshop.hasDiagnosticTool || workshop.emergencyRoadside) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-[#0067C0] dark:text-[#4CC2FF]">
                        {workshop.hasDiagnosticTool && (
                          <span className="inline-flex items-center gap-1">
                            <Cpu className="w-3.5 h-3.5" />
                            {t.mechanics.diagnosticLabel}
                          </span>
                        )}
                        {workshop.emergencyRoadside && (
                          <span className="inline-flex items-center gap-1 text-[#B45309] dark:text-[#FBBF24]">
                            <Siren className="w-3.5 h-3.5" />
                            {t.mechanics.roadsideLabel}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                      {workshop.specialtyBrands
                        .map((id) =>
                          lang === 'ar' ? getBrandById(id)?.arName : getBrandById(id)?.name
                        )
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                </div>

                {/* Action Footer */}
                <div className="border-t border-[#E2E8F0] dark:border-white/[0.08] pt-3.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setContactWorkshop(workshop)}
                    className="flex-1 min-w-[110px] min-h-[36px] px-3 py-1.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors text-center"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.mechanics.whatsappBtn}</span>
                  </button>

                  <a
                    href={`tel:${workshop.phone.replace(/\s+/g, '')}`}
                    className="min-h-[36px] px-3 py-1.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold border border-[#D4DBE4] dark:border-white/[0.12] text-[#1B1B1B] dark:text-[#F5F5F5] hover:bg-black/[0.03] dark:hover:bg-white/[0.06] text-center"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.mechanics.callBtn}</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => onOrderPartAsMechanic(workshop)}
                    className="w-full h-9 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] bg-[#0067C0]/[0.07] dark:bg-[#4CC2FF]/[0.1] hover:bg-[#0067C0]/[0.14] dark:hover:bg-[#4CC2FF]/[0.18] transition-colors"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>{t.mechanics.bookOrAskPartBtn}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Workshop Self-Registration Modal */}
      {showRegisterModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowRegisterModal(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto fluent-card rounded-xl bg-[#F8F9FB] dark:bg-[#242424] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-[#E2E8F0] dark:border-white/[0.08] flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {t.mechanics.modalTitle}
                </h2>
                <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5">
                  {t.mechanics.modalSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRegisterModal(false)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitRegistration} className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold">{t.mechanics.nameArLabel}</label>
                  <input
                    type="text"
                    required
                    value={workshopNameAr}
                    onChange={(e) => setWorkshopNameAr(e.target.value)}
                    placeholder={t.mechanics.nameArPlaceholder}
                    className="w-full h-10 px-3 text-xs sm:text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold">{t.mechanics.nameFrLabel}</label>
                  <input
                    type="text"
                    value={workshopNameFr}
                    onChange={(e) => setWorkshopNameFr(e.target.value)}
                    placeholder={t.mechanics.nameFrPlaceholder}
                    className="w-full h-10 px-3 text-xs sm:text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold">{t.mechanics.govLabel}</label>
                  <select
                    value={regGovId}
                    onChange={(e) => setRegGovId(e.target.value)}
                    className="w-full h-10 px-3 text-xs sm:text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                  >
                    {TUNISIA_GOVERNORATES.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g[lang]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold">{t.mechanics.districtLabel}</label>
                  <input
                    type="text"
                    value={regDistrict}
                    onChange={(e) => setRegDistrict(e.target.value)}
                    placeholder={t.mechanics.districtPlaceholder}
                    className="w-full h-10 px-3 text-xs sm:text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold">{t.mechanics.phoneLabel}</label>
                  <div className="relative" dir="ltr">
                    <span className="absolute start-3 top-1/2 -translate-y-1/2 text-xs font-mono-tabular font-semibold text-[#5C5C5C]">
                      +216
                    </span>
                    <input
                      type="tel"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder={t.mechanics.phonePlaceholder}
                      className="w-full h-10 ps-12 pe-3 text-xs sm:text-sm font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold">{t.mechanics.fiscalLabel}</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={regFiscal}
                    onChange={(e) => setRegFiscal(e.target.value)}
                    placeholder="1234567/A/M/000"
                    className="w-full h-10 px-3 text-xs sm:text-sm font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                  />
                </div>
              </div>

              {/* Services */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold">{t.mechanics.servicesLabel}</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ALL_MECHANIC_SERVICES.map((svc) => {
                    const checked = regServices.includes(svc);
                    return (
                      <button
                        key={svc}
                        type="button"
                        onClick={() => handleToggleService(svc)}
                        className={`h-9 px-3 rounded-lg border text-xs font-medium flex items-center justify-between transition-colors ${
                          checked
                            ? 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                            : 'bg-white dark:bg-[#1E1E1E] border-[#D4DBE4] dark:border-white/[0.12]'
                        }`}
                      >
                        <span className="truncate">{t.mechanics.services[svc]}</span>
                        {checked && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Specialty Brands */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold">{t.mechanics.brandsLabel}</label>
                <div className="flex flex-wrap gap-1.5">
                  {CAR_BRANDS.slice(0, 14).map((b) => {
                    const active = regBrands.includes(b.id);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => handleToggleBrand(b.id)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                          active
                            ? 'bg-[#0067C0] border-[#0067C0] text-white'
                            : 'bg-white dark:bg-[#1E1E1E] border-[#D4DBE4] dark:border-white/[0.12]'
                        }`}
                      >
                        {lang === 'ar' ? b.arName : b.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Capabilities Checkboxes */}
              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={regHasDiag}
                    onChange={(e) => setRegHasDiag(e.target.checked)}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                  <span>{t.mechanics.hasDiagCheckbox}</span>
                </label>
                <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={regHasSos}
                    onChange={(e) => setRegHasSos(e.target.checked)}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                  <span>{t.mechanics.hasSosCheckbox}</span>
                </label>
              </div>

              {regError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg bg-[#DC2626]/10 border border-[#DC2626]/25 text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5] flex items-center gap-2"
                >
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{regError}</span>
                </div>
              )}

              <div className="pt-3 border-t border-[#E2E8F0] dark:border-white/[0.08] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
                  className="h-10 px-4 rounded-lg text-xs font-semibold border border-[#D4DBE4] dark:border-white/[0.12]"
                >
                  {t.mechanics.cancel}
                </button>
                <button
                  type="submit"
                  className="btn-primary h-10 px-5 text-xs"
                >
                  {t.mechanics.submitRegister}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Direct Contact Modal */}
      {contactWorkshop && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setContactWorkshop(null)}
        >
          <div
            className="w-full max-w-md fluent-card rounded-xl bg-[#F8F9FB] dark:bg-[#242424] p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar'
                    ? contactWorkshop.workshopNameAr
                    : contactWorkshop.workshopNameFr}
                </h3>
                <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5">
                  {getGovernorateLabel(contactWorkshop.governorateId, lang)} ·{' '}
                  {lang === 'ar' ? contactWorkshop.districtAr : contactWorkshop.districtFr}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setContactWorkshop(null)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white dark:bg-[#1E1E1E] flex items-center justify-between gap-3">
              <span
                dir="ltr"
                className="text-base font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]"
              >
                {contactWorkshop.phone}
              </span>
              <button
                type="button"
                onClick={() => handleCopyPhone(contactWorkshop.phone)}
                className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold border border-[#D4DBE4] dark:border-white/[0.12] hover:bg-black/[0.04]"
              >
                {copiedPhone ? (
                  <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedPhone ? t.quotes.copied : t.quotes.copyPhone}</span>
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <a
                href={buildWhatsappHref(contactWorkshop)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 h-10 inline-flex items-center justify-center gap-2 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{t.mechanics.whatsappBtn}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={`tel:${contactWorkshop.phone.replace(/\s+/g, '')}`}
                className="btn-primary flex-1 h-10 text-xs"
              >
                <Phone className="w-4 h-4" />
                <span>{t.mechanics.callBtn}</span>
              </a>
            </div>
          </div>
        </div>
      )}

      <FounderCardModal
        open={founderCardOpen}
        onClose={() => setFounderCardOpen(false)}
        lang={lang}
        merchants={merchants}
        mechanics={mechanics}
        initialName={lastRegisteredPartner?.name || ''}
        initialGovernorateId={lastRegisteredPartner?.govId || (govFilter !== 'all' ? govFilter : 'tunis')}
        initialRole="mechanic"
      />
    </div>
  );
};
