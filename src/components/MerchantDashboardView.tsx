import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ImagePlus,
  MapPin,
  MessageCircle,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Star,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  CAR_BRANDS,
  TUNISIA_GOVERNORATES,
  WARRANTY_PRESETS,
  getBrandById,
  getGovernorateLabel,
} from '../data/tunisiaCatalog';
import { ASSET_IMAGES } from '../data/seedData';
import { TranslationBundle } from '../i18n/translations';
import { NtfyConfig, buildNtfySubscribeUrls } from '../lib/ntfy';
import { formatRelativeTime, formatTnd } from '../services/marketplaceRepository';
import {
  CreateQuoteInput,
  DeliveryOption,
  Language,
  MechanicWorkshop,
  Merchant,
  PartCondition,
  PartQuote,
  PartRequest,
} from '../types/marketplace';
import { PartImage } from './BrandMark';
import { MerchantBillingTab } from './MerchantBillingTab';
import { FounderCardModal } from './FounderCardModal';
import { getSafeTelegramGroupUrl, getWhatsAppUrl, useAppSettings } from '../context/SettingsContext';
import { TELEGRAM_GROUP_URL } from '../config/appConfig';

interface MerchantDashboardViewProps {
  lang: Language;
  t: TranslationBundle;
  merchants: Merchant[];
  mechanics?: MechanicWorkshop[];
  activeMerchantId: string;
  requests: PartRequest[];
  quotes: PartQuote[];
  ntfyConfig: NtfyConfig;
  onSelectActiveMerchant: (id: string) => void;
  onCreateQuote: (input: CreateQuoteInput) => void;
  onInspectInQuotesHub: (requestId: string) => void;
}

