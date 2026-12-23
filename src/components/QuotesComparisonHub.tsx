import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  LayoutGrid,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Star,
  Table2,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  getBrandById,
  getGovernorateLabel,
  getWarrantyLabel,
} from '../data/tunisiaCatalog';
import { cleanWhatsAppPhone } from '../context/SettingsContext';
import { TranslationBundle } from '../i18n/translations';
import { formatRelativeTime, formatTnd } from '../services/marketplaceRepository';
import {
  AdCampaign,
  Language,
  Merchant,
  PartCondition,
  PartQuote,
  PartRequest,
} from '../types/marketplace';
import { PartImage } from './BrandMark';
import { SponsoredAdSlot } from './SponsoredAdSlot';
import {
  BillingSnapshot,
  getBillingSnapshot,
  subscribeBilling,
} from '../services/billingService';
import { EscrowOrderModal } from './EscrowOrderModal';
import { EscrowStatusTracker } from './EscrowStatusTracker';
import { useAppSettings } from '../context/SettingsContext';

interface QuotesComparisonHubProps {
  lang: Language;
  t: TranslationBundle;
  requests: PartRequest[];
  quotes: PartQuote[];
  merchants: Merchant[];
  selectedRequestId: string;
  adCampaigns: AdCampaign[];
  onTrackAdClick: (campaignId: string) => void;
  onSelectRequest: (id: string) => void;
  onAcceptQuote: (requestId: string, quoteId: string) => void;
  onSwitchToMerchant: () => void;
  onCreateFirstRequest: () => void;
}

type SortKey = 'price_asc' | 'trust_desc' | 'warranty_desc';

