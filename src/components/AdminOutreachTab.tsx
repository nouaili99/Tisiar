import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Loader2,
  MessageCircle,
  MessageSquareText,
  Mic,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Share2,
  ShieldBan,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Volume2,
  Webhook,
  X,
} from 'lucide-react';
import { OUTREACH_AI_SYSTEM_PROMPT } from '../config/appConfig';
import { getTelegramUrl, getWhatsAppUrl, useAppSettings } from '../context/SettingsContext';
import { CAR_BRANDS, TUNISIA_GOVERNORATES, getGovernorateLabel } from '../data/tunisiaCatalog';
import { CreateMerchantInput } from '../services/marketplaceRepository';
import {
  DEFAULT_CATEGORY_TEMPLATES,
  DEFAULT_FAQ_RULES,
  DEFAULT_INVITE_TEMPLATE,
  OutreachFaqRule,
  OutreachSnapshot,
  ProspectCategory,
  ProspectRecord,
  ProspectStatus,
  VERIFIED_CHANNEL_OPTIONS,
  VerifiedContactChannel,
  addDaysDateStr,
  addProspect,
  askOutreachAiAssistant,
  assessProspectContactChannel,
  buildProspectWhatsAppUrl,
  buildProspectsCsv,
  buildTrackedCampaignUrl,
  bulkImportProspects,
  deleteProspect,
  getCategoryTemplateVariant,
  getOutreachSnapshot,
  getTodayDateStr,
  getWhatsAppApiStatus,
  incrementDailySendCount,
  loadProspectsFromFirestore,
  pushAllProspectsToFirestore,
  renderInviteTemplate,
  sendOutreachBatch,
  subscribeOutreach,
  syncPlatformAudienceToProspects,
  updateDailySendLimit,
  updateOutreachConfig,
  updateProspectCategory,
  updateProspectFollowUp,
  updateProspectNotes,
  updateProspectSource,
  updateProspectStatus,
  updateProspectVerifiedChannel,
} from '../services/outreachService';
import {
  ShortLinkCache,
  ensurePlatformShortUrl,
  getCachedShortUrl,
  getPlatformShortUrl,
  getShortLinksSnapshot,
  shortenPromoUrl,
  subscribeShortLinks,
} from '../services/shortLinkService';
import {
  CreateMechanicInput,
  Language,
  MechanicWorkshop,
  Merchant,
  PartRequest,
} from '../types/marketplace';
import { QrInviteCardModal } from './QrInviteCardModal';

interface AdminOutreachTabProps {
  lang: Language;
  merchants?: Merchant[];
  mechanics?: MechanicWorkshop[];
  requests?: PartRequest[];
  isFirebaseAdmin?: boolean;
  adminToken?: string | null;
  onConnectGoogleAdmin?: () => void;
  onCreateMerchant?: (input: CreateMerchantInput) => void;
  onCreateMechanic?: (input: CreateMechanicInput) => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: 'gemini' | 'faq_local';
}

const STATUS_OPTIONS: ProspectStatus[] = [
  'new',
  'invited',
  'replied',
  'registered',
  'ignored',
  'do_not_contact',
];
const CATEGORY_OPTIONS: ProspectCategory[] = [
  'ferraille',
  'dealer',
  'mechanic',
  'buyer',
  'facebook_group',
];

const normalizeSmsPhone = (raw: string): string => {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00216') && digits.length === 13) return digits.slice(5);
  if (digits.startsWith('216') && digits.length === 11) return digits.slice(3);
  if (digits.length === 8) return digits;
  if (digits.startsWith('00')) return `+${digits.slice(2)}`;
  return `+${digits}`;
};

const stripSmsProtocol = (url: string): string =>
  url.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');

const isTunisianLandline = (phone: string): boolean => {
  const digits = phone.replace(/\D/g, '');
  const local =
    digits.startsWith('00216') && digits.length === 13
      ? digits.slice(5)
      : digits.startsWith('216') && digits.length === 11
        ? digits.slice(3)
        : digits;
  return local.length === 8 && local.startsWith('7');
};

const isIosDevice = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
};

const buildSmsHref = (target: string, body?: string): string => {
  if (!target) return '#';
  if (!body) return `sms:${target}`;
  const sep = isIosDevice() ? '&' : '?';
  return `sms:${target}${sep}body=${encodeURIComponent(body)}`;
};

const countSmsSegments = (text: string): { chars: number; parts: number; isUnicode: boolean } => {
  const chars = text.length;
  const isUnicode = /[^\x00-\x7F]/.test(text);
  if (chars === 0) return { chars: 0, parts: 0, isUnicode };
  if (isUnicode) {
    return { chars, parts: chars <= 70 ? 1 : Math.ceil(chars / 67), isUnicode };
  }
  return { chars, parts: chars <= 160 ? 1 : Math.ceil(chars / 153), isUnicode };
};

const copyTextSafe = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback for iframes / restricted mobile webviews
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
};

type TtsVoiceOption = 'Charon' | 'Kore' | 'Puck' | 'Zephyr' | 'Fenrir';

const TTS_VOICE_OPTIONS: Array<{ id: TtsVoiceOption; ar: string; fr: string }> = [
  { id: 'Charon', ar: 'Charon (رجالي واثق)', fr: 'Charon (voix posée)' },
  { id: 'Puck', ar: 'Puck (شبابي نشيط)', fr: 'Puck (dynamique)' },
  { id: 'Kore', ar: 'Kore (نسائي ودود)', fr: 'Kore (chaleureuse)' },
  { id: 'Zephyr', ar: 'Zephyr (هادئ)', fr: 'Zephyr (calme)' },
  { id: 'Fenrir', ar: 'Fenrir (عميق)', fr: 'Fenrir (grave)' },
];

const buildOutreachVoiceScript = (
  category: ProspectCategory,
  name: string,
  shopName: string,
  governorate: string,
  scriptLang: 'ar' | 'fr'
): string => {
  const rawFirst = name.trim().split(/\s+/)[0] || '';
  const shop = shopName.trim();
  const gov = governorate.trim();
  const first = rawFirst && !/^[+\d()-]+$/.test(rawFirst) ? rawFirst : '';
  if (scriptLang === 'fr') {
    const greet = first ? `Bonjour ${first}` : shop ? `Bonjour ${shop}` : 'Bonjour';
    switch (category) {
      case 'ferraille':
        return `${greet}, je vous appelle pour Texiar, la plateforme tunisienne des pièces auto. Vos clients envoient photo ou numéro de châssis${gov ? ` à ${gov}` : ''}, et vous recevez des demandes directes. Inscription gratuite pendant 2 mois pour ${shop || 'votre parc'}. Je vous envoie le lien sur WhatsApp ?`;
      case 'dealer':
        return `${greet}, c'est Texiar pour les vendeurs de pièces neuves en Tunisie. Recevez chaque jour des demandes qualifiées par marque et châssis, sans intermédiaire. Offre de lancement gratuite pendant 2 mois. Je vous envoie le lien d'inscription par message ?`;
      case 'mechanic':
        return `${greet}, sur Texiar les conducteurs diagnostiquent leur panne par photo ou vocal et vous trouvent facilement${gov ? ` à ${gov}` : ''}. L'inscription de votre atelier est gratuite pendant 2 mois. Je vous partage le lien sur WhatsApp ?`;
      case 'buyer':
        return `${greet}, si vous cherchez une pièce auto en Tunisie, envoyez juste une photo ou la panne sur Texiar et comparez les offres de vendeurs vérifiés. C'est 100 % gratuit pour les clients. Je vous envoie le lien ?`;
      case 'facebook_group':
        return `${greet}, nous lançons Texiar en Tunisie pour relier propriétaires de voitures, mécaniciens et vendeurs de pièces avec diagnostic IA gratuit. Puis-je partager le lien dans votre communauté ?`;
    }
  }
  const greet = first ? `عسلامة خويا ${first}` : shop ? `عسلامة ${shop}` : 'عسلامة';
  switch (category) {
    case 'ferraille':
      return `${greet}، نكلمك على منصة تاكسيار لقطع الغيار في تونس. الحرفاء يبعثولك تصويرة القطعة ولا رقم الشاسي${gov ? ` في ${gov}` : ''} وتوصلك الطلبات ديريكت لتاليفونك. التسجيل مجاني شهرين${shop ? ` لمحل ${shop}` : ''}. نبعثلك الرابط على الواتساب تشوفو؟`;
    case 'dealer':
      return `${greet}، عندك منصة تاكسيار توصللك طلبات حقيقية متاع قطع غيار جديدة مصفّاة حسب الماركة والموديل في كامل تونس، بلا وسطاء. العرض مجاني شهرين في فترة الإطلاق. نبعثلك الرابط في ميساج؟`;
    case 'mechanic':
      return `${greet}، على منصة تاكسيار الحرفاء يشخصوا عطب الكرهبة بتصويرة ولا فوكال ويلقاو ورشتك${gov ? ` في ${gov}` : ''} بسهولة، وتنجم تزيد زباينك. التسجيل مجاني شهرين. نبعثلك الرابط على الواتساب؟`;
    case 'buyer':
      return `${greet}، كان تحب قطعة غيار لكرهبتك بلا تعب، ابعث تصويرة ولا وصف العطب على تاكسيار وتوصلك عروض من تجار موثقين في تونس. الاستعمال مجاني 100% للحرفاء. نبعثلك الرابط؟`;
    case 'facebook_group':
      return `${greet}، عملنا منصة تاكسيار في تونس تعطي تشخيص ذكي لأعطاب الكراهب وتربط الناس بتجار القطع والميكانيكيين. يعجبك نشاركو الرابط مع أعضاء الجروب؟`;
  }
};

const base64ToBlob = (base64: string, mimeType: string): Blob => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/wav' });
};

const normalizePhone8 = (raw: string): string => {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length < 8) return '';
  return digits.slice(-8);
};

const resolveGovernorateId = (raw: string): string => {
  const q = (raw || '').trim().toLowerCase();
  if (!q) return 'tunis';
  const match = TUNISIA_GOVERNORATES.find(
    (g) =>
      g.id === q ||
      g.ar.toLowerCase() === q ||
      g.fr.toLowerCase() === q ||
      q.includes(g.ar.toLowerCase()) ||
      q.includes(g.fr.toLowerCase())
  );
  return match?.id || 'tunis';
};

const resolveSpecialtyBrandIds = (raw: string): string[] => {
  const q = (raw || '').trim().toLowerCase();
  if (!q) return [];
  return CAR_BRANDS.filter(
    (b) =>
      q.includes(b.id.toLowerCase()) ||
      q.includes(b.name.toLowerCase()) ||
      q.includes(b.arName.toLowerCase())
  ).map((b) => b.id);
};