export const MerchantDashboardView: React.FC<MerchantDashboardViewProps> = ({
  lang,
  t,
  merchants,
  mechanics = [],
  activeMerchantId,
  requests,
  quotes,
  ntfyConfig,
  onSelectActiveMerchant,
  onCreateQuote,
  onInspectInQuotesHub,
}) => {
  const { settings: liveSettings } = useAppSettings();
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [govFilter, setGovFilter] = useState<string>('all');
  const [quoteStatusFilter, setQuoteStatusFilter] = useState<'all' | 'pending' | 'quoted'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedNtfyTopic, setCopiedNtfyTopic] = useState(false);
  const [merchantSubTab, setMerchantSubTab] = useState<'leads' | 'billing'>('leads');
  const [founderCardOpen, setFounderCardOpen] = useState(false);

  const [drawerRequest, setDrawerRequest] = useState<PartRequest | null>(null);
  const [priceTnd, setPriceTnd] = useState('');
  const [condition, setCondition] = useState<PartCondition>('oem_new');
  const [partBrand, setPartBrand] = useState('');
  const [warrantyDays, setWarrantyDays] = useState<number>(90);
  const [deliveryOption, setDeliveryOption] = useState<DeliveryOption>('nationwide_24h');
  const [deliveryFeeTnd, setDeliveryFeeTnd] = useState('0');
  const [notes, setNotes] = useState('');
  const [stockPhotoUrl, setStockPhotoUrl] = useState<string | undefined>(undefined);
  const [quoteToast, setQuoteToast] = useState<{
    requestId: string;
    message: string;
    shareText?: string;
    buyerPhone?: string;
  } | null>(null);

  const stockFileInputRef = useRef<HTMLInputElement | null>(null);

  const activeMerchant = useMemo(
    () => merchants.find((m) => m.id === activeMerchantId) ?? merchants[0] ?? null,
    [merchants, activeMerchantId]
  );

  const myQuotedRequestIds = useMemo(() => {
    const set = new Set<string>();
    if (!activeMerchant) return set;
    quotes.forEach((q) => {
      if (q.merchantId === activeMerchant.id) set.add(q.requestId);
    });
    return set;
  }, [quotes, activeMerchant]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((req) => {
      if (brandFilter !== 'all' && req.brandId !== brandFilter) return false;
      if (govFilter !== 'all' && req.governorateId !== govFilter) return false;
      const alreadyQuoted = myQuotedRequestIds.has(req.id);
      if (quoteStatusFilter === 'pending' && alreadyQuoted) return false;
      if (quoteStatusFilter === 'quoted' && !alreadyQuoted) return false;
      if (q) {
        const brand = getBrandById(req.brandId);
        const haystack = `${req.partName} ${req.model} ${req.description} ${req.vin ?? ''} ${req.referenceCode} ${brand?.name ?? ''} ${brand?.arName ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [requests, brandFilter, govFilter, quoteStatusFilter, searchQuery, myQuotedRequestIds]);

  const openQuoteDrawer = (req: PartRequest) => {
    if (!activeMerchant) return;
    setDrawerRequest(req);
    setPriceTnd('');
    setCondition(activeMerchant.type === 'ferraille' ? 'used_ferraille' : 'oem_new');
    setPartBrand('');
    setWarrantyDays(activeMerchant.type === 'ferraille' ? 30 : 180);
    setDeliveryOption(
      req.governorateId === activeMerchant.governorateId ? 'same_day_local' : 'nationwide_24h'
    );
    setDeliveryFeeTnd(req.governorateId === activeMerchant.governorateId ? '0' : '15');
    setNotes('');
    setStockPhotoUrl(undefined);
  };

  const handleStockFileChange = (file?: File) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setStockPhotoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitQuote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!drawerRequest || !activeMerchant) return;
    const numericPrice = Number(priceTnd);
    if (!numericPrice || numericPrice <= 0) return;

    const fallbackNotesAr =
      'القطعة متوفرة فورًا في المخزون مع فاتورة وضمان مطابقة لرقم الهيكل.';
    const fallbackNotesFr =
      'Pièce disponible immédiatement en stock avec facture et garantie de compatibilité VIN.';

    onCreateQuote({
      requestId: drawerRequest.id,
      merchantId: activeMerchant.id,
      priceTnd: numericPrice,
      condition,
      partBrand:
        partBrand.trim() ||
        (condition === 'used_ferraille'
          ? lang === 'ar'
            ? 'فيراي أوروبي مختبر'
            : 'Ferraille Import testée'
          : 'OEM Certified'),
      warrantyDays,
      deliveryOption,
      deliveryFeeTnd: Number(deliveryFeeTnd) || 0,
      notesAr: lang === 'ar' ? notes.trim() || fallbackNotesAr : notes.trim() || fallbackNotesAr,
      notesFr: lang === 'fr' ? notes.trim() || fallbackNotesFr : notes.trim() || fallbackNotesFr,
      stockPhotoUrl,
    });

    const targetReqId = drawerRequest.id;
    const shareText = [
      'عرض سعر جديد من تاجر — Texiar',
      `المتجر: ${activeMerchant.nameAr}`,
      `القطعة: ${drawerRequest.partName}`,
      `السعر المقترح: ${numericPrice} د.ت`,
      `الضمان: ${warrantyDays} يوم`,
      `المرجع: ${drawerRequest.referenceCode}`,
    ].join('\n');
    setDrawerRequest(null);
    setQuoteToast({
      requestId: targetReqId,
      message: t.merchant.quoteSuccessToast,
      shareText,
      buyerPhone: drawerRequest.buyerPhone,
    });
    setTimeout(() => {
      setQuoteToast((prev) => (prev?.requestId === targetReqId ? null : prev));
    }, 8000);
  };

  const isVerified = activeMerchant?.verificationStatus === 'verified';

  return (
    <div className="space-y-6 pb-16">
      {/* Merchant Header & Active Profile Card */}
      <section className="fluent-card rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {t.merchant.title}
            </h1>
            <p className="mt-1 text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
              {t.merchant.subtitle}
            </p>
          </div>

          {activeMerchant && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5 w-full lg:w-auto min-w-0 max-w-full">
              <label
                htmlFor="merchant-account-select"
                className="text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3] shrink-0"
              >
                {t.merchant.activeAccount}
              </label>
              <select
                id="merchant-account-select"
                value={activeMerchant.id}
                onChange={(e) => onSelectActiveMerchant(e.target.value)}
                className="h-10 px-3 text-xs sm:text-sm font-medium rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] w-full sm:w-auto sm:max-w-[280px] min-w-0 max-w-full truncate"
              >
                {merchants.map((m) => (
                  <option key={m.id} value={m.id}>
                    {lang === 'ar' ? m.nameAr : m.nameFr}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {ntfyConfig.enabled && (
          <div className="p-3.5 rounded-xl border border-[#0067C0]/20 dark:border-[#4CC2FF]/20 bg-[#0067C0]/[0.04] dark:bg-[#4CC2FF]/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 text-xs">
              <Bell className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0 mt-0.5 sm:mt-0" />
              <div>
                <span className="font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar'
                    ? 'إشعارات الطلبات الفورية عبر تطبيق ntfy مفعلة:'
                    : 'Alertes instantanées ntfy activées :'}
                </span>{' '}
                <span className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar'
                    ? 'اشترك في قناة'
                    : 'Abonnez-vous au canal'}{' '}
                  <code dir="ltr" className="font-mono font-bold text-[#0067C0] dark:text-[#4CC2FF]">
                    {ntfyConfig.topic}
                  </code>{' '}
                  {lang === 'ar' ? 'ليصلك كل طلب جديد فوراً.' : 'pour recevoir chaque demande.'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 max-w-full">
              <a
                href={buildNtfySubscribeUrls(ntfyConfig).appDeepLink}
                className="btn-primary !min-h-[32px] h-8 !px-3 !rounded-lg text-xs"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'فتح في ntfy' : 'Ouvrir ntfy'}</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(ntfyConfig.topic).catch(() => {});
                  setCopiedNtfyTopic(true);
                  setTimeout(() => setCopiedNtfyTopic(false), 1800);
                }}
                className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg text-xs font-medium border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] hover:bg-black/[0.04]"
              >
                {copiedNtfyTopic ? (
                  <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedNtfyTopic ? (lang === 'ar' ? 'تم النسخ' : 'Copié') : lang === 'ar' ? 'نسخ القناة' : 'Topic'}</span>
              </button>
            </div>
          </div>
        )}

        {activeMerchant ? (
          <>
            <div className="pt-5 border-t border-[#E2E8F0] dark:border-white/[0.08] flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h2 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {lang === 'ar' ? activeMerchant.nameAr : activeMerchant.nameFr}
                  </h2>
                  {isVerified ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
                      <ShieldCheck className="w-4 h-4" />
                      {t.quotes.verifiedBadge}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B45309] dark:text-[#FBBF24]">
                      <AlertTriangle className="w-4 h-4" />
                      {activeMerchant.verificationStatus === 'pending'
                        ? t.admin.statusPending
                        : t.admin.statusRevoked}
                    </span>
                  )}
                  {liveSettings.free_launch_mode !== false ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
                      {activeMerchant.tier === 'pro' && <Award className="w-4 h-4 text-[#A17C12] dark:text-[#E5BD4B]" />}
                      <span>
                        {lang === 'ar'
                          ? 'عضوية إطلاق مجانية — دون معاليم'
                          : 'Accès gratuit lancement — sans frais'}
                      </span>
                    </span>
                  ) : activeMerchant.tier === 'pro' ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#A17C12] dark:text-[#E5BD4B]">
                      <Award className="w-4 h-4" />
                      {t.merchant.tierPro}
                    </span>
                  ) : (
                    <span className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                      {t.merchant.tierStandard}
                    </span>
                  )}
                </div>
                <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{lang === 'ar' ? activeMerchant.districtAr : activeMerchant.districtFr}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">MF: {activeMerchant.matriculeFiscal}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {activeMerchant.specialties
                      .map((s) => getBrandById(s)?.name)
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 sm:gap-6 min-w-0 max-w-full">
                <div>
                  <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    {t.quotes.trustScore}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 text-base font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                    <Star className="w-4 h-4 fill-[#C59B27] text-[#C59B27]" />
                    {activeMerchant.trustScore.toFixed(1)}
                  </div>
                </div>
                <div className="h-8 w-px bg-[#E2E8F0] dark:bg-white/[0.08]" />
                <div>
                  <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    {t.merchant.avgResponse}
                  </div>
                  <div className="mt-0.5 text-base font-bold font-mono-tabular text-[#0067C0] dark:text-[#4CC2FF]">
                    {activeMerchant.avgResponseMinutes} {t.quotes.minutesShort}
                  </div>
                </div>
                <div className="h-8 w-px bg-[#E2E8F0] dark:bg-white/[0.08]" />
                <div>
                  <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    {t.merchant.completedDeals}
                  </div>
                  <div className="mt-0.5 text-base font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {activeMerchant.completedDeals}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFounderCardOpen(true)}
                  className="btn-secondary !min-h-[38px] h-9 !px-3.5 text-xs shrink-0"
                >
                  <Award className="w-3.5 h-3.5 text-[#C59B27] shrink-0" />
                  <span>{lang === 'ar' ? 'بطاقة الشريك المؤسس' : 'Carte Fondateur'}</span>
                </button>
              </div>
            </div>

            {!isVerified && (
              <div className="px-4 py-3 rounded-lg bg-[#D97706]/10 border border-[#D97706]/25 text-xs sm:text-sm text-[#92400E] dark:text-[#FDE68A]">
                {t.merchant.unverifiedWarning}
              </div>
            )}
          </>
        ) : (
          <div className="pt-4 border-t border-[#E2E8F0] dark:border-white/[0.08] px-4 py-4 rounded-lg bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08] text-xs sm:text-sm text-[#1B1B1B] dark:text-[#E5E5E5]">
            {lang === 'ar'
              ? 'لا توجد محلات أو تجار مسجلون بعد. بعد تفعيل أول تاجر حقيقي من لوحة الإدارة سيتمكن من الرد على طلبات المشترين هنا مباشرة.'
              : 'Aucun vendeur vérifié enregistré pour le moment. Dès que l’administration ajoute un magasin réel, il pourra répondre aux demandes ici.'}
          </div>
        )}
      </section>

      {/* Merchant Sub-Tab Switcher: Leads vs D17 Billing & Subscriptions */}
      {activeMerchant && liveSettings.free_launch_mode === false && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMerchantSubTab('leads')}
            className={`h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              merchantSubTab === 'leads'
                ? 'btn-crystal-active'
                : 'btn-secondary'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'طلبات القطع المفتوحة' : 'Demandes ouvertes'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMerchantSubTab('billing')}
            className={`h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              merchantSubTab === 'billing'
                ? 'btn-crystal-active'
                : 'btn-secondary'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>
              {lang === 'ar'
                ? 'الفوترة والاشتراكات (D17)'
                : 'Abonnements & Crédits (D17)'}
            </span>
          </button>
        </div>
      )}

      {merchantSubTab === 'billing' && activeMerchant && liveSettings.free_launch_mode === false ? (
        <MerchantBillingTab lang={lang} merchant={activeMerchant} />
      ) : (
        <>

      {/* Success Toast */}
      {quoteToast && (
        <div className="fluent-card rounded-xl px-5 py-4 border-[#0F7B0F]/35 dark:border-[#6CCB5F]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-medium text-[#0F7B0F] dark:text-[#6CCB5F]">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{quoteToast.message}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={
                quoteToast.buyerPhone && quoteToast.buyerPhone.replace(/\D/g, '').length >= 8
                  ? getWhatsAppUrl(quoteToast.buyerPhone, quoteToast.shareText)
                  : `https://wa.me/?text=${encodeURIComponent(quoteToast.shareText || '')}`
              }
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-3.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 bg-gradient-to-b from-[#22C55E] to-[#15803D] hover:from-[#16A34A] hover:to-[#166534] text-white"
            >
              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'ar' ? 'إرسال للحريف واتساب' : 'WhatsApp client'}</span>
            </a>
            <a
              href={
                getSafeTelegramGroupUrl(liveSettings.telegram_group_url) || TELEGRAM_GROUP_URL
              }
              target="_blank"
              rel="noopener noreferrer"
              className="btn-crystal-soft !min-h-[36px] h-9 !px-3.5 !rounded-lg text-xs inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'ar' ? 'Texiar Club' : 'Club Texiar'}</span>
            </a>
            <button
              type="button"
              onClick={() => onInspectInQuotesHub(quoteToast.requestId)}
              className="btn-primary !min-h-[36px] h-9 !px-4 !rounded-lg text-xs shrink-0"
            >
              {t.wizard.viewQuotesBtn}
            </button>
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <section className="fluent-card rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[160px] max-w-full sm:max-w-xs">
            <Search className="w-4 h-4 text-[#71717A] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.merchant.searchPlaceholder}
              className="w-full h-9 ps-9 pe-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
            />
          </div>

          <select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] max-w-full min-w-0"
          >
            <option value="all">{t.merchant.filterBrand}</option>
            {CAR_BRANDS.map((b) => (
              <option key={b.id} value={b.id}>
                {lang === 'ar' ? `${b.arName} (${b.name})` : b.name}
              </option>
            ))}
          </select>

          <select
            value={govFilter}
            onChange={(e) => setGovFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] max-w-full min-w-0"
          >
            <option value="all">{t.merchant.filterGov}</option>
            {TUNISIA_GOVERNORATES.map((g) => (
              <option key={g.id} value={g.id}>
                {g[lang]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 min-w-0 max-w-full">
          <div className="inline-flex flex-wrap max-w-full gap-0.5 p-1 rounded-lg bg-black/[0.045] dark:bg-white/[0.06]">
            {(
              [
                { id: 'all', label: t.merchant.filterStatusAll },
                { id: 'pending', label: t.merchant.filterStatusPending },
                { id: 'quoted', label: t.merchant.filterStatusQuoted },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setQuoteStatusFilter(item.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  quoteStatusFilter === item.id
                    ? 'bg-white dark:bg-[#333333] text-[#1B1B1B] dark:text-white shadow-xs font-semibold'
                    : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <span className="text-xs font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3] whitespace-nowrap">
            {filteredRequests.length} {t.merchant.leadsFound}
          </span>
        </div>
      </section>

      {/* Live Leads Feed */}
      {filteredRequests.length === 0 ? (
        <div className="fluent-card rounded-xl p-12 text-center space-y-3">
          <p className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {t.merchant.noLeadsTitle}
          </p>
          <p className="text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">{t.merchant.noLeadsDesc}</p>
          <button
            type="button"
            onClick={() => {
              setBrandFilter('all');
              setGovFilter('all');
              setQuoteStatusFilter('all');
              setSearchQuery('');
            }}
            className="btn-primary !min-h-[36px] h-9 !px-4 !rounded-lg text-xs"
          >
            {t.merchant.resetFilters}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredRequests.map((req) => {
            const brand = getBrandById(req.brandId);
            const existingQuotes = quotes.filter((q) => q.requestId === req.id);
            const myQuote = activeMerchant
              ? existingQuotes.find((q) => q.merchantId === activeMerchant.id)
              : undefined;
            const isSpecialtyMatch = activeMerchant
              ? activeMerchant.specialties.includes(req.brandId)
              : false;

            return (
              <article
                key={req.id}
                className="fluent-card fluent-reveal rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex gap-4">
                  {req.photoUrl && (
                    <div className="w-24 h-24 rounded-lg overflow-hidden border border-[#E2E8F0] dark:border-white/[0.08] shrink-0">
                      <PartImage
                        src={req.photoUrl}
                        alt={req.partName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                          {req.referenceCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                          {brand?.name} {req.model} {req.year}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatRelativeTime(req.createdAt, lang)}
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5] leading-snug">
                      {req.partName}
                    </h3>

                    {req.description && (
                      <p className="text-xs sm:text-sm text-[#525252] dark:text-[#B3B3B3] line-clamp-2">
                        {req.description}
                      </p>
                    )}

                    <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                        {getGovernorateLabel(req.governorateId, lang)}
                      </span>
                      <span>{t.fuel[req.fuelType]}</span>
                      {req.vin && <span className="font-mono-tabular">VIN: {req.vin}</span>}
                      {req.buyerRole === 'mechanic' && (
                        <span className="inline-flex items-center gap-1 font-medium text-[#1B1B1B] dark:text-[#E5E5E5]">
                          <Wrench className="w-3 h-3" />
                          {t.wizard.roleMechanic}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="pt-3.5 border-t border-[#E2E8F0] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] flex items-center gap-2.5">
                    <span className="font-mono-tabular font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                      {existingQuotes.length}{' '}
                      {existingQuotes.length === 1 ? t.quotes.offerSingular : t.quotes.offersCount}
                    </span>
                    {isSpecialtyMatch && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#0F7B0F] dark:text-[#6CCB5F] font-medium">
                          {lang === 'ar' ? 'ضمن تخصصك' : 'Dans votre spécialité'}
                        </span>
                      </>
                    )}
                    {myQuote && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                          {t.merchant.alreadyQuoted} ({formatTnd(myQuote.priceTnd, lang)})
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {req.buyerPhone && req.buyerPhone.replace(/\D/g, '').length >= 8 && (
                      <a
                        href={getWhatsAppUrl(
                          req.buyerPhone,
                          lang === 'ar'
                            ? `السلام عليكم، بخصوص طلبك على Texiar (${req.referenceCode}): ${req.partName}`
                            : `Bonjour, concernant votre demande Texiar (${req.referenceCode}) : ${req.partName}`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[36px] px-3 py-1.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold bg-gradient-to-b from-[#22C55E] to-[#15803D] hover:from-[#16A34A] hover:to-[#166534] text-white transition-colors whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{lang === 'ar' ? 'واتساب الحريف' : 'WhatsApp client'}</span>
                      </a>
                    )}
                    {activeMerchant && (
                      <button
                        type="button"
                        onClick={() => openQuoteDrawer(req)}
                        className={`min-h-[36px] px-3.5 py-1.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold max-w-full text-center transition-colors ${
                          myQuote
                            ? 'border border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10'
                            : 'btn-crystal-active'
                        }`}
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{myQuote ? t.merchant.quoteSentBtn : t.merchant.sendQuoteBtn}</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

        </>
      )}

      {/* 10-Second Precision Quote Slide-Over Drawer */}
      {drawerRequest && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex justify-end"
          onClick={() => setDrawerRequest(null)}
        >
          <div
            className="w-full max-w-lg h-full bg-[#F8F9FB] dark:bg-[#242424] border-s border-[#E2E8F0] dark:border-white/[0.1] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-6 py-5 border-b border-[#E2E8F0] dark:border-white/[0.08] flex items-start justify-between gap-4 bg-white/80 dark:bg-[#2C2C2C]/80">
              <div>
                <h2 className="text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {t.merchant.drawerTitle}
                </h2>
                <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5">
                  {t.merchant.drawerSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerRequest(null)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Target Request Context */}
            <div className="px-6 py-3.5 border-b border-[#E2E8F0] dark:border-white/[0.08] bg-[#0067C0]/[0.05] dark:bg-[#4CC2FF]/[0.07]">
              <div className="text-xs font-mono-tabular font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                {drawerRequest.referenceCode} · {getBrandById(drawerRequest.brandId)?.name}{' '}
                {drawerRequest.model} {drawerRequest.year}
              </div>
              <div className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] mt-0.5">
                {drawerRequest.partName}
              </div>
              {drawerRequest.vin && (
                <div className="text-xs font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5">
                  VIN: {drawerRequest.vin}
                </div>
              )}
            </div>

            {/* Fast Structured Form */}
            <form onSubmit={handleSubmitQuote} className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {t.merchant.priceLabel} *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={priceTnd}
                    onChange={(e) => setPriceTnd(e.target.value)}
                    placeholder={t.merchant.pricePlaceholder}
                    className="w-full h-11 px-3.5 text-base font-mono-tabular font-bold rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E] text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {t.merchant.partBrandLabel}
                  </label>
                  <input
                    type="text"
                    value={partBrand}
                    onChange={(e) => setPartBrand(e.target.value)}
                    placeholder={t.merchant.partBrandPlaceholder}
                    className="w-full h-11 px-3.5 text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E] text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                  />
                </div>
              </div>

              {/* Condition */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {t.merchant.conditionLabel}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['oem_new', 'aftermarket_new', 'used_ferraille'] as PartCondition[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCondition(c)}
                      className={`h-10 px-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                        condition === c
                          ? 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 border-[#0067C0] dark:border-[#4CC2FF] text-[#0067C0] dark:text-[#4CC2FF]'
                          : 'bg-white dark:bg-[#1E1E1E] border-[#E2E8F0] dark:border-white/[0.1] text-[#3F3F46] dark:text-[#D4D4D8]'
                      }`}
                    >
                      {t.condition[c]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Warranty Presets */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {t.merchant.warrantyLabel}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {WARRANTY_PRESETS.map((preset) => (
                    <button
                      key={preset.days}
                      type="button"
                      onClick={() => setWarrantyDays(preset.days)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium max-w-full text-center transition-colors ${
                        warrantyDays === preset.days
                          ? 'bg-[#0F7B0F]/10 dark:bg-[#6CCB5F]/15 border-[#0F7B0F] dark:border-[#6CCB5F] text-[#0F7B0F] dark:text-[#6CCB5F] font-semibold'
                          : 'bg-white dark:bg-[#1E1E1E] border-[#E2E8F0] dark:border-white/[0.1] text-[#3F3F46] dark:text-[#D4D4D8]'
                      }`}
                    >
                      {preset[lang]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Delivery */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {t.merchant.deliveryLabel}
                  </label>
                  <select
                    value={deliveryOption}
                    onChange={(e) => setDeliveryOption(e.target.value as DeliveryOption)}
                    className="w-full h-10 px-3 text-xs font-medium rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E] text-[#1B1B1B] dark:text-[#F5F5F5]"
                  >
                    <option value="nationwide_24h">{t.delivery.nationwide_24h}</option>
                    <option value="same_day_local">{t.delivery.same_day_local}</option>
                    <option value="store_pickup">{t.delivery.store_pickup}</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {t.merchant.deliveryFeeLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={deliveryFeeTnd}
                    onChange={(e) => setDeliveryFeeTnd(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E] text-[#1B1B1B] dark:text-[#F5F5F5]"
                  />
                </div>
              </div>

              {/* Notes */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {t.merchant.notesLabel}
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t.merchant.notesPlaceholder}
                  className="w-full p-3 text-sm rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E] text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                />
              </div>

              {/* Optional Stock Photo */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {t.merchant.stockPhotoLabel}
                </label>
                <input
                  ref={stockFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleStockFileChange(e.target.files?.[0])}
                  className="hidden"
                />
                {stockPhotoUrl ? (
                  <div className="relative rounded-lg overflow-hidden border border-[#E2E8F0] dark:border-white/[0.1] h-36">
                    <PartImage
                      src={stockPhotoUrl}
                      alt="Stock part"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setStockPhotoUrl(undefined)}
                      className="absolute top-2 end-2 h-7 px-2.5 inline-flex items-center gap-1 rounded-md bg-black/75 text-white text-xs"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{t.wizard.removePhoto}</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => stockFileInputRef.current?.click()}
                      className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E] text-[#1B1B1B] dark:text-[#F5F5F5]"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      <span>{t.merchant.uploadStockPhoto}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStockPhotoUrl(ASSET_IMAGES.clutchKit)}
                      className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium text-[#525252] dark:text-[#B3B3B3] hover:text-[#0067C0] dark:hover:text-[#4CC2FF]"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>{t.merchant.sampleStockPhoto}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Drawer Sticky Actions */}
              <div className="pt-4 border-t border-[#E2E8F0] dark:border-white/[0.08] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDrawerRequest(null)}
                  className="h-10 px-4 rounded-lg text-xs font-semibold border border-[#D4DBE4] dark:border-white/[0.14] text-[#1B1B1B] dark:text-[#F5F5F5]"
                >
                  {t.merchant.cancel}
                </button>
                <button
                  type="submit"
                  className="btn-primary h-10 px-5 text-xs"
                >
                  <Check className="w-4 h-4" />
                  <span>{t.merchant.submitQuote}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activeMerchant && (
        <FounderCardModal
          open={founderCardOpen}
          onClose={() => setFounderCardOpen(false)}
          lang={lang}
          merchants={merchants}
          mechanics={mechanics}
          initialName={lang === 'ar' ? activeMerchant.nameAr : activeMerchant.nameFr}
          initialGovernorateId={activeMerchant.governorateId}
          initialRole="merchant"
        />
      )}
    </div>
  );
};
