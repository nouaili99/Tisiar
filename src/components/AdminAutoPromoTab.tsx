import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  ExternalLink,
  Link2,
  Loader2,
  Megaphone,
  MessageCircle,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import { CAR_BRANDS, TUNISIA_GOVERNORATES } from '../data/tunisiaCatalog';
import { AdminPromoMediaKit } from './AdminPromoMediaKit';
import {
  getFacebookShareUrl,
  getMessengerUrl,
  getTelegramUrl,
  getWhatsAppUrl,
  useAppSettings,
} from '../context/SettingsContext';
import {
  AudienceSegmentId,
  AutoPromoSnapshot,
  PromoDraftRecord,
  PromoGoalId,
  buildAdCampaignFromPromo,
  buildSubscriptionRenewalWhatsAppUrl,
  computeAudienceSegments,
  deletePromoDraft,
  enhancePromoDraftWithAi,
  generateTargetedPromoDraft,
  getAutoPromoSnapshot,
  getExpiringSubscriptions,
  prependPromoDraft,
  runAutonomousPromoScan,
  saveAutoPromoSnapshot,
  subscribeAutoPromo,
  updateAutoPilotRules,
  updatePromoDraftStatus,
} from '../services/autoPromoService';
import { shortenUrlsInText } from '../services/shortLinkService';
import {
  BillingSnapshot,
  getBillingSnapshot,
  subscribeBilling,
} from '../services/billingService';
import {
  OutreachSnapshot,
  getOutreachSnapshot,
  subscribeOutreach,
} from '../services/outreachService';
import {
  AdCampaign,
  AdPlacement,
  Language,
  MechanicWorkshop,
  Merchant,
  PartQuote,
  PartRequest,
} from '../types/marketplace';

interface AdminAutoPromoTabProps {
  lang: Language;
  merchants: Merchant[];
  mechanics: MechanicWorkshop[];
  requests: PartRequest[];
  quotes: PartQuote[];
  adCampaigns: AdCampaign[];
  onAddAdCampaign: (campaign: AdCampaign) => void;
  onJumpToTab: (
    tab:
      | 'ferraille'
      | 'mechanics'
      | 'billing_d17'
      | 'escrow_sales'
      | 'outreach_ai'
      | 'campaigns'
      | 'platform_settings'
  ) => void;
}

const GOAL_OPTIONS: Array<{ id: PromoGoalId; ar: string; fr: string }> = [
  { id: 'ai_phone_diagnosis', ar: '📱 تشخيص الأعطال بالهاتف (قيمة أخرى لهاتفك)', fr: '📱 Diagnostic IA par téléphone (gratuit 2 mois)' },
  { id: 'merchant_trial_60d', ar: 'استقطاب تجار (شهرين مجاناً)', fr: 'Recruter vendeurs (2 mois gratuits)' },
  { id: 'unanswered_request_push', ar: 'ترويج طلبات بدون عروض', fr: 'Pousser demandes sans devis' },
  { id: 'escrow_trust_buyers', ar: 'تعزيز ثقة المشترين (Escrow D17)', fr: 'Confiance acheteurs (Escrow D17)' },
  { id: 'pro_d17_upgrade', ar: 'ترقية التجار لباقة موثّق Pro', fr: 'Upgrade Vérifié Pro (D17)' },
  { id: 'mechanics_growth', ar: 'ضم ورشات ميكانيك جديدة', fr: 'Recruter des garages' },
];

