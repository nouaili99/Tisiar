import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  Bot,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Coins,
  CreditCard,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  Lock,
  LogOut,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Settings,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Star,
  TrendingUp,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  CAR_BRANDS,
  TUNISIA_GOVERNORATES,
  getBrandById,
  getGovernorateLabel,
} from '../data/tunisiaCatalog';
import { getWhatsAppUrl } from '../context/SettingsContext';
import { TranslationBundle } from '../i18n/translations';
import { isFirebaseConfigured } from '../lib/firebase';
import {
  CreateMerchantInput,
  syncFullDirectoryToFirestore,
} from '../services/marketplaceRepository';
import {
  AdCampaign,
  AdPlacement,
  CreateMechanicInput,
  Language,
  MechanicServiceType,
  MechanicWorkshop,
  Merchant,
  MonetizationConfig,
  PartQuote,
  PartRequest,
  VerificationStatus,
} from '../types/marketplace';
import { PlatformIconId } from '../lib/brandIcon';
import { NtfyConfig } from '../lib/ntfy';
import { AdminCampaignsStudio } from './AdminCampaignsStudio';
import { AdminIconStudio } from './AdminIconStudio';
import { AdminNtfyStudio } from './AdminNtfyStudio';
import { AdminEscrowTab, AdminSubscriptionsTab } from './AdminFinancialTabs';
import { AdminOutreachTab } from './AdminOutreachTab';
import { AdminPlatformSettingsTab } from './AdminPlatformSettingsTab';
import { AdminAutoPromoTab } from './AdminAutoPromoTab';
import { AdminFacebookGroupsTab } from './AdminFacebookGroupsTab';
import { AdminSimpleDailyMode } from './AdminSimpleDailyMode';
import { AdminTelegramQuickBar } from './AdminTelegramQuickBar';
import {
  AdminLaunchPlaybookModal,
  TOTAL_PLAYBOOK_STEPS,
  getLaunchPlaybookDoneCount,
} from './AdminLaunchPlaybookModal';
import {
  BillingSnapshot,
  getBillingSnapshot,
  loadBillingFromFirestore,
  subscribeBilling,
} from '../services/billingService';
import {
  getOutreachSnapshot,
  subscribeOutreach,
} from '../services/outreachService';
import {
  getAutoPromoSnapshot,
  loadAutoPromoFromFirestore,
  subscribeAutoPromo,
} from '../services/autoPromoService';

interface AdminControlPanelProps {
  lang: Language;
  t: TranslationBundle;
  merchants: Merchant[];
  mechanics: MechanicWorkshop[];
  requests: PartRequest[];
  quotes: PartQuote[];
  monetization: MonetizationConfig;
  adCampaigns: AdCampaign[];
  activeIconId: PlatformIconId;
  ntfyConfig: NtfyConfig;
  adminEmail: string | null;
  adminToken?: string | null;
  isFirebaseAdmin: boolean;
  onSelectPlatformIcon: (iconId: PlatformIconId) => void;
  onUpdateNtfyConfig: (config: NtfyConfig) => void;
  onConnectGoogleAdmin: () => void;
  onCreateMerchant: (input: CreateMerchantInput) => void;
  onCreateMechanic: (input: CreateMechanicInput) => void;
  onUpdateMechanicVerification: (mechanicId: string, status: VerificationStatus) => void;
  onAddAdCampaign: (campaign: AdCampaign) => void;
  onUpdateAdPlacement: (id: string, placement: AdPlacement) => void;
  onUpdateMonetization: (patch: Partial<MonetizationConfig>) => void;
  onUpdateVerification: (merchantId: string, status: VerificationStatus) => void;
  onToggleProTier: (merchantId: string) => void;
  onLockAdmin: () => void;
  onBack?: () => void;
}

