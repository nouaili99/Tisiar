import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Camera,
  Check,
  CheckCircle2,
  ImagePlus,
  MapPin,
  MessageCircle,
  Search,
  Send,
  ShieldCheck,
  Star,
  Trash2,
  Truck,
  Upload,
  User,
  Wrench,
} from 'lucide-react';
import { getSafeTelegramGroupUrl, useAppSettings } from '../context/SettingsContext';
import { TELEGRAM_GROUP_URL } from '../config/appConfig';
import {
  BRAND_SAMPLE_VINS,
  CAR_BRANDS,
  COMMON_TUNISIAN_PARTS,
  TUNISIA_GOVERNORATES,
  TUNISIA_REGIONS,
  VEHICLE_YEARS,
  analyzeVin,
  getBrandById,
  getGovernorateLabel,
  getRegionForGovernorate,
} from '../data/tunisiaCatalog';
import { ASSET_IMAGES } from '../data/seedData';
import { TranslationBundle } from '../i18n/translations';
import {
  AdCampaign,
  BuyerRole,
  CreateRequestInput,
  FuelType,
  Governorate,
  Language,
  MechanicWorkshop,
  Merchant,
  PartRequest,
  PreferredCondition,
} from '../types/marketplace';
import { CarBrandGlyph, PartImage } from './BrandMark';
import { SponsoredAdSlot } from './SponsoredAdSlot';
import { AutoExpertChallengeSection } from './AutoExpertChallengeSection';

interface BuyerWizardViewProps {
  lang: Language;
  t: TranslationBundle;
  merchants: Merchant[];
  mechanics?: MechanicWorkshop[];
  verifiedMerchantCount: number;
  avgResponseMinutes: number;
  wizardRef: React.RefObject<HTMLDivElement | null>;
  adCampaigns: AdCampaign[];
  prefillBuyer?: {
    role: BuyerRole;
    name?: string;
    governorateId?: string;
    nonce: number;
  } | null;
  onTrackAdClick: (campaignId: string) => void;
  onCreateRequest: (input: CreateRequestInput) => PartRequest;
  onNavigateToQuotes: (requestId?: string) => void;
  onOpenMechanicsSpace?: () => void;
}