export const AdminAutoPromoTab: React.FC<AdminAutoPromoTabProps> = ({
  lang,
  merchants,
  mechanics,
  requests,
  quotes,
  adCampaigns,
  onAddAdCampaign,
  onJumpToTab,
}) => {
  const { settings } = useAppSettings();
  const isFreeLaunch = settings.free_launch_mode !== false;
  const [autoSnap, setAutoSnap] = useState<AutoPromoSnapshot>(() => getAutoPromoSnapshot());
  const [billingSnap, setBillingSnap] = useState<BillingSnapshot>(() => getBillingSnapshot());
  const [outreachSnap, setOutreachSnap] = useState<OutreachSnapshot>(() => getOutreachSnapshot());

  useEffect(() => subscribeAutoPromo(setAutoSnap), []);
  useEffect(() => subscribeBilling(setBillingSnap), []);
  useEffect(() => subscribeOutreach(setOutreachSnap), []);

  // Builder state
  const [selectedSegment, setSelectedSegment] = useState<AudienceSegmentId>('open_requests_no_quotes');
  const [selectedGoal, setSelectedGoal] = useState<PromoGoalId>('merchant_trial_60d');
  const [selectedGov, setSelectedGov] = useState<string>('all');
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [publishPlacement, setPublishPlacement] = useState<Exclude<AdPlacement, 'paused'>>(
    autoSnap.rules.defaultPlacement
  );
  const [activeDraft, setActiveDraft] = useState<PromoDraftRecord | null>(null);
  const [aiEnhancing, setAiEnhancing] = useState(false);
  const [shorteningDraft, setShorteningDraft] = useState(false);
  const [shorteningQueueId, setShorteningQueueId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showAutomationPanel, setShowAutomationPanel] = useState(false);

  const showNotice = (text: string, ok = true) => {
    setNotice({ ok, text });
    window.setTimeout(() => setNotice((prev) => (prev?.text === text ? null : prev)), 4000);
  };

  // Auto-run lightweight scan on first open when Auto-Pilot is enabled and queue is empty
  useEffect(() => {
    if (autoSnap.rules.enabled && autoSnap.queue.length === 0 && !autoSnap.lastAutoRunAt) {
      const next = runAutonomousPromoScan({
        requests,
        quotes,
        merchants,
        mechanics,
        prospects: outreachSnap.prospects,
        settings,
      });
      setAutoSnap(next);
    }
  }, [
    autoSnap.rules.enabled,
    autoSnap.queue.length,
    autoSnap.lastAutoRunAt,
    requests,
    quotes,
    merchants,
    mechanics,
    outreachSnap.prospects,
    settings,
  ]);

  const segments = useMemo(
    () =>
      computeAudienceSegments({
        merchants,
        mechanics,
        requests,
        quotes,
        prospects: outreachSnap.prospects,
      }),
    [merchants, mechanics, requests, quotes, outreachSnap.prospects]
  );

  const expiringSubs = useMemo(
    () =>
      getExpiringSubscriptions({
        merchants,
        subscriptions: billingSnap.subscriptions,
        warningDays: autoSnap.rules.expiryWarningDays,
      }),
    [merchants, billingSnap.subscriptions, autoSnap.rules.expiryWarningDays]
  );

  const pendingD17Count = useMemo(
    () => billingSnap.payments.filter((p) => p.status === 'pending').length,
    [billingSnap.payments]
  );
  const activeEscrowCount = useMemo(
    () =>
      billingSnap.escrowOrders.filter(
        (o) => o.status !== 'completed_released' && o.status !== 'refunded'
      ).length,
    [billingSnap.escrowOrders]
  );
  const newProspectsCount = useMemo(
    () => outreachSnap.prospects.filter((p) => p.status === 'new').length,
    [outreachSnap.prospects]
  );
  const liveBannersCount = useMemo(
    () => adCampaigns.filter((a) => a.placement !== 'paused').length,
    [adCampaigns]
  );
  const queuedPromos = useMemo(
    () => autoSnap.queue.filter((q) => q.status === 'queued'),
    [autoSnap.queue]
  );
  const openUnansweredCount = useMemo(
    () => segments.find((s) => s.id === 'open_requests_no_quotes')?.count ?? 0,
    [segments]
  );
  const unverifiedMerchantsCount = useMemo(
    () => segments.find((s) => s.id === 'unverified_merchants')?.count ?? 0,
    [segments]
  );
  const availableGoals = useMemo(
    () =>
      isFreeLaunch
        ? GOAL_OPTIONS.filter((g) => g.id !== 'pro_d17_upgrade' && g.id !== 'escrow_trust_buyers')
        : GOAL_OPTIONS,
    [isFreeLaunch]
  );

  const handleCopy = (id: string, text: string) => {
    try {
      void navigator.clipboard?.writeText(text);
    } catch {
      // Ignore clipboard error
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const handleRunAutoScan = () => {
    const next = runAutonomousPromoScan({
      requests,
      quotes,
      merchants,
      mechanics,
      prospects: outreachSnap.prospects,
      settings,
    });
    const addedCount = Math.max(0, next.queue.length - autoSnap.queue.length);
    setAutoSnap(next);
    showNotice(
      addedCount > 0
        ? lang === 'ar'
          ? `تم توليد ${addedCount} حملات إشهارية تلقائية جاهزة في الطابور!`
          : `${addedCount} campagne(s) auto générée(s) dans la file !`
        : lang === 'ar'
          ? 'الطابور محدّث بالفعل بأحدث الطلبات والشرائح.'
          : 'La file auto est déjà à jour avec les segments actuels.'
    );
  };

  const handleGenerateDraft = () => {
    const draft = generateTargetedPromoDraft({
      segment: selectedSegment,
      goal: selectedGoal,
      governorateId: selectedGov,
      brandId: selectedBrand,
      settings,
      requests,
      quotes,
      merchants,
      mechanics,
      prospects: outreachSnap.prospects,
      includeUtm: autoSnap.rules.autoIncludeUtm,
      defaultPlacement: publishPlacement,
      source: 'manual',
    });
    setActiveDraft(draft);
    prependPromoDraft(draft);
    showNotice(
      lang === 'ar'
        ? 'تم إعداد صياغة الإشهار الموجّه وحفظها في الطابور.'
        : 'Brouillon de publicité ciblée généré et ajouté à la file.'
    );
  };

  const handleEnhanceAi = async () => {
    const target =
      activeDraft ??
      generateTargetedPromoDraft({
        segment: selectedSegment,
        goal: selectedGoal,
        governorateId: selectedGov,
        brandId: selectedBrand,
        settings,
        requests,
        quotes,
        merchants,
        mechanics,
        prospects: outreachSnap.prospects,
        includeUtm: autoSnap.rules.autoIncludeUtm,
        defaultPlacement: publishPlacement,
        source: 'manual',
      });
    setAiEnhancing(true);
    const res = await enhancePromoDraftWithAi(target, lang, settings);
    setAiEnhancing(false);
    setActiveDraft(res.draft);
    if (res.ok) {
      prependPromoDraft(res.draft);
      showNotice(
        lang === 'ar'
          ? 'تم تحسين الإعلان بالذكاء الاصطناعي بنجاح!'
          : 'Texte publicitaire amélioré par IA !'
      );
    } else {
      showNotice(
        lang === 'ar'
          ? 'تم الإبقاء على الصياغة الجاهزة (مفتاح الذكاء الاصطناعي غير مفعّل بعد).'
          : 'Texte modèle conservé (IA serveur non configurée).',
        true
      );
    }
  };

  const handleShortenDraftLinks = async (draft: PromoDraftRecord, isQueueItem = false) => {
    if (isQueueItem) {
      setShorteningQueueId(draft.id);
    } else {
      setShorteningDraft(true);
    }

    const [fbAr, fbFr, waAr, waFr, tgAr, tUrl] = await Promise.all([
      shortenUrlsInText(draft.facebookTextAr),
      shortenUrlsInText(draft.facebookTextFr),
      shortenUrlsInText(draft.whatsappTextAr),
      shortenUrlsInText(draft.whatsappTextFr),
      shortenUrlsInText(draft.telegramTextAr),
      shortenUrlsInText(draft.targetUrl),
    ]);

    const updated: PromoDraftRecord = {
      ...draft,
      facebookTextAr: fbAr.text,
      facebookTextFr: fbFr.text,
      whatsappTextAr: waAr.text,
      whatsappTextFr: waFr.text,
      telegramTextAr: tgAr.text,
      targetUrl: tUrl.text,
    };

    const totalReplaced =
      fbAr.replacedCount + fbFr.replacedCount + waAr.replacedCount + waFr.replacedCount + tgAr.replacedCount;

    if (!isQueueItem) {
      setActiveDraft(updated);
      setShorteningDraft(false);
    } else {
      setShorteningQueueId(null);
    }

    const snap = getAutoPromoSnapshot();
    const existsInQueue = snap.queue.some((q) => q.id === draft.id);
    if (existsInQueue) {
      saveAutoPromoSnapshot({
        ...snap,
        queue: snap.queue.map((q) => (q.id === draft.id ? updated : q)),
      });
    }

    showNotice(
      totalReplaced > 0 || tUrl.replacedCount > 0
        ? lang === 'ar'
          ? 'تم اختصار الروابط داخل نصوص فيسبوك وواتساب وتليغرام بنجاح!'
          : 'Liens raccourcis dans les textes Facebook, WhatsApp et Telegram !'
        : lang === 'ar'
          ? 'الروابط داخل هذا الإعلان مختصرة وجاهزة بالفعل.'
          : 'Les liens de cette annonce sont déjà courts.'
    );
  };

  const handlePublishBanner = (draft: PromoDraftRecord, placement?: Exclude<AdPlacement, 'paused'>) => {
    const chosenPlacement = placement ?? draft.suggestedPlacement ?? publishPlacement;
    const campaign = buildAdCampaignFromPromo(draft, chosenPlacement);
    onAddAdCampaign(campaign);
    updatePromoDraftStatus(draft.id, 'published');
    showNotice(
      lang === 'ar'
        ? `تم نشر البانر الإشهاري داخل المنصة (${chosenPlacement === 'buyer_banner' ? 'صفحة الطلبات' : 'صفحة مقارنة الأسعار'})!`
        : 'Bannière publiée en direct dans l’application !'
    );
  };

  const tgHandle = settings.telegram_handle || '@Katounsi';
  const lastRunLabel = autoSnap.lastAutoRunAt
    ? new Date(autoSnap.lastAutoRunAt).toLocaleString(lang === 'ar' ? 'ar-TN' : 'fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
        day: 'numeric',
        month: 'short',
      })
    : lang === 'ar'
      ? 'لم يُشغّل بعد'
      : 'Jamais lancé';

  return (
    <div className="space-y-6">
      {/* 1. Owner Personal Command Center — Quick Manual Control */}
      <section className="fluent-card rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
              <Zap className="w-4 h-4" />
              <span>
                {lang === 'ar'
                  ? 'لوحة قيادة المالك والإشهار التلقائي'
                  : 'Centre de pilotage Propriétaire & Auto-Promo'}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar'
                ? 'تحكم يدوي سريع في منصة Texiar + حملات إشهار ذاتية التشغيل'
                : 'Contrôle manuel simplifié + moteur publicitaire autonome'}
            </h2>
            <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? `آخر فحص تلقائي للاستهداف: ${lastRunLabel} · البانرات النشطة داخل المنصة: ${liveBannersCount}`
                : `Dernier scan auto : ${lastRunLabel} · Bannières actives : ${liveBannersCount}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => updateAutoPilotRules({ enabled: !autoSnap.rules.enabled })}
              className={`h-10 px-4 inline-flex items-center gap-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                autoSnap.rules.enabled
                  ? 'bg-[#0F7B0F] hover:bg-[#0C660C] text-white'
                  : 'btn-secondary'
              }`}
            >
              <Bot className="w-4 h-4" />
              <span>
                {autoSnap.rules.enabled
                  ? lang === 'ar'
                    ? 'التشغيل التلقائي: مفعّل'
                    : 'Auto-Pilote : ACTIF'
                  : lang === 'ar'
                    ? 'التشغيل التلقائي: متوقف'
                    : 'Auto-Pilote : PAUSE'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleRunAutoScan}
              className="btn-primary h-10 px-4 text-xs"
            >
              <Play className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar'
                  ? 'توليد دفعة إشهار الآن'
                  : 'Générer un lot auto'}
              </span>
            </button>
          </div>
        </div>

        {notice && (
          <div
            className={`rounded-xl px-4 py-3 text-xs font-semibold border flex items-center gap-2 ${
              notice.ok
                ? 'bg-[#0F7B0F]/10 border-[#0F7B0F]/25 text-[#0F7B0F] dark:text-[#6CCB5F]'
                : 'bg-[#DC2626]/10 border-[#DC2626]/25 text-[#B91C1C] dark:text-[#FCA5A5]'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
        )}

        {/* Actionable One-Click Shortcuts (Fee-free during 2-month launch!) */}
        {isFreeLaunch ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => onJumpToTab('outreach_ai')}
              className="text-start p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/75 dark:bg-white/[0.03] hover:border-[#0067C0]/50 transition-colors cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between">
                <Users className="w-4 h-4 text-[#0369A1] dark:text-[#7DD3FC]" />
                <span className="text-xl font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {newProspectsCount}
                </span>
              </div>
              <div className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar' ? 'تجار جدد جاهزون للدعوة' : 'Prospects prêts à inviter'}
              </div>
              <div className="text-[11px] text-[#0369A1] dark:text-[#7DD3FC] font-semibold">
                {lang === 'ar' ? 'دعوة عبر واتساب ←' : 'Inviter via WhatsApp →'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onJumpToTab('ferraille')}
              className="text-start p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/75 dark:bg-white/[0.03] hover:border-[#0067C0]/50 transition-colors cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between">
                <ShieldCheck className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F]" />
                <span className="text-xl font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {unverifiedMerchantsCount}
                </span>
              </div>
              <div className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar' ? 'محلات بانتظار التوثيق' : 'Boutiques à vérifier'}
              </div>
              <div className="text-[11px] text-[#0F7B0F] dark:text-[#6CCB5F] font-semibold">
                {lang === 'ar' ? 'مراجعة وتوثيق ←' : 'Vérifier →'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedSegment('open_requests_no_quotes')}
              className="text-start p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/75 dark:bg-white/[0.03] hover:border-[#0067C0]/50 transition-colors cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between">
                <Target className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <span className="text-xl font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {openUnansweredCount}
                </span>
              </div>
              <div className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar' ? 'طلبات قطع بدون عروض' : 'Demandes sans devis'}
              </div>
              <div className="text-[11px] text-[#0067C0] dark:text-[#4CC2FF] font-semibold">
                {lang === 'ar' ? 'استهدافها بإشهار ←' : 'Cibler maintenant →'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onJumpToTab('mechanics')}
              className="text-start p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/75 dark:bg-white/[0.03] hover:border-[#0067C0]/50 transition-colors cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between">
                <Megaphone className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F]" />
                <span className="text-xl font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {mechanics.length}
                </span>
              </div>
              <div className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar' ? 'ورشات الميكانيك المسجلة' : 'Garages inscrits'}
              </div>
              <div className="text-[11px] text-[#0F7B0F] dark:text-[#6CCB5F] font-semibold">
                {lang === 'ar' ? 'إدارة الدليل ←' : 'Gérer l’annuaire →'}
              </div>
            </button>
          </div>
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onJumpToTab('billing_d17')}
            className="text-start p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/75 dark:bg-white/[0.03] hover:border-[#0067C0]/50 dark:hover:border-[#4CC2FF]/50 transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-between">
              <CreditCard className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span className="text-xl font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                {pendingD17Count}
              </span>
            </div>
            <div className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar' ? 'تحويلات D17 بانتظار التأكيد' : 'Paiements D17 en attente'}
            </div>
            <div className="text-[11px] text-[#0067C0] dark:text-[#4CC2FF] font-semibold">
              {lang === 'ar' ? 'فتح والموافقة بضغطة ←' : 'Ouvrir & valider →'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onJumpToTab('escrow_sales')}
            className="text-start p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/75 dark:bg-white/[0.03] hover:border-[#0067C0]/50 dark:hover:border-[#4CC2FF]/50 transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-between">
              <ShieldCheck className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F]" />
              <span className="text-xl font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                {activeEscrowCount}
              </span>
            </div>
            <div className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar' ? 'عمليات شراء مضمون جارية' : 'Commandes Escrow actives'}
            </div>
            <div className="text-[11px] text-[#0F7B0F] dark:text-[#6CCB5F] font-semibold">
              {lang === 'ar' ? 'متابعة الشحن والتحرير ←' : 'Suivre & libérer →'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onJumpToTab('outreach_ai')}
            className="text-start p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/75 dark:bg-white/[0.03] hover:border-[#0067C0]/50 dark:hover:border-[#4CC2FF]/50 transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-between">
              <Users className="w-4 h-4 text-[#0369A1] dark:text-[#7DD3FC]" />
              <span className="text-xl font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                {newProspectsCount}
              </span>
            </div>
            <div className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar' ? 'تجار جدد جاهزون للدعوة' : 'Prospects prêts à inviter'}
            </div>
            <div className="text-[11px] text-[#0369A1] dark:text-[#7DD3FC] font-semibold">
              {lang === 'ar' ? 'إرسال عبر واتساب ←' : 'Contacter via WhatsApp →'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onJumpToTab('platform_settings')}
            className="text-start p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/75 dark:bg-white/[0.03] hover:border-[#0067C0]/50 dark:hover:border-[#4CC2FF]/50 transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-between">
              <CalendarClock className="w-4 h-4 text-[#C59B27] dark:text-[#E5BD4B]" />
              <span className="text-xl font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                {expiringSubs.length}
              </span>
            </div>
            <div className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar' ? 'اشتراكات تنتهي قريباً' : 'Abonnements bientôt expirés'}
            </div>
            <div className="text-[11px] text-[#A17C12] dark:text-[#E5BD4B] font-semibold">
              {lang === 'ar' ? 'الإعدادات / التذكير أدناه ←' : 'Paramètres / relance →'}
            </div>
          </button>
        </div>
        )}
      </section>

      {/* 2. Audience Segments (Live Targeting from Platform Data) */}
      <section className="fluent-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5] inline-flex items-center gap-2">
            <Target className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <span>
              {lang === 'ar'
                ? 'شرائح الجمهور المستهدف (اضغط لاختيار الشريحة)'
                : 'Segments cibles (cliquez pour cibler)'}
            </span>
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {segments.map((seg) => {
            const isSelected = selectedSegment === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => setSelectedSegment(seg.id)}
                className={`text-start p-3.5 rounded-xl border transition-colors cursor-pointer space-y-1.5 ${
                  isSelected
                    ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/[0.08] dark:bg-[#4CC2FF]/[0.12]'
                    : 'border-[#E2E8F0] dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.025] hover:bg-black/[0.02] dark:hover:bg-white/[0.04]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-2xl font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {seg.count}
                  </span>
                  {isSelected && (
                    <CheckCircle2 className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  )}
                </div>
                <div className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar' ? seg.labelAr : seg.labelFr}
                </div>
                <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3] leading-snug">
                  {lang === 'ar' ? seg.descriptionAr : seg.descriptionFr}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Targeted Ad Generator & One-Click Launcher */}
      <section className="fluent-card rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5] inline-flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <span>
              {lang === 'ar'
                ? 'مولّد الإشهار الموجّه (نشر مباشر داخل وخارج المنصة)'
                : 'Générateur de campagne ciblée (en 1 clic)'}
            </span>
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar' ? 'هدف الحملة الإشهارية' : 'Objectif'}
            </label>
            <select
              value={selectedGoal}
              onChange={(e) => setSelectedGoal(e.target.value as PromoGoalId)}
              className="w-full h-10 px-3 rounded-lg text-xs font-medium border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
            >
              {availableGoals.map((g) => (
                <option key={g.id} value={g.id}>
                  {lang === 'ar' ? g.ar : g.fr}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar' ? 'الولاية المستهدفة' : 'Gouvernorat cible'}
            </label>
            <select
              value={selectedGov}
              onChange={(e) => setSelectedGov(e.target.value)}
              className="w-full h-10 px-3 rounded-lg text-xs font-medium border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
            >
              <option value="all">
                {lang === 'ar' ? 'كل الولايات (24 ولاية)' : 'Toute la Tunisie (24)'}
              </option>
              {TUNISIA_GOVERNORATES.map((gov) => (
                <option key={gov.id} value={gov.id}>
                  {lang === 'ar' ? gov.ar : gov.fr}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar' ? 'ماركة السيارات المستهدفة' : 'Marque ciblée'}
            </label>
            <select
              value={selectedBrand}
              onChange={(e) => setSelectedBrand(e.target.value)}
              className="w-full h-10 px-3 rounded-lg text-xs font-medium border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
            >
              <option value="all">
                {lang === 'ar' ? 'جميع الماركات' : 'Toutes marques'}
              </option>
              {CAR_BRANDS.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {lang === 'ar' ? `${brand.arName} (${brand.name})` : brand.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar' ? 'مكان ظهور البانر بالمنصة' : 'Emplacement bannière'}
            </label>
            <select
              value={publishPlacement}
              onChange={(e) =>
                setPublishPlacement(e.target.value as Exclude<AdPlacement, 'paused'>)
              }
              className="w-full h-10 px-3 rounded-lg text-xs font-medium border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
            >
              <option value="buyer_banner">
                {lang === 'ar' ? 'أعلى صفحة طلب قطعة' : 'Bannière page Acheteur'}
              </option>
              <option value="quotes_banner">
                {lang === 'ar' ? 'داخل صفحة مقارنة الأسعار' : 'Bannière page Devis'}
              </option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleGenerateDraft}
            className="btn-primary h-10 px-4 text-xs"
          >
            <Megaphone className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'توليد الإعلان الموجّه' : 'Générer la campagne'}</span>
          </button>

          <button
            type="button"
            disabled={aiEnhancing}
            onClick={() => void handleEnhanceAi()}
            className="btn-crystal-soft h-10 px-4 text-xs disabled:opacity-60"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {aiEnhancing
                ? lang === 'ar'
                  ? 'جارٍ التحسين...'
                  : 'Optimisation...'
                : lang === 'ar'
                  ? 'تحسين بالذكاء الاصطناعي'
                  : 'Optimiser via IA'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onJumpToTab('campaigns')}
            className="btn-secondary h-10 px-4 text-xs"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'إدارة كل البانرات' : 'Gérer les bannières'}</span>
          </button>
        </div>

        {activeDraft && (
          <div className="rounded-xl border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 bg-[#0067C0]/[0.04] dark:bg-[#4CC2FF]/[0.06] p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar' ? activeDraft.titleAr : activeDraft.titleFr}
                </h4>
                <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? activeDraft.reasonAr : activeDraft.reasonFr}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={shorteningDraft}
                  onClick={() => void handleShortenDraftLinks(activeDraft, false)}
                  className="btn-crystal-soft h-9 px-3.5 text-xs shrink-0 disabled:opacity-60"
                >
                  {shorteningDraft ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {shorteningDraft
                      ? lang === 'ar'
                        ? 'جارٍ الاختصار...'
                        : 'En cours...'
                      : lang === 'ar'
                        ? 'اختصار الروابط'
                        : 'Raccourcir liens'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePublishBanner(activeDraft, publishPlacement)}
                  className="btn-primary h-9 px-3.5 text-xs shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'ar' ? 'نشر كبانر داخل المنصة' : 'Publier en bannière'}
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* Facebook / Instagram Post */}
              <div className="p-3.5 rounded-lg bg-white dark:bg-[#1E1E1E] border border-[#E2E8F0] dark:border-white/[0.1] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
                    {lang === 'ar' ? 'إعلان فيسبوك / إنستغرام / تيك توك' : 'Post Facebook / Instagram / TikTok'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        'active_fb',
                        lang === 'ar' ? activeDraft.facebookTextAr : activeDraft.facebookTextFr
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B1B1B] dark:text-white hover:underline cursor-pointer"
                  >
                    {copiedId === 'active_fb' ? (
                      <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === 'active_fb' ? (lang === 'ar' ? 'تم النسخ' : 'Copié') : lang === 'ar' ? 'نسخ' : 'Copier'}</span>
                  </button>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs text-[#333333] dark:text-[#D4D4D4] leading-relaxed">
                  {lang === 'ar' ? activeDraft.facebookTextAr : activeDraft.facebookTextFr}
                </pre>
              </div>

              {/* WhatsApp + Telegram Ready */}
              <div className="p-3.5 rounded-lg bg-white dark:bg-[#1E1E1E] border border-[#E2E8F0] dark:border-white/[0.1] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
                    {lang === 'ar' ? 'رسالة واتساب / تليغرام المباشرة' : 'Message WhatsApp / Telegram'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        'active_wa',
                        lang === 'ar' ? activeDraft.whatsappTextAr : activeDraft.whatsappTextFr
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B1B1B] dark:text-white hover:underline cursor-pointer"
                  >
                    {copiedId === 'active_wa' ? (
                      <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === 'active_wa' ? (lang === 'ar' ? 'تم النسخ' : 'Copié') : lang === 'ar' ? 'نسخ' : 'Copier'}</span>
                  </button>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs text-[#333333] dark:text-[#D4D4D4] leading-relaxed">
                  {lang === 'ar' ? activeDraft.whatsappTextAr : activeDraft.whatsappTextFr}
                </pre>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={getWhatsAppUrl(
                      '',
                      lang === 'ar' ? activeDraft.whatsappTextAr : activeDraft.whatsappTextFr
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'مشاركة عبر واتساب' : 'Partager WhatsApp'}</span>
                  </a>
                  <a
                    href={getTelegramUrl(tgHandle, activeDraft.telegramTextAr)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-crystal-soft h-9 px-3 text-xs"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{tgHandle}</span>
                  </a>
                  <a
                    href={getFacebookShareUrl(
                      activeDraft.targetUrl,
                      lang === 'ar' ? activeDraft.facebookTextAr : activeDraft.facebookTextFr
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#1877F2] hover:bg-[#166FE5] text-white transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'نشر على فيسبوك' : 'Partager FB'}</span>
                  </a>
                  {getMessengerUrl(settings.messenger_username, settings.facebook_page_url) && (
                    <a
                      href={getMessengerUrl(settings.messenger_username, settings.facebook_page_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0084FF] hover:bg-[#0073E6] text-white transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'ميسنجر' : 'Messenger'}</span>
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4. Auto-Generated Promo Queue (Ready for 1-Click Approval) */}
      <section className="fluent-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {lang === 'ar'
              ? `طابور الإشهار التلقائي الجاهز للموافقة (${queuedPromos.length})`
              : `File d’attente Auto-Promo (${queuedPromos.length})`}
          </h3>
        </div>

        {queuedPromos.length === 0 ? (
          <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
            {lang === 'ar'
              ? 'لا توجد حملات منتظرة حالياً. اضغط «توليد دفعة إشهار الآن» ليقوم النظام بتحضيرها تلقائياً.'
              : 'Aucune campagne en attente. Cliquez sur « Générer un lot auto ».'}
          </p>
        ) : (
          <div className="space-y-3">
            {queuedPromos.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-black/[0.015] dark:bg-white/[0.025] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                      {lang === 'ar' ? item.titleAr : item.titleFr}
                    </span>
                    <span className="text-[11px] font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                      {item.source === 'ai'
                        ? 'AI'
                        : item.source === 'auto'
                          ? lang === 'ar'
                            ? 'تلقائي'
                            : 'Auto'
                          : lang === 'ar'
                            ? 'يدوي'
                            : 'Manuel'}
                    </span>
                  </div>
                  <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                    {lang === 'ar' ? item.reasonAr : item.reasonFr}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handlePublishBanner(item)}
                    className="btn-primary h-9 px-3 text-xs"
                  >
                    <Megaphone className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'نشر كبانر' : 'Publier'}</span>
                  </button>
                  <a
                    href={getWhatsAppUrl(
                      '',
                      lang === 'ar' ? item.whatsappTextAr : item.whatsappTextFr
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'واتساب' : 'WhatsApp'}</span>
                  </a>
                  <button
                    type="button"
                    disabled={shorteningQueueId === item.id}
                    onClick={() => void handleShortenDraftLinks(item, true)}
                    className="btn-crystal-soft h-9 px-3 text-xs disabled:opacity-60"
                  >
                    {shorteningQueueId === item.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5" />
                    )}
                    <span>{lang === 'ar' ? 'اختصار' : 'Court'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        item.id,
                        lang === 'ar' ? item.facebookTextAr : item.facebookTextFr
                      )
                    }
                    className="btn-secondary h-9 px-3 text-xs"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === item.id ? (lang === 'ar' ? 'نُسخ' : 'Copié') : lang === 'ar' ? 'نسخ' : 'Copier'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deletePromoDraft(item.id)}
                    aria-label={lang === 'ar' ? 'حذف' : 'Supprimer'}
                    className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] dark:border-white/[0.12] text-[#71717A] hover:text-[#DC2626] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Compact, collapsed-by-default 6-image Promo Kit for Facebook & Outreach */}
      <AdminPromoMediaKit lang={lang} />

      {/* 5. Collapsible Auto-Pilot Rules & Expiring Subscription Quick Reminders */}
      <section className="fluent-card rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAutomationPanel((prev) => !prev)}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 text-start hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Bot className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
            <span className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] truncate">
              {lang === 'ar'
                ? 'إعدادات التشغيل التلقائي ومتابعة الاشتراكات'
                : 'Règles d’automatisation & relances'}
            </span>
          </div>
          {showAutomationPanel ? (
            <ChevronUp className="w-4 h-4 text-[#5C5C5C] shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#5C5C5C] shrink-0" />
          )}
        </button>

        {showAutomationPanel && (
          <div className="p-5 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className={`${isFreeLaunch ? 'lg:col-span-12' : 'lg:col-span-5'} space-y-3`}>
              <h3 className="text-xs font-bold text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar' ? 'قواعد التشغيل التلقائي للمنصة' : 'Règles d’automatisation'}
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                {[
                  {
                    key: 'autoDraftUnansweredRequests' as const,
                    labelAr: 'توليد إعلان تلقائي للطلبات المفتوحة بدون عروض',
                    labelFr: 'Brouillon auto pour les demandes sans devis',
                  },
                  {
                    key: 'autoPrepareDailyPack' as const,
                    labelAr: 'تحضير حزمة إشهار يومية لاستقطاب التجار والضمان',
                    labelFr: 'Pack quotidien auto vendeurs & Escrow',
                  },
                  {
                    key: 'autoFlagExpiringSubs' as const,
                    labelAr: 'رصد الاشتراكات التي تنتهي خلال 7 أيام للتذكير السريع',
                    labelFr: 'Signaler les abonnements expirant sous 7 jours',
                  },
                  {
                    key: 'autoIncludeUtm' as const,
                    labelAr: 'إرفاق روابط تتبّع (UTM) تلقائياً بكل إشهار',
                    labelFr: 'Ajouter des liens UTM automatiquement',
                  },
                ].map((rule) => (
                  <label
                    key={rule.key}
                    className="flex items-start justify-between gap-3 p-3 rounded-lg border border-[#E2E8F0] dark:border-white/[0.08] bg-white/60 dark:bg-white/[0.02] cursor-pointer"
                  >
                    <span className="text-[#1B1B1B] dark:text-[#F5F5F5] font-medium leading-snug">
                      {lang === 'ar' ? rule.labelAr : rule.labelFr}
                    </span>
                    <input
                      type="checkbox"
                      checked={autoSnap.rules[rule.key]}
                      onChange={(e) => updateAutoPilotRules({ [rule.key]: e.target.checked })}
                      className="mt-0.5 w-4 h-4 accent-[#0067C0]"
                    />
                  </label>
                ))}
              </div>
            </div>

            {!isFreeLaunch && (
              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-[#5C5C5C] dark:text-[#A3A3A3]">
                    {lang === 'ar'
                      ? `تذكير سريع للاشتراكات القريبة من الانتهاء (${expiringSubs.length})`
                      : `Relance rapide abonnements (${expiringSubs.length})`}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onJumpToTab('billing_d17')}
                    className="text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline cursor-pointer"
                  >
                    {lang === 'ar' ? 'إدارة كل الاشتراكات' : 'Tout gérer'}
                  </button>
                </div>

                {expiringSubs.length === 0 ? (
                  <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                    {lang === 'ar'
                      ? 'لا توجد اشتراكات تنتهي خلال الـ 7 أيام القادمة حالياً.'
                      : 'Aucun abonnement n’expire dans les 7 prochains jours.'}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {expiringSubs.slice(0, 6).map(({ merchant, daysLeft }) => (
                      <div
                        key={merchant.id}
                        className="p-3 rounded-lg border border-[#E2E8F0] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-white/60 dark:bg-white/[0.02]"
                      >
                        <div>
                          <div className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                            {lang === 'ar' ? merchant.nameAr : merchant.nameFr}
                          </div>
                          <div className="text-[11px] font-semibold text-[#B45309] dark:text-[#FBBF24]">
                            {daysLeft <= 0
                              ? lang === 'ar'
                                ? 'منتهي الصلاحية'
                                : 'Expiré'
                              : lang === 'ar'
                                ? `متبقي ${daysLeft} يوم`
                                : `${daysLeft} jour(s) restants`}
                          </div>
                        </div>
                        <a
                          href={buildSubscriptionRenewalWhatsAppUrl(merchant, daysLeft, settings)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'تذكير واتساب D17' : 'Relancer via WhatsApp'}</span>
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