export const AdminOutreachTab: React.FC<AdminOutreachTabProps> = ({
  lang,
  merchants = [],
  mechanics = [],
  requests = [],
  isFirebaseAdmin = false,
  adminToken = null,
  onConnectGoogleAdmin,
  onCreateMerchant,
  onCreateMechanic,
}) => {
  const { settings: liveSettings } = useAppSettings();
  const [snap, setSnap] = useState<OutreachSnapshot>(() => getOutreachSnapshot());
  useEffect(() => subscribeOutreach(setSnap), []);

  // Cloud Firestore CRM sync
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [syncingTgLeads, setSyncingTgLeads] = useState(false);
  const loadedCloudOnceRef = useRef(false);

  useEffect(() => {
    if (isFirebaseAdmin && !loadedCloudOnceRef.current) {
      loadedCloudOnceRef.current = true;
      void loadProspectsFromFirestore();
    }
  }, [isFirebaseAdmin]);

  // Filters & Quick Add
  const [statusFilter, setStatusFilter] = useState<'all' | 'due_today' | ProspectStatus>('all');
  useEffect(() => {
    const onFocusNew = () => setStatusFilter('new');
    window.addEventListener('texiar:focus-outreach-new', onFocusNew);
    return () => window.removeEventListener('texiar:focus-outreach-new', onFocusNew);
  }, []);
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProspectCategory>('all');
  const [govFilter, setGovFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newShop, setNewShop] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newGov, setNewGov] = useState(TUNISIA_GOVERNORATES[0]?.ar ?? 'تونس');
  const [newSpecialty, setNewSpecialty] = useState('');
  const [newCategory, setNewCategory] = useState<ProspectCategory>('ferraille');
  const [newSource, setNewSource] = useState('');
  const [newFollowUp, setNewFollowUp] = useState('');
  const [importCategory, setImportCategory] = useState<ProspectCategory>('ferraille');
  const [importSource, setImportSource] = useState('');
  const [crmNotice, setCrmNotice] = useState<{ ok?: boolean; text: string } | null>(null);
  const [copiedRowId, setCopiedRowId] = useState<string | null>(null);
  const [smsModal, setSmsModal] = useState<{
    prospectId: string;
    prospectStatus: ProspectStatus;
    name: string;
    phone: string;
    body: string;
    copiedField: 'none' | 'body' | 'phone' | 'both';
    inIframe: boolean;
  } | null>(null);
  const [voiceModal, setVoiceModal] = useState<{
    prospectId: string;
    prospectStatus: ProspectStatus;
    category: ProspectCategory;
    name: string;
    shopName: string;
    governorate: string;
    phone: string;
    scriptLang: 'ar' | 'fr';
    voice: TtsVoiceOption;
    script: string;
    generating: boolean;
    error: string | null;
    audioUrl: string | null;
    audioBlob: Blob | null;
    mimeType: string;
    copiedScript: boolean;
  } | null>(null);
  const voiceAudioUrlRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = voiceAudioUrlRef.current;
    const next = voiceModal?.audioUrl ?? null;
    if (prev && prev !== next) {
      URL.revokeObjectURL(prev);
    }
    voiceAudioUrlRef.current = next;
  }, [voiceModal?.audioUrl]);
  useEffect(() => {
    return () => {
      if (voiceAudioUrlRef.current) {
        URL.revokeObjectURL(voiceAudioUrlRef.current);
      }
    };
  }, []);
  useEffect(() => {
    const openVoiceForId = (prospectId: string) => {
      const target = getOutreachSnapshot().prospects.find((item) => item.id === prospectId);
      if (!target) return;
      const digits = target.phone.replace(/\D/g, '');
      const cleanPhone =
        digits.length === 8
          ? `216${digits}`
          : digits.startsWith('00')
            ? digits.slice(2)
            : digits;
      const pCat: ProspectCategory = target.category || 'ferraille';
      const initLang: 'ar' | 'fr' = lang === 'fr' ? 'fr' : 'ar';
      const phoneDisplay = cleanPhone ? `+${cleanPhone}` : target.phone;
      setVoiceModal({
        prospectId: target.id,
        prospectStatus: target.status,
        category: pCat,
        name: target.name || target.shopName || phoneDisplay,
        shopName: target.shopName || '',
        governorate: target.governorate || '',
        phone: phoneDisplay,
        scriptLang: initLang,
        voice: initLang === 'fr' ? 'Kore' : 'Charon',
        script: buildOutreachVoiceScript(
          pCat,
          target.name || '',
          target.shopName || '',
          target.governorate || '',
          initLang
        ),
        generating: false,
        error: null,
        audioUrl: null,
        audioBlob: null,
        mimeType: 'audio/wav',
        copiedScript: false,
      });
    };
    const pendingId = (() => {
      try {
        const id = window.sessionStorage.getItem('texiar_pending_voice_id');
        if (id) window.sessionStorage.removeItem('texiar_pending_voice_id');
        return id;
      } catch {
        return null;
      }
    })();
    if (pendingId) {
      openVoiceForId(pendingId);
    }
    const onOpenVoice = (evt: Event) => {
      const detail = (evt as CustomEvent<{ prospectId?: string }>).detail;
      if (detail?.prospectId) openVoiceForId(detail.prospectId);
    };
    window.addEventListener('texiar:open-outreach-voice', onOpenVoice);
    return () => window.removeEventListener('texiar:open-outreach-voice', onOpenVoice);
  }, [lang]);
  const [notesDrafts, setNotesDrafts] = useState<Record<string, string>>({});
  const [sourceDrafts, setSourceDrafts] = useState<Record<string, string>>({});

  // Anti-ban message rotation seed
  const [rotationSeed, setRotationSeed] = useState(0);

  // Campaign UTM Link generator
  const [utmSourceInput, setUtmSourceInput] = useState('fb_group_tunis');
  const [utmCampaignInput, setUtmCampaignInput] = useState('free_launch_60d');
  const [copiedUtm, setCopiedUtm] = useState(false);
  const [shortLinksCache, setShortLinksCache] = useState<ShortLinkCache>(() =>
    getShortLinksSnapshot()
  );
  const [shorteningUtm, setShorteningUtm] = useState(false);
  const [shorteningTemplates, setShorteningTemplates] = useState(false);
  useEffect(() => subscribeShortLinks(setShortLinksCache), []);

  // Bulk CSV Import
  const [showImport, setShowImport] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [importNotice, setImportNotice] = useState<string | null>(null);

  // Category Templates Editor
  const [activeTemplateCategory, setActiveTemplateCategory] =
    useState<ProspectCategory>('ferraille');
  const [activeVariantIdx, setActiveVariantIdx] = useState(0);
  const [categoryTemplatesDraft, setCategoryTemplatesDraft] = useState<
    Record<ProspectCategory, string[]>
  >(snap.categoryTemplates);
  useEffect(() => {
    setCategoryTemplatesDraft(snap.categoryTemplates);
  }, [snap.categoryTemplates]);

  // Batch Auto-Invite state
  const [templateDraft, setTemplateDraft] = useState(snap.inviteTemplate);
  const [webhookDraft, setWebhookDraft] = useState(
    liveSettings.outreach_webhook_url || snap.webhookUrl
  );
  useEffect(() => {
    if (liveSettings.outreach_webhook_url) {
      setWebhookDraft(liveSettings.outreach_webhook_url);
    }
  }, [liveSettings.outreach_webhook_url]);
  const [sendingBatch, setSendingBatch] = useState(false);
  const [batchNotice, setBatchNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [waApiConfigured, setWaApiConfigured] = useState(false);
  const [useWaTemplate, setUseWaTemplate] = useState(false);
  const [waTemplateName, setWaTemplateName] = useState('');
  const [waTemplateLang, setWaTemplateLang] = useState<'ar' | 'fr'>('ar');

  useEffect(() => {
    void getWhatsAppApiStatus().then((status) => {
      setWaApiConfigured(status.configured);
      if (status.templateName) {
        setWaTemplateName(status.templateName);
        setUseWaTemplate(true);
      }
      if (status.templateLang === 'fr' || status.templateLang === 'ar') {
        setWaTemplateLang(status.templateLang);
      }
    });
  }, []);

  // AI FAQ Assistant state
  const [systemPromptDraft, setSystemPromptDraft] = useState(snap.systemPrompt);
  const [faqRulesDraft, setFaqRulesDraft] = useState<OutreachFaqRule[]>(snap.faqRules);
  const [showFaqEditor, setShowFaqEditor] = useState(false);
  const [showAiTester, setShowAiTester] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    void ensurePlatformShortUrl();
  }, []);

  // Test Chat Box
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => {
    const shortUrl = getPlatformShortUrl(liveSettings.custom_promo_url);
    return [
      {
        id: 'welcome',
        role: 'assistant',
        text:
          lang === 'ar'
            ? liveSettings.free_launch_mode !== false
              ? `عسلامة! أنا المساعد الذكي الرسمي لمنصة Texiar. جرّب تسألني أي سؤال يطرحه تاجر أو ميكانيكي (المنصة مجانية 100% خلال فترة الإطلاق).\n🔗 ${shortUrl}`
              : `عسلامة! أنا المساعد الذكي الرسمي لمنصة Texiar. جرّب تسألني أي سؤال يطرحه تاجر فيراي أو قطع غيار.\n🔗 ${shortUrl}`
            : liveSettings.free_launch_mode !== false
              ? `Bienvenue ! Je suis l'assistant IA officiel de Texiar. La plateforme est 100% gratuite pendant la phase de lancement.\n🔗 ${shortUrl}`
              : `Bienvenue ! Je suis l'assistant IA officiel de Texiar. Testez une question de marchand.\n🔗 ${shortUrl}`,
        source: 'faq_local',
      },
    ];
  });
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, chatLoading]);

  const todayStr = getTodayDateStr();

  const statusLabel = (s: ProspectStatus): string => {
    if (lang === 'ar') {
      switch (s) {
        case 'new':
          return 'جديد';
        case 'invited':
          return 'تمت دعوته';
        case 'replied':
          return 'ردّ علينا';
        case 'registered':
          return 'مسجّل بالمنصة';
        case 'ignored':
          return 'مؤجل / تجاهل';
        case 'do_not_contact':
          return 'لا يريد مراسلة';
      }
    }
    switch (s) {
      case 'new':
        return 'Nouveau';
      case 'invited':
        return 'Invité';
      case 'replied':
        return 'A répondu';
      case 'registered':
        return 'Inscrit';
      case 'ignored':
        return 'Ignoré';
      case 'do_not_contact':
        return 'Ne pas contacter';
    }
  };

  const statusColorClass = (s: ProspectStatus): string => {
    switch (s) {
      case 'new':
        return 'border-[#0284C7]/30 bg-[#0284C7]/10 text-[#0369A1] dark:text-[#7DD3FC]';
      case 'invited':
        return 'border-[#B45309]/30 bg-[#B45309]/10 text-[#92400E] dark:text-[#FBBF24]';
      case 'replied':
        return 'border-[#7C3AED]/30 bg-[#7C3AED]/10 text-[#6D28D9] dark:text-[#C4B5FD]';
      case 'registered':
        return 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]';
      case 'do_not_contact':
        return 'border-[#DC2626]/40 bg-[#DC2626]/10 text-[#B91C1C] dark:text-[#FCA5A5]';
      case 'ignored':
        return 'border-[#94A3B8]/35 bg-black/[0.04] dark:bg-white/[0.06] text-[#64748B] dark:text-[#94A3B8]';
    }
  };

  const isDueFollowUp = (p: { nextFollowUpDate?: string; status: ProspectStatus }) => {
    if (!p.nextFollowUpDate) return false;
    if (p.status === 'registered' || p.status === 'do_not_contact' || p.status === 'ignored') {
      return false;
    }
    return p.nextFollowUpDate <= todayStr;
  };

  const counts = useMemo(() => {
    const map = {
      total: snap.prospects.length,
      new: 0,
      invited: 0,
      replied: 0,
      registered: 0,
      ignored: 0,
      do_not_contact: 0,
      dueToday: 0,
    };
    snap.prospects.forEach((p) => {
      map[p.status] += 1;
      if (isDueFollowUp(p)) map.dueToday += 1;
    });
    return map;
  }, [snap.prospects, todayStr]);

  const uniqueSources = useMemo(() => {
    const stats = new Map<string, { source: string; total: number; engaged: number }>();
    for (const p of snap.prospects) {
      const s = p.source?.trim();
      if (!s) continue;
      const cur = stats.get(s) ?? { source: s, total: 0, engaged: 0 };
      cur.total += 1;
      if (p.status === 'replied' || p.status === 'registered') cur.engaged += 1;
      stats.set(s, cur);
    }
    return Array.from(stats.values()).sort((a, b) => b.engaged - a.engaged || b.total - a.total);
  }, [snap.prospects]);

  const categoryLabel = (c: ProspectCategory): string => {
    if (lang === 'ar') {
      switch (c) {
        case 'ferraille':
          return 'تاجر فيراي';
        case 'dealer':
          return 'قطع جديدة';
        case 'mechanic':
          return 'ورشة ميكانيك';
        case 'buyer':
          return 'مشتري';
        case 'facebook_group':
          return 'مجموعة / صفحة فيسبوك';
      }
    }
    switch (c) {
      case 'ferraille':
        return 'Ferraille';
      case 'dealer':
        return 'Pièces neuves';
      case 'mechanic':
        return 'Garage';
      case 'buyer':
        return 'Acheteur';
      case 'facebook_group':
        return 'Groupe Facebook';
    }
  };

  const [claimBanner, setClaimBanner] = useState<{
    name: string;
    shopName: string;
    phone: string;
    waUrl: string;
    kindLabel: string;
    isStarterEntry: boolean;
  } | null>(null);

  const registeredPhoneSet = useMemo(() => {
    const set = new Set<string>();
    for (const m of merchants) {
      const p1 = normalizePhone8(m.phone);
      const p2 = normalizePhone8(m.whatsapp);
      if (p1) set.add(p1);
      if (p2) set.add(p2);
    }
    for (const w of mechanics) {
      const p1 = normalizePhone8(w.phone);
      const p2 = normalizePhone8(w.whatsapp);
      if (p1) set.add(p1);
      if (p2) set.add(p2);
    }
    return set;
  }, [merchants, mechanics]);

  const flashCrmNotice = (text: string, ok = true) => {
    setCrmNotice({ ok, text });
    window.setTimeout(() => setCrmNotice((prev) => (prev?.text === text ? null : prev)), 4500);
  };

  const handlePreRegisterProspect = (p: ProspectRecord) => {
    const pCat: ProspectCategory = p.category || 'ferraille';
    if (pCat !== 'ferraille' && pCat !== 'dealer' && pCat !== 'mechanic') return;

    const phone8 = normalizePhone8(p.phone);
    if (!phone8) {
      flashCrmNotice(
        lang === 'ar'
          ? 'هذا السجل لا يحتوي على رقم هاتف صالح (8 أرقام على الأقل).'
          : 'Numéro de téléphone invalide (8 chiffres requis).',
        false
      );
      return;
    }

    if (registeredPhoneSet.has(phone8)) {
      flashCrmNotice(
        lang === 'ar'
          ? 'هذا المحل موجود مسبقاً في المنصة بنفس رقم الهاتف.'
          : 'Ce professionnel est déjà présent sur la plateforme.',
        false
      );
      return;
    }

    const cleanShop = (p.shopName || p.name || '').trim() || (pCat === 'mechanic' ? 'ورشة ميكانيك' : 'محل قطع غيار');
    const cleanName = (p.name || '').trim();
    const isPhoneOnlyName = !cleanName || /^[\d+\s\-().]{6,}$/.test(cleanName);
    const greetName = isPhoneOnlyName ? cleanShop : cleanName.split(/\s+/)[0] || cleanShop;
    const govId = resolveGovernorateId(p.governorate);
    const district = (p.source || p.governorate || '').trim() || p.governorate;
    const brandIds = resolveSpecialtyBrandIds(p.specialtyBrands);
    const isStarterEntry = p.id.startsWith('lead_fer_') || p.id.startsWith('lead_mech_');

    if (pCat === 'mechanic') {
      if (!onCreateMechanic) return;
      onCreateMechanic({
        workshopNameAr: cleanShop,
        workshopNameFr: cleanShop,
        governorateId: govId,
        districtAr: district,
        districtFr: district,
        specialtyBrands: brandIds,
        services: ['general_mechanics'],
        phone: p.phone,
        whatsapp: p.phone,
        matriculeFiscal: '',
        hasDiagnosticTool: false,
        emergencyRoadside: false,
        verificationStatus: 'pending',
      });
    } else {
      if (!onCreateMerchant) return;
      onCreateMerchant({
        nameAr: cleanShop,
        nameFr: cleanShop,
        type: pCat === 'dealer' ? 'dealer' : 'ferraille',
        governorateId: govId,
        districtAr: district,
        districtFr: district,
        specialties: brandIds,
        phone: p.phone,
        whatsapp: p.phone,
        matriculeFiscal: '',
        verificationStatus: 'pending',
        tier: 'standard',
      });
    }

    if (p.status === 'new') {
      updateProspectStatus(p.id, 'invited');
    }
    const markerNote = 'سُجّل مبدئياً بانتظار موافقة صاحبه';
    const existingNotes = (p.notes || '').trim();
    if (!existingNotes.includes(markerNote)) {
      const nextNotes = existingNotes ? `${existingNotes} · ${markerNote}` : markerNote;
      updateProspectNotes(p.id, nextNotes);
    }

    const platformUrl = getPlatformShortUrl(liveSettings.custom_promo_url);
    const claimMsg = `عسلامة ${greetName}، جهّزنا لمحلك «${cleanShop}» صفحة مجانية شهرين في منصة تاكسيار (بانتظار موافقتك قبل النشر للعموم).\nإذا تحب نفعّلوها ونصلحو المعلومات أو نزيدو صور المحل، جاوبنا «نعم» أو ادخل للرابط:\n${platformUrl}\nوإذا ما تحبش، قولنا نفسخوها فوراً.`;
    const waUrl = getWhatsAppUrl(p.phone, claimMsg);
    const kindLabel =
      pCat === 'mechanic'
        ? lang === 'ar'
          ? 'ورشة ميكانيك'
          : 'Atelier'
        : pCat === 'dealer'
          ? lang === 'ar'
            ? 'بائع قطع جديدة'
            : 'Pièces neuves'
          : lang === 'ar'
            ? 'محل فراي'
            : 'Ferraille';

    setClaimBanner({
      name: greetName,
      shopName: cleanShop,
      phone: p.phone,
      waUrl,
      kindLabel,
      isStarterEntry,
    });
    flashCrmNotice(
      lang === 'ar'
        ? `تم تسجيل «${cleanShop}» مبدئياً بانتظار موافقة صاحبه. ابعثله رسالة التأكيد على واتساب.`
        : `« ${cleanShop} » enregistré en brouillon (en attente). Envoyez l'invitation WhatsApp.`
    );
  };

  const filteredProspects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return snap.prospects.filter((p) => {
      if (statusFilter === 'due_today') {
        if (!isDueFollowUp(p)) return false;
      } else if (statusFilter !== 'all' && p.status !== statusFilter) {
        return false;
      }
      const pCat = p.category || 'ferraille';
      if (categoryFilter !== 'all' && pCat !== categoryFilter) return false;
      if (govFilter !== 'all' && !p.governorate.toLowerCase().includes(govFilter.toLowerCase())) {
        return false;
      }
      if (sourceFilter !== 'all' && (p.source || '').trim() !== sourceFilter) {
        return false;
      }
      if (q) {
        const hay = `${p.name} ${p.shopName} ${p.phone} ${p.governorate} ${p.specialtyBrands} ${p.source || ''} ${p.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [snap.prospects, statusFilter, categoryFilter, govFilter, sourceFilter, searchQuery, todayStr]);

  const sampleProspect = filteredProspects[0] ?? snap.prospects[0] ?? {
    name: lang === 'ar' ? '[اسم التاجر]' : '[Nom vendeur]',
    shopName: lang === 'ar' ? '[اسم المحل]' : '[Nom magasin]',
    governorate: lang === 'ar' ? '[الولاية]' : '[Gouvernorat]',
    specialtyBrands: '[الماركات]',
    category: 'ferraille' as ProspectCategory,
    source: 'واتساب',
  };

  const dailyPct = Math.min(
    100,
    Math.round((snap.dailySendLog.count / Math.max(1, snap.dailySendLog.limit)) * 100)
  );
  const dailyReachedLimit = snap.dailySendLog.count >= snap.dailySendLog.limit;

  const trackManualSend = () => {
    const next = incrementDailySendCount(1);
    if (next.count === next.limit) {
      flashCrmNotice(
        lang === 'ar'
          ? `وصلت إلى الحصة اليومية الآمنة (${next.limit} رسالة). يُنصح بالتوقف حتى الغد لتفادي حظر واتساب.`
          : `Limite quotidienne sûre atteinte (${next.limit}). Pausez jusqu'à demain pour protéger votre numéro.`,
        false
      );
    }
  };

  const handleManualCloudSync = async () => {
    if (!isFirebaseAdmin) {
      onConnectGoogleAdmin?.();
      return;
    }
    setSyncingCloud(true);
    const pushRes = await pushAllProspectsToFirestore();
    const pullRes = await loadProspectsFromFirestore();
    setSyncingCloud(false);
    if (pushRes.ok && pullRes.ok) {
      flashCrmNotice(
        lang === 'ar'
          ? `تمت المزامنة السحابية بنجاح! (${pullRes.mergedCount} سجل محفوظ بأمان في Firestore).`
          : `Synchronisation Cloud réussie (${pullRes.mergedCount} contacts sauvegardés).`,
        true
      );
    } else {
      flashCrmNotice(
        lang === 'ar'
          ? `تعذرت المزامنة السحابية (${pullRes.error || pushRes.error || 'تأكد من تسجيل الدخول بحساب الإدارة'}).`
          : `Échec de synchronisation Cloud.`,
        false
      );
    }
  };

  const handleAddProspect = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = newPhone.replace(/\D/g, '');
    if (newName.trim().length < 2 || (newCategory !== 'facebook_group' && digits.length < 8)) {
      return;
    }
    addProspect({
      name: newName,
      shopName: newShop || newName,
      phone: newPhone.trim() || 'رابط مجموعة',
      governorate: newGov,
      specialtyBrands: newSpecialty || 'Toutes marques',
      category: newCategory,
      source: newSource.trim() || undefined,
      nextFollowUpDate: newFollowUp || undefined,
    });
    setNewName('');
    setNewShop('');
    setNewPhone('');
    setNewSpecialty('');
    setNewSource('');
    setNewFollowUp('');
    setShowAddForm(false);
    flashCrmNotice(
      lang === 'ar'
        ? isFirebaseAdmin
          ? 'تمت إضافة جهة الاتصال وحفظها في قاعدة البيانات السحابية.'
          : 'تمت إضافة جهة الاتصال محلياً (فعّل Google Admin للمزامنة السحابية).'
        : 'Contact ajouté à la base d’audience.'
    );
  };

  const handleSyncFromPlatform = () => {
    const res = syncPlatformAudienceToProspects({
      merchants,
      mechanics,
      requests,
      govLabelResolver: (govId) => getGovernorateLabel(govId, lang),
    });
    flashCrmNotice(
      res.added > 0
        ? lang === 'ar'
          ? `تم سحب ${res.added} جهة جديدة (تجار/ورشات/مشترين) من المنصة دون تكرار.`
          : `${res.added} nouveau(x) contact(s) synchronisé(s) depuis la plateforme.`
        : lang === 'ar'
          ? 'قاعدة البيانات محدّثة بالفعل بكل المسجلين والطلبات الحالية.'
          : 'La base contient déjà tous les contacts actuels.'
    );
  };

  const handleSyncTelegramLeads = async () => {
    if (!adminToken) {
      flashCrmNotice(
        lang === 'ar'
          ? 'سجّل دخول الإدارة أولاً لسحب مسجّلي تليغرام.'
          : 'Connectez-vous en tant qu’admin pour importer les leads Telegram.'
      );
      return;
    }
    setSyncingTgLeads(true);
    try {
      const res = await fetch('/api/telegram/leads', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        ok?: boolean;
        leads?: Array<{
          id?: string;
          senderId: string;
          firstName?: string;
          username?: string;
          phone?: string;
          source?: string;
          roleBot?: string;
        }>;
      };
      const leads = Array.isArray(data.leads) ? data.leads : [];
      const existing = getOutreachSnapshot().prospects;
      const existingKeys = new Set<string>();
      for (const p of existing) {
        const phoneKey = p.phone.replace(/\D/g, '');
        if (phoneKey.length >= 7) existingKeys.add(`ph:${phoneKey}`);
        const lowPhone = p.phone.trim().toLowerCase();
        if (lowPhone) existingKeys.add(`raw:${lowPhone}`);
        if (p.notes) {
          const m = p.notes.match(/tg_(\d+)/);
          if (m) existingKeys.add(`tg:${m[1]}`);
        }
      }

      let added = 0;
      for (const lead of leads) {
        const sid = String(lead.senderId || '').trim();
        const phoneDigits = String(lead.phone || '').replace(/\D/g, '');
        const cleanUser = String(lead.username || '').replace(/^@+/, '').trim();
        const contactValue = lead.phone
          ? lead.phone.trim()
          : cleanUser
            ? `@${cleanUser}`
            : sid
              ? `tg:${sid}`
              : '';
        if (!contactValue) continue;
        if (
          (sid && existingKeys.has(`tg:${sid}`)) ||
          (phoneDigits.length >= 7 && existingKeys.has(`ph:${phoneDigits}`)) ||
          existingKeys.has(`raw:${contactValue.toLowerCase()}`)
        ) {
          continue;
        }
        addProspect({
          name: (lead.firstName || (cleanUser ? `@${cleanUser}` : 'عميل تليغرام')).slice(0, 120),
          shopName: lead.source && lead.source !== 'telegram_direct' ? lead.source : 'تليغرام',
          phone: contactValue.slice(0, 120),
          governorate: 'تونس',
          specialtyBrands: 'Toutes marques',
          category: 'buyer',
          source: lead.source || 'telegram',
          notes: `مسجّل تلقائياً عبر بوت ${lead.roleBot || 'diag'}${cleanUser ? ` (@${cleanUser})` : ''}${sid ? ` [tg_${sid}]` : ''}`,
        });
        if (sid) existingKeys.add(`tg:${sid}`);
        if (phoneDigits.length >= 7) existingKeys.add(`ph:${phoneDigits}`);
        existingKeys.add(`raw:${contactValue.toLowerCase()}`);
        added += 1;
      }

      flashCrmNotice(
        added > 0
          ? lang === 'ar'
            ? `تم سحب ${added} عميل جديد مسجّل تلقائياً من تليغرام.`
            : `${added} nouveau(x) inscrit(s) Telegram importé(s).`
          : leads.length === 0
            ? lang === 'ar'
              ? 'لا يوجد مسجّلون جدد عبر بوت تليغرام بعد.'
              : 'Aucun inscrit Telegram pour le moment.'
            : lang === 'ar'
              ? `كل مسجّلي تليغرام (${leads.length}) موجودون مسبقاً في القائمة.`
              : `Tous les inscrits Telegram (${leads.length}) sont déjà synchronisés.`
      );
    } catch {
      flashCrmNotice(
        lang === 'ar'
          ? 'تعذّر سحب مسجّلي تليغرام الآن — تحقق من الاتصال أو جلسة الإدارة.'
          : 'Impossible de synchroniser les inscrits Telegram.'
      );
    } finally {
      setSyncingTgLeads(false);
    }
  };

  const handleCopyFilteredPhones = () => {
    const phones = filteredProspects
      .filter((p) => p.status !== 'do_not_contact')
      .map((p) => p.phone.trim())
      .filter((ph) => ph.replace(/\D/g, '').length >= 8);
    if (phones.length === 0) return;
    try {
      void navigator.clipboard?.writeText(phones.join('\n'));
    } catch {
      // Ignore clipboard error
    }
    flashCrmNotice(
      lang === 'ar'
        ? `تم نسخ ${phones.length} رقم هاتف (مع استثناء من لا يريدون المراسلة تلقائياً).`
        : `${phones.length} numéro(s) copié(s) (opt-outs exclus) !`
    );
  };

  const handleExportCsv = () => {
    const csv = buildProspectsCsv(filteredProspects);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `texiar-audience-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    flashCrmNotice(
      lang === 'ar'
        ? `تم تصدير ${filteredProspects.length} سجل إلى ملف Excel (CSV) يشمل المصدر وموعد المتابعة.`
        : `${filteredProspects.length} contact(s) exporté(s) en CSV.`
    );
  };

  const handleBulkImport = () => {
    if (!csvText.trim()) return;
    const res = bulkImportProspects(csvText, importCategory, importSource);
    setImportNotice(
      lang === 'ar'
        ? `تم استيراد ${res.added} سجل جديد (وتم تجاهل ${res.skipped} سطر مكرر أو غير مكتمل).`
        : `${res.added} prospect(s) importé(s), ${res.skipped} ignoré(s).`
    );
    if (res.added > 0) setCsvText('');
    setTimeout(() => setImportNotice(null), 5000);
  };

  const handleSaveCategoryTemplates = () => {
    updateOutreachConfig({
      categoryTemplates: categoryTemplatesDraft,
      inviteTemplate: templateDraft,
      webhookUrl: webhookDraft.trim(),
    });
    setBatchNotice({
      ok: true,
      text:
        lang === 'ar'
          ? 'تم حفظ قوالب الفئات المتعددة وقالب الدفعة ورابط الـ Webhook.'
          : 'Modèles par catégorie et Webhook enregistrés.',
    });
    setTimeout(() => setBatchNotice(null), 3500);
  };

  const handleAddTemplateVariant = () => {
    setCategoryTemplatesDraft((prev) => {
      const current = prev[activeTemplateCategory] || [];
      const updated = [
        ...current,
        DEFAULT_CATEGORY_TEMPLATES[activeTemplateCategory][0] || DEFAULT_INVITE_TEMPLATE,
      ];
      setActiveVariantIdx(updated.length - 1);
      return { ...prev, [activeTemplateCategory]: updated };
    });
  };

  const handleUpdateActiveVariant = (val: string) => {
    setCategoryTemplatesDraft((prev) => {
      const current = [...(prev[activeTemplateCategory] || [''])];
      current[activeVariantIdx] = val;
      return { ...prev, [activeTemplateCategory]: current };
    });
  };

  const handleDeleteActiveVariant = () => {
    setCategoryTemplatesDraft((prev) => {
      const current = prev[activeTemplateCategory] || [];
      if (current.length <= 1) return prev;
      const updated = current.filter((_, i) => i !== activeVariantIdx);
      setActiveVariantIdx(Math.max(0, activeVariantIdx - 1));
      return { ...prev, [activeTemplateCategory]: updated };
    });
  };

  const handleSendBatch = async () => {
    setSendingBatch(true);
    setBatchNotice(null);
    const res = await sendOutreachBatch({
      template: templateDraft,
      webhookUrl: webhookDraft.trim(),
      preferBuiltinWhatsApp: waApiConfigured,
      useWhatsAppTemplate: useWaTemplate,
      whatsAppTemplateName: waTemplateName,
      whatsAppTemplateLang: waTemplateLang,
      adminToken,
    });
    setSendingBatch(false);
    if (res.ok) {
      setBatchNotice({
        ok: true,
        text:
          res.mode === 'whatsapp_api'
            ? lang === 'ar'
              ? `تم الإرسال المباشر عبر Meta WhatsApp API إلى ${res.sentCount} تاجر بنجاح.`
              : `Envoyé via Meta WhatsApp API à ${res.sentCount} prospect(s).`
            : res.mode === 'webhook'
              ? lang === 'ar'
                ? `تم إرسال دفعة الدعوات لـ ${res.sentCount} تاجر عبر الـ Webhook.`
                : `Lot envoyé à ${res.sentCount} prospect(s) via Webhook.`
              : lang === 'ar'
                ? `تم تجهيز دفعة ${res.sentCount} تاجر وتحديث حالتهم وموعد متابعتهم (+3 أيام).`
                : `Lot de ${res.sentCount} prospect(s) mis en file.`,
      });
    } else if (res.error === 'NO_TARGETS') {
      setBatchNotice({
        ok: false,
        text:
          lang === 'ar'
            ? 'لا يوجد تجار بحالة «جديد» (مع استثناء من طلبوا عدم المراسلة).'
            : 'Aucun prospect « Nouveau » éligible.',
      });
    } else {
      setBatchNotice({
        ok: false,
        text:
          lang === 'ar'
            ? `تعذر الإرسال التلقائي (${res.error || 'خطأ شبكة'}).`
            : `Échec de l'envoi automatique (${res.error || 'erreur réseau'}).`,
      });
    }
  };

  const handleSaveAiConfig = () => {
    updateOutreachConfig({
      systemPrompt: systemPromptDraft.trim() || OUTREACH_AI_SYSTEM_PROMPT,
      faqRules: faqRulesDraft,
    });
    setSettingsSavedMsg(
      lang === 'ar' ? 'تم حفظ إعدادات البوت وقواعد الأسئلة الشائعة.' : 'Persona et règles FAQ sauvegardées.'
    );
    setTimeout(() => setSettingsSavedMsg(null), 3500);
  };

  const handleUpdateFaqRule = (id: string, patch: Partial<OutreachFaqRule>) => {
    setFaqRulesDraft((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleResetTemplates = () => {
    setTemplateDraft(DEFAULT_INVITE_TEMPLATE);
    setCategoryTemplatesDraft(DEFAULT_CATEGORY_TEMPLATES);
    setSystemPromptDraft(OUTREACH_AI_SYSTEM_PROMPT);
    setFaqRulesDraft(DEFAULT_FAQ_RULES);
    updateOutreachConfig({
      inviteTemplate: DEFAULT_INVITE_TEMPLATE,
      categoryTemplates: DEFAULT_CATEGORY_TEMPLATES,
      systemPrompt: OUTREACH_AI_SYSTEM_PROMPT,
      faqRules: DEFAULT_FAQ_RULES,
    });
    setSettingsSavedMsg(
      lang === 'ar' ? 'تمت استعادة القوالب والإعدادات الافتراضية.' : 'Paramètres par défaut restaurés.'
    );
    setTimeout(() => setSettingsSavedMsg(null), 3000);
  };

  const handleSendChat = async (e?: React.FormEvent, presetQuestion?: string) => {
    e?.preventDefault();
    const q = (presetQuestion ?? chatInput).trim();
    if (!q || chatLoading) return;
    setChatInput('');
    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: 'user', text: q };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatLoading(true);
    const res = await askOutreachAiAssistant({
      question: q,
      systemPrompt: systemPromptDraft,
      faqRules: faqRulesDraft,
      lang,
    });
    setChatLoading(false);
    setChatMessages((prev) => [
      ...prev,
      { id: `a_${Date.now()}`, role: 'assistant', text: res.reply, source: res.source },
    ]);
  };

  const activeCategoryVariants = categoryTemplatesDraft[activeTemplateCategory] || [''];
  const safeVariantIdx = Math.min(activeVariantIdx, Math.max(0, activeCategoryVariants.length - 1));
  const trackedUtmUrl = buildTrackedCampaignUrl(utmSourceInput, utmCampaignInput);
  const activeUtmUrl =
    shortLinksCache[trackedUtmUrl] || getCachedShortUrl(trackedUtmUrl) || trackedUtmUrl;
  const isUtmShortened = activeUtmUrl !== trackedUtmUrl;

  const handleShortenUtm = async () => {
    setShorteningUtm(true);
    await shortenPromoUrl(trackedUtmUrl, { preferExternal: true });
    setShorteningUtm(false);
  };

  const handleShortenAllProspectLinks = async () => {
    setShorteningTemplates(true);
    const urls = Array.from(
      new Set(
        filteredProspects.map((p) =>
          buildTrackedCampaignUrl(p.source || p.category || 'whatsapp', 'free_launch')
        )
      )
    );
    for (const u of urls.slice(0, 8)) {
      await shortenPromoUrl(u, { preferExternal: true });
    }
    setShorteningTemplates(false);
    setCrmNotice({
      ok: true,
      text:
        lang === 'ar'
          ? 'تم اختصار روابط الدعوة — كل أزرار واتساب والنسخ تستخدم الآن الروابط المختصرة الاحترافية.'
          : 'Liens d’invitation raccourcis avec succès.',
    });
  };

  return (
    <div className="space-y-6">
      {/* KPI Overview Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: lang === 'ar' ? 'إجمالي الجمهور' : 'Total', val: counts.total, color: 'text-[#1B1B1B] dark:text-white' },
          { label: lang === 'ar' ? 'متابعات اليوم' : 'À relancer', val: counts.dueToday, color: 'text-[#DC2626] dark:text-[#FCA5A5]' },
          { label: lang === 'ar' ? 'جدد' : 'Nouveaux', val: counts.new, color: 'text-[#0284C7] dark:text-[#38BDF8]' },
          { label: lang === 'ar' ? 'تمت دعوتهم' : 'Invités', val: counts.invited, color: 'text-[#B45309] dark:text-[#FBBF24]' },
          { label: lang === 'ar' ? 'ردّوا' : 'Répondus', val: counts.replied, color: 'text-[#7C3AED] dark:text-[#C4B5FD]' },
          { label: lang === 'ar' ? 'مسجّلون' : 'Inscrits', val: counts.registered, color: 'text-[#0F7B0F] dark:text-[#6CCB5F]' },
        ].map((item) => (
          <div key={item.label} className="fluent-card rounded-xl p-3.5 space-y-1 min-w-0">
            <div className="text-[11px] font-medium text-[#5C5C5C] dark:text-[#A3A3A3] truncate">
              {item.label}
            </div>
            <div className={`text-2xl font-bold font-mono-tabular ${item.color}`}>{item.val}</div>
          </div>
        ))}
      </section>

      {/* Safety Bar: Cloud Sync Status + Daily Safe Send Quota + Campaign UTM Link Builder */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Cloud Sync Card */}
        <div className="lg:col-span-4 fluent-card rounded-2xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Cloud
                className={`w-5 h-5 shrink-0 ${
                  isFirebaseAdmin
                    ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                    : 'text-[#B45309] dark:text-[#FBBF24]'
                }`}
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#1B1B1B] dark:text-white">
                  {lang === 'ar' ? 'الحفظ السحابي (Firestore)' : 'Sauvegarde Cloud'}
                </div>
                <div className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {isFirebaseAdmin
                    ? snap.lastCloudSyncAt
                      ? `${lang === 'ar' ? 'آخر مزامنة:' : 'Sync:'} ${new Date(snap.lastCloudSyncAt).toLocaleTimeString(lang === 'ar' ? 'ar-TN' : 'fr-TN', { hour: '2-digit', minute: '2-digit' })}`
                      : lang === 'ar'
                        ? 'متصل — كل تعديل يُحفظ سحابياً'
                        : 'Connecté — sync active'
                    : lang === 'ar'
                      ? 'حفظ محلي حالياً — سجّل دخول الإدارة للحفظ من أي جهاز'
                      : 'Stockage local — connectez Google Admin'}
                </div>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingCloud}
              onClick={() => void handleManualCloudSync()}
              className="btn-primary !min-h-[34px] h-8 !px-3 text-xs disabled:opacity-60"
            >
              <CloudUpload className="w-3.5 h-3.5 shrink-0" />
              <span>
                {syncingCloud
                  ? lang === 'ar'
                    ? 'جارٍ المزامنة...'
                    : 'Sync...'
                  : isFirebaseAdmin
                    ? lang === 'ar'
                      ? 'مزامنة الآن'
                      : 'Synchroniser'
                    : lang === 'ar'
                      ? 'تفعيل الحفظ السحابي'
                      : 'Connecter Cloud'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="btn-crystal-soft !min-h-[34px] h-8 !px-3 text-xs"
            >
              <QrCode className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'ar' ? 'بطاقة QR' : 'Carte QR'}</span>
            </button>
          </div>
        </div>

        {/* Daily Safe Manual Send Quota */}
        <div className="lg:col-span-4 fluent-card rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#1B1B1B] dark:text-white flex items-center gap-1.5">
              {dailyReachedLimit ? (
                <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0" />
              ) : (
                <ShieldBan className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0" />
              )}
              <span>{lang === 'ar' ? 'الحصة اليومية الآمنة (ضد الحظر)' : 'Quota sûr du jour'}</span>
            </div>
            <div className="flex items-center gap-1 text-[11px] font-mono-tabular font-bold">
              <span
                className={
                  dailyReachedLimit
                    ? 'text-[#DC2626] dark:text-[#F87171]'
                    : 'text-[#0067C0] dark:text-[#4CC2FF]'
                }
              >
                {snap.dailySendLog.count}
              </span>
              <span className="text-[#64748B]">/</span>
              <input
                type="number"
                min={5}
                max={200}
                value={snap.dailySendLog.limit}
                onChange={(e) => updateDailySendLimit(Number(e.target.value))}
                aria-label={lang === 'ar' ? 'الحد اليومي' : 'Limite quotidienne'}
                className="w-12 h-6 px-1 text-center rounded border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              />
            </div>
          </div>
          <div className="h-2 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                dailyReachedLimit
                  ? 'bg-[#DC2626]'
                  : dailyPct >= 75
                    ? 'bg-[#D97706]'
                    : 'bg-[#16A34A]'
              }`}
              style={{ width: `${dailyPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
            <span>
              {dailyReachedLimit
                ? lang === 'ar'
                  ? 'توقّف اليوم لحماية رقمك في واتساب'
                  : 'Pause recommandée'
                : lang === 'ar'
                  ? `آمن: يمكنك إرسال ${Math.max(0, snap.dailySendLog.limit - snap.dailySendLog.count)} اليوم`
                  : `${Math.max(0, snap.dailySendLog.limit - snap.dailySendLog.count)} restants`}
            </span>
            <button
              type="button"
              onClick={() => setRotationSeed((s) => s + 1)}
              className="inline-flex items-center gap-1 text-[#0067C0] dark:text-[#4CC2FF] font-semibold hover:underline cursor-pointer"
            >
              <Shuffle className="w-3 h-3" />
              <span>{lang === 'ar' ? 'تنويع الصياغة' : 'Varier'}</span>
            </button>
          </div>
        </div>

        {/* Trackable Campaign Link Builder */}
        <div className="lg:col-span-4 fluent-card rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#1B1B1B] dark:text-white flex items-center gap-1.5 min-w-0">
              <Link2 className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
              <span className="truncate">
                {lang === 'ar' ? 'مولّد رابط التتبّع المختصر' : 'Lien court suivi'}
              </span>
            </div>
            {isUtmShortened && (
              <span className="text-[10px] font-bold text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0">
                {lang === 'ar' ? '✓ مختصر' : '✓ Court'}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              dir="ltr"
              value={utmSourceInput}
              onChange={(e) => setUtmSourceInput(e.target.value)}
              placeholder="fb_group_sfax"
              className="h-7 px-2 text-[11px] font-mono rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
            />
            <input
              type="text"
              dir="ltr"
              value={utmCampaignInput}
              onChange={(e) => setUtmCampaignInput(e.target.value)}
              placeholder="free_launch"
              className="h-7 px-2 text-[11px] font-mono rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              readOnly
              dir="ltr"
              value={activeUtmUrl}
              className="flex-1 min-w-[130px] h-7 px-2 text-[10px] font-mono rounded-lg border border-[#E2E8F0] dark:border-white/[0.1] bg-black/[0.025] dark:bg-white/[0.04]"
            />
            <button
              type="button"
              disabled={shorteningUtm || isUtmShortened}
              onClick={() => void handleShortenUtm()}
              className="btn-crystal-soft !min-h-[28px] h-7 !px-2 text-[11px] shrink-0 disabled:opacity-60"
            >
              {shorteningUtm ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Link2 className="w-3 h-3" />
              )}
              <span>
                {shorteningUtm
                  ? '...'
                  : isUtmShortened
                    ? lang === 'ar'
                      ? 'مختصر'
                      : 'Court'
                    : lang === 'ar'
                      ? 'اختصار'
                      : 'Court'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  void navigator.clipboard?.writeText(activeUtmUrl);
                } catch {
                  // Ignore
                }
                setCopiedUtm(true);
                window.setTimeout(() => setCopiedUtm(false), 1800);
              }}
              className="btn-secondary !min-h-[28px] h-7 !px-2.5 text-[11px] shrink-0"
            >
              <Copy className="w-3 h-3" />
              <span>{copiedUtm ? '✓' : lang === 'ar' ? 'نسخ' : 'Copier'}</span>
            </button>
          </div>
          <button
            type="button"
            disabled={shorteningTemplates}
            onClick={() => void handleShortenAllProspectLinks()}
            className="text-[10px] font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
          >
            {shorteningTemplates ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Sparkles className="w-3 h-3" />
            )}
            <span>
              {lang === 'ar'
                ? 'اختصار روابط رسائل القائمة المعروضة تلقائياً'
                : 'Raccourcir les liens des messages affichés'}
            </span>
          </button>
        </div>
      </section>

      {/* Top Sources Performance Strip */}
      {uniqueSources.length > 0 && (
        <section className="fluent-card rounded-2xl p-4 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-[#5C5C5C] dark:text-[#A3A3A3] me-1">
            {lang === 'ar' ? 'أفضل المصادر أداءً:' : 'Sources performantes :'}
          </span>
          {uniqueSources.slice(0, 6).map((item) => {
            const active = sourceFilter === item.source;
            return (
              <button
                key={item.source}
                type="button"
                onClick={() => setSourceFilter(active ? 'all' : item.source)}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#0067C0] text-white border-[#0067C0] dark:bg-[#4CC2FF] dark:text-[#0B192C]'
                    : 'bg-white dark:bg-[#242424] border-[#E2E8F0] dark:border-white/[0.1] text-[#334155] dark:text-[#E2E8F0]'
                }`}
              >
                <span>{item.source}</span>
                <span className="opacity-75 font-mono-tabular">
                  {item.engaged}/{item.total}
                </span>
              </button>
            );
          })}
        </section>
      )}

      {/* Section 1: Prospects Table + Bulk Import */}
      <section id="admin-outreach-table" className="fluent-card rounded-2xl overflow-hidden scroll-mt-24">
        <div className="p-5 border-b border-[#E2E8F0] dark:border-white/[0.08] space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <Users className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
              <h2 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar'
                  ? 'قاعدة بيانات الجمهور المستهدف والحملات اليدوية'
                  : 'Base d’audience ciblée & Prospection manuelle'}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm((p) => !p)}
                className="btn-primary !min-h-[34px] h-9 !px-3.5 text-xs"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ar' ? 'إضافة جهة' : 'Ajouter'}</span>
              </button>
              <button
                type="button"
                onClick={handleSyncFromPlatform}
                className="btn-crystal-soft !min-h-[34px] h-9 !px-3 text-xs"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ar' ? 'سحب من المنصة' : 'Sync plateforme'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSyncTelegramLeads()}
                disabled={syncingTgLeads}
                className="btn-crystal-soft !min-h-[34px] h-9 !px-3 text-xs disabled:opacity-60"
              >
                {syncingTgLeads ? (
                  <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{lang === 'ar' ? 'سحب مسجّلي تليغرام' : 'Leads Telegram'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowImport((p) => !p)}
                className="btn-secondary !min-h-[34px] h-9 !px-3 text-xs"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ar' ? 'استيراد CSV' : 'Import CSV'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyFilteredPhones}
                className="btn-secondary !min-h-[34px] h-9 !px-3 text-xs"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ar' ? 'نسخ الأرقام' : 'Copier tél.'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="btn-secondary !min-h-[34px] h-9 !px-3 text-xs"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ar' ? 'تصدير Excel' : 'Export CSV'}</span>
              </button>
              <a
                href={getTelegramUrl(liveSettings.telegram_handle)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-crystal-soft !min-h-[34px] h-9 !px-3 text-xs inline-flex items-center gap-1.5 rounded-xl"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span dir="ltr">{liveSettings.telegram_handle}</span>
              </a>
            </div>
          </div>

          {crmNotice && (
            <div
              className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                crmNotice.ok === false
                  ? 'border-[#DC2626]/30 bg-[#DC2626]/10 text-[#B91C1C] dark:text-[#FCA5A5]'
                  : 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
              }`}
            >
              {crmNotice.ok === false ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{crmNotice.text}</span>
            </div>
          )}

          {claimBanner && (
            <div className="px-4 py-3 rounded-xl border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs">
                <div className="font-bold text-[#1B1B1B] dark:text-white flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? `تم تجهيز مسوّدة «${claimBanner.shopName}» (${claimBanner.kindLabel}) — بانتظار موافقة صاحبه`
                      : `Brouillon prêt pour « ${claimBanner.shopName} » (${claimBanner.kindLabel}) — en attente`}
                  </span>
                </div>
                {claimBanner.isStarterEntry && (
                  <p className="text-[11px] text-[#B45309] dark:text-[#FCD34D]">
                    {lang === 'ar'
                      ? 'تنبيه: هذا السجل من الدليل المبدئي، تثبّت من الرقم مع صاحبه قبل الموافقة على نشره.'
                      : "Note : fiche issue de l'annuaire de départ, vérifiez le numéro avant publication."}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={claimBanner.waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackManualSend()}
                  className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold shadow-xs transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'إبلاغ صاحب المحل على واتساب'
                      : 'Prévenir sur WhatsApp'}
                  </span>
                </a>
                <button
                  type="button"
                  onClick={() => setClaimBanner(null)}
                  aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] text-[#5C5C5C] dark:text-[#A3A3A3] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {showAddForm && (
            <form
              onSubmit={handleAddProspect}
              className="p-4 rounded-xl border border-[#0067C0]/20 dark:border-[#4CC2FF]/20 bg-[#0067C0]/[0.03] dark:bg-[#4CC2FF]/[0.05] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
            >
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as ProspectCategory)}
                className="h-9 px-3 text-xs font-semibold rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {categoryLabel(c)}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={lang === 'ar' ? 'الاسم أو اسم المجموعة *' : 'Nom ou groupe *'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              />
              <input
                type="text"
                value={newShop}
                onChange={(e) => setNewShop(e.target.value)}
                placeholder={lang === 'ar' ? 'المحل / الورشة / رابط الصفحة' : 'Magasin / Atelier / Lien'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              />
              <input
                type="text"
                dir="ltr"
                required={newCategory !== 'facebook_group'}
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder={
                  newCategory === 'facebook_group'
                    ? 'https://facebook.com/groups/...'
                    : '+216 XX XXX XXX *'
                }
                className="h-9 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              />
              <select
                value={newGov}
                onChange={(e) => setNewGov(e.target.value)}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              >
                {TUNISIA_GOVERNORATES.map((g) => (
                  <option key={g.id} value={g[lang]}>
                    {g[lang]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newSpecialty}
                onChange={(e) => setNewSpecialty(e.target.value)}
                placeholder={lang === 'ar' ? 'التخصص (Peugeot, VW...)' : 'Spécialités'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              />
              <input
                type="text"
                value={newSource}
                onChange={(e) => setNewSource(e.target.value)}
                placeholder={lang === 'ar' ? 'المصدر (مجموعة فيسبوك، ميدان...)' : 'Source (groupe FB...)'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              />
              <div className="flex flex-wrap gap-2">
                <input
                  type="date"
                  value={newFollowUp}
                  onChange={(e) => setNewFollowUp(e.target.value)}
                  title={lang === 'ar' ? 'موعد المتابعة' : 'Date de relance'}
                  className="flex-1 min-w-[120px] h-9 px-2 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
                />
                <button type="submit" className="btn-primary !min-h-[36px] h-9 !px-3 text-xs shrink-0">
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'حفظ' : 'Ajouter'}</span>
                </button>
              </div>
            </form>
          )}

          {showImport && (
            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-black/[0.02] dark:bg-white/[0.03] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar'
                    ? 'CSV: الاسم, المحل, الهاتف, الولاية, التخصص, ملاحظة, المصدر, موعد المتابعة'
                    : 'CSV : Nom, Magasin, Tél, Gouv., Spécialité, Note, Source, Date'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={importSource}
                    onChange={(e) => setImportSource(e.target.value)}
                    placeholder={lang === 'ar' ? 'مصدر موحّد للدفعة...' : 'Source par défaut'}
                    className="h-8 px-2.5 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
                  />
                  <select
                    value={importCategory}
                    onChange={(e) => setImportCategory(e.target.value as ProspectCategory)}
                    className="h-8 px-2.5 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {categoryLabel(c)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <textarea
                rows={4}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={
                  'أحمد الساحلي, فيراي النصر, 98112233, سوسة, Peugeot / Renault, مهتم بالتواصل, مجموعة فيسبوك سوسة'
                }
                className="w-full p-3 text-xs font-mono rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleBulkImport}
                  className="btn-primary !min-h-[34px] h-9 !px-4 text-xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'استيراد الكل الآن' : 'Importer en lot'}</span>
                </button>
                {importNotice && (
                  <span className="text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
                    {importNotice}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Filter & Search Bar */}
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStatusFilter('due_today')}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
                  statusFilter === 'due_today'
                    ? 'bg-[#DC2626] text-white border-[#DC2626]'
                    : 'border-[#DC2626]/35 bg-[#DC2626]/10 text-[#B91C1C] dark:text-[#FCA5A5]'
                }`}
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>
                  {lang === 'ar'
                    ? `متابعات اليوم (${counts.dueToday})`
                    : `À relancer (${counts.dueToday})`}
                </span>
              </button>

              {(['all', ...STATUS_OPTIONS] as const).map((st) => {
                const active = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'btn-crystal-active'
                        : 'btn-crystal-soft text-[#475569] dark:text-[#CBD5E1]'
                    }`}
                  >
                    {st === 'all' ? (lang === 'ar' ? 'كل الحالات' : 'Tous') : statusLabel(st)}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | ProspectCategory)}
                className="h-8 px-2.5 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              >
                <option value="all">{lang === 'ar' ? 'كل الفئات' : 'Toutes catégories'}</option>
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {categoryLabel(c)}
                  </option>
                ))}
              </select>

              <select
                value={govFilter}
                onChange={(e) => setGovFilter(e.target.value)}
                className="h-8 px-2.5 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              >
                <option value="all">{lang === 'ar' ? 'كل الولايات (24)' : 'Tous gouvernorats'}</option>
                {TUNISIA_GOVERNORATES.map((g) => (
                  <option key={g.id} value={g[lang]}>
                    {g[lang]}
                  </option>
                ))}
              </select>

              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="h-8 px-2.5 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              >
                <option value="all">{lang === 'ar' ? 'كل المصادر' : 'Toutes sources'}</option>
                {uniqueSources.map((s) => (
                  <option key={s.source} value={s.source}>
                    {s.source} ({s.engaged}/{s.total})
                  </option>
                ))}
              </select>

              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-[#71717A] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={lang === 'ar' ? 'بحث بالاسم، الرقم، المصدر أو الملاحظة...' : 'Rechercher nom, tél, source...'}
                  className="w-full h-8 ps-8 pe-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
                />
              </div>

              <span className="text-[11px] font-mono-tabular font-semibold text-[#5C5C5C] dark:text-[#A3A3A3] shrink-0">
                {filteredProspects.length} / {snap.prospects.length}
              </span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.02] text-[#5C5C5C] dark:text-[#A3A3A3]">
                <th className="text-start font-semibold py-3 px-4">{lang === 'ar' ? 'الاسم / المحل' : 'Contact'}</th>
                <th className="text-start font-semibold py-3 px-3">{lang === 'ar' ? 'الفئة والمصدر' : 'Catégorie / Source'}</th>
                <th className="text-start font-semibold py-3 px-3">{lang === 'ar' ? 'الهاتف / الولاية' : 'Tél / Gouv.'}</th>
                <th className="text-start font-semibold py-3 px-3">{lang === 'ar' ? 'موعد المتابعة' : 'Relance'}</th>
                <th className="text-start font-semibold py-3 px-3">{lang === 'ar' ? 'ملاحظات المتابعة' : 'Notes'}</th>
                <th className="text-start font-semibold py-3 px-3">{lang === 'ar' ? 'الحالة' : 'Statut'}</th>
                <th className="text-end font-semibold py-3 px-4">{lang === 'ar' ? 'إشهار يدوي (منوّع)' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-white/[0.08]">
              {filteredProspects.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-[#6B7280] dark:text-[#9CA3AF]">
                    {lang === 'ar' ? 'لا توجد سجلات مطابقة. اضغط «سحب من المنصة» أو غيّر التصفية.' : 'Aucun contact trouvé.'}
                  </td>
                </tr>
              ) : (
                filteredProspects.map((p, rowIdx) => {
                  const pCat: ProspectCategory = p.category || 'ferraille';
                  const activeCatTemplate = getCategoryTemplateVariant(
                    snap,
                    pCat,
                    rowIdx + rotationSeed
                  );
                  const personalizedMsg = renderInviteTemplate(activeCatTemplate, p);
                  const waHref = buildProspectWhatsAppUrl(p, activeCatTemplate);
                  const tgHref = getTelegramUrl(liveSettings.telegram_handle, personalizedMsg);
                  const cleanDigits = p.phone.replace(/\D/g, '');
                  const smsTarget = normalizeSmsPhone(p.phone);
                  const canCall = cleanDigits.length >= 8 && smsTarget.length >= 8;
                  const shortPromoUrl = stripSmsProtocol(
                    getPlatformShortUrl(liveSettings.custom_promo_url)
                  );
                  const displayName = (p.name || p.shopName || '').trim().split(/\s+/)[0] || '';
                  const smsDefaultAr = displayName
                    ? `مرحبا ${displayName}، سجّل مجاناً على Texiar: ${shortPromoUrl}`
                    : `مرحبا، سجّل مجاناً على Texiar لقطع الغيار: ${shortPromoUrl}`;
                  const smsDefaultFr = displayName
                    ? `Bonjour ${displayName}, inscrivez-vous gratuitement sur Texiar (pieces auto TN) : ${shortPromoUrl}`
                    : `Bonjour, inscrivez-vous gratuitement sur Texiar (pieces auto TN) : ${shortPromoUrl}`;
                  const isOptOut = p.status === 'do_not_contact';
                  const isDue = isDueFollowUp(p);
                  const noteVal = notesDrafts[p.id] ?? p.notes ?? '';
                  const sourceVal = sourceDrafts[p.id] ?? p.source ?? '';
                  const canPreRegister =
                    (pCat === 'ferraille' || pCat === 'dealer' || pCat === 'mechanic') &&
                    cleanDigits.length >= 8 &&
                    (pCat === 'mechanic' ? Boolean(onCreateMechanic) : Boolean(onCreateMerchant));
                  const phone8 = normalizePhone8(p.phone);
                  const isAlreadyListed = Boolean(phone8 && registeredPhoneSet.has(phone8));
                  return (
                    <tr
                      key={p.id}
                      className={`hover:bg-black/[0.015] dark:hover:bg-white/[0.02] ${
                        isOptOut ? 'opacity-70 bg-[#DC2626]/[0.025]' : isDue ? 'bg-[#FEF2F2]/40 dark:bg-[#DC2626]/[0.05]' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-1.5">
                          <span>{p.name}</span>
                          {isOptOut && <ShieldBan className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />}
                        </div>
                        <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                          {p.shopName} · {p.specialtyBrands}
                        </div>
                      </td>
                      <td className="py-3 px-3 space-y-1 min-w-[140px]">
                        <select
                          value={pCat}
                          onChange={(e) =>
                            updateProspectCategory(p.id, e.target.value as ProspectCategory)
                          }
                          className="w-full h-7 px-2 rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20] text-[11px] font-semibold cursor-pointer"
                        >
                          {CATEGORY_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {categoryLabel(c)}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={sourceVal}
                          onChange={(e) =>
                            setSourceDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          onBlur={() => {
                            if ((p.source ?? '') !== sourceVal) {
                              updateProspectSource(p.id, sourceVal);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                          placeholder={lang === 'ar' ? 'المصدر (FB/ميدان...)' : 'Source...'}
                          className="w-full h-6 px-2 rounded border border-[#E2E8F0] dark:border-white/[0.08] bg-transparent text-[10px] text-[#475569] dark:text-[#CBD5E1]"
                        />
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap space-y-1">
                        <div className="font-mono-tabular font-semibold" dir="ltr">
                          {p.phone}
                        </div>
                        <div className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
                          {p.governorate}
                        </div>
                        {(() => {
                          const ch = assessProspectContactChannel(p);
                          return (
                            <div className="space-y-1 pt-0.5">
                              <div
                                title={lang === 'ar' ? ch.hintAr : ch.hintFr}
                                className={`text-[10px] font-bold flex items-center gap-1 ${ch.toneClass}`}
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full bg-current shrink-0"
                                  aria-hidden="true"
                                />
                                <span>{lang === 'ar' ? ch.labelAr : ch.labelFr}</span>
                              </div>
                              <select
                                value={p.verifiedChannel || ''}
                                onChange={(e) =>
                                  updateProspectVerifiedChannel(
                                    p.id,
                                    e.target.value as VerifiedContactChannel | ''
                                  )
                                }
                                aria-label={
                                  lang === 'ar'
                                    ? 'تسجيل نتيجة وسيلة الاتصال'
                                    : 'Résultat du canal'
                                }
                                className="h-6 px-1.5 rounded border border-[#E2E8F0] dark:border-white/[0.1] bg-white dark:bg-[#1E1E20] text-[10px] text-[#334155] dark:text-[#CBD5E1] cursor-pointer"
                              >
                                <option value="">
                                  {lang === 'ar' ? 'تلقائي (غير مجرّب)' : 'Auto (non testé)'}
                                </option>
                                {VERIFIED_CHANNEL_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {lang === 'ar' ? opt.labelAr : opt.labelFr}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap space-y-1">
                        <input
                          type="date"
                          value={p.nextFollowUpDate || ''}
                          onChange={(e) => updateProspectFollowUp(p.id, e.target.value)}
                          className={`h-7 px-1.5 rounded-lg border text-[11px] font-mono-tabular bg-white dark:bg-[#1E1E20] ${
                            isDue
                              ? 'border-[#DC2626] text-[#B91C1C] dark:text-[#FCA5A5] font-bold'
                              : 'border-[#D4DBE4] dark:border-white/[0.12]'
                          }`}
                        />
                        {!isOptOut && p.status !== 'registered' && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => updateProspectFollowUp(p.id, addDaysDateStr(3))}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] hover:bg-[#0067C0]/15 cursor-pointer"
                            >
                              +3d
                            </button>
                            {p.nextFollowUpDate && (
                              <button
                                type="button"
                                onClick={() => updateProspectFollowUp(p.id, '')}
                                className="text-[10px] px-1.5 py-0.5 rounded text-[#64748B] hover:bg-black/[0.05] cursor-pointer"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 min-w-[145px]">
                        <input
                          type="text"
                          value={noteVal}
                          onChange={(e) =>
                            setNotesDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          onBlur={() => {
                            if ((p.notes ?? '') !== noteVal) {
                              updateProspectNotes(p.id, noteVal);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                          }}
                          placeholder={lang === 'ar' ? 'اكتب ملاحظة...' : 'Note rapide...'}
                          className="w-full h-7 px-2 rounded-lg border border-[#E2E8F0] dark:border-white/[0.1] bg-white/80 dark:bg-[#1E1E20] text-[11px]"
                        />
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <select
                          value={p.status}
                          onChange={(e) => updateProspectStatus(p.id, e.target.value as ProspectStatus)}
                          className={`h-7 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${statusColorClass(p.status)}`}
                        >
                          {STATUS_OPTIONS.map((st) => (
                            <option
                              key={st}
                              value={st}
                              className="text-[#1B1B1B] bg-white dark:bg-[#242424] dark:text-white"
                            >
                              {statusLabel(st)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                          {isOptOut ? (
                            <span className="h-7 px-2 inline-flex items-center gap-1 rounded-full text-[10px] font-bold border border-[#DC2626]/35 bg-[#DC2626]/10 text-[#B91C1C] dark:text-[#FCA5A5]">
                              <ShieldBan className="w-3 h-3" />
                              <span>{lang === 'ar' ? 'محظور مراسلة' : 'Opt-out'}</span>
                            </span>
                          ) : (
                            <>
                              {canPreRegister && (
                                <button
                                  type="button"
                                  disabled={isAlreadyListed}
                                  onClick={() => handlePreRegisterProspect(p)}
                                  aria-label={
                                    isAlreadyListed
                                      ? lang === 'ar'
                                        ? 'مسجّل مسبقاً'
                                        : 'Déjà enregistré'
                                      : lang === 'ar'
                                        ? 'تسجيل مبدئي بانتظار موافقة صاحبه'
                                        : 'Pré-inscrire en attente'
                                  }
                                  title={
                                    isAlreadyListed
                                      ? lang === 'ar'
                                        ? 'موجود مسبقاً في المنصة بنفس الرقم'
                                        : 'Déjà présent sur la plateforme'
                                      : lang === 'ar'
                                        ? 'تسجيل مبدئي في المنصة (بانتظار موافقة صاحبه)'
                                        : 'Pré-inscrire en brouillon (en attente)'
                                  }
                                  className={`h-7 w-7 inline-flex items-center justify-center rounded-full border transition-transform ${
                                    isAlreadyListed
                                      ? 'border-[#16A34A]/35 bg-[#16A34A]/10 text-[#16A34A] cursor-default'
                                      : 'border-[#0067C0]/40 bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/20 cursor-pointer hover:scale-105'
                                  }`}
                                >
                                  {isAlreadyListed ? (
                                    <Check className="w-3.5 h-3.5" />
                                  ) : (
                                    <UserPlus className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                              {canCall && (
                                <a
                                  href={waHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={() => {
                                    trackManualSend();
                                    if (p.status === 'new') updateProspectStatus(p.id, 'invited');
                                  }}
                                  aria-label={lang === 'ar' ? 'واتساب' : 'WhatsApp'}
                                  title={lang === 'ar' ? 'إرسال رسالة مخصّصة للفئة عبر واتساب' : 'Envoyer via WhatsApp'}
                                  className="h-7 w-7 inline-flex items-center justify-center rounded-full bg-[#16A34A] hover:bg-[#15803D] text-white shadow-xs transition-transform hover:scale-105"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  try {
                                    void navigator.clipboard?.writeText(personalizedMsg);
                                  } catch {
                                    // Ignore
                                  }
                                  setCopiedRowId(p.id);
                                  trackManualSend();
                                  if (p.status === 'new') updateProspectStatus(p.id, 'invited');
                                  window.setTimeout(
                                    () => setCopiedRowId((prev) => (prev === p.id ? null : prev)),
                                    1500
                                  );
                                }}
                                aria-label={lang === 'ar' ? 'نسخ الرسالة' : 'Copier'}
                                title={lang === 'ar' ? 'نسخ نص مخصّص ومنوّع للفئة' : 'Copier le message personnalisé'}
                                className="h-7 w-7 inline-flex items-center justify-center rounded-full border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-white cursor-pointer transition-transform hover:scale-105"
                              >
                                {copiedRowId === p.id ? (
                                  <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              {canCall && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const initialBody = smsDefaultFr;
                                    const inIframe = (() => {
                                      try {
                                        return window.self !== window.top;
                                      } catch {
                                        return true;
                                      }
                                    })();
                                    setSmsModal({
                                      prospectId: p.id,
                                      prospectStatus: p.status,
                                      name: p.name || p.shopName || smsTarget,
                                      phone: smsTarget,
                                      body: initialBody,
                                      copiedField: 'none',
                                      inIframe,
                                    });
                                    void copyTextSafe(initialBody).then((ok) => {
                                      if (!ok) return;
                                      setSmsModal((prev) =>
                                        prev && prev.prospectId === p.id
                                          ? { ...prev, copiedField: 'body' }
                                          : prev
                                      );
                                    });
                                  }}
                                  aria-label="SMS"
                                  title={
                                    lang === 'ar'
                                      ? 'إرسال SMS مباشر من شريحة هاتفك أو نسخه'
                                      : 'Envoyer un SMS depuis votre téléphone ou copier'
                                  }
                                  className="h-7 w-7 inline-flex items-center justify-center rounded-full border border-[#0284C7]/40 bg-[#0284C7]/10 text-[#0284C7] dark:text-[#7DD3FC] hover:bg-[#0284C7]/20 cursor-pointer transition-transform hover:scale-105"
                                >
                                  <MessageSquareText className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canCall && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const initLang: 'ar' | 'fr' = lang === 'fr' ? 'fr' : 'ar';
                                    setVoiceModal({
                                      prospectId: p.id,
                                      prospectStatus: p.status,
                                      category: pCat,
                                      name: p.name || p.shopName || smsTarget,
                                      shopName: p.shopName || '',
                                      governorate: p.governorate || '',
                                      phone: smsTarget,
                                      scriptLang: initLang,
                                      voice: initLang === 'fr' ? 'Kore' : 'Charon',
                                      script: buildOutreachVoiceScript(
                                        pCat,
                                        p.name || '',
                                        p.shopName || '',
                                        p.governorate || '',
                                        initLang
                                      ),
                                      generating: false,
                                      error: null,
                                      audioUrl: null,
                                      audioBlob: null,
                                      mimeType: 'audio/wav',
                                      copiedScript: false,
                                    });
                                  }}
                                  aria-label={lang === 'ar' ? 'رسالة صوتية' : 'Note vocale'}
                                  title={
                                    lang === 'ar'
                                      ? 'توليد فوكال دعائي بالذكاء الاصطناعي + سيناريو مكالمة'
                                      : "Générer une note vocale IA + script d'appel"
                                  }
                                  className="h-7 w-7 inline-flex items-center justify-center rounded-full border border-[#7C3AED]/40 bg-[#7C3AED]/10 text-[#7C3AED] dark:text-[#C4B5FD] hover:bg-[#7C3AED]/20 cursor-pointer transition-transform hover:scale-105"
                                >
                                  <Mic className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canCall && (
                                <a
                                  href={`tel:${smsTarget}`}
                                  target="_top"
                                  aria-label={lang === 'ar' ? 'اتصال مباشر' : 'Appeler'}
                                  title={lang === 'ar' ? 'اتصال مباشر' : 'Appeler'}
                                  className="h-7 w-7 inline-flex items-center justify-center rounded-full border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#242424] text-[#0067C0] dark:text-[#4CC2FF] transition-transform hover:scale-105"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                </a>
                              )}
                              <a
                                href={tgHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => {
                                  trackManualSend();
                                  if (p.status === 'new') updateProspectStatus(p.id, 'invited');
                                }}
                                aria-label="Telegram"
                                title={`Telegram ${liveSettings.telegram_handle}`}
                                className="h-7 w-7 inline-flex items-center justify-center rounded-full bg-[#0284C7] hover:bg-[#0369A1] text-white transition-transform hover:scale-105"
                              >
                                <Send className="w-3.5 h-3.5" />
                              </a>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => deleteProspect(p.id)}
                            aria-label={lang === 'ar' ? 'حذف' : 'Supprimer'}
                            title={lang === 'ar' ? 'حذف' : 'Supprimer'}
                            className="h-7 w-7 inline-flex items-center justify-center rounded-full text-[#B91C1C] dark:text-[#F87171] hover:bg-[#DC2626]/10 cursor-pointer transition-transform hover:scale-105"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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

      {/* Section 2: Multi-Category Rotating Templates + Collapsible AI FAQ Assistant */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className={`${showAiTester ? 'lg:col-span-7' : 'lg:col-span-12'} fluent-card rounded-2xl p-5 space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
              <Webhook className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span>
                {lang === 'ar'
                  ? 'قوالب الرسائل المخصّصة لكل فئة (تنويع تلقائي ضد الحظر)'
                  : 'Modèles par catégorie (rotation anti-blocage)'}
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className="btn-secondary !min-h-[30px] h-7 !px-2.5 text-[11px]"
            >
              <span>{showPreview ? (lang === 'ar' ? 'إخفاء المعاينة' : 'Masquer') : lang === 'ar' ? 'معاينة' : 'Aperçu'}</span>
            </button>
          </div>

          {/* Category Switcher */}
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORY_OPTIONS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setActiveTemplateCategory(cat);
                  setActiveVariantIdx(0);
                }}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                  activeTemplateCategory === cat
                    ? 'btn-crystal-active'
                    : 'btn-crystal-soft text-[#475569] dark:text-[#CBD5E1]'
                }`}
              >
                {categoryLabel(cat)} ({categoryTemplatesDraft[cat]?.length || 1})
              </button>
            ))}
          </div>

          {/* Variant Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            {activeCategoryVariants.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveVariantIdx(idx)}
                className={`h-7 px-2.5 rounded-md text-[11px] font-semibold border cursor-pointer ${
                  safeVariantIdx === idx
                    ? 'border-[#0067C0] bg-[#0067C0]/10 text-[#0067C0] dark:border-[#4CC2FF] dark:text-[#4CC2FF]'
                    : 'border-[#D4DBE4] dark:border-white/[0.1] text-[#5C5C5C] dark:text-[#A3A3A3]'
                }`}
              >
                {lang === 'ar' ? `نسخة #${idx + 1}` : `Variante #${idx + 1}`}
              </button>
            ))}
            <button
              type="button"
              onClick={handleAddTemplateVariant}
              className="h-7 px-2 rounded-md text-[11px] font-semibold border border-dashed border-[#0067C0]/45 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>{lang === 'ar' ? 'إضافة نسخة' : 'Variante'}</span>
            </button>
            {activeCategoryVariants.length > 1 && (
              <button
                type="button"
                onClick={handleDeleteActiveVariant}
                className="h-7 px-2 rounded-md text-[11px] text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'المتغيرات: {{name}} · {{shop}} · {{governorate}} · {{specialty}} · {{url}} · {{telegram}}'
                : 'Variables : {{name}} · {{shop}} · {{governorate}} · {{specialty}} · {{url}} · {{telegram}}'}
            </label>
            <textarea
              rows={5}
              value={activeCategoryVariants[safeVariantIdx] || ''}
              onChange={(e) => handleUpdateActiveVariant(e.target.value)}
              className="w-full p-3 text-xs leading-relaxed rounded-xl border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
            />
          </div>

          {showPreview && (
            <div className="p-3.5 rounded-xl border border-[#0284C7]/25 bg-[#0284C7]/[0.05] text-xs whitespace-pre-wrap leading-relaxed text-[#1B1B1B] dark:text-[#E5E7EB]">
              {renderInviteTemplate(activeCategoryVariants[safeVariantIdx] || '', sampleProspect)}
            </div>
          )}

          {/* Built-in Meta WhatsApp Cloud API Status */}
          <div className="p-3.5 rounded-xl border border-[#16A34A]/25 bg-[#16A34A]/[0.05] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-[#15803D] dark:text-[#4ADE80] inline-flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {waApiConfigured
                    ? lang === 'ar'
                      ? 'WhatsApp Cloud API متصل وجاهز للإرسال المباشر من السيرفر'
                      : 'WhatsApp Cloud API connecté'
                    : lang === 'ar'
                      ? 'الوضع اليدوي مفعل — WhatsApp Cloud API اختياري عند توفر المفاتيح'
                      : 'Mode manuel actif — WhatsApp Cloud API optionnel'}
                </span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-[11px] font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={useWaTemplate}
                  onChange={(e) => setUseWaTemplate(e.target.checked)}
                  className="w-3.5 h-3.5 accent-[#16A34A]"
                />
                <span>
                  {lang === 'ar'
                    ? 'استخدام قالب Meta معتمد (Template)'
                    : 'Utiliser un modèle Meta'}
                </span>
              </label>

              {useWaTemplate && (
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                  <input
                    type="text"
                    dir="ltr"
                    value={waTemplateName}
                    onChange={(e) => setWaTemplateName(e.target.value)}
                    placeholder="qita_merchant_invite"
                    className="flex-1 min-w-[140px] h-8 px-2.5 text-xs font-mono rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
                  />
                  <select
                    value={waTemplateLang}
                    onChange={(e) => setWaTemplateLang(e.target.value === 'fr' ? 'fr' : 'ar')}
                    className="h-8 px-2 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
                  >
                    <option value="ar">AR</option>
                    <option value="fr">FR</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'رابط Webhook اختياري (Make / Zapier / n8n)'
                : 'URL Webhook optionnelle'}
            </label>
            <input
              type="url"
              dir="ltr"
              value={webhookDraft}
              onChange={(e) => setWebhookDraft(e.target.value)}
              placeholder="https://hook.eu2.make.com/..."
              className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleSaveCategoryTemplates}
              className="btn-primary h-10 px-4 text-xs"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'ar' ? 'حفظ القوالب والإعدادات' : 'Enregistrer les modèles'}</span>
            </button>
            <button
              type="button"
              disabled={sendingBatch}
              onClick={handleSendBatch}
              className="btn-secondary h-10 px-4 text-xs disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>
                {sendingBatch
                  ? lang === 'ar'
                    ? 'جارٍ الإرسال...'
                    : 'Envoi...'
                  : `Send Batch (${counts.new})`}
              </span>
            </button>
            <button
              type="button"
              onClick={handleResetTemplates}
              className="btn-crystal-soft h-10 px-3 text-xs"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'ar' ? 'استعادة الافتراضي' : 'Réinitialiser'}</span>
            </button>
          </div>

          {batchNotice && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
                batchNotice.ok
                  ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
                  : 'border-[#DC2626]/30 bg-[#DC2626]/10 text-[#B91C1C] dark:text-[#FCA5A5]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{batchNotice.text}</span>
            </div>
          )}

          {snap.logs.length > 0 && (
            <div className="pt-3 border-t border-[#E2E8F0] dark:border-white/[0.08] space-y-2">
              <div className="text-[11px] font-bold text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar' ? 'سجل آخر الدفعات المرسلة' : 'Historique des lots'}
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {snap.logs.slice(0, 6).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-2 text-[11px] px-3 py-1.5 rounded-lg bg-black/[0.025] dark:bg-white/[0.04]"
                  >
                    <span className="font-mono-tabular">
                      {new Date(log.createdAt).toLocaleString(lang === 'ar' ? 'ar-TN' : 'fr-TN', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <span className="font-semibold">
                      {log.recipientsCount} {lang === 'ar' ? 'مستلم' : 'dest.'} · {log.channel}
                    </span>
                    <span
                      className={
                        log.deliveryStatus === 'sent'
                          ? 'text-[#0F7B0F] dark:text-[#6CCB5F] font-bold'
                          : log.deliveryStatus === 'failed'
                            ? 'text-[#B91C1C] dark:text-[#F87171] font-bold'
                            : 'text-[#B45309] dark:text-[#FBBF24] font-bold'
                      }
                    >
                      {log.deliveryStatus}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Section 3: Collapsible Built-in AI FAQ Assistant & System Prompt */}
        <div className={`${showAiTester ? 'lg:col-span-5' : 'lg:col-span-12'} fluent-card rounded-2xl p-5 flex flex-col gap-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span>
                {lang === 'ar'
                  ? 'المساعد الذكي وقواعد الردود (AI FAQ Bot)'
                  : 'Assistant IA & Règles FAQ'}
              </span>
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowAiTester((p) => !p)}
                className="btn-secondary !min-h-[30px] h-7 !px-2.5 text-[11px]"
              >
                <span>
                  {showAiTester
                    ? lang === 'ar'
                      ? 'إخفاء تجربة البوت'
                      : 'Masquer le bot'
                    : lang === 'ar'
                      ? 'فتح وتجربة البوت'
                      : 'Tester le bot'}
                </span>
                {showAiTester ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
              {showAiTester && (
                <button
                  type="button"
                  onClick={() => setShowFaqEditor((p) => !p)}
                  className="btn-secondary !min-h-[30px] h-7 !px-2.5 text-[11px]"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>{lang === 'ar' ? 'تحرير القواعد' : 'Règles'}</span>
                  {showFaqEditor ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              )}
            </div>
          </div>

          {showAiTester && (
            <>
          {/* Interactive Test Chat Box */}
          <div className="rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-[#F8FAFC]/80 dark:bg-[#18181B]/70 flex flex-col h-72 overflow-hidden">
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[#0067C0] text-white dark:bg-[#4CC2FF] dark:text-[#0B192C]'
                        : 'bg-white dark:bg-[#27272A] border border-[#E2E8F0] dark:border-white/[0.08] text-[#1B1B1B] dark:text-[#F4F4F5]'
                    }`}
                  >
                    {msg.text}
                  </div>
                  {msg.role === 'assistant' && msg.source && (
                    <span className="mt-1 px-1.5 text-[10px] text-[#64748B] dark:text-[#94A3B8] inline-flex items-center gap-1">
                      <Sparkles className="w-2.5 h-2.5" />
                      {msg.source === 'gemini' ? 'Gemini AI' : lang === 'ar' ? 'رد ذكي (قواعد المنصة)' : 'FAQ locale'}
                    </span>
                  )}
                </div>
              ))}
              {chatLoading && (
                <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] px-2">
                  {lang === 'ar' ? 'جارٍ إعداد الرد...' : 'Rédaction...'}
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <div className="px-2.5 pt-2 flex flex-wrap gap-1 border-t border-[#E2E8F0] dark:border-white/[0.08]">
              {(lang === 'ar'
                ? liveSettings.free_launch_mode !== false
                  ? ['التجربة المجانية شهرين؟', 'كيفاش نسجّل محلي؟', 'كيفاش نتواصل معاكم؟']
                  : ['قداش الاشتراك D17؟', 'كيفاش يخدم الـ Escrow؟', 'التجربة المجانية شهرين؟']
                : liveSettings.free_launch_mode !== false
                  ? ['Essai 2 mois gratuit ?', 'Comment s’inscrire ?', 'Contact direct ?']
                  : ['Tarif D17 ?', 'Comment marche Escrow ?', 'Essai 2 mois gratuit ?']
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => void handleSendChat(undefined, preset)}
                  className="text-[10px] px-2 py-1 rounded-md bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#0067C0]/10 text-[#334155] dark:text-[#CBD5E1] cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>

            <form onSubmit={(e) => void handleSendChat(e)} className="p-2 flex items-center gap-1.5">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={lang === 'ar' ? 'جرّب سؤال تاجر بالدارجة أو الفرنسية...' : 'Testez une question...'}
                className="flex-1 min-w-0 h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424]"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="btn-primary !min-h-[36px] h-9 !px-3 text-xs shrink-0 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>

          {/* Collapsible System Prompt + Editable FAQ Rules */}
          {showFaqEditor && (
            <div className="space-y-3 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08]">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                  System Prompt (Persona)
                </label>
                <textarea
                  rows={4}
                  dir="ltr"
                  value={systemPromptDraft}
                  onChange={(e) => setSystemPromptDraft(e.target.value)}
                  className="w-full p-2.5 text-[11px] font-mono rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
                />
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pe-1">
                {faqRulesDraft.map((rule) => (
                  <div
                    key={rule.id}
                    className="p-2.5 rounded-lg border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.015] dark:bg-white/[0.025] space-y-1.5"
                  >
                    <div className="text-[11px] font-bold text-[#0067C0] dark:text-[#4CC2FF]">
                      {rule.topic}
                    </div>
                    <textarea
                      rows={2}
                      value={rule.answerAr}
                      onChange={(e) => handleUpdateFaqRule(rule.id, { answerAr: e.target.value })}
                      className="w-full p-2 text-[11px] rounded border border-[#D4DBE4] dark:border-white/[0.1] bg-white dark:bg-[#1E1E20]"
                    />
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={rule.answerFr}
                      onChange={(e) => handleUpdateFaqRule(rule.id, { answerFr: e.target.value })}
                      className="w-full p-2 text-[11px] rounded border border-[#D4DBE4] dark:border-white/[0.1] bg-white dark:bg-[#1E1E20]"
                    />
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveAiConfig}
                  className="btn-primary !min-h-[34px] h-9 !px-3.5 text-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'حفظ قواعد البوت' : 'Sauvegarder'}</span>
                </button>
              </div>
              {settingsSavedMsg && (
                <div className="text-[11px] font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
                  {settingsSavedMsg}
                </div>
              )}
            </div>
          )}

          <a
            href={getTelegramUrl(liveSettings.telegram_handle)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-semibold text-[#0284C7] dark:text-[#7DD3FC] hover:underline inline-flex items-center gap-1"
          >
            <ExternalLink className="w-3 h-3" />
            <span>
              {lang === 'ar'
                ? `فتح قناة الدعم المباشر على تليغرام ${liveSettings.telegram_handle}`
                : `Ouvrir le support direct Telegram ${liveSettings.telegram_handle}`}
            </span>
          </a>
            </>
          )}
        </div>
      </section>

      {smsModal && (() => {
        const stats = countSmsSegments(smsModal.body);
        const shortPromoUrl = stripSmsProtocol(
          getPlatformShortUrl(liveSettings.custom_promo_url)
        );
        const landlineWarning = isTunisianLandline(smsModal.phone);
        const firstWord = smsModal.name.trim().split(/\s+/)[0] || '';
        const presetAr = firstWord
          ? `مرحبا ${firstWord}، سجّل مجاناً على Texiar: ${shortPromoUrl}`
          : `مرحبا، سجّل مجاناً على Texiar: ${shortPromoUrl}`;
        const presetFr = firstWord
          ? `Bonjour ${firstWord}, inscrivez-vous gratuitement sur Texiar : ${shortPromoUrl}`
          : `Bonjour, inscrivez-vous gratuitement sur Texiar : ${shortPromoUrl}`;
        const markSmsSent = () => {
          trackManualSend();
          if (smsModal.prospectStatus === 'new') {
            updateProspectStatus(smsModal.prospectId, 'invited');
            setSmsModal((prev) => (prev ? { ...prev, prospectStatus: 'invited' } : prev));
          }
        };
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
            onClick={() => setSmsModal(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-[#E2E8F0] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20] shadow-2xl p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#0284C7]/12 text-[#0284C7] dark:text-[#7DD3FC] flex items-center justify-center shrink-0">
                    <MessageSquareText className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-white truncate">
                      {lang === 'ar' ? `إرسال SMS إلى ${smsModal.name}` : `SMS à ${smsModal.name}`}
                    </h3>
                    <div
                      dir="ltr"
                      className="text-xs font-mono-tabular font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]"
                    >
                      {smsModal.phone}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSmsModal(null)}
                  aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
                  className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#5C5C5C] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {landlineWarning && (
                <div className="p-2.5 rounded-xl border border-[#DC2626]/30 bg-[#FEE2E2]/80 dark:bg-[#DC2626]/15 text-[11px] text-[#991B1B] dark:text-[#FCA5A5] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {lang === 'ar'
                      ? 'تنبيه: هذا رقم هاتف ثابت (Fixe) يبدأ بـ 7 ولا يستقبل SMS في تونس. استعمل الاتصال أو واتساب.'
                      : 'Attention : numéro fixe tunisien (7X) qui ne reçoit pas les SMS. Utilisez l’appel ou WhatsApp.'}
                  </span>
                </div>
              )}

              {smsModal.inIframe && (
                <div className="p-2.5 rounded-xl border border-[#D97706]/30 bg-[#FEF3C7]/70 dark:bg-[#D97706]/15 text-[11px] text-[#92400E] dark:text-[#FCD34D] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {lang === 'ar'
                      ? 'نافذة المعاينة قد تمنع فتح تطبيق الرسائل تلقائياً. تم نسخ النص لك — افتح الرابط المباشر على هاتفك أو الصق الرسالة في تطبيق Messages.'
                      : "L'aperçu peut bloquer l'ouverture de l'application SMS. Le texte est copié : ouvrez le site sur votre téléphone ou collez-le dans Messages."}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-black/[0.02] dark:bg-white/[0.03]">
                <span
                  dir="ltr"
                  className="text-xs font-mono-tabular font-bold text-[#1B1B1B] dark:text-white"
                >
                  {smsModal.phone}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void copyTextSafe(smsModal.phone).then((ok) => {
                      if (!ok) return;
                      setSmsModal((prev) => (prev ? { ...prev, copiedField: 'phone' } : prev));
                    });
                  }}
                  className="h-7 px-2.5 rounded-lg text-[11px] font-semibold border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#2A2A2D] inline-flex items-center gap-1 cursor-pointer"
                >
                  {smsModal.copiedField === 'phone' ? (
                    <Check className="w-3 h-3 text-[#16A34A]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>
                    {smsModal.copiedField === 'phone'
                      ? lang === 'ar'
                        ? 'تم النسخ'
                        : 'Copié'
                      : lang === 'ar'
                        ? 'نسخ الرقم'
                        : 'Copier n°'}
                  </span>
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSmsModal((prev) => (prev ? { ...prev, body: presetAr } : prev))}
                      className="h-6 px-2 rounded-md text-[10px] font-bold border border-[#D4DBE4] dark:border-white/[0.14] hover:bg-[#0284C7]/10 cursor-pointer"
                    >
                      {lang === 'ar' ? 'عربي (SMS واحد)' : 'AR (1 SMS)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSmsModal((prev) => (prev ? { ...prev, body: presetFr } : prev))}
                      className="h-6 px-2 rounded-md text-[10px] font-bold border border-[#D4DBE4] dark:border-white/[0.14] hover:bg-[#0284C7]/10 cursor-pointer"
                    >
                      Français
                    </button>
                  </div>
                  <span
                    className={`text-[10px] font-mono-tabular font-semibold ${
                      stats.parts > 1
                        ? 'text-[#B45309] dark:text-[#FBBF24]'
                        : 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                    }`}
                  >
                    {stats.chars} {lang === 'ar' ? 'حرف' : 'car.'} · {stats.parts} SMS
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={smsModal.body}
                  onChange={(e) =>
                    setSmsModal((prev) =>
                      prev ? { ...prev, body: e.target.value, copiedField: 'none' } : prev
                    )
                  }
                  className="w-full p-2.5 text-xs rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#141416] text-[#1B1B1B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
                />
                {smsModal.copiedField === 'body' && (
                  <div className="text-[11px] font-semibold text-[#0F7B0F] dark:text-[#6CCB5F] flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'ar'
                        ? 'تم نسخ نص الرسالة تلقائياً — جاهز للصق.'
                        : 'Texte copié automatiquement — prêt à coller.'}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <a
                  href={buildSmsHref(smsModal.phone, smsModal.body)}
                  target="_top"
                  onClick={() => {
                    void copyTextSafe(smsModal.body);
                    markSmsSent();
                  }}
                  className="h-9 px-3 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <MessageSquareText className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'فتح تطبيق الرسائل' : 'Ouvrir SMS'}</span>
                </a>
                <a
                  href={buildSmsHref(smsModal.phone)}
                  target="_top"
                  onClick={() => {
                    void copyTextSafe(smsModal.body);
                    markSmsSent();
                  }}
                  className="h-9 px-3 rounded-xl border border-[#0284C7]/40 bg-[#0284C7]/10 text-[#0284C7] dark:text-[#7DD3FC] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'فتح الرقم فقط (+نسخ النص)' : 'Ouvrir n° seul'}</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    void copyTextSafe(smsModal.body).then((ok) => {
                      if (!ok) return;
                      markSmsSent();
                      setSmsModal((prev) => (prev ? { ...prev, copiedField: 'body' } : prev));
                    });
                  }}
                  className="h-9 px-3 rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#2A2A2D] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'نسخ الرسالة' : 'Copier message'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void copyTextSafe(`${smsModal.phone}\n${smsModal.body}`).then((ok) => {
                      if (!ok) return;
                      markSmsSent();
                      setSmsModal((prev) => (prev ? { ...prev, copiedField: 'both' } : prev));
                    });
                  }}
                  className="h-9 px-3 rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#2A2A2D] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {smsModal.copiedField === 'both' ? (
                    <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {smsModal.copiedField === 'both'
                      ? lang === 'ar'
                        ? 'تم نسخ الكل'
                        : 'Tout copié'
                      : lang === 'ar'
                        ? 'نسخ الرقم + الرسالة'
                        : 'Copier n° + msg'}
                  </span>
                </button>
              </div>

              <div className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3] leading-relaxed">
                {lang === 'ar'
                  ? 'إذا ما تحلش تطبيق Messages على الحاسوب أو داخل المعاينة، استعمل زر WA أو تيليغرام أو افتح الموقع مباشرة على تاليفونك (qit-a-tn.ai.studio).'
                  : "Si Messages ne s'ouvre pas sur PC ou dans l'aperçu, utilisez WhatsApp/Telegram ou ouvrez qit-a-tn.ai.studio directement sur votre téléphone."}
              </div>
            </div>
          </div>
        );
      })()}

      {voiceModal && (() => {
        const wordCount = voiceModal.script.trim() ? voiceModal.script.trim().split(/\s+/).length : 0;
        const estSeconds = Math.max(5, Math.round(wordCount / 2.2));
        const rawFirstName = voiceModal.name.trim().split(/\s+/)[0] || '';
        const displayFirst =
          rawFirstName && !/^[+\d()-]+$/.test(rawFirstName)
            ? rawFirstName
            : voiceModal.shopName.trim();
        const safeNameSlug = (voiceModal.name || voiceModal.shopName || '')
          .trim()
          .replace(/[^\p{L}\p{N}_-]+/gu, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 32);
        const voiceFileName = `texiar-${safeNameSlug || voiceModal.prospectId.slice(0, 8)}.wav`;
        const waVoiceCaption =
          voiceModal.scriptLang === 'fr'
            ? `Bonjour${displayFirst ? ` ${displayFirst}` : ''}, je vous envoie une courte note vocale de la plateforme Texiar. Écoutez-la quand vous êtes libre.`
            : `عسلامة${displayFirst ? ` ${displayFirst}` : ''}، بعثتلك رسالة صوتية قصيرة من منصة تاكسيار — اسمعها كي تكون مرتاح.`;
        const waVoiceHref = getWhatsAppUrl(voiceModal.phone, waVoiceCaption);
        const triggerVoiceDownload = () => {
          if (!voiceModal.audioUrl) return;
          const a = document.createElement('a');
          a.href = voiceModal.audioUrl;
          a.download = voiceFileName;
          document.body.appendChild(a);
          a.click();
          a.remove();
        };
        const markVoiceSent = () => {
          trackManualSend();
          if (voiceModal.prospectStatus === 'new') {
            updateProspectStatus(voiceModal.prospectId, 'invited');
            setVoiceModal((prev) => (prev ? { ...prev, prospectStatus: 'invited' } : prev));
          }
        };
        const handleGenerateVoice = async () => {
          if (!adminToken) {
            setVoiceModal((prev) =>
              prev
                ? {
                    ...prev,
                    error:
                      lang === 'ar'
                        ? 'يرجى تسجيل دخول الإدارة أولاً لتوليد الفوكال الصوتي.'
                        : "Connectez-vous en tant qu'admin pour générer la note vocale.",
                  }
                : prev
            );
            return;
          }
          setVoiceModal((prev) =>
            prev
              ? { ...prev, generating: true, error: null, audioUrl: null, audioBlob: null }
              : prev
          );
          try {
            const resp = await fetch('/api/outreach-voice', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${adminToken}`,
              },
              body: JSON.stringify({
                script: voiceModal.script,
                lang: voiceModal.scriptLang,
                voice: voiceModal.voice,
              }),
            });
            const data = (await resp.json()) as {
              ok?: boolean;
              audioBase64?: string;
              mimeType?: string;
              error?: string;
            };
            if (!resp.ok || !data.ok || !data.audioBase64) {
              const errMsg =
                data.error === 'GEMINI_NOT_CONFIGURED'
                  ? lang === 'ar'
                    ? 'خدمة توليد الصوت غير مفعلة على الخادم حالياً.'
                    : 'Service TTS non configuré.'
                  : data.error === 'ADMIN_AUTH_REQUIRED'
                    ? lang === 'ar'
                      ? 'انتهت جلسة الإدارة — يرجى إعادة تسجيل الدخول.'
                      : 'Session admin expirée — reconnectez-vous.'
                    : data.error === 'SCRIPT_TOO_SHORT'
                      ? lang === 'ar'
                        ? 'النص قصير جداً.'
                        : 'Texte trop court.'
                      : data.error || (lang === 'ar' ? 'تعذر توليد الصوت.' : 'Échec de génération.');
              setVoiceModal((prev) =>
                prev ? { ...prev, generating: false, error: errMsg } : prev
              );
              return;
            }
            const mime = data.mimeType || 'audio/wav';
            const blob = base64ToBlob(data.audioBase64, mime);
            const url = URL.createObjectURL(blob);
            setVoiceModal((prev) =>
              prev && prev.prospectId === voiceModal.prospectId
                ? { ...prev, generating: false, audioUrl: url, audioBlob: blob, mimeType: mime, error: null }
                : prev
            );
          } catch (err) {
            setVoiceModal((prev) =>
              prev
                ? {
                    ...prev,
                    generating: false,
                    error:
                      err instanceof Error
                        ? err.message
                        : lang === 'ar'
                          ? 'خطأ في الاتصال بالخادم.'
                          : 'Erreur réseau.',
                  }
                : prev
            );
          }
        };
        const handleShareVoice = async () => {
          if (!voiceModal.audioBlob) return;
          const file = new File([voiceModal.audioBlob], voiceFileName, {
            type: voiceModal.mimeType || 'audio/wav',
          });
          if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
            try {
              await navigator.share({
                files: [file],
                title: `Texiar — ${voiceModal.name || voiceModal.shopName}`,
                text: waVoiceCaption,
              });
              markVoiceSent();
              return;
            } catch {
              // User cancelled or share unsupported
            }
          }
          // Fallback: trigger download
          if (voiceModal.audioUrl) {
            triggerVoiceDownload();
            markVoiceSent();
          }
        };
        const switchScriptLang = (nextLang: 'ar' | 'fr') => {
          setVoiceModal((prev) =>
            prev
              ? {
                  ...prev,
                  scriptLang: nextLang,
                  voice: nextLang === 'fr' ? 'Kore' : 'Charon',
                  script: buildOutreachVoiceScript(
                    prev.category,
                    prev.name,
                    prev.shopName,
                    prev.governorate,
                    nextLang
                  ),
                  error: null,
                }
              : prev
          );
        };
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
            onClick={() => setVoiceModal(null)}
          >
            <div
              className="w-full max-w-lg rounded-2xl border border-[#E2E8F0] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20] shadow-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#7C3AED]/12 text-[#7C3AED] dark:text-[#C4B5FD] flex items-center justify-center shrink-0">
                    <Volume2 className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-white truncate">
                      {lang === 'ar'
                        ? `فوكال دعائي وسيناريو مكالمة — ${voiceModal.name}`
                        : `Note vocale IA & script — ${voiceModal.name}`}
                    </h3>
                    <div
                      dir="ltr"
                      className="text-xs font-mono-tabular font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]"
                    >
                      {voiceModal.phone}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setVoiceModal(null)}
                  aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
                  className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#5C5C5C] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => switchScriptLang('ar')}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                      voiceModal.scriptLang === 'ar'
                        ? 'bg-[#7C3AED] text-white border-[#7C3AED]'
                        : 'border-[#D4DBE4] dark:border-white/[0.14] text-[#475569] dark:text-[#CBD5E1]'
                    }`}
                  >
                    {lang === 'ar' ? 'دارجة تونسية' : 'Arabe TN'}
                  </button>
                  <button
                    type="button"
                    onClick={() => switchScriptLang('fr')}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
                      voiceModal.scriptLang === 'fr'
                        ? 'bg-[#7C3AED] text-white border-[#7C3AED]'
                        : 'border-[#D4DBE4] dark:border-white/[0.14] text-[#475569] dark:text-[#CBD5E1]'
                    }`}
                  >
                    Français
                  </button>
                </div>
                <select
                  value={voiceModal.voice}
                  onChange={(e) =>
                    setVoiceModal((prev) =>
                      prev ? { ...prev, voice: e.target.value as TtsVoiceOption } : prev
                    )
                  }
                  aria-label={lang === 'ar' ? 'اختيار الصوت' : 'Voix'}
                  className="h-7 px-2 rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#141416] text-[11px] font-semibold"
                >
                  {TTS_VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {lang === 'ar' ? v.ar : v.fr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
                  <span className="font-semibold">
                    {lang === 'ar' ? 'سيناريو جاهز (مكالمة أو فوكال):' : "Script d'appel / note vocale :"}
                  </span>
                  <span className="font-mono-tabular">
                    ~{estSeconds}s · {voiceModal.script.length}/700
                  </span>
                </div>
                <textarea
                  rows={4}
                  maxLength={700}
                  dir={voiceModal.scriptLang === 'ar' ? 'rtl' : 'ltr'}
                  value={voiceModal.script}
                  onChange={(e) =>
                    setVoiceModal((prev) =>
                      prev ? { ...prev, script: e.target.value, copiedScript: false } : prev
                    )
                  }
                  className="w-full p-3 text-xs leading-relaxed rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#141416] text-[#1B1B1B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
                />
              </div>

              {voiceModal.error && (
                <div className="p-2.5 rounded-xl border border-[#DC2626]/30 bg-[#DC2626]/10 text-[11px] font-semibold text-[#B91C1C] dark:text-[#FCA5A5] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{voiceModal.error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={voiceModal.generating}
                  onClick={() => void handleGenerateVoice()}
                  className="sm:col-span-2 h-9 px-3 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {voiceModal.generating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {voiceModal.generating
                      ? lang === 'ar'
                        ? 'جارٍ توليد الصوت...'
                        : 'Génération...'
                      : lang === 'ar'
                        ? 'توليد الفوكال بالذكاء الاصطناعي'
                        : 'Générer note vocale IA'}
                  </span>
                </button>
                <a
                  href={`tel:${voiceModal.phone}`}
                  target="_top"
                  onClick={() => markVoiceSent()}
                  className="h-9 px-3 rounded-xl border border-[#0067C0]/40 bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'اتصال الآن' : 'Appeler'}</span>
                </a>
              </div>

              {voiceModal.audioUrl && (
                <div className="p-3 rounded-xl border border-[#7C3AED]/25 bg-[#7C3AED]/[0.06] space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-[#5B21B6] dark:text-[#DDD6FE] truncate">
                      {lang === 'ar' ? `ملف باسم العميل:` : `Fichier nommé :`} {voiceFileName}
                    </span>
                  </div>
                  <audio controls src={voiceModal.audioUrl} className="w-full h-9" />
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={waVoiceHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        triggerVoiceDownload();
                        markVoiceSent();
                      }}
                      className="flex-1 min-w-[150px] h-8 px-3 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-[11px] font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'ar' ? 'فتح واتساب العميل' : 'Ouvrir WhatsApp client'}
                      </span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleShareVoice()}
                      className="h-8 px-3 rounded-lg border border-[#16A34A]/40 bg-[#16A34A]/10 hover:bg-[#16A34A]/15 text-[#15803D] dark:text-[#86EFAC] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'ar' ? 'مشاركة مباشرة' : 'Partager'}
                      </span>
                    </button>
                    <a
                      href={voiceModal.audioUrl}
                      download={voiceFileName}
                      onClick={() => markVoiceSent()}
                      className="h-8 px-3 rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#2A2A2D] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'تحميل الملف' : 'Télécharger'}</span>
                    </a>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#5C5C5C] dark:text-[#A3A3A3]">
                    {lang === 'ar'
                      ? 'الواتساب لا يسمح بإرفاق الملف الصوتي تلقائياً داخل الرابط: على الهاتف اضغط «مشاركة مباشرة»، أو اضغط «فتح واتساب العميل» وسيُحفظ الملف باسمه لتُرفقه مباشرة داخل المحادثة.'
                      : 'WhatsApp ne permet pas de joindre un audio automatiquement via un lien : utilisez « Partager » sur mobile, ou « Ouvrir WhatsApp client » puis joignez le fichier téléchargé à son nom.'}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    void copyTextSafe(voiceModal.script).then((ok) => {
                      if (!ok) return;
                      setVoiceModal((prev) => (prev ? { ...prev, copiedScript: true } : prev));
                    });
                  }}
                  className="text-[11px] font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  {voiceModal.copiedScript ? (
                    <Check className="w-3 h-3 text-[#16A34A]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>
                    {voiceModal.copiedScript
                      ? lang === 'ar'
                        ? 'تم نسخ السيناريو'
                        : 'Script copié'
                      : lang === 'ar'
                        ? 'نسخ نص السيناريو'
                        : 'Copier le script'}
                  </span>
                </button>
                <span className="text-[10px] text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'بلاش مصروف اتصالات (0 دينار)' : '0 DT de télécom'}
                </span>
              </div>
            </div>
          </div>
        );
      })()}

      <QrInviteCardModal open={showQrModal} onClose={() => setShowQrModal(false)} lang={lang} />
    </div>
  );
};
