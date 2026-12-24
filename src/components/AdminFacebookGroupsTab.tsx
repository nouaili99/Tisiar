import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Bot,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { getSafeTelegramGroupUrl, getTelegramUrl, useAppSettings } from '../context/SettingsContext';
import { AdminFacebookDailyHub } from './AdminFacebookDailyHub';
import { buildNtfySubscribeUrls, getStoredNtfyConfig } from '../lib/ntfy';
import { TUNISIA_GOVERNORATES, getGovernorateLabel } from '../data/tunisiaCatalog';
import {
  OutreachSnapshot,
  ProspectStatus,
  addProspect,
  askOutreachAiAssistant,
  buildTrackedCampaignUrl,
  deleteProspect,
  getOutreachSnapshot,
  loadProspectsFromFirestore,
  pushAllProspectsToFirestore,
  subscribeOutreach,
  updateProspectNotes,
  updateProspectStatus,
} from '../services/outreachService';
import {
  getPlatformShortUrl,
  shortenPromoUrl,
} from '../services/shortLinkService';
import {
  AdCampaign,
  Language,
  MechanicWorkshop,
  Merchant,
  PartQuote,
  PartRequest,
} from '../types/marketplace';

interface AdminFacebookGroupsTabProps {
  lang: Language;
  merchants: Merchant[];
  mechanics: MechanicWorkshop[];
  requests: PartRequest[];
  quotes: PartQuote[];
  adCampaigns: AdCampaign[];
  isFirebaseAdmin: boolean;
  adminToken?: string | null;
  onConnectGoogleAdmin?: () => void;
}

type GroupNiche = 'ferraille' | 'mechanics' | 'brands' | 'markets';

interface CuratedGroupTarget {
  id: string;
  niche: GroupNiche;
  titleAr: string;
  titleFr: string;
  searchQuery: string;
  regionLabelAr: string;
  regionLabelFr: string;
  audienceTargetAr: string;
  audienceTargetFr: string;
  pitchGoal: 'merchants' | 'buyers' | 'mechanics' | 'mixed';
  utmSource: string;
}

interface LiveAiStatusResponse {
  configured?: boolean;
  tokenLiveValid?: boolean;
  businessPhoneDisplay?: string;
  autoReplyReady?: boolean;
  aiAvailable?: boolean;
  inboxCount?: number;
  optOutCount?: number;
  telegramHandle?: string;
  telegramBotConfigured?: boolean;
  defaultNtfyTopic?: string;
  defaultNtfyServerUrl?: string;
  aiMetrics?: {
    aiDraftsGenerated?: number;
    waAutoRepliesSent?: number;
    waOutboundSent?: number;
    shortLinksCount?: number;
  };
}

const CURATED_TUNISIA_FB_TARGETS: CuratedGroupTarget[] = [
  {
    id: 'fb_ferraille_grand_tunis',
    niche: 'ferraille',
    titleAr: 'مجموعات فيراي تونس الكبرى وبن عروس (اليهودية / المروج)',
    titleFr: 'Groupes Ferraille Grand Tunis & Ben Arous',
    searchQuery: 'فيراي وقطع غيار السيارات تونس بن عروس',
    regionLabelAr: 'تونس الكبرى وبن عروس',
    regionLabelFr: 'Grand Tunis & Ben Arous',
    audienceTargetAr: 'تجار الفيراي وباحثون عن قطع أصلية مستعملة',
    audienceTargetFr: 'Vendeurs de ferraille et acheteurs de pièces d’occasion',
    pitchGoal: 'merchants',
    utmSource: 'fb_ferraille_tunis',
  },
  {
    id: 'fb_pieces_detachees_tn',
    niche: 'ferraille',
    titleAr: 'بيع وشراء قطع غيار السيارات في تونس',
    titleFr: 'Vente & Achat Pièces Détachées Auto Tunisie',
    searchQuery: 'بيع وشراء قطع غيار السيارات تونس',
    regionLabelAr: 'كامل الجمهورية (24 ولاية)',
    regionLabelFr: 'Toute la Tunisie (24 gouv.)',
    audienceTargetAr: 'مشترون يبحثون يومياً عن قطع نادرة + بائعون محترفون',
    audienceTargetFr: 'Acheteurs quotidiens et revendeurs actifs',
    pitchGoal: 'mixed',
    utmSource: 'fb_pieces_tn',
  },
  {
    id: 'fb_casse_auto_sfax_sahel',
    niche: 'ferraille',
    titleAr: 'كاس وقطع غيار صفاقس والساحل (سوسة والمنستير)',
    titleFr: 'Casse Auto & Pièces Sfax / Sahel',
    searchQuery: 'قطع غيار السيارات صفاقس سوسة فيراي',
    regionLabelAr: 'صفاقس · سوسة · المنستير',
    regionLabelFr: 'Sfax · Sousse · Monastir',
    audienceTargetAr: 'محلات الفيراي وتجار الجملة في الوسط والجنوب',
    audienceTargetFr: 'Ferrailles et grossistes Centre & Sud',
    pitchGoal: 'merchants',
    utmSource: 'fb_sahel_sfax',
  },
  {
    id: 'fb_pièces_neuves_tn',
    niche: 'ferraille',
    titleAr: 'مستوردي وبائعي قطع الغيار الجديدة (OEM & Aftermarket)',
    titleFr: 'Pièces Auto Neuves Tunisie (Importateurs & Boutiques)',
    searchQuery: 'pièces auto tunisie neuf',
    regionLabelAr: 'تونس · أريانة · نابل',
    regionLabelFr: 'Tunis · Ariana · Nabeul',
    audienceTargetAr: 'محلات القطع الجديدة وقطع التبديل السريع',
    audienceTargetFr: 'Magasins de pièces neuves et distributeurs',
    pitchGoal: 'merchants',
    utmSource: 'fb_dealers_new',
  },
  {
    id: 'fb_mechanics_tn',
    niche: 'mechanics',
    titleAr: 'مجموعات ميكانيك وكهرباء السيارات في تونس',
    titleFr: 'Mécanique & Électricité Automobile Tunisie',
    searchQuery: 'ميكانيك وكهرباء السيارات تونس',
    regionLabelAr: '24 ولاية تونسية',
    regionLabelFr: '24 gouvernorats',
    audienceTargetAr: 'أصحاب ورشات الميكانيك الذين يحتاجون قطعاً يومياً بالـ VIN',
    audienceTargetFr: 'Garagistes cherchant des pièces rapides par VIN',
    pitchGoal: 'mechanics',
    utmSource: 'fb_mechanics_tn',
  },
  {
    id: 'fb_diag_auto_tn',
    niche: 'mechanics',
    titleAr: 'خبراء التشخيص الإلكتروني (Diagnostic Auto / Scanner)',
    titleFr: 'Diagnostic Auto, Calculateur & Électronique Tunisie',
    searchQuery: 'diagnostic auto tunisie',
    regionLabelAr: 'وطني (مختصون)',
    regionLabelFr: 'National (Spécialistes)',
    audienceTargetAr: 'ورشات الديانوستيك والبرمجة والمستشعرات',
    audienceTargetFr: 'Centres de diagnostic et électriciens auto',
    pitchGoal: 'mechanics',
    utmSource: 'fb_diag_tn',
  },
  {
    id: 'fb_depannage_sos_tn',
    niche: 'mechanics',
    titleAr: 'خدمات الديباناج وإنقاذ السيارات على الطريق (SOS)',
    titleFr: 'Dépannage & Remorquage Auto Tunisie',
    searchQuery: 'ديباناج سيارات تونس',
    regionLabelAr: 'كامل الطرقات والولايات',
    regionLabelFr: 'Tout le réseau routier',
    audienceTargetAr: 'سائقو الديباناج وورشات التدخل السريع',
    audienceTargetFr: 'Dépanneurs et ateliers SOS 24/7',
    pitchGoal: 'mechanics',
    utmSource: 'fb_sos_tn',
  },
  {
    id: 'fb_peugeot_citroen',
    niche: 'brands',
    titleAr: 'نوادي بيجو وسيتروين في تونس (206 / 208 / Partner / Berlingo)',
    titleFr: 'Clubs Peugeot & Citroën Tunisie',
    searchQuery: 'Club Peugeot Citroen Tunisie pieces',
    regionLabelAr: 'كل الولايات',
    regionLabelFr: 'Toutes régions',
    audienceTargetAr: 'أكثر الماركات طلباً لقطع المحرك والهيكل في تونس',
    audienceTargetFr: 'Marques françaises les plus demandées en Tunisie',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_psa',
  },
  {
    id: 'fb_renault_dacia',
    niche: 'brands',
    titleAr: 'نوادي رينو وداسيا في تونس (Clio / Symbol / Duster / Sandero)',
    titleFr: 'Clubs Renault & Dacia Tunisie',
    searchQuery: 'Renault Clio Symbol Dacia Tunisie',
    regionLabelAr: 'كل الولايات',
    regionLabelFr: 'Toutes régions',
    audienceTargetAr: 'آلاف المالكين الباحثين عن قطع سيمبول وكليو بأسعار معقولة',
    audienceTargetFr: 'Propriétaires Symbol, Clio et Dacia très actifs',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_renault',
  },
  {
    id: 'fb_vag_golf_polo',
    niche: 'brands',
    titleAr: 'نوادي فولكسفاغن وأودي وسيات (Golf / Polo / Passat / Ibiza)',
    titleFr: 'Clubs VW Golf / Polo / Audi / Seat Tunisie',
    searchQuery: 'Golf Polo Volkswagen Tunisie',
    regionLabelAr: 'تونس · الساحل · صفاقس',
    regionLabelFr: 'Tunis · Sahel · Sfax',
    audienceTargetAr: 'مالكون يبحثون عن قطع أصلية ومضاعفة الطلب على القطع الدقيقة',
    audienceTargetFr: 'Passionnés VAG à fort panier moyen',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_vag',
  },
  {
    id: 'fb_fiat_alfa',
    niche: 'brands',
    titleAr: 'نوادي فيات وإيفيكو (Punto / Fiorino / Doblo / 500)',
    titleFr: 'Clubs Fiat Punto / Doblo / Fiorino Tunisie',
    searchQuery: 'Fiat Punto Doblo Tunisie',
    regionLabelAr: 'كامل الجمهورية',
    regionLabelFr: 'National',
    audienceTargetAr: 'أصحاب السيارات النفعية والشعبية في تونس',
    audienceTargetFr: 'Utilitaires et citadines très fréquentes',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_fiat',
  },
  {
    id: 'fb_hyundai_kia',
    niche: 'brands',
    titleAr: 'نوادي هيونداي وكيا (i10 / i20 / Tucson / Rio / Picanto)',
    titleFr: 'Clubs Hyundai & Kia Tunisie',
    searchQuery: 'Hyundai Kia Tunisie i10 i20 Rio',
    regionLabelAr: 'تونس · نابل · بنزرت · سوسة',
    regionLabelFr: 'Tunis · Nabeul · Bizerte · Sousse',
    audienceTargetAr: 'طلب مرتفع على قطع التبريد والفوانيس والقطع الكورية',
    audienceTargetFr: 'Forte demande carrosserie et pièces coréennes',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_korean',
  },
  {
    id: 'fb_isuzu_utility',
    niche: 'brands',
    titleAr: 'نوادي الشاحنات الخفيفة وإيسوزو (Isuzu D-Max / Toyota Hilux)',
    titleFr: 'Pick-up & Utilitaires Isuzu / Hilux Tunisie',
    searchQuery: 'Isuzu D-Max Hilux Tunisie pieces',
    regionLabelAr: 'الوسط · الشمال الغربي · الجنوب',
    regionLabelFr: 'Centre · Nord-Ouest · Sud',
    audienceTargetAr: 'فلاحون وحرفيون يحتاجون قطعاً عاجلة بين الولايات',
    audienceTargetFr: 'Professionnels demandant livraison inter-gouvernorats',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_pickup',
  },
  {
    id: 'fb_market_tunis',
    niche: 'markets',
    titleAr: 'سوق السيارات المستعملة في تونس الكبرى والوطن القبلي',
    titleFr: 'Souk Voitures Occasion Grand Tunis & Cap Bon',
    searchQuery: 'سوق السيارات تونس نابل',
    regionLabelAr: 'تونس · أريانة · بن عروس · منوبة · نابل',
    regionLabelFr: 'Grand Tunis & Nabeul',
    audienceTargetAr: 'مشترون يفحصون السيارات ويحتاجون إصلاحات وقطعاً قبل/بعد الشراء',
    audienceTargetFr: 'Acheteurs/vendeurs ayant besoin de révision et pièces',
    pitchGoal: 'mixed',
    utmSource: 'fb_souk_nord',
  },
  {
    id: 'fb_market_sahel',
    niche: 'markets',
    titleAr: 'سوق السيارات بالوسط والساحل (سوسة، القيروان، المهدية، المنستير)',
    titleFr: 'Souk Auto Sahel & Centre Tunisie',
    searchQuery: 'سوق السيارات سوسة المنستير القيروان',
    regionLabelAr: 'الساحل والوسط',
    regionLabelFr: 'Sahel & Centre',
    audienceTargetAr: 'جمهور واسع من أصحاب السيارات والورشات المحلية',
    audienceTargetFr: 'Large audience propriétaires et ateliers',
    pitchGoal: 'mixed',
    utmSource: 'fb_souk_sahel',
  },
  {
    id: 'fb_market_south',
    niche: 'markets',
    titleAr: 'سوق السيارات بالجنوب التونسي (صفاقس، قابس، قفصة، مدنين، جربة)',
    titleFr: 'Souk Auto Sud Tunisien (Sfax, Gabès, Gafsa, Médenine)',
    searchQuery: 'بيع وشراء السيارات صفاقس قابس مدنين قفصة',
    regionLabelAr: 'صفاقس والجنوب',
    regionLabelFr: 'Sfax & Sud Tunisien',
    audienceTargetAr: 'بحث كبير عن قطع غير متوفرة محلياً وتُشحن من تونس وصفاقس',
    audienceTargetFr: 'Forte demande de pièces expédiées depuis Tunis/Sfax',
    pitchGoal: 'buyers',
    utmSource: 'fb_souk_sud',
  },
];