export const AdminControlPanel: React.FC<AdminControlPanelProps> = ({
  lang,
  t,
  merchants,
  mechanics,
  requests,
  quotes,
  monetization,
  adCampaigns,
  activeIconId,
  ntfyConfig,
  adminEmail,
  adminToken = null,
  isFirebaseAdmin,
  onSelectPlatformIcon,
  onUpdateNtfyConfig,
  onConnectGoogleAdmin,
  onCreateMerchant,
  onCreateMechanic,
  onUpdateMechanicVerification,
  onAddAdCampaign,
  onUpdateAdPlacement,
  onUpdateMonetization,
  onUpdateVerification,
  onToggleProTier,
  onLockAdmin,
  onBack,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | VerificationStatus>('all');
  const [merchantTypeFilter, setMerchantTypeFilter] = useState<'all' | 'ferraille' | 'dealer' | 'hybrid'>('all');
  const [merchantGovFilter, setMerchantGovFilter] = useState<string>('all');
  const [inspectedMerchantId, setInspectedMerchantId] = useState<string | null>(null);
  const [showAddMerchant, setShowAddMerchant] = useState(false);
  const [showPlaybookModal, setShowPlaybookModal] = useState(false);
  const [playbookDoneCount, setPlaybookDoneCount] = useState<number>(() =>
    getLaunchPlaybookDoneCount()
  );

  // Dedicated navigation tab inside Admin (defaults to calm 3-step Simple Mode)
  const [adminTab, setAdminTab] = useState<
    | 'simple'
    | 'all'
    | 'owner_hub'
    | 'ferraille'
    | 'mechanics'
    | 'billing_d17'
    | 'escrow_sales'
    | 'outreach_ai'
    | 'fb_groups'
    | 'platform_settings'
    | 'kpis'
    | 'campaigns'
    | 'ntfy'
    | 'icon'
    | 'monetization'
  >('simple');
  const [adminTabHistory, setAdminTabHistory] = useState<Array<typeof adminTab>>([]);
  const [showAdvancedTabs, setShowAdvancedTabs] = useState(false);

  const selectAdminTab = (next: typeof adminTab) => {
    setAdminTab((current) => {
      if (current !== next) {
        setAdminTabHistory((prev) => [...prev.slice(-11), current]);
      }
      return next;
    });
  };

  const handleAdminBack = () => {
    if (adminTabHistory.length > 0) {
      const prevTab = adminTabHistory[adminTabHistory.length - 1];
      setAdminTabHistory((prev) => prev.slice(0, -1));
      setAdminTab(prevTab);
    } else if (adminTab !== 'simple') {
      setAdminTab('simple');
    } else {
      onBack?.();
    }
  };
  const [billingSnap, setBillingSnap] = useState<BillingSnapshot>(() => getBillingSnapshot());
  useEffect(() => subscribeBilling(setBillingSnap), []);
  const [outreachNewCount, setOutreachNewCount] = useState<number>(
    () =>
      getOutreachSnapshot().prospects.filter(
        (p) => p.category !== 'facebook_group' && p.status === 'new'
      ).length
  );
  const [fbGroupsCount, setFbGroupsCount] = useState<number>(
    () => getOutreachSnapshot().prospects.filter((p) => p.category === 'facebook_group').length
  );
  const [fbGroupsUnpostedCount, setFbGroupsUnpostedCount] = useState<number>(
    () =>
      getOutreachSnapshot().prospects.filter(
        (p) => p.category === 'facebook_group' && p.status === 'new'
      ).length
  );
  useEffect(
    () =>
      subscribeOutreach((snap) => {
        setOutreachNewCount(
          snap.prospects.filter((p) => p.category !== 'facebook_group' && p.status === 'new').length
        );
        setFbGroupsCount(
          snap.prospects.filter((p) => p.category === 'facebook_group').length
        );
        setFbGroupsUnpostedCount(
          snap.prospects.filter((p) => p.category === 'facebook_group' && p.status === 'new')
            .length
        );
      }),
    []
  );
  const [queuedPromoCount, setQueuedPromoCount] = useState<number>(
    () => getAutoPromoSnapshot().queue.filter((q) => q.status === 'queued').length
  );
  useEffect(
    () =>
      subscribeAutoPromo((snap) =>
        setQueuedPromoCount(snap.queue.filter((q) => q.status === 'queued').length)
      ),
    []
  );

  // Sync D17 payments, escrow orders, subscriptions, and promo queue from Cloud Firestore for Admin
  useEffect(() => {
    if (!isFirebaseAdmin) return;
    void loadBillingFromFirestore();
    void loadAutoPromoFromFirestore();
  }, [isFirebaseAdmin]);

  // Live settings & integration health check (strictly from real server responses)
  const [settingsHealth, setSettingsHealth] = useState<{
    checked: boolean;
    biometricMissing: boolean;
    telegramWebhookDisconnected: boolean;
    whatsappTokenInvalid: boolean;
  }>({
    checked: false,
    biometricMissing: false,
    telegramWebhookDisconnected: false,
    whatsappTokenInvalid: false,
  });

  useEffect(() => {
    let cancelled = false;
    const loadHealth = async () => {
      const [adminRes, telegramRes, whatsappRes] = await Promise.allSettled([
        fetch('/api/admin/status').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/telegram/health').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/whatsapp/status?verify=1').then((r) => (r.ok ? r.json() : null)),
      ]);
      if (cancelled) return;
      const adminData =
        adminRes.status === 'fulfilled' && adminRes.value
          ? (adminRes.value as { biometricConfigured?: boolean })
          : null;
      const telegramData =
        telegramRes.status === 'fulfilled' && telegramRes.value
          ? (telegramRes.value as { webhookConnected?: boolean; tokenConfigured?: boolean })
          : null;
      const whatsappData =
        whatsappRes.status === 'fulfilled' && whatsappRes.value
          ? (whatsappRes.value as { tokenLiveValid?: boolean })
          : null;

      setSettingsHealth({
        checked: true,
        biometricMissing: adminData ? adminData.biometricConfigured === false : false,
        telegramWebhookDisconnected: telegramData
          ? telegramData.webhookConnected === false
          : false,
        whatsappTokenInvalid: whatsappData ? whatsappData.tokenLiveValid === false : false,
      });
    };
    loadHealth();
    return () => {
      cancelled = true;
    };
  }, [adminToken]);

  const pendingD17Count = billingSnap.payments.filter((p) => p.status === 'pending').length;
  const escrowActiveCount = billingSnap.escrowOrders.filter(
    (o) => o.status !== 'completed_released' && o.status !== 'refunded'
  ).length;
  const pendingMerchantsCount = useMemo(
    () => merchants.filter((m) => m.verificationStatus === 'pending').length,
    [merchants]
  );
  const pendingMechanicsCount = useMemo(
    () => mechanics.filter((w) => w.verificationStatus === 'pending').length,
    [mechanics]
  );
  const openNoQuotesCount = useMemo(
    () => requests.filter((r) => r.status === 'open' && !quotes.some((q) => q.requestId === r.id)).length,
    [requests, quotes]
  );
  const ownerHubActionCount = queuedPromoCount + openNoQuotesCount;
  const settingsActionItems = useMemo(() => {
    const items: Array<{ id: string; label: string }> = [];
    if (settingsHealth.telegramWebhookDisconnected) {
      items.push({
        id: 'telegram',
        label: lang === 'ar' ? 'تفعيل Webhook تليغرام' : 'Activer le webhook Telegram',
      });
    }
    if (settingsHealth.biometricMissing) {
      items.push({
        id: 'biometric',
        label: lang === 'ar' ? 'تفعيل بصمة الهاتف' : 'Activer la biométrie',
      });
    }
    return items;
  }, [settingsHealth, lang]);
  const settingsActionCount = settingsActionItems.length;
  const advancedActionCount = pendingD17Count + escrowActiveCount;
  const totalInterventions =
    ownerHubActionCount +
    pendingMerchantsCount +
    pendingMechanicsCount +
    outreachNewCount +
    fbGroupsUnpostedCount +
    settingsActionCount +
    advancedActionCount;

  const spotlightTimerRef = useRef<number | null>(null);
  const spotlightElRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    return () => {
      if (spotlightTimerRef.current) window.clearTimeout(spotlightTimerRef.current);
      spotlightElRef.current?.classList.remove('admin-spotlight');
    };
  }, []);

  const scrollAndSpotlight = (anchorId: string) => {
    window.setTimeout(() => {
      const el = document.getElementById(anchorId);
      if (!el) return;
      if (spotlightTimerRef.current) window.clearTimeout(spotlightTimerRef.current);
      spotlightElRef.current?.classList.remove('admin-spotlight');
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Re-trigger animation cleanly even if clicking the same target again
      void el.offsetWidth;
      el.classList.add('admin-spotlight');
      spotlightElRef.current = el;
      spotlightTimerRef.current = window.setTimeout(() => {
        el.classList.remove('admin-spotlight');
        if (spotlightElRef.current === el) spotlightElRef.current = null;
      }, 3600);
    }, 120);
  };

  const focusTabUrgentTarget = (tabId: typeof adminTab) => {
    if (['billing_d17', 'escrow_sales', 'campaigns'].includes(tabId)) {
      setShowAdvancedTabs(true);
    }
    selectAdminTab(tabId);
    let anchorId = 'admin-owner-hub-section';
    switch (tabId) {
      case 'ferraille':
        if (pendingMerchantsCount > 0) setStatusFilter('pending');
        anchorId = 'admin-ferraille-section';
        break;
      case 'mechanics':
        if (pendingMechanicsCount > 0) setMechStatusFilter('pending');
        anchorId = 'admin-mechanics-section';
        break;
      case 'outreach_ai':
        if (outreachNewCount > 0) {
          window.setTimeout(() => {
            window.dispatchEvent(new CustomEvent('texiar:focus-outreach-new'));
          }, 80);
        }
        anchorId = 'admin-outreach-table';
        break;
      case 'fb_groups':
        if (fbGroupsUnpostedCount > 0) {
          window.setTimeout(() => {
            window.dispatchEvent(new CustomEvent('texiar:focus-fb-unposted'));
          }, 80);
          anchorId = 'admin-fb-saved-groups';
        } else {
          anchorId = 'admin-fb-50-map';
        }
        break;
      case 'platform_settings':
        if (settingsHealth.telegramWebhookDisconnected) {
          anchorId = 'admin-settings-telegram';
        } else if (settingsHealth.biometricMissing) {
          anchorId = 'admin-settings-biometric';
        } else {
          anchorId = 'admin-settings-telegram';
        }
        break;
      case 'billing_d17':
        anchorId = 'admin-billing-section';
        break;
      case 'escrow_sales':
        anchorId = 'admin-escrow-section';
        break;
      default:
        anchorId = 'admin-owner-hub-section';
        break;
    }
    scrollAndSpotlight(anchorId);
  };

  const interventionTargets = useMemo(() => {
    const list: Array<{
      id: typeof adminTab;
      label: string;
      hint: string;
      count: number;
      onClick: () => void;
    }> = [];
    if (ownerHubActionCount > 0) {
      list.push({
        id: 'owner_hub',
        label: lang === 'ar' ? 'القيادة والطلبات' : 'Pilotage',
        hint:
          lang === 'ar'
            ? `عندك ${ownerHubActionCount} عناصر في القيادة (طلبات مفتوحة بلا عروض أو منشورات مبرمجة).`
            : `${ownerHubActionCount} action(s) dans Pilotage & Auto-Promo.`,
        count: ownerHubActionCount,
        onClick: () => focusTabUrgentTarget('owner_hub'),
      });
    }
    if (pendingMerchantsCount > 0) {
      list.push({
        id: 'ferraille',
        label: lang === 'ar' ? 'فيراي قيد المراجعة' : 'Ferrailles',
        hint:
          lang === 'ar'
            ? `يوجد ${pendingMerchantsCount} محل فيراي بانتظار القبول أو الرفض (صفّينا الجدول على «قيد المراجعة» تلقائياً).`
            : `${pendingMerchantsCount} ferraille(s) en attente de validation.`,
        count: pendingMerchantsCount,
        onClick: () => focusTabUrgentTarget('ferraille'),
      });
    }
    if (pendingMechanicsCount > 0) {
      list.push({
        id: 'mechanics',
        label: lang === 'ar' ? 'ورشات قيد المراجعة' : 'Mécaniciens',
        hint:
          lang === 'ar'
            ? `يوجد ${pendingMechanicsCount} ورشة ميكانيك بانتظار الموافقة (صفّينا الجدول تلقائياً).`
            : `${pendingMechanicsCount} atelier(s) en attente de validation.`,
        count: pendingMechanicsCount,
        onClick: () => focusTabUrgentTarget('mechanics'),
      });
    }
    if (outreachNewCount > 0) {
      list.push({
        id: 'outreach_ai',
        label: lang === 'ar' ? 'الاستقطاب' : 'Outreach',
        hint:
          lang === 'ar'
            ? `يوجد ${outreachNewCount} جهة اتصال جديدة بانتظار مراسلتها (واتساب / SMS / فوكال).`
            : `${outreachNewCount} contact(s) nouveau(x) à contacter.`,
        count: outreachNewCount,
        onClick: () => focusTabUrgentTarget('outreach_ai'),
      });
    }
    if (fbGroupsUnpostedCount > 0) {
      list.push({
        id: 'fb_groups',
        label: lang === 'ar' ? 'مجموعات فيسبوك' : 'Groupes FB',
        hint:
          lang === 'ar'
            ? `عندك ${fbGroupsUnpostedCount} مجموعة محفوظة لم تنشر فيها بعد.`
            : `${fbGroupsUnpostedCount} groupe(s) enregistré(s) non publié(s).`,
        count: fbGroupsUnpostedCount,
        onClick: () => focusTabUrgentTarget('fb_groups'),
      });
    }
    if (settingsActionCount > 0) {
      list.push({
        id: 'platform_settings',
        label: lang === 'ar' ? 'الإعدادات' : 'Paramètres',
        hint:
          lang === 'ar'
            ? `المطلوب الآن: ${settingsActionItems.map((i) => i.label).join(' · ')}.`
            : `Action requise : ${settingsActionItems.map((i) => i.label).join(' · ')}.`,
        count: settingsActionCount,
        onClick: () => focusTabUrgentTarget('platform_settings'),
      });
    }
    if (pendingD17Count > 0) {
      list.push({
        id: 'billing_d17',
        label: lang === 'ar' ? 'تأكيد D17' : 'D17',
        hint:
          lang === 'ar'
            ? `يوجد ${pendingD17Count} عملية دفع D17 بانتظار التأكيد.`
            : `${pendingD17Count} paiement(s) D17 à confirmer.`,
        count: pendingD17Count,
        onClick: () => focusTabUrgentTarget('billing_d17'),
      });
    }
    if (escrowActiveCount > 0) {
      list.push({
        id: 'escrow_sales',
        label: lang === 'ar' ? 'الوساطة' : 'Escrow',
        hint:
          lang === 'ar'
            ? `يوجد ${escrowActiveCount} طلب وساطة (Escrow) قيد المتابعة.`
            : `${escrowActiveCount} commande(s) Escrow active(s).`,
        count: escrowActiveCount,
        onClick: () => focusTabUrgentTarget('escrow_sales'),
      });
    }
    return list;
  }, [
    ownerHubActionCount,
    pendingMerchantsCount,
    pendingMechanicsCount,
    outreachNewCount,
    fbGroupsUnpostedCount,
    settingsActionCount,
    settingsActionItems,
    pendingD17Count,
    escrowActiveCount,
    settingsHealth.telegramWebhookDisconnected,
    settingsHealth.biometricMissing,
    lang,
  ]);

  const activeTabUrgentInfo = useMemo(
    () => interventionTargets.find((item) => item.id === adminTab) || null,
    [interventionTargets, adminTab]
  );

  const renderUrgentBadge = (count: number) =>
    count > 0 ? (
      <span
        aria-label={lang === 'ar' ? `${count} تدخل مطلوب` : `${count} action(s) requise(s)`}
        className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#D13438] text-white text-[10px] font-bold inline-flex items-center justify-center leading-none tabular-nums shadow-xs shrink-0"
      >
        {count > 99 ? '99+' : count}
      </span>
    ) : null;

  const [isSyncingDirectory, setIsSyncingDirectory] = useState(false);
  const [directorySyncNotice, setDirectorySyncNotice] = useState<string | null>(null);

  // Mechanics admin state
  const [mechSearchQuery, setMechSearchQuery] = useState('');
  const [mechStatusFilter, setMechStatusFilter] = useState<'all' | VerificationStatus>('all');
  const [mechGovFilter, setMechGovFilter] = useState<string>('all');
  const [mechServiceFilter, setMechServiceFilter] = useState<string>('all');
  const [showAddMechanic, setShowAddMechanic] = useState(false);
  const [wNameAr, setWNameAr] = useState('');
  const [wNameFr, setWNameFr] = useState('');
  const [wGovId, setWGovId] = useState('tunis');
  const [wDistrict, setWDistrict] = useState('');
  const [wPhone, setWPhone] = useState('');
  const [wFiscal, setWFiscal] = useState('');
  const [wHasDiag, setWHasDiag] = useState(true);
  const [wHasSos, setWHasSos] = useState(false);
  const [wServices, setWServices] = useState<MechanicServiceType[]>([
    'general_mechanics',
    'diagnostics_scanner',
  ]);

  const [mNameAr, setMNameAr] = useState('');
  const [mNameFr, setMNameFr] = useState('');
  const [mType, setMType] = useState<'dealer' | 'ferraille' | 'hybrid'>('dealer');
  const [mGovId, setMGovId] = useState('tunis');
  const [mDistrict, setMDistrict] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mFiscal, setMFiscal] = useState('');
  const [mTier, setMTier] = useState<'standard' | 'pro'>('standard');
  const [mSpecialties, setMSpecialties] = useState<string[]>(['peugeot', 'renault', 'volkswagen']);

  const verifiedMerchants = useMemo(
    () => merchants.filter((m) => m.verificationStatus === 'verified'),
    [merchants]
  );

  const avgResponseMinutes = useMemo(() => {
    const pool = verifiedMerchants.length > 0 ? verifiedMerchants : merchants;
    if (pool.length === 0) return 0;
    const sum = pool.reduce((acc, m) => acc + m.avgResponseMinutes, 0);
    return Math.round(sum / pool.length);
  }, [verifiedMerchants, merchants]);

  const brandBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    requests.forEach((req) => {
      counts.set(req.brandId, (counts.get(req.brandId) ?? 0) + 1);
    });

    const sorted = Array.from(counts.entries())
      .map(([brandId, count]) => ({
        brandId,
        label:
          lang === 'ar'
            ? getBrandById(brandId)?.arName ?? brandId
            : getBrandById(brandId)?.name ?? brandId,
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const max = sorted[0]?.count ?? 1;
    const total = sorted.reduce((acc, item) => acc + item.count, 0) || 1;
    return sorted.map((item) => ({
      ...item,
      share: Math.round((item.count / total) * 100),
      widthPct: Math.round((item.count / max) * 100),
    }));
  }, [requests, lang]);

  const govBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    requests.forEach((req) => {
      counts.set(req.governorateId, (counts.get(req.governorateId) ?? 0) + 1);
    });

    const sorted = Array.from(counts.entries())
      .map(([govId, count]) => ({
        govId,
        label: getGovernorateLabel(govId, lang),
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const max = sorted[0]?.count ?? 1;
    const total = sorted.reduce((acc, item) => acc + item.count, 0) || 1;
    return sorted.map((item) => ({
      ...item,
      share: Math.round((item.count / total) * 100),
      widthPct: Math.round((item.count / max) * 100),
    }));
  }, [requests, lang]);

  const filteredMerchants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return merchants.filter((m) => {
      if (statusFilter !== 'all' && m.verificationStatus !== statusFilter) return false;
      if (merchantTypeFilter !== 'all' && m.type !== merchantTypeFilter) return false;
      if (merchantGovFilter !== 'all' && m.governorateId !== merchantGovFilter) return false;
      if (q) {
        const hay = `${m.nameAr} ${m.nameFr} ${m.phone} ${m.whatsapp} ${m.districtAr} ${m.districtFr} ${m.matriculeFiscal} ${getGovernorateLabel(m.governorateId, 'ar')} ${getGovernorateLabel(m.governorateId, 'fr')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [merchants, statusFilter, merchantTypeFilter, merchantGovFilter, searchQuery]);

  const inspectedMerchant = useMemo(
    () => merchants.find((m) => m.id === inspectedMerchantId) ?? null,
    [merchants, inspectedMerchantId]
  );

  const totalRequestsExecutiveCount = requests.length;

  const filteredMechanics = useMemo(() => {
    const q = mechSearchQuery.trim().toLowerCase();
    return mechanics.filter((w) => {
      if (mechStatusFilter !== 'all' && w.verificationStatus !== mechStatusFilter) return false;
      if (mechGovFilter !== 'all' && w.governorateId !== mechGovFilter) return false;
      if (mechServiceFilter !== 'all' && !w.services.includes(mechServiceFilter as MechanicServiceType)) return false;
      if (q) {
        const hay = `${w.workshopNameAr} ${w.workshopNameFr} ${w.phone} ${w.whatsapp} ${w.districtAr} ${w.districtFr} ${getGovernorateLabel(w.governorateId, 'ar')} ${getGovernorateLabel(w.governorateId, 'fr')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mechanics, mechStatusFilter, mechGovFilter, mechServiceFilter, mechSearchQuery]);

  const handleExportMerchantsCsv = () => {
    const headers = ['ID', 'Name Ar', 'Name Fr', 'Type', 'Governorate', 'District', 'Phone', 'WhatsApp', 'Matricule Fiscal', 'Status', 'Tier', 'Trust Score', 'Deals'];
    const rows = filteredMerchants.map((m) => [
      m.id,
      `"${m.nameAr.replace(/"/g, '""')}"`,
      `"${m.nameFr.replace(/"/g, '""')}"`,
      m.type,
      m.governorateId,
      `"${m.districtAr.replace(/"/g, '""')}"`,
      `"${m.phone}"`,
      `"${m.whatsapp}"`,
      `"${m.matriculeFiscal}"`,
      m.verificationStatus,
      m.tier,
      m.trustScore,
      m.completedDeals,
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `texiar_ferraille_directory_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportMechanicsCsv = () => {
    const headers = ['ID', 'Workshop Ar', 'Workshop Fr', 'Governorate', 'District', 'Phone', 'WhatsApp', 'Matricule Fiscal', 'Diagnostic Scanner', 'SOS Roadside', 'Status', 'Rating'];
    const rows = filteredMechanics.map((w) => [
      w.id,
      `"${w.workshopNameAr.replace(/"/g, '""')}"`,
      `"${w.workshopNameFr.replace(/"/g, '""')}"`,
      w.governorateId,
      `"${w.districtAr.replace(/"/g, '""')}"`,
      `"${w.phone}"`,
      `"${w.whatsapp}"`,
      `"${w.matriculeFiscal}"`,
      w.hasDiagnosticTool ? 'OUI' : 'NON',
      w.emergencyRoadside ? 'OUI' : 'NON',
      w.verificationStatus,
      w.rating,
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `texiar_mechanics_directory_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSyncDirectoryToCloud = async () => {
    setIsSyncingDirectory(true);
    setDirectorySyncNotice(null);
    try {
      const res = await syncFullDirectoryToFirestore(merchants, mechanics);
      setDirectorySyncNotice(
        res.addedCount > 0
          ? lang === 'ar'
            ? `تمت إضافة ${res.addedCount} سجل جديد ومزامنة الدليل الكامل (${res.merchantsCount} محل فيراي وقطع غيار و ${res.mechanicsCount} ورشة ميكانيك) مع Firestore!`
            : `${res.addedCount} nouvelles fiches ajoutées. Annuaire complet synchronisé (${res.merchantsCount} ferrailles, ${res.mechanicsCount} garages) !`
          : lang === 'ar'
            ? `الدليل محدث بالكامل على السحابة (${res.merchantsCount} محل فيراي وقطع غيار و ${res.mechanicsCount} ورشة ميكانيك).`
            : `Annuaire déjà entièrement synchronisé (${res.merchantsCount} ferrailles, ${res.mechanicsCount} garages).`
      );
    } catch {
      setDirectorySyncNotice(
        lang === 'ar'
          ? 'تعذرت المزامنة السحابية. يرجى الضغط على «تأكيد Google لحفظ التعديلات سحابيًا» أولاً.'
          : 'Échec de synchronisation Cloud. Veuillez connecter Google Admin.'
      );
    }
    setIsSyncingDirectory(false);
    setTimeout(() => setDirectorySyncNotice(null), 6000);
  };

  const handleToggleSpecialty = (brandId: string) => {
    setMSpecialties((prev) =>
      prev.includes(brandId) ? prev.filter((id) => id !== brandId) : [...prev, brandId]
    );
  };

  const handleSubmitNewMerchant = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = mPhone.replace(/\D/g, '');
    if (mNameAr.trim().length < 2 || digits.length < 8) return;
    onCreateMerchant({
      nameAr: mNameAr.trim(),
      nameFr: mNameFr.trim() || mNameAr.trim(),
      type: mType,
      governorateId: mGovId,
      districtAr: mDistrict.trim() || getGovernorateLabel(mGovId, 'ar'),
      districtFr: mDistrict.trim() || getGovernorateLabel(mGovId, 'fr'),
      specialties: mSpecialties.length > 0 ? mSpecialties : ['peugeot', 'renault'],
      phone: mPhone.trim(),
      whatsapp: digits.startsWith('216') ? digits : `216${digits}`,
      matriculeFiscal: mFiscal.trim() || 'EN_COURS',
      verificationStatus: 'verified',
      tier: mTier,
    });
    setMNameAr('');
    setMNameFr('');
    setMDistrict('');
    setMPhone('');
    setMFiscal('');
    setShowAddMerchant(false);
  };

  const handleSubmitNewMechanic = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = wPhone.replace(/\D/g, '');
    if (wNameAr.trim().length < 2 || digits.length < 8) return;
    onCreateMechanic({
      workshopNameAr: wNameAr.trim(),
      workshopNameFr: wNameFr.trim() || wNameAr.trim(),
      governorateId: wGovId,
      districtAr: wDistrict.trim() || getGovernorateLabel(wGovId, 'ar'),
      districtFr: wDistrict.trim() || getGovernorateLabel(wGovId, 'fr'),
      specialtyBrands: ['peugeot', 'renault', 'volkswagen', 'citroen'],
      services: wServices.length > 0 ? wServices : ['general_mechanics'],
      phone: wPhone.trim(),
      whatsapp: digits.startsWith('216') ? digits : `216${digits}`,
      matriculeFiscal: wFiscal.trim() || 'EN_COURS',
      hasDiagnosticTool: wHasDiag,
      emergencyRoadside: wHasSos,
      verificationStatus: 'verified',
    });
    setWNameAr('');
    setWNameFr('');
    setWDistrict('');
    setWPhone('');
    setWFiscal('');
    setShowAddMechanic(false);
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Header with Admin Security Bar & Lock Action */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-2.5 min-w-0">
          {(adminTabHistory.length > 0 || adminTab !== 'owner_hub' || onBack) && (
            <button
              type="button"
              onClick={handleAdminBack}
              aria-label={lang === 'ar' ? 'رجوع' : 'Retour'}
              title={lang === 'ar' ? 'رجوع' : 'Retour'}
              className="btn-crystal-soft w-9 h-9 !p-0 rounded-xl shrink-0 mt-0.5"
            >
              {lang === 'ar' ? (
                <ArrowRight className="w-4 h-4" />
              ) : (
                <ArrowLeft className="w-4 h-4" />
              )}
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {t.admin.title}
            </h1>
            <p className="mt-1 text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">{t.admin.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto min-w-0">
          <div className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-white/[0.1] bg-white/75 dark:bg-white/[0.04] inline-flex flex-wrap items-center gap-1.5 text-xs max-w-full">
            <Database
              className={`w-3.5 h-3.5 shrink-0 ${
                isFirebaseConfigured
                  ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                  : 'text-[#B45309] dark:text-[#FBBF24]'
              }`}
            />
            <span className="font-semibold">
              {isFirebaseConfigured
                ? lang === 'ar'
                  ? 'السحابة متصلة'
                  : 'Cloud Connecté'
                : lang === 'ar'
                  ? 'حفظ محلي'
                  : 'Stockage local'}
            </span>
            {adminEmail && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3] truncate max-w-[180px]" dir="ltr">
                  {adminEmail}
                </span>
              </>
            )}
          </div>

          {!isFirebaseAdmin && (
            <button
              type="button"
              onClick={onConnectGoogleAdmin}
              className="btn-primary !min-h-[36px] h-9 !px-3 !rounded-lg text-xs"
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>
                {lang === 'ar' ? 'تأكيد Google' : 'Google Admin'}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={isSyncingDirectory}
            onClick={handleSyncDirectoryToCloud}
            title={lang === 'ar' ? 'مزامنة جميع محلات الفيراي وورشات الميكانيك مع قاعدة بيانات Firestore' : 'Synchroniser tout l’annuaire sur Cloud Firestore'}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors disabled:opacity-60 cursor-pointer"
          >
            <CloudUpload className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isSyncingDirectory
                ? lang === 'ar'
                  ? 'جارٍ المزامنة...'
                  : 'Sync...'
                : lang === 'ar'
                  ? 'مزامنة Firestore'
                  : 'Sync Cloud'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowPlaybookModal(true)}
            className="btn-primary !min-h-[36px] h-9 !px-3 !rounded-lg text-xs whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span>
              {lang === 'ar' ? 'خطة العمل والـ Webhook' : 'Plan & Webhook'}
            </span>
            <span className="font-mono-tabular opacity-90">
              {playbookDoneCount}/{TOTAL_PLAYBOOK_STEPS}
            </span>
          </button>

          <button
            type="button"
            onClick={onLockAdmin}
            className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#1B1B1B] hover:bg-[#333333] dark:bg-white dark:hover:bg-[#E5E5E5] text-white dark:text-[#1B1B1B] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>{lang === 'ar' ? 'قفل الإدارة' : 'Verrouiller'}</span>
          </button>
        </div>
      </div>

      {directorySyncNotice && (
        <div className="p-3.5 rounded-xl border border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F] text-xs font-semibold flex items-center justify-between gap-3 animate-in fade-in duration-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{directorySyncNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setDirectorySyncNotice(null)}
            className="text-xs hover:underline cursor-pointer"
          >
            {lang === 'ar' ? 'إغلاق' : 'Fermer'}
          </button>
        </div>
      )}

      {/* Clear 2-Space Switcher: Daily 60-Day Workspace vs Full Technical Space */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-1.5 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05] border border-[#E2E8F0] dark:border-white/[0.08]">
        <button
          type="button"
          onClick={() => selectAdminTab('simple')}
          className={`h-11 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
            adminTab === 'simple'
              ? 'bg-[#0067C0] text-white dark:bg-[#4CC2FF] dark:text-[#0B192C] shadow-sm'
              : 'text-[#5C5C5C] dark:text-[#B5B5B5] hover:text-[#1B1B1B] dark:hover:text-white'
          }`}
        >
          <Zap className="w-4 h-4 shrink-0" />
          <span>
            {lang === 'ar'
              ? 'مهامي اليومية والحملات (60 يوم مجاني)'
              : 'Tâches du jour & campagnes'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            if (adminTab === 'simple') selectAdminTab('owner_hub');
          }}
          className={`h-11 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
            adminTab !== 'simple'
              ? 'bg-[#1B1B1B] text-white dark:bg-white dark:text-[#1B1B1B] shadow-sm'
              : 'text-[#5C5C5C] dark:text-[#B5B5B5] hover:text-[#1B1B1B] dark:hover:text-white'
          }`}
        >
          <Settings className="w-4 h-4 shrink-0" />
          <span>
            {lang === 'ar'
              ? 'المساحة التقنية والتفاصيل'
              : 'Espace technique & détails'}
          </span>
          {totalInterventions > 0 && adminTab === 'simple' && (
            <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[#D13438] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
              {totalInterventions > 99 ? '99+' : totalInterventions}
            </span>
          )}
        </button>
      </div>

      {adminTab !== 'simple' && (
        <AdminTelegramQuickBar
          lang={lang}
          adminToken={adminToken}
          onOpenSettings={() => selectAdminTab('platform_settings')}
        />
      )}

      {/* Calm Single-Line Pending Interventions Summary (hidden in Simple Mode) */}
      {adminTab !== 'simple' && totalInterventions > 0 && interventionTargets.length > 0 && (
        <div
          role="region"
          aria-label={lang === 'ar' ? 'التدخلات المطلوبة الآن' : 'Actions requises'}
          className="rounded-xl border border-[#D13438]/25 bg-[#D13438]/[0.05] dark:bg-[#D13438]/[0.1] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="inline-flex items-center gap-2 font-bold text-[#A4262C] dark:text-[#FF99A4]">
            <span className="min-w-[20px] h-[20px] px-1.5 rounded-md bg-[#D13438] text-white text-[11px] font-bold inline-flex items-center justify-center leading-none tabular-nums">
              {totalInterventions > 99 ? '99+' : totalInterventions}
            </span>
            <span>
              {lang === 'ar'
                ? 'عناصر تحتاج مراجعتك الآن:'
                : 'Éléments nécessitant votre attention :'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {interventionTargets.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5] hover:text-[#D13438] dark:hover:text-[#FF99A4] hover:underline inline-flex items-center gap-1 cursor-pointer"
                title={item.hint}
              >
                <span>{item.label}</span>
                <span className="font-mono-tabular text-[#D13438] dark:text-[#FF99A4] font-bold">
                  ({item.count})
                </span>
                <span aria-hidden="true" className="text-[11px] opacity-70">
                  {lang === 'ar' ? '↙' : '↘'}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Admin Quick View Switcher — Hidden in calm Simple Mode */}
      {adminTab !== 'simple' && (
      <div className="space-y-2.5 pb-3 border-b border-[#E2E8F0] dark:border-white/[0.08]">
        <div className="flex flex-wrap items-center gap-2">
          {[
            {
              id: 'simple',
              label: lang === 'ar' ? 'الوضع السهل (3 خطوات)' : 'Mode simple (3 étapes)',
              icon: CheckCircle2,
              urgentCount: 0,
              infoCount: null as number | null,
            },
            {
              id: 'owner_hub',
              label: lang === 'ar' ? 'القيادة والإشهار التلقائي' : 'Pilotage & Auto-Promo',
              icon: Zap,
              urgentCount: ownerHubActionCount,
              infoCount: null as number | null,
            },
            {
              id: 'ferraille',
              label: lang === 'ar' ? 'محلات الفيراي' : 'Ferrailles',
              icon: Building2,
              urgentCount: pendingMerchantsCount,
              infoCount: merchants.length,
            },
            {
              id: 'mechanics',
              label: lang === 'ar' ? 'ورشات الميكانيك' : 'Mécaniciens',
              icon: Wrench,
              urgentCount: pendingMechanicsCount,
              infoCount: mechanics.length,
            },
            {
              id: 'outreach_ai',
              label: lang === 'ar' ? 'الاستقطاب الآلي' : 'Outreach',
              icon: Bot,
              urgentCount: outreachNewCount,
              infoCount: null as number | null,
            },
            {
              id: 'fb_groups',
              label: lang === 'ar' ? 'مجموعات فيسبوك والإحصائيات' : 'Groupes FB & Stats',
              icon: Share2,
              urgentCount: fbGroupsUnpostedCount,
              infoCount: fbGroupsCount > 0 ? fbGroupsCount : null,
            },
            {
              id: 'platform_settings',
              label: lang === 'ar' ? 'إعدادات المنصة والاتصال' : 'Paramètres',
              icon: Settings,
              urgentCount: settingsActionCount,
              infoCount: null as number | null,
            },
          ].map((tab) => {
            const isActive = adminTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  tab.urgentCount > 0
                    ? focusTabUrgentTarget(tab.id as typeof adminTab)
                    : selectAdminTab(tab.id as typeof adminTab)
                }
                className={`min-h-[38px] px-3 py-1.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold max-w-full text-center transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#0067C0] text-white dark:bg-[#4CC2FF] dark:text-[#0B192C] shadow-xs'
                    : 'bg-white dark:bg-[#242424] border border-[#E2E8F0] dark:border-white/[0.1] text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#1B1B1B] dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.urgentCount > 0
                  ? renderUrgentBadge(tab.urgentCount)
                  : tab.infoCount !== null && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                          isActive
                            ? 'bg-white/20 text-white dark:bg-black/20 dark:text-[#0B192C]'
                            : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#1B1B1B] dark:text-white'
                        }`}
                      >
                        {tab.infoCount}
                      </span>
                    )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setShowAdvancedTabs((prev) => !prev)}
            className={`min-h-[38px] px-3 py-1.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold max-w-full text-center transition-colors cursor-pointer border ${
              showAdvancedTabs ||
              [
                'billing_d17',
                'escrow_sales',
                'monetization',
                'campaigns',
                'kpis',
                'ntfy',
                'icon',
                'all',
              ].includes(adminTab)
                ? 'border-[#0067C0]/40 bg-[#0067C0]/[0.08] text-[#0067C0] dark:border-[#4CC2FF]/40 dark:bg-[#4CC2FF]/[0.1] dark:text-[#4CC2FF]'
                : 'border-dashed border-[#CBD5E1] dark:border-white/[0.18] text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#1B1B1B] dark:hover:text-white'
            }`}
          >
            {showAdvancedTabs ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            <span>
              {lang === 'ar'
                ? 'المالية وأدوات إضافية'
                : 'Finance & outils'}
            </span>
            {renderUrgentBadge(advancedActionCount)}
          </button>
        </div>

        {showAdvancedTabs && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-dashed border-[#E2E8F0] dark:border-white/[0.08]">
            {[
              {
                id: 'campaigns',
                label: lang === 'ar' ? 'الإعلانات والبانرات' : 'Campagnes',
                icon: Award,
                urgentCount: 0,
                infoCount: adCampaigns.length as number | null,
              },
              {
                id: 'kpis',
                label: lang === 'ar' ? 'المؤشرات' : 'KPIs',
                icon: TrendingUp,
                urgentCount: 0,
                infoCount: null as number | null,
              },
              {
                id: 'billing_d17',
                label: lang === 'ar' ? 'الاشتراكات وتأكيد D17' : 'Abonnements & D17',
                icon: CreditCard,
                urgentCount: pendingD17Count,
                infoCount: null as number | null,
              },
              {
                id: 'escrow_sales',
                label: lang === 'ar' ? 'الوساطة والعمولات' : 'Escrow & Commissions',
                icon: ShieldCheck,
                urgentCount: escrowActiveCount,
                infoCount: null as number | null,
              },
              {
                id: 'monetization',
                label: lang === 'ar' ? 'التسعير والربح' : 'Monétisation',
                icon: Coins,
                urgentCount: 0,
                infoCount: null as number | null,
              },
              {
                id: 'ntfy',
                label: lang === 'ar' ? 'الإشعارات' : 'Alertes',
                icon: Bell,
                urgentCount: 0,
                infoCount: null as number | null,
              },
              {
                id: 'icon',
                label: lang === 'ar' ? 'الشعار والأيقونة' : 'Identité',
                icon: Eye,
                urgentCount: 0,
                infoCount: null as number | null,
              },
            ].map((tab) => {
              const isActive = adminTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() =>
                    tab.urgentCount > 0
                      ? focusTabUrgentTarget(tab.id as typeof adminTab)
                      : selectAdminTab(tab.id as typeof adminTab)
                  }
                  className={`min-h-[36px] px-3 py-1.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold max-w-full text-center transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#0067C0] text-white dark:bg-[#4CC2FF] dark:text-[#0B192C]'
                      : 'bg-black/[0.03] dark:bg-white/[0.04] border border-[#E2E8F0] dark:border-white/[0.08] text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#1B1B1B] dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  {tab.urgentCount > 0
                    ? renderUrgentBadge(tab.urgentCount)
                    : tab.infoCount !== null && (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                            isActive
                              ? 'bg-white/20 text-white dark:bg-black/20 dark:text-[#0B192C]'
                              : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#1B1B1B] dark:text-white'
                          }`}
                        >
                          {tab.infoCount}
                        </span>
                      )}
                </button>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* Calm 1-Button Daily Workspace (60-Day Free Launch & Campaigns) */}
      {adminTab === 'simple' && (
        <AdminSimpleDailyMode
          lang={lang}
          merchantsTotal={merchants.length}
          verifiedMerchants={merchants.filter((m) => m.verificationStatus === 'verified').length}
          pendingMerchantsCount={pendingMerchantsCount}
          mechanicsTotal={mechanics.length}
          pendingMechanicsCount={pendingMechanicsCount}
          requestsTotal={requests.length}
          openRequestsCount={requests.filter((r) => r.status === 'open').length}
          quotesTotal={quotes.length}
          outreachNewCount={outreachNewCount}
          fbGroupsCount={fbGroupsCount}
          fbGroupsPostedCount={Math.max(0, fbGroupsCount - fbGroupsUnpostedCount)}
          playbookDoneCount={playbookDoneCount}
          playbookTotalSteps={TOTAL_PLAYBOOK_STEPS}
          adminToken={adminToken}
          onOpenPlaybook={() => setShowPlaybookModal(true)}
          onJumpToTab={(target) => {
            if (target === 'ferraille' && pendingMerchantsCount > 0) {
              focusTabUrgentTarget('ferraille');
            } else if (target === 'mechanics' && pendingMechanicsCount > 0) {
              focusTabUrgentTarget('mechanics');
            } else if (target === 'outreach_ai' && outreachNewCount > 0) {
              focusTabUrgentTarget('outreach_ai');
            } else {
              selectAdminTab(target);
            }
          }}
          onOpenTechnicalSpace={() => selectAdminTab('owner_hub')}
        />
      )}

      {/* Inline Active-Tab Urgent Spotlight Guide */}
      {adminTab !== 'simple' && activeTabUrgentInfo && (
        <div className="rounded-xl border border-[#D13438]/30 bg-[#D13438]/[0.06] dark:bg-[#D13438]/[0.12] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-[#A4262C] dark:text-[#FF99A4] font-semibold">
            <span className="min-w-[20px] h-[20px] px-1.5 rounded-md bg-[#D13438] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums shrink-0">
              {activeTabUrgentInfo.count}
            </span>
            <span>{activeTabUrgentInfo.hint}</span>
          </div>
          <button
            type="button"
            onClick={activeTabUrgentInfo.onClick}
            className="h-7 px-3 rounded-lg bg-[#D13438] hover:bg-[#B4272B] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <span>{lang === 'ar' ? 'خذني للمكان مباشرة ↓' : 'Aller directement ↓'}</span>
          </button>
        </div>
      )}

      {/* Executive KPI Strip */}
      {(adminTab === 'all' || adminTab === 'kpis') && (
        <>
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="fluent-card fluent-reveal rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-[#5C5C5C] dark:text-[#A3A3A3]">
            {t.admin.kpiTotalRequests}
          </div>
          <div className="text-3xl font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
            {totalRequestsExecutiveCount}
          </div>
          <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            {t.admin.kpiRequestsNote} ({requests.length}{' '}
            {lang === 'ar' ? 'نشط الآن' : 'actives'})
          </div>
        </div>

        <div className="fluent-card fluent-reveal rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-[#5C5C5C] dark:text-[#A3A3A3]">
            {t.admin.kpiAvgResponse}
          </div>
          <div className="text-3xl font-bold font-mono-tabular text-[#0067C0] dark:text-[#4CC2FF]">
            {avgResponseMinutes}{' '}
            <span className="text-base font-semibold">{t.quotes.minutesShort}</span>
          </div>
          <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            {t.admin.kpiResponseNote}
          </div>
        </div>

        <div className="fluent-card fluent-reveal rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-[#5C5C5C] dark:text-[#A3A3A3]">
            {t.admin.kpiVerifiedMerchants}
          </div>
          <div className="text-3xl font-bold font-mono-tabular text-[#0F7B0F] dark:text-[#6CCB5F]">
            {verifiedMerchants.length}{' '}
            <span className="text-lg text-[#6B7280] dark:text-[#9CA3AF]">/ {merchants.length}</span>
          </div>
          <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            {t.admin.kpiVerifiedNote}
          </div>
        </div>

        <div className="fluent-card fluent-reveal rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-[#5C5C5C] dark:text-[#A3A3A3]">
            {t.admin.kpiTopBrand}
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5] truncate">
            {brandBreakdown[0]?.label ?? '—'}
          </div>
          <div className="text-xs font-mono-tabular text-[#6B7280] dark:text-[#9CA3AF]">
            {brandBreakdown[0]?.share ?? 0}% · {t.admin.kpiTopBrandNote}
          </div>
        </div>
      </section>

      {/* Brand & Governorate Analytics Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="fluent-card rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {t.admin.brandsChartTitle}
          </h2>
          {brandBreakdown.length === 0 ? (
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] py-4">
              {lang === 'ar'
                ? 'لا توجد طلبات حقيقية بعد — ستظهر الإحصائيات فور وصول أول طلب.'
                : 'Aucune demande réelle pour le moment.'}
            </p>
          ) : (
            <div className="space-y-3">
              {brandBreakdown.map((item) => (
                <div key={item.brandId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                      {item.label}
                    </span>
                    <span className="font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3]">
                      {item.count} ({item.share}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0067C0] dark:bg-[#4CC2FF] transition-all duration-300"
                      style={{ width: `${item.widthPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="fluent-card rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {t.admin.govChartTitle}
          </h2>
          {govBreakdown.length === 0 ? (
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] py-4">
              {lang === 'ar'
                ? 'لا توجد طلبات حقيقية بعد — ستظهر الولايات تلقائيًا مع الطلبات.'
                : 'Aucune demande réelle pour le moment.'}
            </p>
          ) : (
            <div className="space-y-3">
              {govBreakdown.map((item) => (
                <div key={item.govId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                      {item.label}
                    </span>
                    <span className="font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3]">
                      {item.count} ({item.share}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0F7B0F] dark:bg-[#6CCB5F] transition-all duration-300"
                      style={{ width: `${item.widthPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
        </>
      )}

      {/* Merchant Verification Management Table (Ferraille & Parts Shops Directory) */}
      {(adminTab === 'all' || adminTab === 'ferraille') && (
      <section id="admin-ferraille-section" className="fluent-card rounded-xl overflow-hidden scroll-mt-24">
        <div className="p-5 border-b border-[#E2E8F0] dark:border-white/[0.08] space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Building2 className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar'
                  ? 'لائحة أصحاب محلات الفيراي وقطع الغيار'
                  : t.admin.tableTitle}
              </h2>
              <span className="px-2 py-0.5 rounded-full text-xs font-bold font-mono-tabular bg-[#0067C0]/10 text-[#0067C0] dark:bg-[#4CC2FF]/15 dark:text-[#4CC2FF]">
                {filteredMerchants.length} / {merchants.length}
              </span>
              <button
                type="button"
                onClick={() => setShowAddMerchant((prev) => !prev)}
                className="btn-primary !min-h-[32px] h-8 !px-3 !rounded-lg text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'إضافة محل حقيقي' : 'Ajouter un magasin réel'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportMerchantsCsv}
                disabled={filteredMerchants.length === 0}
                className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold border border-[#0F7B0F]/35 text-[#0F7B0F] dark:text-[#6CCB5F] hover:bg-[#0F7B0F]/10 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <FileSpreadsheet className="w-3.5 h-3.5 hidden sm:inline" />
                <span>{lang === 'ar' ? 'تصدير CSV' : 'Export CSV'}</span>
              </button>
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-[#71717A] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  lang === 'ar'
                    ? 'ابحث بالاسم، الهاتف، المنطقة أو الولاية...'
                    : t.admin.tableSearch
                }
                className="w-full h-9 ps-9 pe-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Type filter */}
            <div className="inline-flex flex-wrap max-w-full p-1 rounded-lg bg-black/[0.045] dark:bg-white/[0.06] gap-0.5">
              {(
                [
                  { id: 'all', label: lang === 'ar' ? 'الكل' : 'Tous' },
                  { id: 'ferraille', label: lang === 'ar' ? 'فيراي' : 'Ferraille' },
                  { id: 'dealer', label: lang === 'ar' ? 'قطع غيار' : 'Pièces neuves' },
                  { id: 'hybrid', label: lang === 'ar' ? 'مختلط' : 'Hybride' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMerchantTypeFilter(item.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    merchantTypeFilter === item.id
                      ? 'bg-white dark:bg-[#333333] text-[#1B1B1B] dark:text-white shadow-xs font-semibold'
                      : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Governorate filter */}
            <select
              value={merchantGovFilter}
              onChange={(e) => setMerchantGovFilter(e.target.value)}
              aria-label={lang === 'ar' ? 'تصفية حسب الولاية' : 'Filtrer par gouvernorat'}
              className="h-8 px-2.5 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5]"
            >
              <option value="all">{lang === 'ar' ? 'كل الولايات (24)' : 'Tous gouvernorats'}</option>
              {TUNISIA_GOVERNORATES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g[lang]}
                </option>
              ))}
            </select>

            {/* Verification Status filter */}
            <div className="inline-flex flex-wrap max-w-full gap-0.5 p-1 rounded-lg bg-black/[0.045] dark:bg-white/[0.06]">
              {(
                [
                  { id: 'all', label: t.admin.filterAll },
                  { id: 'verified', label: t.admin.filterVerified },
                  { id: 'pending', label: t.admin.filterPending },
                  { id: 'revoked', label: t.admin.filterRevoked },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStatusFilter(item.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                    statusFilter === item.id
                      ? 'bg-white dark:bg-[#333333] text-[#1B1B1B] dark:text-white shadow-xs font-semibold'
                      : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'pending' && renderUrgentBadge(pendingMerchantsCount)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {showAddMerchant && (
          <form
            onSubmit={handleSubmitNewMerchant}
            className="p-5 border-b border-[#E2E8F0] dark:border-white/[0.08] bg-[#0067C0]/[0.03] dark:bg-[#4CC2FF]/[0.04] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar'
                  ? 'تسجيل محل قطع غيار / فيراي حقيقي'
                  : 'Enregistrer un magasin / ferraille réel'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddMerchant(false)}
                className="text-xs text-[#5C5C5C] hover:underline"
              >
                {t.merchant.cancel}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={mNameAr}
                onChange={(e) => setMNameAr(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم المحل (عربي) *' : 'Nom du magasin (AR) *'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="text"
                value={mNameFr}
                onChange={(e) => setMNameFr(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم المحل (فرنسي - اختياري)' : 'Nom du magasin (FR)'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="tel"
                dir="ltr"
                required
                value={mPhone}
                onChange={(e) => setMPhone(e.target.value)}
                placeholder="+216 71 000 000 *"
                className="h-9 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <select
                value={mGovId}
                onChange={(e) => setMGovId(e.target.value)}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              >
                {TUNISIA_GOVERNORATES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g[lang]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={mDistrict}
                onChange={(e) => setMDistrict(e.target.value)}
                placeholder={lang === 'ar' ? 'الحي أو الشارع (مثل: شارع قرطاج)' : 'Adresse / Quartier'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="text"
                dir="ltr"
                value={mFiscal}
                onChange={(e) => setMFiscal(e.target.value)}
                placeholder={lang === 'ar' ? 'المعرف الجبائي (اختياري)' : 'Matricule Fiscal'}
                className="h-9 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <select
                value={mType}
                onChange={(e) => setMType(e.target.value as 'dealer' | 'ferraille' | 'hybrid')}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              >
                <option value="dealer">{t.quotes.merchantTypes.dealer}</option>
                <option value="ferraille">{t.quotes.merchantTypes.ferraille}</option>
                <option value="hybrid">{t.quotes.merchantTypes.hybrid}</option>
              </select>
              <select
                value={mTier}
                onChange={(e) => setMTier(e.target.value as 'standard' | 'pro')}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              >
                <option value="standard">Standard (0 د.ت)</option>
                <option value="pro">{t.quotes.proBadge}</option>
              </select>
              <button
                type="submit"
                className="h-9 px-4 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors"
              >
                {lang === 'ar' ? 'حفظ وتفعيل المحل الآن' : 'Enregistrer & Activer'}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 items-center">
              <span className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar' ? 'التخصصات:' : 'Spécialités:'}
              </span>
              {CAR_BRANDS.slice(0, 12).map((b) => {
                const selected = mSpecialties.includes(b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => handleToggleSpecialty(b.id)}
                    className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                      selected
                        ? 'bg-[#0067C0] border-[#0067C0] text-white'
                        : 'bg-white dark:bg-[#1E1E1E] border-[#D4DBE4] dark:border-white/[0.12]'
                    }`}
                  >
                    {b.name}
                  </button>
                );
              })}
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-white/[0.08] text-xs text-[#5C5C5C] dark:text-[#A3A3A3] bg-black/[0.02] dark:bg-white/[0.02]">
                <th className="text-start font-semibold py-3.5 px-5">{t.admin.colMerchant}</th>
                <th className="text-start font-semibold py-3.5 px-3">{t.admin.colGov}</th>
                <th className="text-start font-semibold py-3.5 px-3">
                  {lang === 'ar' ? 'الهاتف / واتساب' : 'Tél. / WhatsApp'}
                </th>
                <th className="text-start font-semibold py-3.5 px-3">{t.admin.colFiscal}</th>
                <th className="text-end font-semibold py-3.5 px-3">{t.admin.colTrust}</th>
                <th className="text-start font-semibold py-3.5 px-3">{t.admin.colTier}</th>
                <th className="text-start font-semibold py-3.5 px-3">{t.admin.colStatus}</th>
                <th className="text-end font-semibold py-3.5 px-5">{t.admin.colActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-white/[0.08]">
              {filteredMerchants.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-10 px-5 text-center text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]"
                  >
                    {lang === 'ar'
                      ? 'لا توجد نتائج مطابقة للبحث الحالي.'
                      : 'Aucun résultat ne correspond à vos filtres.'}
                  </td>
                </tr>
              ) : (
                filteredMerchants.map((m) => {
                  const isVerified = m.verificationStatus === 'verified';
                  const telHref = `tel:${m.phone.replace(/\s+/g, '')}`;
                  const waInviteMsg =
                    lang === 'ar'
                      ? `عسلامة ${m.nameAr}، ندعوكم للتواصل عبر منصة تاكسيار لقطع الغيار في تونس.`
                      : `Bonjour ${m.nameFr}, nous vous contactons via Texiar.`;
                  const waHref = getWhatsAppUrl(m.whatsapp || m.phone, waInviteMsg);
                  return (
                    <tr
                      key={m.id}
                      className="hover:bg-black/[0.015] dark:hover:bg-white/[0.025] transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                          {lang === 'ar' ? m.nameAr : m.nameFr}
                        </div>
                        <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
                          {t.quotes.merchantTypes[m.type]} ·{' '}
                          {m.specialties
                            .slice(0, 3)
                            .map((s) => getBrandById(s)?.name)
                            .filter(Boolean)
                            .join(', ')}
                        </div>
                        <div className="text-[11px] text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
                          {lang === 'ar' ? m.districtAr : m.districtFr}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-[#3F3F46] dark:text-[#D4D4D8] whitespace-nowrap">
                        {getGovernorateLabel(m.governorateId, lang)}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="flex flex-col gap-1">
                          <a
                            href={telHref}
                            dir="ltr"
                            className="inline-flex items-center gap-1 text-xs font-mono-tabular font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                          >
                            <Phone className="w-3 h-3 shrink-0" />
                            <span>{m.phone}</span>
                          </a>
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F7B0F] dark:text-[#6CCB5F] hover:underline"
                          >
                            <MessageCircle className="w-3 h-3 shrink-0" />
                            <span>WhatsApp</span>
                          </a>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-mono-tabular text-xs text-[#525252] dark:text-[#B3B3B3] whitespace-nowrap">
                        {m.matriculeFiscal}
                      </td>
                      <td className="py-3.5 px-3 text-end font-mono-tabular text-xs whitespace-nowrap">
                        <div className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5] inline-flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-[#C59B27] text-[#C59B27]" />
                          {m.trustScore.toFixed(1)}
                        </div>
                        <div className="text-[#6B7280] dark:text-[#9CA3AF]">
                          {m.avgResponseMinutes} {t.quotes.minutesShort}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onToggleProTier(m.id)}
                          title={t.admin.toggleProBtn}
                          className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${
                            m.tier === 'pro'
                              ? 'text-[#A17C12] dark:text-[#E5BD4B]'
                              : 'text-[#6B7280] dark:text-[#9CA3AF]'
                          }`}
                        >
                          {m.tier === 'pro' && <Award className="w-3.5 h-3.5" />}
                          <span>{m.tier === 'pro' ? t.quotes.proBadge : 'Standard'}</span>
                        </button>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {m.verificationStatus === 'verified' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
                            <ShieldCheck className="w-4 h-4" />
                            {t.admin.statusVerified}
                          </span>
                        )}
                        {m.verificationStatus === 'pending' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] dark:text-[#FBBF24]">
                            <ShieldAlert className="w-4 h-4" />
                            {t.admin.statusPending}
                          </span>
                        )}
                        {m.verificationStatus === 'revoked' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]">
                            <ShieldOff className="w-4 h-4" />
                            {t.admin.statusRevoked}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {isVerified ? (
                            <button
                              type="button"
                              onClick={() => onUpdateVerification(m.id, 'revoked')}
                              className="h-8 px-3 rounded-lg text-xs font-semibold border border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171] hover:bg-[#DC2626]/10 transition-colors"
                            >
                              {t.admin.revokeBtn}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onUpdateVerification(m.id, 'verified')}
                              className="h-8 px-3 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors"
                            >
                              {t.admin.approveBtn}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setInspectedMerchantId(m.id)}
                            className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg text-xs font-medium border border-[#D4DBE4] dark:border-white/[0.12] text-[#1B1B1B] dark:text-[#F5F5F5] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{t.admin.inspectBtn}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {/* Mechanics & Garages Verification Table */}
      {(adminTab === 'all' || adminTab === 'mechanics') && (
      <section id="admin-mechanics-section" className="fluent-card rounded-xl overflow-hidden scroll-mt-24">
        <div className="p-5 border-b border-[#E2E8F0] dark:border-white/[0.08] space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Wrench className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
              <h2 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar'
                  ? 'لائحة أصحاب محلات وورشات الميكانيك'
                  : 'Gestion des Mécaniciens & Garages'}
              </h2>
              <span className="px-2 py-0.5 rounded-full text-xs font-bold font-mono-tabular bg-[#0067C0]/10 text-[#0067C0] dark:bg-[#4CC2FF]/15 dark:text-[#4CC2FF]">
                {filteredMechanics.length} / {mechanics.length}
              </span>
              <button
                type="button"
                onClick={() => setShowAddMechanic((prev) => !prev)}
                className="btn-primary !min-h-[32px] h-8 !px-3 !rounded-lg text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {lang === 'ar' ? 'إضافة ميكانيكي / ورشة حقيقية' : 'Ajouter un garage réel'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleExportMechanicsCsv}
                disabled={filteredMechanics.length === 0}
                className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold border border-[#0F7B0F]/35 text-[#0F7B0F] dark:text-[#6CCB5F] hover:bg-[#0F7B0F]/10 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <FileSpreadsheet className="w-3.5 h-3.5 hidden sm:inline" />
                <span>{lang === 'ar' ? 'تصدير CSV' : 'Export CSV'}</span>
              </button>
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-[#71717A] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={mechSearchQuery}
                onChange={(e) => setMechSearchQuery(e.target.value)}
                placeholder={lang === 'ar' ? 'ابحث باسم الورشة، الهاتف أو الولاية...' : 'Rechercher un garage...'}
                className="w-full h-9 ps-9 pe-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={mechGovFilter}
              onChange={(e) => setMechGovFilter(e.target.value)}
              aria-label={lang === 'ar' ? 'تصفية الورشات حسب الولاية' : 'Filtrer par gouvernorat'}
              className="h-8 px-2.5 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5]"
            >
              <option value="all">{lang === 'ar' ? 'كل الولايات (24)' : 'Tous gouvernorats'}</option>
              {TUNISIA_GOVERNORATES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g[lang]}
                </option>
              ))}
            </select>

            <select
              value={mechServiceFilter}
              onChange={(e) => setMechServiceFilter(e.target.value)}
              aria-label={lang === 'ar' ? 'تصفية حسب الخدمة' : 'Filtrer par service'}
              className="h-8 px-2.5 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5]"
            >
              <option value="all">{lang === 'ar' ? 'كل الاختصاصات' : 'Tous services'}</option>
              {(Object.keys(t.mechanics.services) as MechanicServiceType[]).map((srvKey) => (
                <option key={srvKey} value={srvKey}>
                  {t.mechanics.services[srvKey]}
                </option>
              ))}
            </select>

            <div className="inline-flex flex-wrap max-w-full gap-0.5 p-1 rounded-lg bg-black/[0.045] dark:bg-white/[0.06]">
              {(
                [
                  { id: 'all', label: t.admin.filterAll },
                  { id: 'verified', label: t.admin.filterVerified },
                  { id: 'pending', label: t.admin.filterPending },
                  { id: 'revoked', label: t.admin.filterRevoked },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMechStatusFilter(item.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                    mechStatusFilter === item.id
                      ? 'bg-white dark:bg-[#333333] text-[#1B1B1B] dark:text-white shadow-xs font-semibold'
                      : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'pending' && renderUrgentBadge(pendingMechanicsCount)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {showAddMechanic && (
          <form
            onSubmit={handleSubmitNewMechanic}
            className="p-5 border-b border-[#E2E8F0] dark:border-white/[0.08] bg-[#0067C0]/[0.03] dark:bg-[#4CC2FF]/[0.04] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar'
                  ? 'إضافة وتفعيل ورشة ميكانيك حقيقية'
                  : 'Enregistrer & activer un garage réel'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddMechanic(false)}
                className="text-xs text-[#5C5C5C] hover:underline"
              >
                {t.merchant.cancel}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={wNameAr}
                onChange={(e) => setWNameAr(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم الورشة (عربي) *' : 'Nom du garage (AR) *'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="text"
                value={wNameFr}
                onChange={(e) => setWNameFr(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم الورشة (فرنسي - اختياري)' : 'Nom du garage (FR)'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="tel"
                dir="ltr"
                required
                value={wPhone}
                onChange={(e) => setWPhone(e.target.value)}
                placeholder="+216 71 000 000 *"
                className="h-9 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <select
                value={wGovId}
                onChange={(e) => setWGovId(e.target.value)}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              >
                {TUNISIA_GOVERNORATES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g[lang]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={wDistrict}
                onChange={(e) => setWDistrict(e.target.value)}
                placeholder={lang === 'ar' ? 'العنوان أو المنطقة الصناعية' : 'Adresse / Z.I.'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="text"
                dir="ltr"
                value={wFiscal}
                onChange={(e) => setWFiscal(e.target.value)}
                placeholder={lang === 'ar' ? 'المعرف الجبائي (اختياري)' : 'Matricule Fiscal'}
                className="h-9 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wHasDiag}
                    onChange={(e) => setWHasDiag(e.target.checked)}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                  <span>{t.mechanics.diagnosticLabel}</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wHasSos}
                    onChange={(e) => setWHasSos(e.target.checked)}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                  <span>{t.mechanics.roadsideLabel}</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wServices.includes('auto_electric')}
                    onChange={(e) =>
                      setWServices((prev) =>
                        e.target.checked
                          ? [...prev, 'auto_electric']
                          : prev.filter((s) => s !== 'auto_electric')
                      )
                    }
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                  <span>{t.mechanics.services.auto_electric}</span>
                </label>
              </div>

              <button
                type="submit"
                className="h-9 px-4 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors"
              >
                {lang === 'ar' ? 'حفظ وتفعيل الورشة الآن' : 'Enregistrer & Activer'}
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-white/[0.08] text-xs text-[#5C5C5C] dark:text-[#A3A3A3] bg-black/[0.02] dark:bg-white/[0.02]">
                <th className="text-start font-semibold py-3.5 px-5">
                  {lang === 'ar' ? 'الورشة / الميكانيكي' : 'Garage / Atelier'}
                </th>
                <th className="text-start font-semibold py-3.5 px-3">{t.admin.colGov}</th>
                <th className="text-start font-semibold py-3.5 px-3">
                  {lang === 'ar' ? 'الهاتف' : 'Téléphone'}
                </th>
                <th className="text-start font-semibold py-3.5 px-3">{t.admin.colStatus}</th>
                <th className="text-end font-semibold py-3.5 px-5">{t.admin.colActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-white/[0.08]">
              {filteredMechanics.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 px-5 text-center text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]"
                  >
                    {lang === 'ar'
                      ? 'لا توجد ورشات مسجلة بعد — ستظهر هنا طلبات التسجيل الذاتية أو الورشات التي تضيفها.'
                      : 'Aucun garage enregistré pour le moment.'}
                  </td>
                </tr>
              ) : (
                filteredMechanics.map((w) => {
                  const isVerified = w.verificationStatus === 'verified';
                  const telHref = `tel:${w.phone.replace(/\s+/g, '')}`;
                  const waInviteMsg =
                    lang === 'ar'
                      ? `عسلامة ${w.workshopNameAr}، ندعوكم للتواصل عبر منصة تاكسيار لقطع الغيار في تونس.`
                      : `Bonjour ${w.workshopNameFr}, nous vous contactons via Texiar.`;
                  const waHref = getWhatsAppUrl(w.whatsapp || w.phone, waInviteMsg);
                  return (
                    <tr
                      key={w.id}
                      className="hover:bg-black/[0.015] dark:hover:bg-white/[0.025] transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                          {lang === 'ar' ? w.workshopNameAr : w.workshopNameFr}
                        </div>
                        <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
                          {lang === 'ar' ? w.districtAr : w.districtFr} ·{' '}
                          {w.services.map((s) => t.mechanics.services[s]).slice(0, 2).join(' · ')}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] font-medium">
                          {w.hasDiagnosticTool && (
                            <span className="text-[#0067C0] dark:text-[#4CC2FF]">
                              {lang === 'ar' ? '✓ سكانير تشخيص' : '✓ Scanner diag.'}
                            </span>
                          )}
                          {w.emergencyRoadside && (
                            <span className="text-[#B45309] dark:text-[#FBBF24]">
                              {lang === 'ar' ? '✓ ديباناج 24/7' : '✓ SOS 24/7'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs whitespace-nowrap">
                        {getGovernorateLabel(w.governorateId, lang)}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="flex flex-col gap-1">
                          <a
                            href={telHref}
                            dir="ltr"
                            className="inline-flex items-center gap-1 text-xs font-mono-tabular font-medium text-[#0067C0] dark:text-[#4CC2FF] hover:underline"
                          >
                            <Phone className="w-3 h-3 shrink-0" />
                            <span>{w.phone}</span>
                          </a>
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F7B0F] dark:text-[#6CCB5F] hover:underline"
                          >
                            <MessageCircle className="w-3 h-3 shrink-0" />
                            <span>WhatsApp</span>
                          </a>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {w.verificationStatus === 'verified' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
                            <ShieldCheck className="w-4 h-4" />
                            {t.mechanics.verifiedBadge}
                          </span>
                        )}
                        {w.verificationStatus === 'pending' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] dark:text-[#FBBF24]">
                            <ShieldAlert className="w-4 h-4" />
                            {t.admin.statusPending}
                          </span>
                        )}
                        {w.verificationStatus === 'revoked' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]">
                            <ShieldOff className="w-4 h-4" />
                            {t.admin.statusRevoked}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-end whitespace-nowrap">
                        {isVerified ? (
                          <button
                            type="button"
                            onClick={() => onUpdateMechanicVerification(w.id, 'revoked')}
                            className="h-8 px-3 rounded-lg text-xs font-semibold border border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171] hover:bg-[#DC2626]/10 transition-colors"
                          >
                            {t.admin.revokeBtn}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onUpdateMechanicVerification(w.id, 'verified')}
                            className="h-8 px-3 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors"
                          >
                            {t.admin.approveBtn}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {/* Admin-Only Monetization & 2-Month Launch Strategy Console */}
      {(adminTab === 'all' || adminTab === 'monetization') && (
      <section className="fluent-card rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#A17C12] dark:text-[#E5BD4B]">
              <Lock className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'قسم سري خاص بالإدارة' : 'Section privée Admin'}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {t.admin.monetization.sectionTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3] max-w-3xl">
              {t.admin.monetization.sectionSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="text-end">
              <div
                className={`text-xs font-bold ${
                  monetization.isCommercialActive
                    ? 'text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                }`}
              >
                {monetization.isCommercialActive
                  ? t.admin.monetization.phaseCommercialLabel
                  : t.admin.monetization.phaseFreeLabel}
              </div>
              <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                {monetization.isCommercialActive
                  ? t.admin.monetization.phaseCommercialDesc
                  : t.admin.monetization.phaseFreeDesc}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateMonetization({ isCommercialActive: !monetization.isCommercialActive })
              }
              className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold max-w-full text-center transition-colors ${
                monetization.isCommercialActive
                  ? 'border border-[#0F7B0F]/40 text-[#0F7B0F] dark:text-[#6CCB5F] hover:bg-[#0F7B0F]/10'
                  : 'bg-[#1B1B1B] dark:bg-white text-white dark:text-[#1B1B1B]'
              }`}
            >
              {monetization.isCommercialActive
                ? t.admin.monetization.toggleToFree
                : t.admin.monetization.toggleToCommercial}
            </button>
          </div>
        </div>

        {/* 4 Revenue Levers Grid */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#C59B27]" />
            <span>{t.admin.monetization.streamsTitle}</span>
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Stream 1: Pro Subscription */}
            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.03] space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {t.admin.monetization.streamProTitle}
                  </h4>
                  <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-1">
                    {t.admin.monetization.streamProDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateMonetization({
                      proSubscriptionEnabled: !monetization.proSubscriptionEnabled,
                    })
                  }
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 ${
                    monetization.proSubscriptionEnabled
                      ? 'bg-[#0F7B0F]/12 dark:bg-[#6CCB5F]/15 text-[#0F7B0F] dark:text-[#6CCB5F]'
                      : 'bg-black/[0.05] dark:bg-white/[0.06] text-[#6B7280]'
                  }`}
                >
                  {monetization.proSubscriptionEnabled
                    ? t.admin.monetization.enabledLabel
                    : t.admin.monetization.disabledLabel}
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08]">
                <span className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {t.admin.monetization.perMonth}
                </span>
                <input
                  type="number"
                  min={10}
                  value={monetization.proMonthlyTnd}
                  onChange={(e) =>
                    onUpdateMonetization({ proMonthlyTnd: Math.max(0, Number(e.target.value)) })
                  }
                  className="w-24 h-9 px-2.5 text-sm text-end font-mono-tabular font-bold rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                />
              </div>
            </div>

            {/* Stream 2: Lead Credits */}
            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.03] space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {t.admin.monetization.streamLeadTitle}
                  </h4>
                  <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-1">
                    {t.admin.monetization.streamLeadDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateMonetization({
                      leadCreditEnabled: !monetization.leadCreditEnabled,
                    })
                  }
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 ${
                    monetization.leadCreditEnabled
                      ? 'bg-[#0F7B0F]/12 dark:bg-[#6CCB5F]/15 text-[#0F7B0F] dark:text-[#6CCB5F]'
                      : 'bg-black/[0.05] dark:bg-white/[0.06] text-[#6B7280]'
                  }`}
                >
                  {monetization.leadCreditEnabled
                    ? t.admin.monetization.enabledLabel
                    : t.admin.monetization.disabledLabel}
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08]">
                <span className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'د.ت / عرض إضافي' : 'TND / devis sup.'}
                </span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={monetization.leadFeeTnd}
                  onChange={(e) =>
                    onUpdateMonetization({ leadFeeTnd: Math.max(0, Number(e.target.value)) })
                  }
                  className="w-24 h-9 px-2.5 text-sm text-end font-mono-tabular font-bold rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                />
              </div>
            </div>

            {/* Stream 3: Escrow / COD Delivery Commission */}
            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.03] space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {t.admin.monetization.streamEscrowTitle}
                  </h4>
                  <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-1">
                    {t.admin.monetization.streamEscrowDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateMonetization({
                      escrowDeliveryEnabled: !monetization.escrowDeliveryEnabled,
                    })
                  }
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 ${
                    monetization.escrowDeliveryEnabled
                      ? 'bg-[#0F7B0F]/12 dark:bg-[#6CCB5F]/15 text-[#0F7B0F] dark:text-[#6CCB5F]'
                      : 'bg-black/[0.05] dark:bg-white/[0.06] text-[#6B7280]'
                  }`}
                >
                  {monetization.escrowDeliveryEnabled
                    ? t.admin.monetization.enabledLabel
                    : t.admin.monetization.disabledLabel}
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08]">
                <span className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'د.ت / طلب شحن' : 'TND / expédition'}
                </span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={monetization.escrowFeeTnd}
                  onChange={(e) =>
                    onUpdateMonetization({ escrowFeeTnd: Math.max(0, Number(e.target.value)) })
                  }
                  className="w-24 h-9 px-2.5 text-sm text-end font-mono-tabular font-bold rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                />
              </div>
            </div>

            {/* Stream 4: Featured Ferraille Spotlight */}
            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.03] space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {t.admin.monetization.streamFeaturedTitle}
                  </h4>
                  <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-1">
                    {t.admin.monetization.streamFeaturedDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateMonetization({
                      featuredSpotEnabled: !monetization.featuredSpotEnabled,
                    })
                  }
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 ${
                    monetization.featuredSpotEnabled
                      ? 'bg-[#0F7B0F]/12 dark:bg-[#6CCB5F]/15 text-[#0F7B0F] dark:text-[#6CCB5F]'
                      : 'bg-black/[0.05] dark:bg-white/[0.06] text-[#6B7280]'
                  }`}
                >
                  {monetization.featuredSpotEnabled
                    ? t.admin.monetization.enabledLabel
                    : t.admin.monetization.disabledLabel}
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08]">
                <span className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'د.ت / أسبوع' : 'TND / semaine'}
                </span>
                <input
                  type="number"
                  min={0}
                  value={monetization.featuredWeeklyTnd}
                  onChange={(e) =>
                    onUpdateMonetization({
                      featuredWeeklyTnd: Math.max(0, Number(e.target.value)),
                    })
                  }
                  className="w-24 h-9 px-2.5 text-sm text-end font-mono-tabular font-bold rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* MRR Simulator + 2-Month Launch Roadmap */}
        {(() => {
          const proRev = monetization.proSubscriptionEnabled
            ? monetization.projectedPayingMerchants * monetization.proMonthlyTnd
            : 0;
          const leadRev = monetization.leadCreditEnabled
            ? Math.round(monetization.projectedMonthlyOrders * 1.4 * monetization.leadFeeTnd)
            : 0;
          const escrowRev = monetization.escrowDeliveryEnabled
            ? Math.round(monetization.projectedMonthlyOrders * monetization.escrowFeeTnd)
            : 0;
          const featuredRev = monetization.featuredSpotEnabled
            ? Math.round((monetization.projectedPayingMerchants * 0.25) * monetization.featuredWeeklyTnd * 4)
            : 0;
          const totalMonthly = proRev + leadRev + escrowRev + featuredRev;
          const totalAnnual = totalMonthly * 12;

          return (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2">
              <div className="lg:col-span-6 p-5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.025] space-y-4">
                <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <span>{t.admin.monetization.simulatorTitle}</span>
                </h3>

                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                        {t.admin.monetization.merchantsSlider}
                      </span>
                      <span className="font-mono-tabular font-bold">
                        {monetization.projectedPayingMerchants}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={250}
                      step={5}
                      value={monetization.projectedPayingMerchants}
                      onChange={(e) =>
                        onUpdateMonetization({
                          projectedPayingMerchants: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                        {t.admin.monetization.ordersSlider}
                      </span>
                      <span className="font-mono-tabular font-bold">
                        {monetization.projectedMonthlyOrders}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1500}
                      step={25}
                      value={monetization.projectedMonthlyOrders}
                      onChange={(e) =>
                        onUpdateMonetization({
                          projectedMonthlyOrders: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-[#E2E8F0] dark:border-white/[0.08] grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                      {t.admin.monetization.projectedMonthly}
                    </div>
                    <div className="text-xl sm:text-2xl font-bold font-mono-tabular text-[#0067C0] dark:text-[#4CC2FF]">
                      {new Intl.NumberFormat('fr-TN').format(totalMonthly)}{' '}
                      <span className="text-xs font-semibold">{t.quotes.currency}</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                      {t.admin.monetization.projectedAnnual}
                    </div>
                    <div className="text-xl sm:text-2xl font-bold font-mono-tabular text-[#0F7B0F] dark:text-[#6CCB5F]">
                      {new Intl.NumberFormat('fr-TN').format(totalAnnual)}{' '}
                      <span className="text-xs font-semibold">{t.quotes.currency}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 p-5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.025] space-y-3">
                <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F]" />
                  <span>{t.admin.monetization.roadmapTitle}</span>
                </h3>
                <ul className="space-y-2.5 text-xs sm:text-sm text-[#3F3F46] dark:text-[#D4D4D8] leading-relaxed">
                  <li>{t.admin.monetization.month1}</li>
                  <li>{t.admin.monetization.month2}</li>
                  <li>{t.admin.monetization.month3}</li>
                </ul>
              </div>
            </div>
          );
        })()}
      </section>
      )}

      {/* Official 3D Platform Icon Selector Studio */}
      {(adminTab === 'all' || adminTab === 'icon') && (
        <AdminIconStudio
          lang={lang}
          activeIconId={activeIconId}
          isFirebaseAdmin={isFirebaseAdmin}
          onSelectIcon={onSelectPlatformIcon}
        />
      )}

      {/* Promotional Links, Ad Banners & Copy Studio */}
      {(adminTab === 'all' || adminTab === 'campaigns') && (
        <AdminCampaignsStudio
          lang={lang}
          adCampaigns={adCampaigns}
          onAddCampaign={onAddAdCampaign}
          onUpdatePlacement={onUpdateAdPlacement}
        />
      )}

      {/* Ntfy Push Notifications & QR Studio */}
      {(adminTab === 'all' || adminTab === 'ntfy') && (
        <AdminNtfyStudio
          lang={lang}
          t={t}
          ntfyConfig={ntfyConfig}
          isFirebaseAdmin={isFirebaseAdmin}
          onUpdateNtfyConfig={onUpdateNtfyConfig}
        />
      )}

      {/* Tab A: D17 Subscriptions & Manual Approvals */}
      {(adminTab === 'all' || adminTab === 'billing_d17') && (
        <div id="admin-billing-section" className="scroll-mt-24 rounded-2xl">
          <AdminSubscriptionsTab
            lang={lang}
            merchants={merchants}
            adminEmail={adminEmail}
            adminToken={adminToken}
          />
        </div>
      )}

      {/* Tab B: Safe Sales Escrow & Commissions */}
      {(adminTab === 'all' || adminTab === 'escrow_sales') && (
        <div id="admin-escrow-section" className="scroll-mt-24 rounded-2xl">
          <AdminEscrowTab lang={lang} />
        </div>
      )}

      {/* Tab C: Auto-Outreach & AI Bot */}
      {(adminTab === 'all' || adminTab === 'outreach_ai') && (
        <AdminOutreachTab
          lang={lang}
          merchants={merchants}
          mechanics={mechanics}
          requests={requests}
          isFirebaseAdmin={isFirebaseAdmin}
          adminToken={adminToken}
          onConnectGoogleAdmin={onConnectGoogleAdmin}
          onCreateMerchant={onCreateMerchant}
          onCreateMechanic={onCreateMechanic}
        />
      )}

      {/* Tab D: Facebook Groups Library & Live AI Acquisition Stats */}
      {(adminTab === 'all' || adminTab === 'fb_groups') && (
        <AdminFacebookGroupsTab
          lang={lang}
          merchants={merchants}
          mechanics={mechanics}
          requests={requests}
          quotes={quotes}
          adCampaigns={adCampaigns}
          isFirebaseAdmin={isFirebaseAdmin}
          adminToken={adminToken}
          onConnectGoogleAdmin={onConnectGoogleAdmin}
        />
      )}

      {/* Owner Personal Command & Autonomous Targeted Advertising Hub */}
      {(adminTab === 'all' || adminTab === 'owner_hub') && (
        <div id="admin-owner-hub-section" className="scroll-mt-24 rounded-2xl">
        <AdminAutoPromoTab
          lang={lang}
          merchants={merchants}
          mechanics={mechanics}
          requests={requests}
          quotes={quotes}
          adCampaigns={adCampaigns}
          onAddAdCampaign={onAddAdCampaign}
          onJumpToTab={(target) => {
            if (['billing_d17', 'escrow_sales', 'campaigns'].includes(target)) {
              setShowAdvancedTabs(true);
            }
            selectAdminTab(target);
          }}
        />
        </div>
      )}

      {/* Platform Settings Tab */}
      {(adminTab === 'all' || adminTab === 'platform_settings') && (
        <div className="space-y-4">
          {settingsActionItems.length > 0 && (
            <div className="rounded-xl border border-[#D13438]/25 bg-[#D13438]/[0.06] dark:bg-[#D13438]/[0.12] px-4 py-3 flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-[#A4262C] dark:text-[#FF99A4]">
                {renderUrgentBadge(settingsActionItems.length)}
                <span>
                  {lang === 'ar'
                    ? 'إعدادات تحتاج تدخلك الآن:'
                    : 'Paramètres à vérifier :'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {settingsActionItems.map((item) => (
                  <span
                    key={item.id}
                    className="px-2.5 py-0.5 rounded-full bg-white dark:bg-[#242424] border border-[#D13438]/25 text-[11px] font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]"
                  >
                    {item.label}
                  </span>
                ))}
              </div>
            </div>
          )}
          <AdminPlatformSettingsTab lang={lang} adminToken={adminToken} />
        </div>
      )}

      {/* Merchant Compliance Dossier Drawer */}
      {inspectedMerchant && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex justify-end"
          onClick={() => setInspectedMerchantId(null)}
        >
          <div
            className="w-full max-w-md h-full bg-[#F8F9FB] dark:bg-[#242424] border-s border-[#E2E8F0] dark:border-white/[0.1] shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-[#E2E8F0] dark:border-white/[0.08] flex items-center justify-between bg-white/80 dark:bg-[#2C2C2C]/80">
              <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {t.admin.drawerTitle}
              </h3>
              <button
                type="button"
                onClick={() => setInspectedMerchantId(null)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div>
                <h4 className="text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar' ? inspectedMerchant.nameAr : inspectedMerchant.nameFr}
                </h4>
                <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-1">
                  {t.quotes.merchantTypes[inspectedMerchant.type]}
                </p>
              </div>

              <dl className="space-y-3 text-sm border-t border-[#E2E8F0] dark:border-white/[0.08] pt-4">
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">{t.admin.colFiscal}</dt>
                  <dd className="font-mono-tabular font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {inspectedMerchant.matriculeFiscal}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">{t.admin.addressLabel}</dt>
                  <dd className="text-end text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {lang === 'ar' ? inspectedMerchant.districtAr : inspectedMerchant.districtFr} (
                    {getGovernorateLabel(inspectedMerchant.governorateId, lang)})
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">{t.admin.contactLabel}</dt>
                  <dd className="font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]" dir="ltr">
                    {inspectedMerchant.phone}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">{t.admin.joinedLabel}</dt>
                  <dd className="font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {inspectedMerchant.joinedDate}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                    {t.admin.quotesSubmittedLabel}
                  </dt>
                  <dd className="font-mono-tabular font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                    {quotes.filter((q) => q.merchantId === inspectedMerchant.id).length}
                  </dd>
                </div>
              </dl>

              <div className="border-t border-[#E2E8F0] dark:border-white/[0.08] pt-4 space-y-2">
                <div className="text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {t.admin.specialtiesLabel}
                </div>
                <div className="text-sm text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {inspectedMerchant.specialties
                    .map((id) =>
                      lang === 'ar' ? getBrandById(id)?.arName : getBrandById(id)?.name
                    )
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
            </div>

            <div className="p-5 border-t border-[#E2E8F0] dark:border-white/[0.08] flex flex-wrap items-center gap-2.5 bg-white/80 dark:bg-[#2C2C2C]/80">
              {inspectedMerchant.verificationStatus === 'verified' ? (
                <button
                  type="button"
                  onClick={() => onUpdateVerification(inspectedMerchant.id, 'revoked')}
                  className="flex-1 h-10 rounded-lg text-xs font-semibold border border-[#DC2626]/35 text-[#B91C1C] dark:text-[#F87171] hover:bg-[#DC2626]/10"
                >
                  {t.admin.revokeBtn}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onUpdateVerification(inspectedMerchant.id, 'verified')}
                  className="flex-1 h-10 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t.admin.approveBtn}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleProTier(inspectedMerchant.id)}
                className="h-10 px-4 rounded-lg text-xs font-semibold border border-[#C59B27]/40 text-[#A17C12] dark:text-[#E5BD4B] hover:bg-[#C59B27]/10"
              >
                {t.admin.toggleProBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      <AdminLaunchPlaybookModal
        open={showPlaybookModal}
        onClose={() => setShowPlaybookModal(false)}
        lang={lang}
        onJumpToTab={(tab) => selectAdminTab(tab)}
        onProgressChange={setPlaybookDoneCount}
      />
    </div>
  );
};