export const BuyerWizardView: React.FC<BuyerWizardViewProps> = ({
  lang,
  t,
  merchants,
  mechanics = [],
  verifiedMerchantCount,
  avgResponseMinutes,
  wizardRef,
  adCampaigns,
  prefillBuyer,
  onTrackAdClick,
  onCreateRequest,
  onNavigateToQuotes,
  onOpenMechanicsSpace,
}) => {
  const { settings: liveSettings } = useAppSettings();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [brandQuery, setBrandQuery] = useState('');
  const [brandId, setBrandId] = useState('peugeot');
  const [model, setModel] = useState('208');
  const [year, setYear] = useState<number>(2020);
  const [fuelType, setFuelType] = useState<FuelType>('essence');
  const [engineSpec, setEngineSpec] = useState('');

  const [partName, setPartName] = useState('');
  const [description, setDescription] = useState('');
  const [vin, setVin] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [preferredCondition, setPreferredCondition] = useState<PreferredCondition>('any');

  const [governorateId, setGovernorateId] = useState('tunis');
  const [buyerRole, setBuyerRole] = useState<BuyerRole>('owner');
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');

  const [selectedRegion, setSelectedRegion] = useState<Governorate['region']>('grand_tunis');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRequest, setSubmittedRequest] = useState<PartRequest | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!prefillBuyer) return;
    setBuyerRole(prefillBuyer.role);
    if (prefillBuyer.name) setBuyerName(prefillBuyer.name);
    if (prefillBuyer.governorateId) {
      setGovernorateId(prefillBuyer.governorateId);
      setSelectedRegion(getRegionForGovernorate(prefillBuyer.governorateId).id);
    }
  }, [prefillBuyer]);

  const selectedBrand = useMemo(() => getBrandById(brandId) ?? CAR_BRANDS[0], [brandId]);
  const vinAnalysis = useMemo(() => analyzeVin(vin), [vin]);
  const targetRegion = useMemo(() => getRegionForGovernorate(governorateId), [governorateId]);

  const filteredBrands = useMemo(() => {
    const q = brandQuery.trim().toLowerCase();
    if (!q) return CAR_BRANDS;
    return CAR_BRANDS.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.arName.includes(q) ||
        b.code.toLowerCase().includes(q)
    );
  }, [brandQuery]);

  const regionGovernorates = useMemo(
    () => TUNISIA_GOVERNORATES.filter((g) => g.region === selectedRegion),
    [selectedRegion]
  );

  const regionMerchants = useMemo(() => {
    const verified = merchants.filter((m) => m.verificationStatus === 'verified');
    const inRegion = verified.filter((m) => {
      const gov = TUNISIA_GOVERNORATES.find((g) => g.id === m.governorateId);
      return gov?.region === selectedRegion;
    });
    return inRegion.length > 0 ? inRegion : verified.slice(0, 3);
  }, [merchants, selectedRegion]);

  const handleSelectBrand = (id: string) => {
    setBrandId(id);
    const found = getBrandById(id);
    if (found && found.models.length > 0) {
      setModel(found.models[0]);
    }
    setErrorMsg(null);
  };

  const handleFileChange = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleNext = () => {
    setErrorMsg(null);
    if (step === 1) {
      if (!brandId || !model.trim()) {
        setErrorMsg(t.wizard.validationRequired);
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (partName.trim().length < 2) {
        setErrorMsg(t.wizard.validationRequired);
        return;
      }
      setStep(3);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const digitsOnly = buyerPhone.replace(/\D/g, '');
    if (buyerName.trim().length < 2 || !governorateId) {
      setErrorMsg(t.wizard.validationRequired);
      return;
    }
    if (digitsOnly.length < 8) {
      setErrorMsg(t.wizard.validationPhone);
      return;
    }

    const formattedPhone = digitsOnly.startsWith('216')
      ? `+${digitsOnly.slice(0, 3)} ${digitsOnly.slice(3, 5)} ${digitsOnly.slice(5, 8)} ${digitsOnly.slice(8, 11)}`
      : `+216 ${digitsOnly.slice(0, 2)} ${digitsOnly.slice(2, 5)} ${digitsOnly.slice(5, 8)}`;

    const created = onCreateRequest({
      brandId,
      model,
      year,
      fuelType,
      engineSpec,
      partName,
      description,
      vin: vinAnalysis.cleaned || undefined,
      photoUrl,
      preferredCondition,
      governorateId,
      buyerName,
      buyerRole,
      buyerPhone: formattedPhone.trim(),
    });

    setSubmittedRequest(created);
  };

  const handleResetWizard = () => {
    setSubmittedRequest(null);
    setStep(1);
    setPartName('');
    setDescription('');
    setVin('');
    setPhotoUrl(undefined);
    setErrorMsg(null);
  };

  const scrollToWizard = () => {
    wizardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handlePickGovernorateFromNetwork = (govId: string) => {
    setGovernorateId(govId);
    const region = getRegionForGovernorate(govId);
    setSelectedRegion(region.id);
    scrollToWizard();
  };

  const NextIcon = lang === 'ar' ? ArrowLeft : ArrowRight;
  const PrevIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  const activeRegionMeta =
    TUNISIA_REGIONS.find((r) => r.id === selectedRegion) ?? TUNISIA_REGIONS[0];

  return (
    <div className="space-y-10 pb-16">
      {/* 1. Architectural Fluent Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 fluent-card rounded-xl p-6 sm:p-9 flex flex-col justify-between">
          <div className="space-y-5">
            <p className="text-xs sm:text-sm font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
              {t.hero.kicker}
            </p>
            <h1
              className="text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-tight text-[#1B1B1B] dark:text-[#F5F5F5] leading-[1.22]"
              style={{ textWrap: 'balance' }}
            >
              {t.hero.title}
            </h1>
            <p className="text-sm sm:text-base text-[#525252] dark:text-[#B5B5B5] leading-relaxed max-w-2xl">
              {t.hero.subtitle}
            </p>
          </div>

          <div className="pt-8 space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={scrollToWizard}
                className="btn-primary min-h-12 h-auto py-2.5 px-5 sm:px-6 text-sm sm:text-[15px]"
              >
                <span>{t.hero.ctaPrimary}</span>
                <NextIcon className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateToQuotes()}
                className="btn-secondary min-h-12 h-auto py-2.5 px-5 text-sm sm:text-[15px]"
              >
                {t.hero.ctaSecondary}
              </button>
            </div>

            {/* Subtle unboxed OEM Part Category Quick Triggers */}
            <div className="pt-4 border-t border-[#E2E8F0] dark:border-white/[0.08] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              <span className="font-semibold text-[#1B1B1B] dark:text-[#E5E5E5]">
                {lang === 'ar' ? 'أكثر القطع طلبًا:' : 'Pièces phares :'}
              </span>
              {COMMON_TUNISIAN_PARTS.slice(0, 4).map((part, idx) => (
                <React.Fragment key={part.fr}>
                  <button
                    type="button"
                    onClick={() => {
                      setPartName(part[lang]);
                      setStep(2);
                      scrollToWizard();
                    }}
                    className="hover:text-[#0067C0] dark:hover:text-[#4CC2FF] hover:underline transition-colors"
                  >
                    {part[lang]}
                  </button>
                  {idx < 3 && <span aria-hidden="true">·</span>}
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 fluent-card rounded-xl overflow-hidden relative min-h-[280px] lg:min-h-full">
          <PartImage
            src={ASSET_IMAGES.hero}
            alt={t.brandName}
            className="w-full h-full object-cover lg:h-full"
            fallbackLabel={t.brandName}
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-5 text-white">
            <div className="flex items-center gap-2 text-xs font-medium text-white/95">
              <ShieldCheck className="w-4 h-4 text-[#6CCB5F] shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'قطع أصلية OEM · تجاري درجة أولى · فيراي أوروبي معتمد'
                  : 'Pièces OEM · Adaptable certifié · Ferraille pro contrôlée'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Full-Width 4-Column Trust & Quantitative Proof Strip */}
      <section className="fluent-card rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#E2E8F0] dark:divide-white/[0.08] rtl:divide-x-reverse">
        <div className="p-5 sm:p-6">
          <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
            {verifiedMerchantCount > 0 ? `${verifiedMerchantCount}+` : '0'}
          </div>
          <div className="mt-1 text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
            {t.hero.stats.merchants}
          </div>
        </div>
        <div className="p-5 sm:p-6">
          <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
            24
          </div>
          <div className="mt-1 text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
            {t.hero.stats.governorates}
          </div>
        </div>
        <div className="p-5 sm:p-6">
          <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-[#0067C0] dark:text-[#4CC2FF]">
            {avgResponseMinutes}{' '}
            <span className="text-base font-semibold">{t.hero.statValues.responseUnit}</span>
          </div>
          <div className="mt-1 text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
            {t.hero.stats.responseTime}
          </div>
        </div>
        <div className="p-5 sm:p-6">
          <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-[#0F7B0F] dark:text-[#6CCB5F]">
            100%
          </div>
          <div className="mt-1 text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
            {t.hero.stats.vinMatch}
          </div>
        </div>
      </section>

      {/* 3. Studio Request Workspace: 3-Step Wizard + Live Vehicle & VIN Compatibility Dossier */}
      <section ref={wizardRef} className="scroll-mt-24 grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Main Wizard Card (8 cols) */}
        <div className="xl:col-span-8 fluent-card rounded-xl overflow-hidden">
          <div className="px-4 py-5 sm:px-8 sm:py-6 border-b border-[#E2E8F0] dark:border-white/[0.08] flex flex-col gap-4">
            <div className="min-w-0">
              <h2 className="text-xl sm:text-2xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {t.wizard.sectionTitle}
              </h2>
              <p className="mt-1 text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
                {t.wizard.sectionSubtitle}
              </p>
            </div>

            {!submittedRequest && (
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 w-full min-w-0">
                {[
                  { num: 1 as const, label: t.wizard.step1 },
                  { num: 2 as const, label: t.wizard.step2 },
                  { num: 3 as const, label: t.wizard.step3 },
                ].map((s) => {
                  const isCurrent = step === s.num;
                  const isCompleted = step > s.num;
                  return (
                    <button
                      key={s.num}
                      type="button"
                      onClick={() => setStep(s.num)}
                      className={`w-full min-w-0 inline-flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-2 sm:px-3 py-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer ${
                        isCurrent
                          ? 'btn-crystal-active'
                          : isCompleted
                            ? 'bg-[#0F7B0F]/10 dark:bg-[#6CCB5F]/15 text-[#0F7B0F] dark:text-[#6CCB5F]'
                            : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#1B1B1B] dark:hover:text-white'
                      }`}
                    >
                      <span className="font-mono-tabular shrink-0 leading-none">
                        {isCompleted ? <Check className="w-3.5 h-3.5" /> : `0${s.num}`}
                      </span>
                      <span className="truncate max-w-full leading-tight">{s.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {submittedRequest ? (
            <div className="p-8 sm:p-12 text-center max-w-2xl mx-auto space-y-6">
              <div className="w-14 h-14 rounded-xl bg-[#0F7B0F]/10 dark:bg-[#6CCB5F]/15 text-[#0F7B0F] dark:text-[#6CCB5F] mx-auto flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-2">
                <p className="text-xs font-mono-tabular font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                  {submittedRequest.referenceCode}
                </p>
                <h3 className="text-2xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {t.wizard.submittedTitle}
                </h3>
                <p className="text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {t.wizard.submittedDesc}
                </p>
              </div>

              <div className="py-4 px-5 rounded-lg border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] text-sm text-[#3F3F46] dark:text-[#D4D4D8] flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                <span className="font-semibold text-[#1B1B1B] dark:text-white">
                  {getBrandById(submittedRequest.brandId)?.name} {submittedRequest.model}{' '}
                  {submittedRequest.year}
                </span>
                <span aria-hidden="true">·</span>
                <span>{submittedRequest.partName}</span>
                <span aria-hidden="true">·</span>
                <span>{getGovernorateLabel(submittedRequest.governorateId, lang)}</span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigateToQuotes(submittedRequest.id)}
                  className="btn-primary h-11 px-5 max-w-full justify-center text-sm"
                >
                  <span className="truncate">{t.wizard.viewQuotesBtn}</span>
                  <NextIcon className="w-4 h-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={handleResetWizard}
                  className="btn-secondary h-11 px-5 max-w-full justify-center text-sm"
                >
                  <span className="truncate">{t.wizard.createAnotherBtn}</span>
                </button>
                {(() => {
                  const summary = [
                    "طلب قطعة غيار جديد — Texiar",
                    `المرجع: ${submittedRequest.referenceCode}`,
                    `الماركة: ${getBrandById(submittedRequest.brandId)?.name ?? submittedRequest.brandId}`,
                    `الموديل: ${submittedRequest.model}`,
                    `السنة: ${submittedRequest.year}`,
                    `القطعة المطلوبة: ${submittedRequest.partName}`,
                    `الولاية: ${getGovernorateLabel(submittedRequest.governorateId, 'ar')}`,
                    `رقم الشاسيه (VIN): ${submittedRequest.vin || 'غير محدد'}`,
                  ].join('\n');
                  return (
                    <>
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(summary)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-11 px-5 max-w-full justify-center text-sm font-bold inline-flex items-center gap-2 rounded-xl bg-gradient-to-b from-[#22C55E] to-[#15803D] hover:from-[#16A34A] hover:to-[#166534] text-white border border-white/25 shadow-md shadow-[#16A34A]/25 transition-all"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          {lang === 'ar'
                            ? 'مشاركة الطلب عبر واتساب'
                            : 'Partager via WhatsApp'}
                        </span>
                      </a>
                      <a
                        href={
                          getSafeTelegramGroupUrl(liveSettings.telegram_group_url) ||
                          TELEGRAM_GROUP_URL
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-crystal-active h-11 px-5 max-w-full justify-center text-sm inline-flex items-center gap-2 rounded-xl"
                      >
                        <Send className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          {lang === 'ar'
                            ? 'انضم لTexiar Club على تليغرام'
                            : 'Rejoindre le Club Texiar (Telegram)'}
                        </span>
                      </a>
                    </>
                  );
                })()}
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-7">
              {/* STEP 1: VEHICLE */}
              {step === 1 && (
                <div className="space-y-6">
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <label className="text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {t.wizard.brandLabel}
                      </label>
                      <div className="relative w-full sm:w-72">
                        <Search className="w-4 h-4 text-[#71717A] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                        <input
                          type="text"
                          value={brandQuery}
                          onChange={(e) => setBrandQuery(e.target.value)}
                          placeholder={t.wizard.brandSearchPlaceholder}
                          className="w-full h-9 ps-9 pe-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] placeholder:text-[#8A8A8A] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8 gap-2">
                      {filteredBrands.map((brand) => {
                        const isSelected = brand.id === brandId;
                        return (
                          <button
                            key={brand.id}
                            type="button"
                            onClick={() => handleSelectBrand(brand.id)}
                            className={`h-[74px] min-w-0 overflow-hidden px-2 rounded-lg border flex flex-col items-center justify-center gap-1.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0067C0] dark:focus-visible:ring-[#4CC2FF] ${
                              isSelected
                                ? 'btn-crystal-active'
                                : 'bg-white/75 dark:bg-white/[0.03] border-[#E2E8F0] dark:border-white/[0.08] text-[#1B1B1B] dark:text-[#E5E5E5] hover:border-[#0067C0]/50 dark:hover:border-[#4CC2FF]/50 hover:bg-white dark:hover:bg-white/[0.06]'
                            }`}
                          >
                            <CarBrandGlyph
                              brandId={brand.id}
                              code={brand.code}
                              active={isSelected}
                            />
                            <span className="text-[11px] font-semibold truncate max-w-full">
                              {lang === 'ar' ? brand.arName : brand.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-[#E2E8F0] dark:border-white/[0.08]">
                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {t.wizard.modelLabel}
                      </label>
                      <input
                        list="brand-models-datalist"
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        placeholder={t.wizard.modelPlaceholder}
                        className="w-full h-11 px-3.5 text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                      />
                      <datalist id="brand-models-datalist">
                        {selectedBrand.models.map((m) => (
                          <option key={m} value={m} />
                        ))}
                      </datalist>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {selectedBrand.models.slice(0, 4).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setModel(m)}
                            className={`px-2 py-0.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                              model === m
                                ? 'bg-[#0067C0]/12 dark:bg-[#4CC2FF]/18 text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                                : 'bg-black/[0.04] dark:bg-white/[0.05] text-[#525252] dark:text-[#B3B3B3]'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {t.wizard.yearLabel}
                      </label>
                      <select
                        value={year}
                        onChange={(e) => setYear(Number(e.target.value))}
                        className="w-full h-11 px-3.5 text-sm font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                      >
                        {VEHICLE_YEARS.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {t.wizard.engineLabel}
                      </label>
                      <input
                        type="text"
                        value={engineSpec}
                        onChange={(e) => setEngineSpec(e.target.value)}
                        placeholder={t.wizard.enginePlaceholder}
                        className="w-full h-11 px-3.5 text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] placeholder:text-[#8A8A8A] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                      {t.wizard.fuelLabel}
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {(['essence', 'diesel', 'hybrid', 'electric'] as FuelType[]).map((ft) => (
                        <button
                          key={ft}
                          type="button"
                          onClick={() => setFuelType(ft)}
                          className={`h-10 min-w-0 px-2 sm:px-3 rounded-lg border text-xs sm:text-sm font-medium transition-colors truncate ${
                            fuelType === ft
                              ? 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                              : 'bg-white/70 dark:bg-white/[0.03] border-[#E2E8F0] dark:border-white/[0.08] text-[#3F3F46] dark:text-[#D4D4D8] hover:bg-white dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          {t.fuel[ft]}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 2: PART & VIN / PHOTO */}
              {step === 2 && (
                <div className="space-y-5">
                  <div className="space-y-2">
                    <label className="block text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                      {t.wizard.partNameLabel} *
                    </label>
                    <input
                      type="text"
                      value={partName}
                      onChange={(e) => setPartName(e.target.value)}
                      placeholder={t.wizard.partNamePlaceholder}
                      className="w-full h-11 px-3.5 text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] placeholder:text-[#8A8A8A] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                    />
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {COMMON_TUNISIAN_PARTS.slice(0, 6).map((item) => (
                        <button
                          key={item.fr}
                          type="button"
                          onClick={() => setPartName(item[lang])}
                          className="px-2.5 py-1 rounded-md text-xs font-medium bg-black/[0.04] dark:bg-white/[0.06] text-[#3F3F46] dark:text-[#D4D4D8] hover:bg-[#0067C0]/10 dark:hover:bg-[#4CC2FF]/15 hover:text-[#0067C0] dark:hover:text-[#4CC2FF] transition-colors"
                        >
                          {item[lang]}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                          {t.wizard.vinLabel}
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setVin(BRAND_SAMPLE_VINS[brandId] ?? 'VF3CCHMZ6KT094512')
                          }
                          className="text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                        >
                          {t.wizard.fillSampleVin}
                        </button>
                      </div>
                      <input
                        type="text"
                        dir="ltr"
                        maxLength={17}
                        value={vin}
                        onChange={(e) => setVin(e.target.value.toUpperCase())}
                        placeholder={t.wizard.vinPlaceholder}
                        className="w-full h-11 px-3.5 text-sm font-mono-tabular uppercase tracking-wider rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] placeholder:text-[#8A8A8A] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                      />
                      <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                        {t.wizard.vinHint}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {t.wizard.preferredConditionLabel}
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          ['any', 'oem_new', 'aftermarket_new', 'used_ferraille'] as PreferredCondition[]
                        ).map((cond) => (
                          <button
                            key={cond}
                            type="button"
                            onClick={() => setPreferredCondition(cond)}
                            className={`h-10 px-2.5 rounded-lg border text-xs font-medium transition-colors text-start truncate ${
                              preferredCondition === cond
                                ? 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF] font-semibold'
                                : 'bg-white/70 dark:bg-white/[0.03] border-[#E2E8F0] dark:border-white/[0.08] text-[#3F3F46] dark:text-[#D4D4D8]'
                            }`}
                          >
                            {t.condition[cond]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {t.wizard.descriptionLabel}
                      </label>
                      <textarea
                        rows={4}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder={t.wizard.descriptionPlaceholder}
                        className="w-full p-3.5 text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] placeholder:text-[#8A8A8A] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {t.wizard.photoLabel}
                      </label>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleFileChange(e.target.files?.[0])}
                        className="hidden"
                      />

                      {photoUrl ? (
                        <div className="relative rounded-xl overflow-hidden border border-[#E2E8F0] dark:border-white/[0.1] h-[118px] bg-black/[0.03]">
                          <PartImage
                            src={photoUrl}
                            alt={partName || 'Part preview'}
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => setPhotoUrl(undefined)}
                            className="absolute top-2 end-2 h-7 px-2.5 inline-flex items-center gap-1 rounded-md bg-black/75 text-white text-xs font-medium"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{t.wizard.removePhoto}</span>
                          </button>
                        </div>
                      ) : (
                        <div
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => {
                            e.preventDefault();
                            handleFileChange(e.dataTransfer.files?.[0]);
                          }}
                          className="rounded-xl border border-dashed border-[#B8C4D4] dark:border-white/[0.18] bg-black/[0.015] dark:bg-white/[0.02] p-4 text-center space-y-2"
                        >
                          <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                            <Camera className="w-4 h-4" />
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="hover:underline"
                            >
                              {t.wizard.photoDrop}
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center justify-center gap-2 max-w-full">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="h-8 px-3 max-w-full inline-flex items-center gap-1.5 rounded-lg text-xs font-medium border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#2C2C2C]"
                            >
                              <Upload className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{lang === 'ar' ? 'اختيار ملف' : 'Parcourir'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPhotoUrl(ASSET_IMAGES.steeringRack)}
                              className="h-8 px-2.5 max-w-full inline-flex items-center gap-1 rounded-lg text-xs font-medium text-[#525252] dark:text-[#B3B3B3] hover:text-[#0067C0] dark:hover:text-[#4CC2FF]"
                            >
                              <ImagePlus className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{t.wizard.useSamplePhoto}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3: GOVERNORATE & WHATSAPP */}
              {step === 3 && (
                <div className="space-y-5">
                  <div className="space-y-2">
                    <label className="block text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                      {t.wizard.buyerRoleLabel}
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setBuyerRole('owner')}
                        className={`p-3.5 rounded-lg border flex items-center gap-3 transition-colors ${
                          buyerRole === 'owner'
                            ? 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                            : 'bg-white/70 dark:bg-white/[0.03] border-[#E2E8F0] dark:border-white/[0.08] text-[#3F3F46] dark:text-[#D4D4D8]'
                        }`}
                      >
                        <User className="w-4 h-4 shrink-0" />
                        <span className="text-sm font-semibold">{t.wizard.roleOwner}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setBuyerRole('mechanic')}
                        className={`p-3.5 rounded-lg border flex items-center gap-3 transition-colors ${
                          buyerRole === 'mechanic'
                            ? 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                            : 'bg-white/70 dark:bg-white/[0.03] border-[#E2E8F0] dark:border-white/[0.08] text-[#3F3F46] dark:text-[#D4D4D8]'
                        }`}
                      >
                        <Wrench className="w-4 h-4 shrink-0" />
                        <span className="text-sm font-semibold">{t.wizard.roleMechanic}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {t.wizard.governorateLabel} *
                      </label>
                      <select
                        value={governorateId}
                        onChange={(e) => {
                          setGovernorateId(e.target.value);
                          setSelectedRegion(getRegionForGovernorate(e.target.value).id);
                        }}
                        className="w-full h-11 px-3.5 text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                      >
                        {TUNISIA_GOVERNORATES.map((gov) => (
                          <option key={gov.id} value={gov.id}>
                            {gov[lang]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {t.wizard.phoneLabel} *
                      </label>
                      <div className="relative" dir="ltr">
                        <span className="absolute start-3.5 top-1/2 -translate-y-1/2 text-sm font-mono-tabular font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                          +216
                        </span>
                        <input
                          type="tel"
                          value={buyerPhone}
                          onChange={(e) => setBuyerPhone(e.target.value)}
                          placeholder={t.wizard.phonePlaceholder}
                          className="w-full h-11 ps-14 pe-3.5 text-sm font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] placeholder:text-[#8A8A8A] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                      {t.wizard.buyerNameLabel} *
                    </label>
                    <input
                      type="text"
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      placeholder={t.wizard.buyerNamePlaceholder}
                      className="w-full h-11 px-3.5 text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] placeholder:text-[#8A8A8A] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                    />
                  </div>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="px-4 py-3 rounded-lg bg-[#DC2626]/10 border border-[#DC2626]/25 text-sm font-medium text-[#B91C1C] dark:text-[#FCA5A5]"
                >
                  {errorMsg}
                </div>
              )}

              <div className="pt-5 border-t border-[#E2E8F0] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  {step > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        setStep((prev) => (prev === 3 ? 2 : 1));
                      }}
                      className="btn-secondary h-11 px-4 sm:px-5 max-w-full text-sm"
                    >
                      <PrevIcon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{t.wizard.prev}</span>
                    </button>
                  )}
                </div>

                <div className="min-w-0 max-w-full ms-auto">
                  {step < 3 ? (
                    <button
                      type="button"
                      onClick={handleNext}
                      className="btn-primary h-11 px-5 sm:px-6 max-w-full text-sm"
                    >
                      <span className="truncate">{t.wizard.next}</span>
                      <NextIcon className="w-4 h-4 shrink-0" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      className="btn-primary h-11 px-4 sm:px-6 max-w-full text-sm"
                    >
                      <span className="truncate">{t.wizard.submit}</span>
                      <Check className="w-4 h-4 shrink-0" />
                    </button>
                  )}
                </div>
              </div>
            </form>
          )}
        </div>

        {/* Real-Time Vehicle & VIN Compatibility Dossier (4 cols) */}
        <aside className="xl:col-span-4 fluent-card rounded-xl p-6 space-y-5 xl:sticky xl:top-24">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {t.wizard.dossier.title}
              </h3>
              <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5">
                {t.wizard.dossier.subtitle}
              </p>
            </div>
            <div className="w-10 h-10 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 flex items-center justify-center shrink-0">
              <CarBrandGlyph brandId={selectedBrand.id} code={selectedBrand.code} />
            </div>
          </div>

          <div className="border-t border-[#E2E8F0] dark:border-white/[0.08] pt-4 space-y-3">
            <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {t.wizard.dossier.vehicleSpec}
            </div>
            <div className="text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {selectedBrand.name} {model || '—'} ·{' '}
              <span className="font-mono-tabular text-[#0067C0] dark:text-[#4CC2FF]">{year}</span>
            </div>
            <div className="text-xs text-[#525252] dark:text-[#B3B3B3] flex flex-wrap items-center gap-2">
              <span>{t.fuel[fuelType]}</span>
              {engineSpec && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{engineSpec}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{t.condition[preferredCondition]}</span>
            </div>
          </div>

          {/* Target Part Preview */}
          <div className="border-t border-[#E2E8F0] dark:border-white/[0.08] pt-4 space-y-2">
            <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {t.wizard.dossier.partTarget}
            </div>
            <div className="text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {partName.trim() || (
                <span className="font-normal text-[#737373] dark:text-[#8A8A8A]">
                  {t.wizard.dossier.partPending}
                </span>
              )}
            </div>
            {photoUrl && (
              <div className="mt-2 h-28 rounded-lg overflow-hidden border border-[#E2E8F0] dark:border-white/[0.08]">
                <PartImage
                  src={photoUrl}
                  alt={partName || 'Part'}
                  className="w-full h-full object-cover"
                />
              </div>
            )}
          </div>

          {/* Live 17-Char VIN Compatibility Analyzer */}
          <div className="border-t border-[#E2E8F0] dark:border-white/[0.08] pt-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {t.wizard.dossier.vinMatrix}
              </span>
              <span
                className={`font-mono-tabular font-semibold ${
                  vinAnalysis.isComplete
                    ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                    : 'text-[#6B7280] dark:text-[#9CA3AF]'
                }`}
              >
                {vinAnalysis.length} / 17
              </span>
            </div>

            <div className="h-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  vinAnalysis.isComplete
                    ? 'bg-[#0F7B0F] dark:bg-[#6CCB5F]'
                    : 'bg-[#0067C0] dark:bg-[#4CC2FF]'
                }`}
                style={{ width: `${Math.round((vinAnalysis.length / 17) * 100)}%` }}
              />
            </div>

            <div
              dir="ltr"
              className="font-mono-tabular text-xs tracking-[0.14em] py-2 px-3 rounded-lg bg-black/[0.03] dark:bg-white/[0.04] border border-[#E2E8F0] dark:border-white/[0.08] text-[#1B1B1B] dark:text-[#F5F5F5] min-h-[34px] flex items-center"
            >
              {vinAnalysis.cleaned || '_________________' }
            </div>

            {vinAnalysis.manufacturerLabel && (
              <div className="text-xs text-[#0F7B0F] dark:text-[#6CCB5F] font-medium flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {t.wizard.dossier.vinManufacturer} {vinAnalysis.manufacturerLabel}
                </span>
              </div>
            )}

            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {vinAnalysis.isComplete ? t.wizard.dossier.vinValid : t.wizard.dossier.vinReady}
            </p>
          </div>

          {/* Delivery Estimate to Selected Governorate */}
          <div className="border-t border-[#E2E8F0] dark:border-white/[0.08] pt-4 flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                {t.wizard.dossier.deliveryWindow}
              </div>
              <div className="text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {getGovernorateLabel(governorateId, lang)}
              </div>
              <div className="text-xs text-[#0067C0] dark:text-[#4CC2FF] font-medium">
                {lang === 'ar' ? targetRegion.deliveryEtaAr : targetRegion.deliveryEtaFr}
              </div>
            </div>
            <Truck className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0 mt-1" />
          </div>
        </aside>
      </section>

      {/* Interactive Multimodal Car Fault & Part Diagnostic Assistant + Founder Card */}
      <AutoExpertChallengeSection
        lang={lang}
        merchants={merchants}
        mechanics={mechanics}
        activeGovernorateId={governorateId}
        onPrefillPartRequest={(prefillPart, prefillGovId, photoDataUrl) => {
          setSubmittedRequest(null);
          setPartName(prefillPart);
          if (photoDataUrl) setPhotoUrl(photoDataUrl);
          setGovernorateId(prefillGovId);
          setSelectedRegion(getRegionForGovernorate(prefillGovId).id);
          setStep(2);
          scrollToWizard();
        }}
        onOpenMechanicsSpace={onOpenMechanicsSpace}
      />

      {/* 4. Interactive National Verified Network & 24-Governorate Explorer */}
      <section className="fluent-card rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {t.wizard.network.title}
            </h2>
            <p className="mt-1 text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
              {t.wizard.network.subtitle}
            </p>
          </div>

          <div className="text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF]">
            {t.wizard.network.deliveryLabel}{' '}
            <strong>
              {lang === 'ar' ? activeRegionMeta.deliveryEtaAr : activeRegionMeta.deliveryEtaFr}
            </strong>
          </div>
        </div>

        {/* Regional Segmented Selector */}
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] w-fit max-w-full">
          {TUNISIA_REGIONS.map((region) => {
            const isSelected = region.id === selectedRegion;
            return (
              <button
                key={region.id}
                type="button"
                onClick={() => setSelectedRegion(region.id)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all duration-150 max-w-full truncate ${
                  isSelected
                    ? 'bg-white dark:bg-[#323232] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                    : 'text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#1B1B1B] dark:hover:text-white'
                }`}
              >
                {region[lang]}
              </button>
            );
          })}
        </div>

        {/* Governorates in Selected Region + Verified Merchants Spotlight */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              {regionGovernorates.map((gov) => {
                const isActiveGov = gov.id === governorateId;
                return (
                  <button
                    key={gov.id}
                    type="button"
                    onClick={() => handlePickGovernorateFromNetwork(gov.id)}
                    className={`fluent-reveal min-w-0 overflow-hidden p-3.5 rounded-lg border text-start flex items-center justify-between gap-2 ${
                      isActiveGov
                        ? 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                        : 'bg-white/70 dark:bg-white/[0.03] border-[#E2E8F0] dark:border-white/[0.08] text-[#1B1B1B] dark:text-[#F5F5F5]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{gov[lang]}</div>
                      <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                        {lang === 'ar' ? gov.fr : gov.ar}
                      </div>
                    </div>
                    <MapPin className="w-4 h-4 shrink-0 opacity-75" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-3">
            <div className="text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
              {t.wizard.network.dealersInNetwork} ({activeRegionMeta[lang]})
            </div>
            {regionMerchants.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-[#CBD5E1] dark:border-white/[0.14] bg-white/60 dark:bg-white/[0.02] text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar'
                  ? 'لا توجد محلات معتمدة مضافة في هذا الإقليم بعد — سيتم عرض المحلات الموثقة فور انضمامها للشبكة.'
                  : 'Aucun distributeur vérifié enregistré dans cette région pour le moment.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {regionMerchants.slice(0, 4).map((m) => (
                  <div
                    key={m.id}
                    className="fluent-reveal p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/75 dark:bg-white/[0.03] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] leading-snug">
                        {lang === 'ar' ? m.nameAr : m.nameFr}
                      </h4>
                      {m.tier === 'pro' && (
                        <Award className="w-4 h-4 text-[#C59B27] shrink-0 mt-0.5" />
                      )}
                    </div>
                    <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="inline-flex items-center gap-1 text-[#0F7B0F] dark:text-[#6CCB5F] font-semibold">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {t.quotes.verifiedBadge}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular inline-flex items-center gap-1 font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        <Star className="w-3 h-3 fill-[#C59B27] text-[#C59B27]" />
                        {m.trustScore.toFixed(1)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">
                        {m.avgResponseMinutes} {t.quotes.minutesShort}
                      </span>
                    </div>
                    <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                      {m.specialties
                        .slice(0, 4)
                        .map((id) => getBrandById(id)?.name)
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <SponsoredAdSlot
        lang={lang}
        campaigns={adCampaigns}
        placement="buyer_banner"
        onTrackClick={onTrackAdClick}
      />
    </div>
  );
};