function isSafeHttpsUrl(raw?: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export const AdminFacebookGroupsTab: React.FC<AdminFacebookGroupsTabProps> = ({
  lang,
  merchants,
  mechanics,
  requests,
  quotes,
  adCampaigns,
  isFirebaseAdmin,
  adminToken = null,
  onConnectGoogleAdmin,
}) => {
  const { settings } = useAppSettings();
  const [autoClubUrl, setAutoClubUrl] = useState('');
  useEffect(() => {
    let active = true;
    fetch('/api/telegram/club-link')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { clubUrl?: string } | null) => {
        if (active && d?.clubUrl) setAutoClubUrl(getSafeTelegramGroupUrl(d.clubUrl));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const baseShortUrl = getPlatformShortUrl(settings.custom_promo_url);
  const isFreeLaunch = settings.free_launch_mode !== false;

  const [outreachSnap, setOutreachSnap] = useState<OutreachSnapshot>(() =>
    getOutreachSnapshot()
  );
  useEffect(() => subscribeOutreach(setOutreachSnap), []);

  // Live server status + AI acquisition metrics
  const [liveStatus, setLiveStatus] = useState<LiveAiStatusResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  const refreshLiveStatus = async () => {
    setLoadingStats(true);
    try {
      const res = await fetch('/api/whatsapp/status?verify=1', { cache: 'no-store' });
      if (res.ok) {
        setLiveStatus((await res.json()) as LiveAiStatusResponse);
      }
    } catch {
      // Ignore network failures
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    void refreshLiveStatus();
  }, []);

  const loadedCloudGroupsRef = React.useRef(false);
  useEffect(() => {
    if (isFirebaseAdmin && !loadedCloudGroupsRef.current) {
      loadedCloudGroupsRef.current = true;
      void loadProspectsFromFirestore();
    }
  }, [isFirebaseAdmin]);

  // Curated library filter
  const [nicheFilter, setNicheFilter] = useState<'all' | GroupNiche>('all');
  const [curatedSearch, setCuratedSearch] = useState('');

  // Saved Facebook Groups (stored in outreach_prospects with category: 'facebook_group')
  const savedGroups = useMemo(
    () => outreachSnap.prospects.filter((p) => p.category === 'facebook_group'),
    [outreachSnap.prospects]
  );

  const [savedSearch, setSavedSearch] = useState('');
  const [savedStatusFilter, setSavedStatusFilter] = useState<'all' | ProspectStatus>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupUrl, setGroupUrl] = useState('');
  const [groupGov, setGroupGov] = useState(TUNISIA_GOVERNORATES[0]?.ar ?? 'تونس');
  const [groupNicheDesc, setGroupNicheDesc] = useState('');
  const [groupNotes, setGroupNotes] = useState('');
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Interactive Post Composer / AI Draft Workbench
  const [composerTitle, setComposerTitle] = useState('');
  const [composerText, setComposerText] = useState('');
  const [composerFbUrl, setComposerFbUrl] = useState<string>('https://www.facebook.com/');
  const [composerSourceTag, setComposerSourceTag] = useState<string>('fb_groups');
  const [aiGeneratingId, setAiGeneratingId] = useState<string | null>(null);
  const [shorteningComposer, setShorteningComposer] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Owner AI Diagnostic Briefing (Telegram + Urgent ntfy) state
  const ntfyCfg = getStoredNtfyConfig();
  const activeNtfyTopic = ntfyCfg.topic || liveStatus?.defaultNtfyTopic || 'qitatn_tunis_alerts_2026';
  const secondaryNtfyTopic = settings.ntfy_topic?.trim() || '';
  const ntfySubscribe = buildNtfySubscribeUrls(ntfyCfg);
  const ownerTelegramHandle =
    settings.telegram_handle || liveStatus?.telegramHandle || '@Katounsi';

  const [ownerReportText, setOwnerReportText] = useState<string>('');
  const [ownerReportSource, setOwnerReportSource] = useState<'gemini' | 'structured' | null>(null);
  const [ownerReportUrgent, setOwnerReportUrgent] = useState(false);
  const [ownerTelegramUrl, setOwnerTelegramUrl] = useState<string>('');
  const [runningOwnerChannel, setRunningOwnerChannel] = useState<
    'preview' | 'ntfy' | 'telegram' | 'both' | null
  >(null);
  const [ownerReportFeedback, setOwnerReportFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const flashNotice = (text: string, ok = true) => {
    setNotice({ ok, text });
    window.setTimeout(() => setNotice((prev) => (prev?.text === text ? null : prev)), 4500);
  };

  const handleCopy = (id: string, text: string) => {
    try {
      void navigator.clipboard?.writeText(text);
    } catch {
      // Ignore clipboard error
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  // Real acquisition & AI metrics computed from live server + app + CRM state
  const stats = useMemo(() => {
    const verifiedMerchants = merchants.filter((m) => m.verificationStatus === 'verified').length;
    const verifiedMechanics = mechanics.filter((m) => m.verificationStatus === 'verified').length;
    const openRequests = requests.filter((r) => r.status === 'open').length;

    const allProspects = outreachSnap.prospects;
    const totalProspects = allProspects.length;
    const invitedProspects = allProspects.filter((p) => p.status === 'invited').length;
    const repliedProspects = allProspects.filter((p) => p.status === 'replied').length;
    const registeredProspects = allProspects.filter((p) => p.status === 'registered').length;
    const conversionPct =
      totalProspects > 0 ? Math.round((registeredProspects / totalProspects) * 100) : 0;

    const fbTotal = savedGroups.length;
    const fbPosted = savedGroups.filter((g) => g.status === 'invited').length;
    const fbEngaged = savedGroups.filter(
      (g) => g.status === 'replied' || g.status === 'registered'
    ).length;

    const totalAdClicks = adCampaigns.reduce((acc, c) => acc + (c.clicks || 0), 0);
    const aiTotalActivity =
      (liveStatus?.aiMetrics?.aiDraftsGenerated ?? 0) +
      (liveStatus?.aiMetrics?.waAutoRepliesSent ?? 0);

    return {
      verifiedMerchants,
      verifiedMechanics,
      openRequests,
      totalProspects,
      invitedProspects,
      repliedProspects,
      registeredProspects,
      conversionPct,
      fbTotal,
      fbPosted,
      fbEngaged,
      totalAdClicks,
      aiTotalActivity,
    };
  }, [merchants, mechanics, requests, outreachSnap.prospects, savedGroups, adCampaigns, liveStatus]);

  const filteredCuratedTargets = useMemo(() => {
    const q = curatedSearch.trim().toLowerCase();
    return CURATED_TUNISIA_FB_TARGETS.filter((item) => {
      if (nicheFilter !== 'all' && item.niche !== nicheFilter) return false;
      if (q) {
        const hay = `${item.titleAr} ${item.titleFr} ${item.regionLabelAr} ${item.audienceTargetAr} ${item.searchQuery}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [nicheFilter, curatedSearch]);

  const filteredSavedGroups = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    return savedGroups.filter((g) => {
      if (savedStatusFilter !== 'all' && g.status !== savedStatusFilter) return false;
      if (q) {
        const hay = `${g.name} ${g.shopName} ${g.phone} ${g.governorate} ${g.specialtyBrands} ${g.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [savedGroups, savedStatusFilter, savedSearch]);

  const buildStandardGroupPost = (opts: {
    groupName: string;
    region: string;
    pitchGoal: 'merchants' | 'buyers' | 'mechanics' | 'mixed';
    shortUrl?: string;
  }) => {
    const link = opts.shortUrl || baseShortUrl;
    const clubUrl = getSafeTelegramGroupUrl(settings.telegram_group_url) || autoClubUrl;
    const clubLine = clubUrl ? `\n👥 انضم لTexiar Club على تليغرام: ${clubUrl}` : '';
    const freeNoteAr = isFreeLaunch
      ? '✅ التسجيل والخدمة **مجانية 100%** الآن خلال فترة الإطلاق (60 يوم بلا أي اشتراك أو عمولة).'
      : '✅ مقارنة شفافة بين التجار الموثقين في 24 ولاية.';

    if (opts.pitchGoal === 'merchants') {
      return `عسلامة أصحاب محلات قطع الغيار والفيراي في ${opts.region} 👋🚗
أطلقنا منصة **Texiar** باش نربطوكم مباشرة بالمشترين والميكانيكيين اللي يلوّجوا يومياً على القطع بالماركة ورقم الهيكل (VIN).
${freeNoteAr}
📲 سجّل محلك في دقيقة واحدة واستقبل الطلبات على هاتفك:
🔗 ${link}${clubLine}`;
    }

    if (opts.pitchGoal === 'mechanics') {
      return `تحية طيبة لأسطاوات وورشات الميكانيك والديانوستيك في ${opts.region} 🔧⚡
مع منصة **Texiar** تنجم تنشر ورشتك في الدليل التونسي باش يلقاوك الحرفاء بسهولة، وفي نفس الوقت تطلب أي قطعة غيار بالـ VIN وتجيك عروض الأسعار مباشرة من محلات الفيراي والقطع الجديدة.
${freeNoteAr}
🔗 ادخل سجّل ورشتك من هنا: ${link}${clubLine}`;
    }

    if (opts.pitchGoal === 'buyers') {
      return `تلوّج على قطعة غيار لسيارتك في ${opts.region} وما لقيتهاش ولا تخاف من الأسعار؟ 🚗🔧
في منصة **Texiar** تكتب نوع سيارتك والقطعة المطلوبة مرة واحدة، ويوصلك الرد وعروض الأسعار من محلات الفيراي وقطع الغيار الموثقة في كامل ولايات تونس.
${freeNoteAr}
🔗 جرب اطلب قطعتك توا: ${link}${clubLine}`;
    }

    return `عسلامة شباب ${opts.region} 👋🔧
منصة **Texiar** تجمع أصحاب السيارات، محلات الفيراي، قطع الغيار الجديدة، وورشات الميكانيك في بلاصة وحدة لكل ولايات تونس.
${freeNoteAr}
🚗 تحب تشري قطعة أو تسجّل محلك/ورشتك؟ ادخل من هنا:
🔗 ${link}${clubLine}`;
  };

  const handleGenerateAiPost = async (opts: {
    id: string;
    title: string;
    region: string;
    audience: string;
    pitchGoal: 'merchants' | 'buyers' | 'mechanics' | 'mixed';
    fbUrl: string;
    utmSource: string;
  }) => {
    setAiGeneratingId(opts.id);
    const clubUrl = getSafeTelegramGroupUrl(settings.telegram_group_url) || autoClubUrl;
    const goalPrompt =
      opts.pitchGoal === 'merchants'
        ? 'جذب أصحاب محلات الفيراي وقطع الغيار للتسجيل واستقبال طلبات المشترين'
        : opts.pitchGoal === 'mechanics'
          ? 'جذب أصحاب ورشات الميكانيك والديانوستيك للانضمام للدليل واستخدام المنصة لطلب القطع'
          : opts.pitchGoal === 'buyers'
            ? 'دعوة أصحاب السيارات لطلب قطع غيارهم عبر المنصة ومقارنة الأسعار مجاناً'
            : 'جذب التجار والمشترين والميكانيكيين معاً بأسلوب طبيعي غير إعلاني مزعج';

    const prompt = `اكتب منشوراً قصيراً، طبيعياً ومقنعاً بالدارجة التونسية الممزوجة ببعض المصطلحات الفرنسية المألوفة في قطاع السيارات لنشره في مجموعة فيسبوك بعنوان: "${opts.title}" (الجهة: ${opts.region}، الجمهور: ${opts.audience}).
الهدف: ${goalPrompt}.
الشروط:
- 4 إلى 6 أسطر فقط، بدون إطالة أو مبالغة حتى لا يرفضه مديرو المجموعة.
- أذكر أن المنصة ${isFreeLaunch ? 'مجانية 100% حالياً لمدة شهرين (60 يوم) بدون أي عمولة أو معاليم' : 'تساعد على مقارنة العروض الموثوقة في 24 ولاية'}.
- اترك سطراً في النهاية يحتوي على الرابط المختصر ${baseShortUrl}.${clubUrl ? `\n- أضف سطراً للانضمام لTexiar Club على تليغرام: ${clubUrl}.` : ''}`;

    const res = await askOutreachAiAssistant({
      question: prompt,
      systemPrompt: outreachSnap.systemPrompt,
      lang: lang === 'fr' ? 'fr' : 'ar',
    });

    const finalPost =
      clubUrl && !res.reply.includes(clubUrl)
        ? `${res.reply.trim()}\n👥 Texiar Club (تليغرام): ${clubUrl}`
        : res.reply;

    setComposerTitle(opts.title);
    setComposerFbUrl(opts.fbUrl);
    setComposerSourceTag(opts.utmSource);
    setComposerText(finalPost);
    setAiGeneratingId(null);

    flashNotice(
      res.source === 'gemini'
        ? lang === 'ar'
          ? 'تمت صياغة منشور حصري بالذكاء الاصطناعي — يمكنك نسخه ونشره مباشرة في المجموعة.'
          : 'Publication générée par IA avec succès.'
        : lang === 'ar'
          ? 'تم تجهيز قالب منشور ذكي للمجموعة.'
          : 'Modèle de publication prêt.',
      true
    );
  };

  const handleOpenTemplateInComposer = (opts: {
    title: string;
    region: string;
    pitchGoal: 'merchants' | 'buyers' | 'mechanics' | 'mixed';
    fbUrl: string;
    utmSource: string;
  }) => {
    const draft = buildStandardGroupPost({
      groupName: opts.title,
      region: opts.region,
      pitchGoal: opts.pitchGoal,
    });
    setComposerTitle(opts.title);
    setComposerFbUrl(opts.fbUrl);
    setComposerSourceTag(opts.utmSource);
    setComposerText(draft);
    handleCopy(`composer_quick_${opts.utmSource}`, draft);
  };

  const handleShortenComposerTrackedLink = async () => {
    setShorteningComposer(true);
    const tracked = buildTrackedCampaignUrl(composerSourceTag || 'fb_group', 'fb_library');
    const { shortUrl } = await shortenPromoUrl(tracked, { preferExternal: true });
    setComposerText((prev) => {
      if (!prev.trim()) return `🔗 ${shortUrl}`;
      if (prev.includes(baseShortUrl)) {
        return prev.split(baseShortUrl).join(shortUrl);
      }
      return `${prev.trim()}\n🔗 ${shortUrl}`;
    });
    setShorteningComposer(false);
    flashNotice(
      lang === 'ar'
        ? `تم إدراج رابط متتبع خاص بهذه المجموعة: ${shortUrl}`
        : `Lien tracké inséré : ${shortUrl}`,
      true
    );
  };

  const handlePreFillFromCurated = (item: CuratedGroupTarget) => {
    setGroupName(lang === 'ar' ? item.titleAr : item.titleFr);
    setGroupUrl(`https://www.facebook.com/search/groups/?q=${encodeURIComponent(item.searchQuery)}`);
    setGroupGov(item.regionLabelAr.slice(0, 55));
    setGroupNicheDesc(
      lang === 'ar' ? item.audienceTargetAr.slice(0, 150) : item.audienceTargetFr.slice(0, 150)
    );
    setGroupNotes('');
    setShowAddForm(true);
  };

  const handleAddGroupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (groupName.trim().length < 2) return;
    const cleanUrl = groupUrl.trim() || 'https://www.facebook.com/groups/';
    addProspect({
      name: groupName.trim().slice(0, 130),
      shopName: (groupNicheDesc.trim() || 'مجموعة فيسبوك مستهدفة').slice(0, 150),
      phone: cleanUrl.slice(0, 240),
      governorate: groupGov.trim().slice(0, 55) || 'تونس',
      specialtyBrands: (groupNicheDesc.trim() || 'قطع غيار السيارات والميكانيك').slice(0, 190),
      category: 'facebook_group',
      source: 'مكتبة فيسبوك',
      notes: groupNotes.trim().slice(0, 580) || undefined,
    });
    setGroupName('');
    setGroupUrl('');
    setGroupNicheDesc('');
    setGroupNotes('');
    setShowAddForm(false);
    flashNotice(
      lang === 'ar'
        ? isFirebaseAdmin
          ? 'تمت إضافة المجموعة إلى مكتبتك وحفظها في Firestore.'
          : 'تمت إضافة المجموعة محلياً (اضغط «تأكيد Google» بالأعلى لحفظها سحابياً).'
        : 'Groupe Facebook ajouté à votre bibliothèque.'
    );
  };

  const handleSyncCloud = async () => {
    if (!isFirebaseAdmin) {
      onConnectGoogleAdmin?.();
      return;
    }
    setSyncingCloud(true);
    const pushRes = await pushAllProspectsToFirestore();
    const pullRes = await loadProspectsFromFirestore();
    setSyncingCloud(false);
    if (pushRes.ok && pullRes.ok) {
      flashNotice(
        lang === 'ar'
          ? `تمت مزامنة المكتبة مع السحابة بنجاح (${pullRes.mergedCount} سجل).`
          : `Bibliothèque synchronisée (${pullRes.mergedCount} entrées).`
      );
    } else {
      flashNotice(
        lang === 'ar'
          ? 'تعذرت المزامنة — تأكد من تسجيل الدخول بحساب Google الإدارة.'
          : 'Échec de synchronisation Cloud.',
        false
      );
    }
  };

  const handleRunOwnerBriefing = async (channel: 'preview' | 'ntfy' | 'telegram' | 'both') => {
    if (!adminToken) {
      setOwnerReportFeedback({
        ok: false,
        text: lang === 'ar' ? 'يرجى تسجيل دخول الإدارة أولاً.' : 'Connexion admin requise.',
      });
      return;
    }

    setRunningOwnerChannel(channel);
    setOwnerReportFeedback(null);

    const openReqs = requests.filter((r) => r.status === 'open');
    const quotedReqIds = new Set(quotes.map((q) => q.requestId));
    const openNoQuotes = openReqs.filter((r) => !quotedReqIds.has(r.id)).length;
    const verifiedMerchantGovs = new Set(
      merchants.filter((m) => m.verificationStatus === 'verified').map((m) => m.governorateId)
    );
    const gapGovNames = Array.from(
      new Set(
        openReqs
          .filter((r) => !verifiedMerchantGovs.has(r.governorateId))
          .map((r) => getGovernorateLabel(r.governorateId, 'ar'))
      )
    ).slice(0, 6);

    try {
      const res = await fetch('/api/owner/briefing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          channel,
          ntfyTopic: activeNtfyTopic,
          ntfyTopicSecondary: secondaryNtfyTopic,
          ntfyServerUrl: ntfyCfg.serverUrl,
          telegramHandle: ownerTelegramHandle,
          snapshot: {
            requestsTotal: requests.length,
            openRequests: openReqs.length,
            openNoQuotes,
            merchantsTotal: merchants.length,
            verifiedMerchants: stats.verifiedMerchants,
            pendingMerchants: merchants.filter((m) => m.verificationStatus === 'pending').length,
            mechanicsTotal: mechanics.length,
            pendingMechanics: mechanics.filter((w) => w.verificationStatus === 'pending').length,
            quotesTotal: quotes.length,
            fbGroupsCount: stats.fbTotal,
            fbGroupsPosted: stats.fbPosted + stats.fbEngaged,
            outreachTotal: stats.totalProspects,
            outreachRegistered: stats.registeredProspects,
            gapGovernorates: gapGovNames,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        reportText?: string;
        ntfySummary?: string;
        hasUrgentIssues?: boolean;
        urgentCount?: number;
        source?: 'gemini' | 'structured';
        ntfySent?: boolean;
        ntfyTopic?: string;
        ntfyError?: string;
        telegramBotConfigured?: boolean;
        telegramBotSent?: boolean;
        telegramError?: string;
        telegramDirectUrl?: string;
        telegramShareUrl?: string;
        error?: string;
      };

      if (data.reportText) {
        setOwnerReportText(data.reportText);
        setOwnerReportSource(data.source || 'structured');
        setOwnerReportUrgent(Boolean(data.hasUrgentIssues));
      }
      if (data.telegramDirectUrl) {
        setOwnerTelegramUrl(data.telegramDirectUrl);
      }

      let finalNtfySent = Boolean(data.ntfySent);
      if (
        (channel === 'ntfy' || channel === 'both') &&
        res.ok &&
        !finalNtfySent &&
        (data.ntfySummary || data.reportText)
      ) {
        const directServer = (ntfyCfg.serverUrl || 'https://ntfy.sh').replace(/\/+$/, '');
        const directTitle = data.hasUrgentIssues
          ? `🚨 تنبيه عاجل — Texiar (${data.urgentCount || 1} حالات)`
          : "📊 تقرير Texiar";
        const directBody = (data.ntfySummary || data.reportText || '').slice(0, 900);
        const topicsToTry = Array.from(
          new Set(
            [activeNtfyTopic, secondaryNtfyTopic].filter(
              (t) => Boolean(t) && /^[a-zA-Z0-9_-]{3,80}$/.test(t)
            )
          )
        );
        for (const topic of topicsToTry) {
          try {
            const directRes = await fetch(`${directServer}/`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                topic,
                title: directTitle,
                message: directBody,
                priority: data.hasUrgentIssues ? 5 : 3,
                tags: data.hasUrgentIssues
                  ? ['rotating_light', 'wrench']
                  : ['chart_with_upwards_trend', 'car'],
                click: window.location.origin,
              }),
            });
            if (directRes.ok) finalNtfySent = true;
          } catch {
            // Continue silently
          }
        }
      }

      if (res.ok && (data.ok || finalNtfySent)) {
        if (channel === 'ntfy') {
          setOwnerReportFeedback({
            ok: true,
            text:
              lang === 'ar'
                ? `تم إرسال التنبيه العاجل والتلخيص مباشرة إلى هاتفك عبر ntfy (${data.ntfyTopic || activeNtfyTopic})! ويمكنك فتح التقرير الكامل على تليغرام بنقرة واحدة بالأسفل.`
                : `Alerte ntfy envoyée sur ${data.ntfyTopic || activeNtfyTopic}.`,
          });
        } else if (channel === 'telegram' || channel === 'both') {
          const msgParts: string[] = [];
          if (finalNtfySent) {
            msgParts.push(
              lang === 'ar'
                ? `تم الدفع العاجل إلى ntfy (${data.ntfyTopic || activeNtfyTopic})`
                : `ntfy envoyé (${data.ntfyTopic || activeNtfyTopic})`
            );
          }
          if (data.telegramBotSent) {
            msgParts.push(
              lang === 'ar'
                ? 'وتم إرسال التقرير تلقائياً عبر بوت تليغرام'
                : 'et envoyé via le Bot Telegram'
            );
          } else {
            msgParts.push(
              lang === 'ar'
                ? 'التقرير جاهز للإرسال الفوري عبر زر تليغرام بالأزرق'
                : 'rapport prêt à ouvrir sur Telegram ci-dessous'
            );
          }
          setOwnerReportFeedback({ ok: true, text: `${msgParts.join(' · ')}.` });
        } else {
          setOwnerReportFeedback({
            ok: true,
            text:
              lang === 'ar'
                ? 'تم إعداد التقرير الذكي وتحليل المشاكل والاقتراحات — يمكنك إرساله إلى ntfy أو فتحه على تليغرام فوراً.'
                : 'Rapport diagnostic IA généré — prêt pour ntfy et Telegram.',
          });
        }
        await refreshLiveStatus();
      } else {
        const isQuota = /429|quota|limit reached/i.test(data.ntfyError || '');
        setOwnerReportFeedback({
          ok: false,
          text: isQuota
            ? lang === 'ar'
              ? 'خادم ntfy.sh العام وصل الحد اليومي المجاني مؤقتاً. التقرير جاهز بالأسفل — اضغط زر تليغرام الأزرق لاستلامه فوراً.'
              : 'Quota journalier ntfy.sh atteint — utilisez le bouton Telegram ci-dessous.'
            : lang === 'ar'
              ? `تعذّر الإرسال (${data.ntfyError || data.telegramError || data.error || `HTTP ${res.status}`}).`
              : `Échec (${data.ntfyError || data.error || res.status}).`,
        });
      }
    } catch {
      setOwnerReportFeedback({
        ok: false,
        text: lang === 'ar' ? 'خطأ في الاتصال بالخادم.' : 'Erreur réseau.',
      });
    } finally {
      setRunningOwnerChannel(null);
    }
  };

  const groupStatusLabel = (s: ProspectStatus) => {
    if (lang === 'ar') {
      switch (s) {
        case 'new':
          return 'جديدة (لم يُنشر بعد)';
        case 'invited':
          return 'تم النشر فيها';
        case 'replied':
          return 'جلبت تفاعلاً / حرفاء';
        case 'registered':
          return 'مجموعة شريكة فعّالة';
        case 'ignored':
          return 'مؤجلة';
        case 'do_not_contact':
          return 'مغلقة / غير مناسبة';
      }
    }
    switch (s) {
      case 'new':
        return 'Nouveau';
      case 'invited':
        return 'Publié';
      case 'replied':
        return 'Engagé / Leads';
      case 'registered':
        return 'Partenaire actif';
      case 'ignored':
        return 'En pause';
      case 'do_not_contact':
        return 'Inadapté';
    }
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            notice.ok
              ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
              : 'border-[#B45309]/30 bg-[#B45309]/10 text-[#B45309] dark:text-[#FBBF24]'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="underline cursor-pointer shrink-0"
          >
            {lang === 'ar' ? 'إغلاق' : 'Fermer'}
          </button>
        </div>
      )}

      <AdminFacebookDailyHub
        lang={lang}
        savedGroups={savedGroups}
        shortUrl={baseShortUrl}
        requestsCount={requests.length}
        openNoQuotesCount={
          requests.filter(
            (r) => r.status === 'open' && !quotes.some((q) => q.requestId === r.id)
          ).length
        }
        merchantsCount={merchants.length}
        mechanicsCount={mechanics.length}
        adminToken={adminToken}
        telegramBotConfigured={Boolean(liveStatus?.telegramBotConfigured)}
      />

      {/* SECTION 1: Honest AI Acquisition Status & Real Analytics */}
      <section className="fluent-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'لوحة إحصائيات الاستقطاب والذكاء الاصطناعي'
                  : 'Analytique d’acquisition & état IA'}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar'
                ? 'هل الذكاء الاصطناعي شغّال الآن لاستقطاب الناس؟ (الحقيقة والأرقام المباشرة)'
                : 'L’IA recrute-t-elle actuellement ? (État réel et chiffres)'}
            </h2>
          </div>

          <button
            type="button"
            disabled={loadingStats}
            onClick={() => void refreshLiveStatus()}
            className="btn-secondary h-9 px-3.5 text-xs whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
            <span>{lang === 'ar' ? 'تحديث الإحصائيات المباشرة' : 'Actualiser les stats'}</span>
          </button>
        </div>

        {/* Transparent 3-channel AI status breakdown */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] space-y-1.5">
            <div className="flex items-center justify-between gap-2 font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              <span className="inline-flex items-center gap-1.5">
                <MessageCircle className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F]" />
                <span>{lang === 'ar' ? 'بوت واتساب الذكي (24/7)' : 'Bot WhatsApp IA (24/7)'}</span>
              </span>
              <span
                className={`font-semibold ${
                  liveStatus?.autoReplyReady
                    ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                    : 'text-[#0284C7] dark:text-[#7DD3FC]'
                }`}
              >
                {liveStatus?.autoReplyReady
                  ? lang === 'ar'
                    ? 'شغّال'
                    : 'Actif'
                  : lang === 'ar'
                    ? 'بديل تليغرام جاهز'
                    : 'Telegram actif'}
              </span>
            </div>
            <p className="text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
              {lang === 'ar'
                ? liveStatus?.autoReplyReady
                  ? `شغّال فعلياً الآن على ${liveStatus.businessPhoneDisplay || 'واتساب'}: يردّ تلقائياً على أي تاجر أو مرسل بالدارجة/الفرنسية ويدعوه للتسجيل مجاناً.`
                  : 'Meta Cloud API مؤجّل مؤقتاً — التشخيص والرد التلقائي 24/7 شغّالان الآن عبر @Diagnostictexiar_bot ورسالة ترحيب WhatsApp Business.'
                : liveStatus?.autoReplyReady
                  ? 'Répond automatiquement 24/7 sur WhatsApp.'
                  : 'Meta en pause — les réponses IA 24/7 tournent sur @Diagnostictexiar_bot et WhatsApp Business.'}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] space-y-1.5">
            <div className="flex items-center justify-between gap-2 font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <span>{lang === 'ar' ? 'كاتب الإعلانات والرسائل (Gemini)' : 'Rédacteur IA (Gemini)'}</span>
              </span>
              <span
                className={`font-semibold ${
                  liveStatus?.aiAvailable !== false
                    ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                    : 'text-[#B45309] dark:text-[#FBBF24]'
                }`}
              >
                {liveStatus?.aiAvailable !== false
                  ? lang === 'ar'
                    ? 'شغّال'
                    : 'Actif'
                  : lang === 'ar'
                    ? 'غير مفعّل'
                    : 'Inactif'}
              </span>
            </div>
            <p className="text-[#5C5C5C] dark:text-[#A3A3A3] leading-relaxed">
              {lang === 'ar'
                ? 'يصوغ لك منشورات مخصصة لكل مجموعة فيسبوك ورسائل واتساب بدون تكرار لتفادي الحظر.'
                : 'Génère des publications et messages uniques adaptés à chaque groupe.'}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] space-y-1.5">
            <div className="flex items-center justify-between gap-2 font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              <span className="inline-flex items-center gap-1.5">
                <Share2 className="w-4 h-4 text-[#B45309] dark:text-[#FBBF24]" />
                <span>{lang === 'ar' ? 'النشر في مجموعات فيسبوك' : 'Publication Groupes FB'}</span>
              </span>
              <span className="font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                {lang === 'ar' ? 'بإشرافك (بضغطة زر)' : 'Assisté (1-clic)'}
              </span>
            </div>
            <p className="text-[#5C5C5C] dark:text-[#A3A3A3] leading-relaxed">
              {lang === 'ar'
                ? 'الذكاء الاصطناعي لا ينشر وحده داخل مجموعات فيسبوك لأن فيسبوك يحظر الحسابات الآلية؛ هذه المكتبة تفتح لك المجموعات المستهدفة مع منشور جاهز بالرابط المختصر.'
                : 'Facebook bloque les bots externes : utilisez cette bibliothèque pour ouvrir et publier vos textes IA en 1 clic.'}
            </p>
          </div>
        </div>

        {/* 6 Live Real KPI Tiles */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            {
              label: lang === 'ar' ? 'الطلبات الحقيقية' : 'Demandes réelles',
              val: requests.length,
              sub: lang === 'ar' ? `${stats.openRequests} مفتوح` : `${stats.openRequests} actives`,
              color: 'text-[#0067C0] dark:text-[#4CC2FF]',
            },
            {
              label: lang === 'ar' ? 'التجار والورشات' : 'Commerçants & Garages',
              val: merchants.length + mechanics.length,
              sub:
                lang === 'ar'
                  ? `${stats.verifiedMerchants} تاجر · ${stats.verifiedMechanics} ورشة`
                  : `${stats.verifiedMerchants} pro · ${stats.verifiedMechanics} gar.`,
              color: 'text-[#0F7B0F] dark:text-[#6CCB5F]',
            },
            {
              label: lang === 'ar' ? 'عروض الأسعار' : 'Devis envoyés',
              val: quotes.length,
              sub: lang === 'ar' ? 'إجمالي العروض المسجلة' : 'Devis enregistrés',
              color: 'text-[#1B1B1B] dark:text-[#F5F5F5]',
            },
            {
              label: lang === 'ar' ? 'نشاط الذكاء الاصطناعي' : 'Actions IA en direct',
              val: stats.aiTotalActivity,
              sub:
                lang === 'ar'
                  ? `${liveStatus?.aiMetrics?.waAutoRepliesSent ?? 0} رد واتساب · ${liveStatus?.aiMetrics?.aiDraftsGenerated ?? 0} صياغة`
                  : `${liveStatus?.aiMetrics?.waAutoRepliesSent ?? 0} WA · ${liveStatus?.aiMetrics?.aiDraftsGenerated ?? 0} IA`,
              color: 'text-[#7C3AED] dark:text-[#C4B5FD]',
            },
            {
              label: lang === 'ar' ? 'سجل الاستقطاب (CRM)' : 'Contacts CRM',
              val: stats.totalProspects,
              sub:
                lang === 'ar'
                  ? `${stats.registeredProspects} مسجّل (${stats.conversionPct}%)`
                  : `${stats.registeredProspects} inscrits (${stats.conversionPct}%)`,
              color: 'text-[#B45309] dark:text-[#FBBF24]',
            },
            {
              label: lang === 'ar' ? 'مجموعات فيسبوك ونقرات' : 'Groupes FB & Clics',
              val: stats.fbTotal,
              sub:
                lang === 'ar'
                  ? `${stats.fbPosted + stats.fbEngaged} منشور · ${stats.totalAdClicks} نقرة إعلان`
                  : `${stats.fbPosted + stats.fbEngaged} publiés · ${stats.totalAdClicks} clics`,
              color: 'text-[#0067C0] dark:text-[#4CC2FF]',
            },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/60 dark:bg-white/[0.02] space-y-1"
            >
              <div className="text-[11px] font-medium text-[#5C5C5C] dark:text-[#A3A3A3]">
                {kpi.label}
              </div>
              <div className={`text-2xl font-bold font-mono-tabular ${kpi.color}`}>
                {kpi.val}
              </div>
              <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate">
                {kpi.sub}
              </div>
            </div>
          ))}
        </div>

        {/* Real Funnel Summary Strip */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              <span>{lang === 'ar' ? 'مسار الاستقطاب الفعلي (CRM)' : 'Entonnoir d’acquisition réel'}</span>
              <span className="font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3]">
                {stats.totalProspects} {lang === 'ar' ? 'جهة' : 'contacts'}
              </span>
            </div>
            <div className="space-y-2 text-xs">
              {[
                {
                  label: lang === 'ar' ? 'بانتظار الدعوة (جديد)' : 'Nouveaux',
                  count: outreachSnap.prospects.filter((p) => p.status === 'new').length,
                  barColor: 'bg-[#0284C7] dark:bg-[#38BDF8]',
                },
                {
                  label: lang === 'ar' ? 'تمت دعوتهم / نُشر فيهم' : 'Invités / Publiés',
                  count: stats.invitedProspects,
                  barColor: 'bg-[#D97706] dark:bg-[#FBBF24]',
                },
                {
                  label: lang === 'ar' ? 'تفاعلوا وردّوا' : 'Ont répondu',
                  count: stats.repliedProspects,
                  barColor: 'bg-[#7C3AED] dark:bg-[#A78BFA]',
                },
                {
                  label: lang === 'ar' ? 'انضموا وسجّلوا بالمنصة' : 'Inscrits',
                  count: stats.registeredProspects,
                  barColor: 'bg-[#0F7B0F] dark:bg-[#6CCB5F]',
                },
              ].map((step) => {
                const pct =
                  stats.totalProspects > 0
                    ? Math.round((step.count / stats.totalProspects) * 100)
                    : 0;
                return (
                  <div key={step.label} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-[#5C5C5C] dark:text-[#A3A3A3]">{step.label}</span>
                      <span className="font-mono-tabular font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {step.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                      <div className={`h-full rounded-full ${step.barColor}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              <span>
                {lang === 'ar' ? 'سجل نشاط واتساب والحملات المباشر' : 'Activité WhatsApp & Campagnes'}
              </span>
              <span className="font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3]">
                {baseShortUrl.replace(/^https?:\/\//, '')}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs pt-1">
              <div className="flex justify-between border-b border-[#E2E8F0] dark:border-white/[0.06] pb-1.5">
                <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'رسائل واردة (Webhook)' : 'Reçus Webhook'}
                </dt>
                <dd className="font-mono-tabular font-bold">{liveStatus?.inboxCount ?? 0}</dd>
              </div>
              <div className="flex justify-between border-b border-[#E2E8F0] dark:border-white/[0.06] pb-1.5">
                <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'مرسلة عبر Meta API' : 'Envoyés Meta API'}
                </dt>
                <dd className="font-mono-tabular font-bold">
                  {liveStatus?.aiMetrics?.waOutboundSent ?? 0}
                </dd>
              </div>
              <div className="flex justify-between border-b border-[#E2E8F0] dark:border-white/[0.06] pb-1.5">
                <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'رسائل يدوية اليوم' : 'Envois manuels jour'}
                </dt>
                <dd className="font-mono-tabular font-bold">
                  {outreachSnap.dailySendLog.count} / {outreachSnap.dailySendLog.limit}
                </dd>
              </div>
              <div className="flex justify-between border-b border-[#E2E8F0] dark:border-white/[0.06] pb-1.5">
                <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'حملات الإعلان النشطة' : 'Bannières actives'}
                </dt>
                <dd className="font-mono-tabular font-bold">
                  {adCampaigns.filter((c) => c.placement !== 'paused').length} / {adCampaigns.length}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'مجموعات تم النشر فيها' : 'Groupes FB publiés'}
                </dt>
                <dd className="font-mono-tabular font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
                  {stats.fbPosted + stats.fbEngaged}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'إلغاء اشتراك (STOP)' : 'Opt-outs (STOP)'}
                </dt>
                <dd className="font-mono-tabular font-bold">{liveStatus?.optOutCount ?? 0}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* SECTION 1.5: Owner AI Briefing (Telegram + Urgent ntfy) */}
      <section className="fluent-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0284C7] dark:text-[#4CC2FF]">
              <Send className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'مستشار المالك الذكي — تليغرام وتنبيهات ntfy العاجلة'
                  : 'Conseiller IA & Alertes Telegram + ntfy'}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar'
                ? 'تقارير الذكاء الاصطناعي والمشاكل والاقتراحات عبر تليغرام و ntfy'
                : 'Rapports IA, urgences et suggestions via Telegram et ntfy'}
            </h2>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'كل التنبيهات العاجلة وتقارير الذكاء الاصطناعي والتواصل معك كمُدير للمنصة محصورة الآن في تليغرام و ntfy فقط بدون إزعاج على واتساب.'
                : 'Toutes les alertes urgentes et rapports IA passent exclusivement par Telegram et ntfy.'}
            </p>
          </div>
        </div>

        {/* Active Owner Channels Summary */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] flex items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5 font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                <Bell className="w-3.5 h-3.5 text-[#D97706] dark:text-[#FBBF24] shrink-0" />
                <span>{lang === 'ar' ? 'قناة ntfy للحالات العاجلة' : 'Canal urgent ntfy'}</span>
              </div>
              <div className="font-mono-tabular text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3] truncate" dir="ltr">
                {activeNtfyTopic}
                {secondaryNtfyTopic && secondaryNtfyTopic !== activeNtfyTopic
                  ? ` + ${secondaryNtfyTopic}`
                  : ''}
              </div>
            </div>
            <a
              href={ntfySubscribe.webUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary !min-h-[30px] h-8 !px-2.5 text-[11px] shrink-0"
            >
              <ExternalLink className="w-3 h-3" />
              <span>{lang === 'ar' ? 'فتح للاشتراك' : 'Ouvrir'}</span>
            </a>
          </div>

          <div className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] flex items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5 font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                <Send className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#38BDF8] shrink-0" />
                <span>{lang === 'ar' ? 'حسابك على تليغرام' : 'Votre Telegram'}</span>
              </div>
              <div className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3] truncate" dir="ltr">
                {ownerTelegramHandle} ·{' '}
                {liveStatus?.telegramBotConfigured
                  ? lang === 'ar'
                    ? 'بوت الإرسال الآلي مفعل'
                    : 'Bot auto actif'
                  : lang === 'ar'
                    ? 'إرسال فوري بنقرة واحدة'
                    : 'Envoi 1-clic prêt'}
              </div>
            </div>
            <a
              href={getTelegramUrl(ownerTelegramHandle)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary !min-h-[30px] h-8 !px-2.5 text-[11px] shrink-0"
            >
              <ExternalLink className="w-3 h-3" />
              <span>{lang === 'ar' ? 'فتح تليغرام' : 'Telegram'}</span>
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={runningOwnerChannel !== null}
            onClick={() => void handleRunOwnerBriefing('preview')}
            className="btn-secondary h-10 px-3.5 text-xs whitespace-nowrap disabled:opacity-60"
          >
            {runningOwnerChannel === 'preview' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>
              {lang === 'ar' ? 'توليد التقرير والمشاكل والاقتراحات' : 'Générer le rapport IA'}
            </span>
          </button>

          <button
            type="button"
            disabled={runningOwnerChannel !== null}
            onClick={() => void handleRunOwnerBriefing('ntfy')}
            className="h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold bg-[#D97706] hover:bg-[#B45309] text-white transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {runningOwnerChannel === 'ntfy' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Bell className="w-3.5 h-3.5" />
            )}
            <span>
              {lang === 'ar' ? 'إرسال تنبيه عاجل إلى ntfy الآن' : 'Pousser alerte ntfy'}
            </span>
          </button>

          {liveStatus?.telegramBotConfigured && (
            <button
              type="button"
              disabled={runningOwnerChannel !== null}
              onClick={() => void handleRunOwnerBriefing('both')}
              className="h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0284C7] hover:bg-[#0369A1] text-white transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {runningOwnerChannel === 'both' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>
                {lang === 'ar' ? 'إرسال آلي إلى تليغرام + ntfy' : 'Envoyer Telegram + ntfy'}
              </span>
            </button>
          )}

          <a
            href={
              ownerTelegramUrl ||
              getTelegramUrl(ownerTelegramHandle, ownerReportText || undefined)
            }
            target="_blank"
            rel="noopener noreferrer"
            className="btn-crystal-active h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span>
              {lang === 'ar'
                ? `فتح وحفظ التقرير في تليغرام (${ownerTelegramHandle})`
                : `Ouvrir dans Telegram (${ownerTelegramHandle})`}
            </span>
          </a>
        </div>

        {ownerReportFeedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-semibold ${
              ownerReportFeedback.ok
                ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
                : 'border-[#B45309]/30 bg-[#B45309]/10 text-[#B45309] dark:text-[#FBBF24]'
            }`}
          >
            {ownerReportFeedback.text}
          </div>
        )}

        {ownerReportText && (
          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/80 dark:bg-[#1E1E1E] space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              <span className="font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {ownerReportSource === 'gemini'
                  ? lang === 'ar'
                    ? 'تقرير الذكاء الاصطناعي (Gemini)'
                    : 'Rapport IA (Gemini)'
                  : lang === 'ar'
                    ? 'التقرير المباشر'
                    : 'Rapport direct'}
                {ownerReportUrgent && (
                  <span className="ms-2 text-[#B45309] dark:text-[#FBBF24]">
                    {lang === 'ar' ? '· يحتوي حالات عاجلة' : '· Cas urgents détectés'}
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() => handleCopy('owner_report_copy', ownerReportText)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline cursor-pointer"
              >
                {copiedId === 'owner_report_copy' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === 'owner_report_copy' ? '✓' : lang === 'ar' ? 'نسخ' : 'Copier'}</span>
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm text-[#1B1B1B] dark:text-[#F5F5F5] leading-relaxed">
              {ownerReportText}
            </pre>
          </div>
        )}
      </section>

      {/* SECTION 2: Interactive Post Composer / AI Ad Workbench */}
      {composerText && (
        <section className="fluent-card rounded-2xl p-5 sm:p-6 space-y-3.5 border-[#0067C0]/35 dark:border-[#4CC2FF]/30">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF] flex items-center gap-1.5">
                <Bot className="w-4 h-4" />
                <span>
                  {lang === 'ar'
                    ? 'منشور جاهز للنشر في المجموعة'
                    : 'Publication prête pour le groupe'}
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5] mt-0.5">
                {composerTitle}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={shorteningComposer}
                onClick={() => void handleShortenComposerTrackedLink()}
                className="btn-secondary h-9 px-3 text-xs whitespace-nowrap"
              >
                {shorteningComposer ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Link2 className="w-3.5 h-3.5" />
                )}
                <span>{lang === 'ar' ? 'إدراج رابط متتبّع (is.gd)' : 'Lien tracké is.gd'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopy('composer_main', composerText)}
                className="btn-primary h-9 px-3.5 text-xs whitespace-nowrap"
              >
                {copiedId === 'composer_main' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>
                  {copiedId === 'composer_main'
                    ? lang === 'ar'
                      ? 'تم النسخ!'
                      : 'Copié !'
                    : lang === 'ar'
                      ? 'نسخ المنشور'
                      : 'Copier le texte'}
                </span>
              </button>
              <a
                href={composerFbUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#1877F2] hover:bg-[#166FE5] text-white transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'فتح على فيسبوك' : 'Ouvrir Facebook'}</span>
              </a>
            </div>
          </div>

          <textarea
            rows={5}
            value={composerText}
            onChange={(e) => setComposerText(e.target.value)}
            className="w-full p-3 text-xs sm:text-sm rounded-xl border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E] text-[#1B1B1B] dark:text-[#F5F5F5] leading-relaxed"
          />
        </section>
      )}

      {/* SECTION 3: Curated Tunisian Facebook Groups Discovery Map */}
      <section className="fluent-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-4">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
              <Users className="w-5 h-5 text-[#1877F2]" />
              <span>
                {lang === 'ar'
                  ? 'خريطة مجموعات فيسبوك التونسية ذات الصلة بالمنصة (16 فئة مستهدفة)'
                  : 'Annuaire des groupes Facebook ciblés en Tunisie (16 niches)'}
              </span>
            </h2>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'افتح أي مسار مباشرة على فيسبوك للوصول إلى مجموعات المشترين والتجار والميكانيكيين، أو اطلب من الذكاء الاصطناعي صياغة منشور مخصص لها.'
                : 'Ouvrez chaque recherche directement sur Facebook pour atteindre vendeurs, garages et acheteurs, avec rédaction IA en 1 clic.'}
            </p>
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="w-4 h-4 text-[#71717A] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={curatedSearch}
              onChange={(e) => setCuratedSearch(e.target.value)}
              placeholder={lang === 'ar' ? 'ابحث عن ولاية أو ماركة...' : 'Chercher région ou marque...'}
              className="w-full h-9 ps-9 pe-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424]"
            />
          </div>
        </div>

        {/* Niche Segmented Filter */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] w-fit max-w-full">
          {(
            [
              { id: 'all', ar: 'الكل (16)', fr: 'Tous (16)' },
              { id: 'ferraille', ar: 'فيراي وقطع غيار', fr: 'Ferraille & Pièces' },
              { id: 'mechanics', ar: 'ميكانيك وديانوستيك', fr: 'Mécanique & Diag' },
              { id: 'brands', ar: 'نوادي الماركات', fr: 'Clubs Marques' },
              { id: 'markets', ar: 'أسواق الولايات', fr: 'Souks Régions' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setNicheFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                nicheFilter === tab.id
                  ? 'bg-white dark:bg-[#333333] text-[#1B1B1B] dark:text-white shadow-xs'
                  : 'text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#1B1B1B] dark:hover:text-white'
              }`}
            >
              {lang === 'ar' ? tab.ar : tab.fr}
            </button>
          ))}
        </div>

        {/* Grid of Curated Targets */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredCuratedTargets.map((item) => {
            const fbSearchUrl = `https://www.facebook.com/search/groups/?q=${encodeURIComponent(item.searchQuery)}`;
            const goalLabel =
              lang === 'ar'
                ? item.pitchGoal === 'merchants'
                  ? 'استهداف: تجار الفيراي والقطع'
                  : item.pitchGoal === 'mechanics'
                    ? 'استهداف: ورشات الميكانيك'
                    : item.pitchGoal === 'buyers'
                      ? 'استهداف: أصحاب السيارات'
                      : 'استهداف: تجار ومشترين'
                : item.pitchGoal === 'merchants'
                  ? 'Cible : Vendeurs'
                  : item.pitchGoal === 'mechanics'
                    ? 'Cible : Garages'
                    : item.pitchGoal === 'buyers'
                      ? 'Cible : Acheteurs'
                      : 'Cible : Mixte';

            return (
              <div
                key={item.id}
                className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/75 dark:bg-white/[0.02] flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[#5C5C5C] dark:text-[#A3A3A3] flex flex-wrap items-center gap-1.5">
                    <span>{lang === 'ar' ? item.regionLabelAr : item.regionLabelFr}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#0067C0] dark:text-[#4CC2FF] font-semibold">
                      {goalLabel}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {lang === 'ar' ? item.titleAr : item.titleFr}
                  </h3>
                  <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                    {lang === 'ar' ? item.audienceTargetAr : item.audienceTargetFr}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.06]">
                  <a
                    href={fbSearchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#1877F2] hover:bg-[#166FE5] text-white transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'بحث على فيسبوك' : 'Chercher sur FB'}</span>
                  </a>

                  <button
                    type="button"
                    disabled={aiGeneratingId === item.id}
                    onClick={() =>
                      void handleGenerateAiPost({
                        id: item.id,
                        title: lang === 'ar' ? item.titleAr : item.titleFr,
                        region: lang === 'ar' ? item.regionLabelAr : item.regionLabelFr,
                        audience: lang === 'ar' ? item.audienceTargetAr : item.audienceTargetFr,
                        pitchGoal: item.pitchGoal,
                        fbUrl: fbSearchUrl,
                        utmSource: item.utmSource,
                      })
                    }
                    className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold border border-[#0067C0]/35 text-[#0067C0] dark:border-[#4CC2FF]/35 dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {aiGeneratingId === item.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{lang === 'ar' ? 'منشور بالذكاء الاصطناعي' : 'Post IA'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleOpenTemplateInComposer({
                        title: lang === 'ar' ? item.titleAr : item.titleFr,
                        region: lang === 'ar' ? item.regionLabelAr : item.regionLabelFr,
                        pitchGoal: item.pitchGoal,
                        fbUrl: fbSearchUrl,
                        utmSource: item.utmSource,
                      })
                    }
                    className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg text-xs font-medium border border-[#E2E8F0] dark:border-white/[0.12] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] whitespace-nowrap cursor-pointer"
                  >
                    {copiedId === `composer_quick_${item.utmSource}` ? (
                      <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{lang === 'ar' ? 'نسخ قالب' : 'Copier'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePreFillFromCurated(item)}
                    className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg text-xs font-medium text-[#0F7B0F] dark:text-[#6CCB5F] hover:bg-[#0F7B0F]/10 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'حفظ رابط مجموعة' : 'Enregistrer'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 4: Saved Facebook Groups Library (Persisted in Firestore) */}
      <section className="fluent-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-4">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar'
                ? `مكتبتك الخاصة لمجموعات فيسبوك (${savedGroups.length})`
                : `Vos groupes Facebook enregistrés (${savedGroups.length})`}
            </h2>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'أضف الروابط المباشرة للمجموعات التي تنضم إليها لتتابع النشر فيها وتتجنب التكرار وتقيس التفاعل.'
                : 'Enregistrez les liens exacts des groupes rejoints pour suivre vos publications et résultats.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingCloud}
              onClick={() => void handleSyncCloud()}
              className="btn-secondary h-9 px-3 text-xs whitespace-nowrap"
            >
              {syncingCloud ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CloudUpload className="w-3.5 h-3.5" />
              )}
              <span>
                {isFirebaseAdmin
                  ? lang === 'ar'
                    ? 'مزامنة Firestore'
                    : 'Sync Cloud'
                  : lang === 'ar'
                    ? 'ربط Google للحفظ السحابي'
                    : 'Connecter Cloud'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="btn-primary h-9 px-3.5 text-xs whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'إضافة مجموعة فيسبوك' : 'Ajouter un groupe FB'}</span>
            </button>
          </div>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddGroupSubmit}
            className="p-4 rounded-xl border border-[#0067C0]/30 bg-[#0067C0]/[0.03] dark:bg-[#4CC2FF]/[0.04] space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم المجموعة على فيسبوك *' : 'Nom du groupe FB *'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="url"
                dir="ltr"
                required
                value={groupUrl}
                onChange={(e) => setGroupUrl(e.target.value)}
                placeholder="https://www.facebook.com/groups/..."
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="text"
                value={groupGov}
                onChange={(e) => setGroupGov(e.target.value)}
                placeholder={lang === 'ar' ? 'الولاية / النطاق (تونس، صفاقس...)' : 'Région / Gouvernorat'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="text"
                value={groupNicheDesc}
                onChange={(e) => setGroupNicheDesc(e.target.value)}
                placeholder={lang === 'ar' ? 'الجمهور (فيراي / ميكانيك / Peugeot...)' : 'Audience / Marques'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
              <input
                type="text"
                value={groupNotes}
                onChange={(e) => setGroupNotes(e.target.value)}
                placeholder={lang === 'ar' ? 'ملاحظات (مثلاً: 45 ألف عضو · يقبل النشر اليومي)' : 'Notes (ex: 45k membres...)'}
                className="flex-1 h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button type="submit" className="btn-primary h-9 px-4 text-xs">
                  {lang === 'ar' ? 'حفظ المجموعة' : 'Enregistrer'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="btn-secondary h-9 px-3 text-xs"
                >
                  {lang === 'ar' ? 'إلغاء' : 'Annuler'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Filters for saved groups */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-black/[0.04] dark:bg-white/[0.05]">
            {(
              [
                { id: 'all', ar: 'الكل', fr: 'Tous' },
                { id: 'new', ar: 'جديدة', fr: 'Nouveaux' },
                { id: 'invited', ar: 'تم النشر', fr: 'Publiés' },
                { id: 'replied', ar: 'تفاعل', fr: 'Engagés' },
                { id: 'registered', ar: 'شريكة', fr: 'Partenaires' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSavedStatusFilter(s.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                  savedStatusFilter === s.id
                    ? 'bg-white dark:bg-[#333333] text-[#1B1B1B] dark:text-white shadow-xs font-semibold'
                    : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
                }`}
              >
                {lang === 'ar' ? s.ar : s.fr}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-[#71717A] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={savedSearch}
              onChange={(e) => setSavedSearch(e.target.value)}
              placeholder={lang === 'ar' ? 'بحث في مجموعاتك...' : 'Filtrer vos groupes...'}
              className="w-full h-8 ps-8 pe-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424]"
            />
          </div>
        </div>

        {/* Saved Groups List */}
        {filteredSavedGroups.length === 0 ? (
          <div className="py-8 px-4 text-center rounded-xl border border-dashed border-[#CBD5E1] dark:border-white/[0.15] space-y-2.5">
            <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'لم تحفظ روابط مجموعات فيسبوك بعد. ابحث من الخريطة بالأعلى واضغط «حفظ رابط مجموعة» أو أضف مجموعة مباشرة.'
                : 'Aucun groupe Facebook enregistré pour le moment.'}
            </p>
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="btn-primary h-9 px-4 text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'أضف أول مجموعة الآن' : 'Ajouter un premier groupe'}</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-white/[0.08] border border-[#E2E8F0] dark:border-white/[0.08] rounded-xl overflow-hidden">
            {filteredSavedGroups.map((group) => {
              const safeUrl = isSafeHttpsUrl(group.phone);
              return (
                <div
                  key={group.id}
                  className="p-4 bg-white/60 dark:bg-white/[0.02] flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                      <span className="font-bold text-sm text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {group.name}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{group.governorate}</span>
                      {group.specialtyBrands && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-xs">{group.specialtyBrands}</span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                      {safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          dir="ltr"
                          className="inline-flex items-center gap-1 text-[#1877F2] hover:underline truncate max-w-xs"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{safeUrl}</span>
                        </a>
                      ) : (
                        <span>{group.phone}</span>
                      )}
                      {group.lastContactedAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            {lang === 'ar' ? 'آخر نشر:' : 'Dernier post :'}{' '}
                            {group.lastContactedAt.slice(0, 10)}
                          </span>
                        </>
                      )}
                    </div>

                    {group.notes && (
                      <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">{group.notes}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={aiGeneratingId === group.id}
                      onClick={() =>
                        void handleGenerateAiPost({
                          id: group.id,
                          title: group.name,
                          region: group.governorate,
                          audience: group.specialtyBrands || group.shopName,
                          pitchGoal: 'mixed',
                          fbUrl: safeUrl || 'https://www.facebook.com/',
                          utmSource: `fb_${group.id.slice(0, 12)}`,
                        })
                      }
                      className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg text-xs font-semibold border border-[#0067C0]/35 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 cursor-pointer whitespace-nowrap"
                    >
                      {aiGeneratingId === group.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{lang === 'ar' ? 'توليد منشور AI' : 'Post IA'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        handleOpenTemplateInComposer({
                          title: group.name,
                          region: group.governorate,
                          pitchGoal: 'mixed',
                          fbUrl: safeUrl || 'https://www.facebook.com/',
                          utmSource: `fb_${group.id.slice(0, 12)}`,
                        });
                        updateProspectStatus(group.id, 'invited');
                      }}
                      className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white cursor-pointer whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'نسخ + تسجيل نشر' : 'Copier & marquer'}</span>
                    </button>

                    <select
                      value={group.status}
                      onChange={(e) => {
                        const next = e.target.value as ProspectStatus;
                        updateProspectStatus(group.id, next);
                        if (next === 'replied') {
                          updateProspectNotes(
                            group.id,
                            group.notes ||
                              (lang === 'ar' ? 'جلب تفاعلاً / حرفاء للمنصة' : 'A généré des leads')
                          );
                        }
                      }}
                      aria-label={lang === 'ar' ? 'حالة المجموعة' : 'Statut du groupe'}
                      className="h-8 px-2 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424]"
                    >
                      {(['new', 'invited', 'replied', 'registered', 'ignored'] as ProspectStatus[]).map(
                        (st) => (
                          <option key={st} value={st}>
                            {groupStatusLabel(st)}
                          </option>
                        )
                      )}
                    </select>

                    <button
                      type="button"
                      onClick={() => deleteProspect(group.id)}
                      title={lang === 'ar' ? 'حذف المجموعة' : 'Supprimer'}
                      aria-label={lang === 'ar' ? 'حذف المجموعة' : 'Supprimer'}
                      className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171] hover:bg-[#DC2626]/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