export const QuotesComparisonHub: React.FC<QuotesComparisonHubProps> = ({
  lang,
  t,
  requests,
  quotes,
  merchants,
  selectedRequestId,
  adCampaigns,
  onTrackAdClick,
  onSelectRequest,
  onAcceptQuote,
  onSwitchToMerchant,
  onCreateFirstRequest,
}) => {
  const { settings: liveSettings } = useAppSettings();
  const isFreeLaunch = liveSettings.free_launch_mode !== false;
  const [sortBy, setSortBy] = useState<SortKey>('price_asc');
  const [conditionFilter, setConditionFilter] = useState<'all' | PartCondition>('all');
  const [viewMode, setViewMode] = useState<'cards' | 'matrix'>('cards');
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);
  const [contactDialog, setContactDialog] = useState<{
    merchant: Merchant;
    quote: PartQuote;
    mode: 'whatsapp' | 'call';
  } | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [billing, setBilling] = useState<BillingSnapshot>(() => getBillingSnapshot());
  const [escrowTarget, setEscrowTarget] = useState<{
    quote: PartQuote;
    merchant: Merchant;
  } | null>(null);

  useEffect(() => {
    return subscribeBilling(setBilling);
  }, []);

  const activeRequest = useMemo(
    () => requests.find((r) => r.id === selectedRequestId) ?? requests[0],
    [requests, selectedRequestId]
  );

  const merchantMap = useMemo(() => {
    const map = new Map<string, Merchant>();
    merchants.forEach((m) => map.set(m.id, m));
    return map;
  }, [merchants]);

  const requestQuotes = useMemo(() => {
    if (!activeRequest) return [];
    let list = quotes.filter((q) => q.requestId === activeRequest.id);
    if (conditionFilter !== 'all') {
      list = list.filter((q) => q.condition === conditionFilter);
    }
    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.priceTnd - b.priceTnd;
      if (sortBy === 'warranty_desc') return b.warrantyDays - a.warrantyDays;
      const mA = merchantMap.get(a.merchantId)?.trustScore ?? 0;
      const mB = merchantMap.get(b.merchantId)?.trustScore ?? 0;
      return mB - mA;
    });
  }, [activeRequest, quotes, conditionFilter, sortBy, merchantMap]);

  const lowestPrice = useMemo(() => {
    if (requestQuotes.length === 0) return null;
    return Math.min(...requestQuotes.map((q) => q.priceTnd));
  }, [requestQuotes]);

  const handleCopyPhone = (phone: string) => {
    navigator.clipboard?.writeText(phone).catch(() => {});
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 1800);
  };

  if (!activeRequest) {
    return (
      <div className="space-y-6 pb-16">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {t.quotes.title}
          </h1>
          <p className="mt-1 text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">{t.quotes.subtitle}</p>
        </div>

        <div className="fluent-card rounded-xl p-10 sm:p-14 text-center max-w-2xl mx-auto space-y-4">
          <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {lang === 'ar'
              ? 'لا توجد طلبات قطع غيار حاليًا'
              : 'Aucune demande de pièce pour le moment'}
          </h2>
          <p className="text-sm text-[#5C5C5C] dark:text-[#A3A3A3] max-w-md mx-auto leading-relaxed">
            {lang === 'ar'
              ? 'المنصة جاهزة لاستقبال الطلبات الحقيقية. أرسل طلب قطعتك الآن ليتم عرضه على التجار الموثقين وتصلك العروض هنا.'
              : 'La plateforme est prête pour les demandes réelles. Publiez votre demande pour recevoir des devis chiffrés ici.'}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onCreateFirstRequest}
              className="btn-primary h-11 px-6 text-sm"
            >
              {lang === 'ar' ? 'إرسال أول طلب قطعة الآن' : 'Publier votre première demande'}
            </button>
          </div>
        </div>

        <SponsoredAdSlot
          lang={lang}
          campaigns={adCampaigns}
          placement="quotes_banner"
          onTrackClick={onTrackAdClick}
        />
      </div>
    );
  }

  const activeBrand = getBrandById(activeRequest.brandId);

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {t.quotes.title}
          </h1>
          <p className="mt-1 text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">{t.quotes.subtitle}</p>
        </div>
      </div>

      {/* Main Split Workspace: Requests Sidebar + Quotes Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left/Start Rail: Active Buyer Requests */}
        <aside className="lg:col-span-4 fluent-card rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-white/[0.08] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {t.quotes.yourRequests}
            </h2>
            <span className="text-xs font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3]">
              {requests.length}
            </span>
          </div>

          <div className="divide-y divide-[#E2E8F0] dark:divide-white/[0.08]">
            {requests.map((req) => {
              const count = quotes.filter((q) => q.requestId === req.id).length;
              const isSelected = req.id === activeRequest.id;
              const brand = getBrandById(req.brandId);
              return (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => onSelectRequest(req.id)}
                  className={`w-full text-start p-4 transition-colors duration-150 ${
                    isSelected
                      ? 'bg-[#0067C0]/[0.08] dark:bg-[#4CC2FF]/[0.12]'
                      : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-semibold truncate ${
                          isSelected
                            ? 'text-[#0067C0] dark:text-[#4CC2FF]'
                            : 'text-[#1B1B1B] dark:text-[#F5F5F5]'
                        }`}
                      >
                        {req.partName}
                      </p>
                      <p className="mt-1 text-xs text-[#5C5C5C] dark:text-[#A3A3A3] truncate">
                        {brand?.name} {req.model} · {req.year} ·{' '}
                        {getGovernorateLabel(req.governorateId, lang)}
                      </p>
                    </div>
                    <div className="text-end shrink-0">
                      <span className="text-xs font-mono-tabular font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {count} {count === 1 ? t.quotes.offerSingular : t.quotes.offersCount}
                      </span>
                      <div className="text-[11px] font-mono-tabular text-[#737373] dark:text-[#9CA3AF] mt-0.5">
                        {req.referenceCode}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right/End Area: Selected Request Details + Offers */}
        <div className="lg:col-span-8 space-y-5">
          {/* Active Request Summary Strip */}
          <div className="fluent-card rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row gap-5">
            {activeRequest.photoUrl && (
              <button
                type="button"
                onClick={() =>
                  setLightboxImage({
                    src: activeRequest.photoUrl!,
                    title: activeRequest.partName,
                  })
                }
                className="relative group w-full sm:w-36 h-28 rounded-lg overflow-hidden border border-[#E2E8F0] dark:border-white/[0.08] shrink-0"
              >
                <PartImage
                  src={activeRequest.photoUrl}
                  alt={activeRequest.partName}
                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                />
                <span className="absolute bottom-1.5 end-1.5 w-7 h-7 rounded-md bg-black/65 text-white flex items-center justify-center">
                  <ZoomIn className="w-3.5 h-3.5" />
                </span>
              </button>
            )}

            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-mono-tabular font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                    {activeRequest.referenceCode}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activeBrand?.name} {activeRequest.model} {activeRequest.year}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{t.fuel[activeRequest.fuelType]}</span>
                  {activeRequest.engineSpec && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{activeRequest.engineSpec}</span>
                    </>
                  )}
                </div>
                <span className="text-xs text-[#737373] dark:text-[#9CA3AF]">
                  {formatRelativeTime(activeRequest.createdAt, lang)}
                </span>
              </div>

              <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {activeRequest.partName}
              </h2>

              {activeRequest.description && (
                <p className="text-sm text-[#525252] dark:text-[#B3B3B3] leading-relaxed">
                  {activeRequest.description}
                </p>
              )}

              <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#525252] dark:text-[#B3B3B3]">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  {getGovernorateLabel(activeRequest.governorateId, lang)}
                </span>
                {activeRequest.vin && (
                  <span className="font-mono-tabular">
                    VIN: <strong className="text-[#1B1B1B] dark:text-[#F5F5F5]">{activeRequest.vin}</strong>
                  </span>
                )}
                <span>
                  {activeRequest.buyerName} (
                  {activeRequest.buyerRole === 'mechanic'
                    ? t.wizard.roleMechanic
                    : t.wizard.roleOwner}
                  )
                </span>
              </div>
            </div>
          </div>

          {/* Sort, Filter & View Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-1 rounded-lg bg-black/[0.045] dark:bg-white/[0.06]">
                {(
                  [
                    { id: 'all', label: lang === 'ar' ? 'الكل' : 'Tous' },
                    { id: 'oem_new', label: t.condition.oem_new },
                    { id: 'aftermarket_new', label: t.condition.aftermarket_new },
                    { id: 'used_ferraille', label: t.condition.used_ferraille },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setConditionFilter(item.id)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium max-w-full text-center transition-colors ${
                      conditionFilter === item.id
                        ? 'bg-white dark:bg-[#333333] text-[#1B1B1B] dark:text-white shadow-xs font-semibold'
                        : 'text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#1B1B1B] dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <select
                aria-label={t.quotes.sortBy}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="h-9 px-3 text-xs font-medium rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#2C2C2C] text-[#1B1B1B] dark:text-[#F5F5F5]"
              >
                <option value="price_asc">{t.quotes.sortPriceAsc}</option>
                <option value="trust_desc">{t.quotes.sortTrustDesc}</option>
                <option value="warranty_desc">{t.quotes.sortWarrantyDesc}</option>
              </select>

              <div className="inline-flex p-0.5 rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white/80 dark:bg-[#2C2C2C]">
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  title={t.quotes.viewCards}
                  className={`p-1.5 rounded-md transition-colors ${
                    viewMode === 'cards'
                      ? 'btn-crystal-active'
                      : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('matrix')}
                  title={t.quotes.viewMatrix}
                  className={`p-1.5 rounded-md transition-colors ${
                    viewMode === 'matrix'
                      ? 'btn-crystal-active'
                      : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
                  }`}
                >
                  <Table2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Quotes List or Empty State */}
          {requestQuotes.length === 0 ? (
            <div className="fluent-card rounded-xl p-10 text-center space-y-4">
              <p className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {t.quotes.noOffersYet}
              </p>
              <p className="text-sm text-[#5C5C5C] dark:text-[#A3A3A3] max-w-md mx-auto">
                {t.quotes.noOffersHint}
              </p>
              <button
                type="button"
                onClick={onSwitchToMerchant}
                className="btn-primary h-10 px-5 text-sm"
              >
                {t.quotes.goToMerchant}
              </button>
            </div>
          ) : viewMode === 'cards' ? (
            <div className="space-y-4">
              {requestQuotes.map((quote) => {
                const merchant = merchantMap.get(quote.merchantId);
                if (!merchant) return null;
                const isAccepted = activeRequest.acceptedQuoteId === quote.id;
                const isLowest = lowestPrice === quote.priceTnd && requestQuotes.length > 1;
                const isVerified = merchant.verificationStatus === 'verified';

                return (
                  <article
                    key={quote.id}
                    className={`fluent-card fluent-reveal rounded-xl p-5 sm:p-6 ${
                      isAccepted
                        ? 'ring-2 ring-[#0F7B0F] dark:ring-[#6CCB5F]'
                        : ''
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-5">
                      {/* Merchant Identity & Offer Details */}
                      <div className="flex-1 min-w-0 space-y-3">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                            {lang === 'ar' ? merchant.nameAr : merchant.nameFr}
                          </h3>
                          {isVerified && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              {t.quotes.verifiedBadge}
                            </span>
                          )}
                          {merchant.tier === 'pro' && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#A17C12] dark:text-[#E5BD4B]">
                              <Award className="w-3.5 h-3.5" />
                              {t.quotes.proBadge}
                            </span>
                          )}
                        </div>

                        {/* Unboxed Metadata Line */}
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                          <span>{getGovernorateLabel(merchant.governorateId, lang)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{t.quotes.merchantTypes[merchant.type]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                            <Star className="w-3.5 h-3.5 fill-[#C59B27] text-[#C59B27]" />
                            {merchant.trustScore.toFixed(1)}
                          </span>
                          <span>
                            ({merchant.completedDeals} {t.quotes.dealsCount})
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            {t.quotes.fastestReply}: {merchant.avgResponseMinutes}{' '}
                            {t.quotes.minutesShort}
                          </span>
                        </div>

                        {/* Structured Specs Grid */}
                        <div className="pt-2 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm border-t border-[#E2E8F0] dark:border-white/[0.08]">
                          <div>
                            <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                              {t.quotes.partBrandLabel}
                            </div>
                            <div className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5] mt-0.5">
                              {t.condition[quote.condition]}
                            </div>
                            <div className="text-xs text-[#525252] dark:text-[#B3B3B3]">
                              {quote.partBrand}
                            </div>
                          </div>

                          <div>
                            <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                              {t.merchant.warrantyLabel}
                            </div>
                            <div className="mt-0.5 inline-flex items-center gap-1.5 font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
                              <ShieldCheck className="w-4 h-4 shrink-0" />
                              <span>{getWarrantyLabel(quote.warrantyDays, lang)}</span>
                            </div>
                          </div>

                          <div>
                            <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                              {t.merchant.deliveryLabel}
                            </div>
                            <div className="mt-0.5 inline-flex items-center gap-1.5 font-medium text-[#1B1B1B] dark:text-[#F5F5F5]">
                              <Truck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                              <span className="text-xs leading-snug">
                                {t.delivery[quote.deliveryOption]}
                              </span>
                            </div>
                            <div className="text-xs font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5">
                              {quote.deliveryFeeTnd === 0
                                ? t.quotes.freeDelivery
                                : `${t.quotes.deliveryFee} ${formatTnd(quote.deliveryFeeTnd, lang)}`}
                            </div>
                          </div>
                        </div>

                        {/* Notes + Optional Stock Photo */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                          <p className="text-sm text-[#404040] dark:text-[#CCCCCC] leading-relaxed">
                            {lang === 'ar' ? quote.notesAr : quote.notesFr}
                          </p>
                          {quote.stockPhotoUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  src: quote.stockPhotoUrl!,
                                  title: `${quote.partBrand} — ${lang === 'ar' ? merchant.nameAr : merchant.nameFr}`,
                                })
                              }
                              className="inline-flex items-center gap-2 shrink-0 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                            >
                              <img
                                src={quote.stockPhotoUrl}
                                alt={t.quotes.stockPhotoLabel}
                                referrerPolicy="no-referrer"
                                className="w-11 h-9 rounded-md object-cover border border-[#E2E8F0] dark:border-white/[0.1]"
                              />
                              <span>{t.quotes.stockPhotoLabel}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Price & Direct Action Column */}
                      <div className="md:w-52 shrink-0 flex flex-col justify-between gap-4 md:border-s md:border-[#E2E8F0] dark:md:border-white/[0.08] md:ps-5">
                        <div className="md:text-end">
                          {isLowest && (
                            <div className="text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F] mb-0.5">
                              {t.quotes.bestPriceTag}
                            </div>
                          )}
                          <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                            {formatTnd(quote.priceTnd, lang)}
                          </div>
                          <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
                            {formatRelativeTime(quote.createdAt, lang)}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setContactDialog({ merchant, quote, mode: 'whatsapp' })
                              }
                              className="flex-1 min-w-[110px] min-h-[40px] px-3 py-2 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors text-center"
                            >
                              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>{t.quotes.whatsappBtn}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setContactDialog({ merchant, quote, mode: 'call' })}
                              className="flex-1 min-w-[100px] min-h-[40px] px-3 py-2 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold border border-[#D4DBE4] dark:border-white/[0.14] bg-white/80 dark:bg-white/[0.04] text-[#1B1B1B] dark:text-[#F5F5F5] hover:bg-white dark:hover:bg-white/[0.08] transition-colors text-center"
                            >
                              <Phone className="w-3.5 h-3.5 shrink-0" />
                              <span>{t.quotes.callBtn}</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => onAcceptQuote(activeRequest.id, quote.id)}
                            className={`w-full min-h-[36px] px-3 py-2 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors text-center ${
                              isAccepted
                                ? 'bg-[#0F7B0F]/12 dark:bg-[#6CCB5F]/15 text-[#0F7B0F] dark:text-[#6CCB5F]'
                                : 'btn-crystal-active'
                            }`}
                          >
                            {isAccepted ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{t.quotes.acceptedLabel}</span>
                              </>
                            ) : (
                              <span>{t.quotes.acceptBtn}</span>
                            )}
                          </button>

                          {!isFreeLaunch && (() => {
                            const existingEscrow = billing.escrowOrders.find(
                              (o) => o.offer_id === quote.id
                            );
                            if (existingEscrow) {
                              return (
                                <div className="text-[11px] font-semibold text-[#0369A1] dark:text-[#7DD3FC] text-center pt-0.5">
                                  {lang === 'ar'
                                    ? 'محمي عبر Escrow D17'
                                    : 'Protégé via Escrow D17'}
                                </div>
                              );
                            }
                            return (
                              <button
                                type="button"
                                onClick={() => setEscrowTarget({ quote, merchant })}
                                className="btn-crystal-soft w-full min-h-[36px] py-1.5 px-2.5 text-[11px] leading-tight text-center"
                              >
                                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {lang === 'ar'
                                    ? 'شراء مضمون عبر المنصة (Escrow)'
                                    : 'Achat sécurisé (Escrow)'}
                                </span>
                              </button>
                            );
                          })()}
                        </div>
                      </div>
                    </div>

                    {!isFreeLaunch && (() => {
                      const existingEscrow = billing.escrowOrders.find(
                        (o) => o.offer_id === quote.id
                      );
                      if (!existingEscrow) return null;
                      return (
                        <div className="mt-4 pt-4 border-t border-[#E2E8F0] dark:border-white/[0.08] space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-[#0369A1] dark:text-[#7DD3FC]">
                              {lang === 'ar'
                                ? 'حالة طلب الشراء المضمون (Escrow D17)'
                                : 'Suivi Escrow D17'}
                            </span>
                            <span className="font-mono-tabular font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                              {existingEscrow.total_paid_tnd.toFixed(2)} TND
                            </span>
                          </div>
                          <EscrowStatusTracker lang={lang} status={existingEscrow.status} />
                        </div>
                      );
                    })()}
                  </article>
                );
              })}
            </div>
          ) : (
            /* Structured Comparison Table View */
            <div className="fluent-card rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] dark:border-white/[0.08] text-xs text-[#5C5C5C] dark:text-[#A3A3A3] bg-black/[0.02] dark:bg-white/[0.02]">
                      <th className="text-start font-semibold py-3.5 px-4">{t.admin.colMerchant}</th>
                      <th className="text-start font-semibold py-3.5 px-3">{t.merchant.conditionLabel}</th>
                      <th className="text-start font-semibold py-3.5 px-3">{t.merchant.warrantyLabel}</th>
                      <th className="text-end font-semibold py-3.5 px-3">{t.quotes.sortPriceAsc}</th>
                      <th className="text-end font-semibold py-3.5 px-4">{t.admin.colActions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-white/[0.08]">
                    {requestQuotes.map((quote) => {
                      const merchant = merchantMap.get(quote.merchantId);
                      if (!merchant) return null;
                      return (
                        <tr
                          key={quote.id}
                          className="hover:bg-black/[0.015] dark:hover:bg-white/[0.025] transition-colors"
                        >
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                              {lang === 'ar' ? merchant.nameAr : merchant.nameFr}
                            </div>
                            <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] flex items-center gap-2 mt-0.5">
                              <span>{getGovernorateLabel(merchant.governorateId, lang)}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular">★ {merchant.trustScore.toFixed(1)}</span>
                              {merchant.verificationStatus === 'verified' && (
                                <span className="text-[#0F7B0F] dark:text-[#6CCB5F] font-semibold">
                                  · {t.quotes.verifiedBadge}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="font-medium text-[#1B1B1B] dark:text-[#F5F5F5]">
                              {t.condition[quote.condition]}
                            </div>
                            <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                              {quote.partBrand}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 font-medium text-[#0F7B0F] dark:text-[#6CCB5F]">
                            {getWarrantyLabel(quote.warrantyDays, lang)}
                          </td>
                          <td className="py-3.5 px-3 text-end font-mono-tabular font-bold text-base text-[#1B1B1B] dark:text-[#F5F5F5]">
                            {formatTnd(quote.priceTnd, lang)}
                          </td>
                          <td className="py-3.5 px-4 text-end">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setContactDialog({ merchant, quote, mode: 'whatsapp' })
                                }
                                className="h-8 px-2.5 rounded-md text-xs font-semibold bg-[#0F7B0F] text-white"
                              >
                                {t.quotes.whatsappBtn}
                              </button>
                              <button
                                type="button"
                                onClick={() => setContactDialog({ merchant, quote, mode: 'call' })}
                                className="h-8 px-2.5 rounded-md text-xs font-semibold border border-[#D4DBE4] dark:border-white/[0.12] text-[#1B1B1B] dark:text-[#F5F5F5]"
                              >
                                {t.quotes.callBtn}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <SponsoredAdSlot
            lang={lang}
            campaigns={adCampaigns}
            placement="quotes_banner"
            onTrackClick={onTrackAdClick}
          />
        </div>
      </div>

      {/* Image Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="max-w-3xl w-full fluent-card rounded-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-white/[0.08] flex items-center justify-between gap-4">
              <p className="text-sm font-semibold text-[#1B1B1B] dark:text-[#F5F5F5] truncate">
                {lightboxImage.title}
              </p>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-[#141414] max-h-[75vh] flex items-center justify-center">
              <PartImage
                src={lightboxImage.src}
                alt={lightboxImage.title}
                className="max-h-[72vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* Direct WhatsApp / Call Modal */}
      {contactDialog && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setContactDialog(null)}
        >
          <div
            className="max-w-md w-full fluent-card rounded-xl p-6 space-y-5 bg-white dark:bg-[#2C2C2C]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {t.quotes.contactModalTitle}
                </h3>
                <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5">
                  {lang === 'ar' ? contactDialog.merchant.nameAr : contactDialog.merchant.nameFr}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setContactDialog(null)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-lg border border-[#E2E8F0] dark:border-white/[0.08] p-4 space-y-2 bg-black/[0.02] dark:bg-white/[0.03]">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {activeRequest.referenceCode}
                </span>
                <span className="text-sm font-mono-tabular font-bold text-[#0067C0] dark:text-[#4CC2FF]">
                  {formatTnd(contactDialog.quote.priceTnd, lang)}
                </span>
              </div>
              <p className="text-lg font-mono-tabular font-bold text-[#1B1B1B] dark:text-[#F5F5F5]" dir="ltr">
                {contactDialog.merchant.phone}
              </p>
              <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar'
                  ? contactDialog.merchant.districtAr
                  : contactDialog.merchant.districtFr}
              </p>
            </div>

            {contactDialog.mode === 'whatsapp' && (
              <p className="text-xs text-[#525252] dark:text-[#B3B3B3]">
                {t.quotes.openWhatsappNote}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={
                  contactDialog.mode === 'whatsapp'
                    ? `https://wa.me/${cleanWhatsAppPhone(contactDialog.merchant.whatsapp || contactDialog.merchant.phone)}?text=${encodeURIComponent(
                        `Bonjour / السلام عليكم — Texiar (${activeRequest.referenceCode}) : ${activeRequest.partName} — ${formatTnd(contactDialog.quote.priceTnd, lang)}`
                      )}`
                    : `tel:${contactDialog.merchant.phone.replace(/\s+/g, '')}`
                }
                target={contactDialog.mode === 'whatsapp' ? '_blank' : undefined}
                rel="noopener noreferrer"
                className="flex-1 h-10 px-4 inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors whitespace-nowrap"
              >
                {contactDialog.mode === 'whatsapp' ? (
                  <>
                    <MessageCircle className="w-4 h-4" />
                    <span>{t.quotes.whatsappBtn}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    <Phone className="w-4 h-4" />
                    <span>{t.quotes.callBtn}</span>
                  </>
                )}
              </a>

              <button
                type="button"
                onClick={() => handleCopyPhone(contactDialog.merchant.phone)}
                className="h-10 px-4 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold border border-[#D4DBE4] dark:border-white/[0.12] text-[#1B1B1B] dark:text-[#F5F5F5]"
              >
                {copiedPhone ? <Check className="w-3.5 h-3.5 text-[#0F7B0F]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedPhone ? t.quotes.copied : t.quotes.copyPhone}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {escrowTarget && activeRequest && (
        <EscrowOrderModal
          lang={lang}
          request={activeRequest}
          quote={escrowTarget.quote}
          merchant={escrowTarget.merchant}
          onClose={() => setEscrowTarget(null)}
          onOrderCreated={() => {
            // Reactive billing state updates automatically via subscribeBilling
          }}
        />
      )}
    </div>
  );
};
