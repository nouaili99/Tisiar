import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Megaphone,
  MessageCircle,
  MessageSquareText,
  Mic,
  Phone,
  RotateCcw,
  Send,
  Share2,
  Shuffle,
  SlidersHorizontal,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
import { TELEGRAM_DIAG_BOT_URL } from '../config/appConfig';
import { getSafeTelegramGroupUrl, useAppSettings } from '../context/SettingsContext';
import {
  OutreachSnapshot,
  ProspectCategory,
  ProspectRecord,
  VERIFIED_CHANNEL_OPTIONS,
  VerifiedContactChannel,
  addProspect,
  assessProspectContactChannel,
  buildProspectWhatsAppUrl,
  getCategoryTemplateVariant,
  getOutreachSnapshot,
  incrementDailySendCount,
  renderInviteTemplate,
  subscribeOutreach,
  updateProspectStatus,
  updateProspectVerifiedChannel,
} from '../services/outreachService';
import { getPlatformShortUrl } from '../services/shortLinkService';
import { Language } from '../types/marketplace';
import { AdminDailyPromoCard } from './AdminDailyPromoCard';
import {
  CURATED_TUNISIA_FB_TARGETS,
  CuratedGroupTarget,
  FB_POSTED_STORAGE_KEY,
} from './AdminFacebookGroupsTab';

interface AdminSimpleDailyModeProps {
  lang: Language;
  merchantsTotal: number;
  verifiedMerchants: number;
  pendingMerchantsCount: number;
  mechanicsTotal: number;
  pendingMechanicsCount: number;
  requestsTotal: number;
  openRequestsCount: number;
  quotesTotal: number;
  outreachNewCount: number;
  fbGroupsCount: number;
  fbGroupsPostedCount: number;
  playbookDoneCount: number;
  playbookTotalSteps: number;
  adminToken?: string | null;
  onOpenPlaybook: () => void;
  onJumpToTab: (
    tab:
      | 'owner_hub'
      | 'ferraille'
      | 'mechanics'
      | 'outreach_ai'
      | 'fb_groups'
      | 'platform_settings'
  ) => void;
  onOpenTechnicalSpace: () => void;
}

const DAILY_STORAGE_KEY = 'texiar_simple_daily_v2';
const DAILY_FIVE_KEY = 'texiar_daily_five_v1';
const DAILY_FIVE_GOAL = 5;
const LAUNCH_START_KEY = 'texiar_launch_start_date_v1';
const FREE_LAUNCH_DAYS = 60;
const DAILY_FB_GOAL = 3;

interface DailyState {
  date: string;
  fbPostedToday: number;
  promoCopiedCount: number;
  outreachDone: boolean;
  briefingSent: boolean;
}

interface DailyFiveState {
  date: string;
  ids: string[];
  contactedIds: string[];
  skippedIds: string[];
}

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function isPreloadedLeadId(id: string): boolean {
  return /^lead_(fer|mech)_/.test(id);
}

function hasCallablePhone(raw: string): boolean {
  return (raw || '').replace(/\D/g, '').length >= 8;
}

function pickDailyFiveIds(
  prospects: ProspectRecord[],
  excludeIds: Set<string>,
  needed: number
): string[] {
  const candidates = prospects.filter(
    (p) => p.status === 'new' && hasCallablePhone(p.phone) && !excludeIds.has(p.id)
  );
  // Real/user-added/Telegram/platform prospects always come first
  const realPool = candidates.filter((p) => !isPreloadedLeadId(p.id));
  const starterPool = candidates.filter((p) => isPreloadedLeadId(p.id));
  // Balance starter pool across merchants (ferraille/dealer) and mechanics
  const starterMerchants = starterPool.filter((p) => p.category !== 'mechanic');
  const starterMechanics = starterPool.filter((p) => p.category === 'mechanic');
  const interleavedStarter: ProspectRecord[] = [];
  const maxLen = Math.max(starterMerchants.length, starterMechanics.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (starterMerchants[i]) interleavedStarter.push(starterMerchants[i]);
    if (starterMechanics[i]) interleavedStarter.push(starterMechanics[i]);
  }
  return [...realPool, ...interleavedStarter].slice(0, Math.max(0, needed)).map((p) => p.id);
}

function readDailyFiveState(): DailyFiveState {
  const today = getTodayKey();
  if (typeof window === 'undefined') {
    return { date: today, ids: [], contactedIds: [], skippedIds: [] };
  }
  try {
    const raw = window.localStorage.getItem(DAILY_FIVE_KEY);
    if (!raw) return { date: today, ids: [], contactedIds: [], skippedIds: [] };
    const parsed = JSON.parse(raw) as Partial<DailyFiveState>;
    const skippedIds = Array.isArray(parsed.skippedIds) ? parsed.skippedIds.map(String) : [];
    if (parsed.date !== today) {
      // Carry previous day's uncontacted ids into skippedIds? No, keep only already-skipped so new days always advance
      return { date: today, ids: [], contactedIds: [], skippedIds };
    }
    return {
      date: today,
      ids: Array.isArray(parsed.ids) ? parsed.ids.map(String) : [],
      contactedIds: Array.isArray(parsed.contactedIds) ? parsed.contactedIds.map(String) : [],
      skippedIds,
    };
  } catch {
    return { date: today, ids: [], contactedIds: [], skippedIds: [] };
  }
}

function categoryBadgeLabel(cat: ProspectCategory | undefined, isAr: boolean): string {
  switch (cat) {
    case 'dealer':
      return isAr ? 'محل قطع جديدة' : 'Pièces neuves';
    case 'mechanic':
      return isAr ? 'ورشة ميكانيك' : 'Atelier';
    case 'buyer':
      return isAr ? 'حريف' : 'Client';
    case 'facebook_group':
      return isAr ? 'مجموعة' : 'Groupe';
    default:
      return isAr ? 'محل فيراي' : 'Ferraille';
  }
}

function readLaunchStartDate(): string {
  const today = getTodayKey();
  if (typeof window === 'undefined') return today;
  try {
    const existing = window.localStorage.getItem(LAUNCH_START_KEY);
    if (existing && /^\d{4}-\d{2}-\d{2}$/.test(existing)) return existing;
    window.localStorage.setItem(LAUNCH_START_KEY, today);
    return today;
  } catch {
    return today;
  }
}

function computeLaunchDay(startDate: string): { dayNumber: number; daysRemaining: number } {
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const todayMs = Date.parse(`${getTodayKey()}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(todayMs)) {
    return { dayNumber: 1, daysRemaining: FREE_LAUNCH_DAYS - 1 };
  }
  const diffDays = Math.max(0, Math.floor((todayMs - startMs) / 86400000));
  const dayNumber = Math.min(FREE_LAUNCH_DAYS, diffDays + 1);
  const daysRemaining = Math.max(0, FREE_LAUNCH_DAYS - dayNumber);
  return { dayNumber, daysRemaining };
}

function readDailyState(): DailyState {
  const today = getTodayKey();
  if (typeof window === 'undefined') {
    return { date: today, fbPostedToday: 0, promoCopiedCount: 0, outreachDone: false, briefingSent: false };
  }
  try {
    const raw = window.localStorage.getItem(DAILY_STORAGE_KEY);
    if (!raw) {
      return { date: today, fbPostedToday: 0, promoCopiedCount: 0, outreachDone: false, briefingSent: false };
    }
    const parsed = JSON.parse(raw) as Partial<DailyState>;
    if (parsed.date !== today) {
      return { date: today, fbPostedToday: 0, promoCopiedCount: 0, outreachDone: false, briefingSent: false };
    }
    return {
      date: today,
      fbPostedToday: Number(parsed.fbPostedToday) || 0,
      promoCopiedCount: Number(parsed.promoCopiedCount) || 0,
      outreachDone: Boolean(parsed.outreachDone),
      briefingSent: Boolean(parsed.briefingSent),
    };
  } catch {
    return { date: today, fbPostedToday: 0, promoCopiedCount: 0, outreachDone: false, briefingSent: false };
  }
}

function readPostedMap(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(FB_POSTED_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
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
}

export const AdminSimpleDailyMode: React.FC<AdminSimpleDailyModeProps> = ({
  lang,
  merchantsTotal,
  verifiedMerchants,
  pendingMerchantsCount,
  mechanicsTotal,
  pendingMechanicsCount,
  requestsTotal,
  openRequestsCount,
  quotesTotal,
  outreachNewCount,
  fbGroupsCount,
  fbGroupsPostedCount,
  playbookDoneCount,
  playbookTotalSteps,
  adminToken = null,
  onOpenPlaybook,
  onJumpToTab,
  onOpenTechnicalSpace,
}) => {
  const { settings } = useAppSettings();
  const baseShortUrl = getPlatformShortUrl(settings.custom_promo_url);
  const isFreeLaunch = settings.free_launch_mode !== false;
  const isAr = lang === 'ar';
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;

  const [daily, setDaily] = useState<DailyState>(() => readDailyState());
  const [outreachSnap, setOutreachSnap] = useState<OutreachSnapshot>(() => getOutreachSnapshot());
  const [dailyFiveState, setDailyFiveState] = useState<DailyFiveState>(() => readDailyFiveState());
  const [copiedDailyId, setCopiedDailyId] = useState<string | null>(null);
  const [postedMap, setPostedMap] = useState<Record<string, string>>(() => readPostedMap());
  const [launchStartDate, setLaunchStartDate] = useState<string>(() => readLaunchStartDate());
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [syncingTg, setSyncingTg] = useState(false);
  const [sendingBriefing, setSendingBriefing] = useState(false);
  const [partnerType, setPartnerType] = useState<'merchant' | 'mechanic'>('merchant');
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(true);
  const [savingReminder, setSavingReminder] = useState(false);

  useEffect(() => subscribeOutreach(setOutreachSnap), []);

  useEffect(() => {
    try {
      window.localStorage.setItem(DAILY_FIVE_KEY, JSON.stringify(dailyFiveState));
    } catch {
      // Ignore storage errors
    }
  }, [dailyFiveState]);

  // Populate or refill today's 5 customers whenever the day changes or outreach list updates
  useEffect(() => {
    const today = getTodayKey();
    const byId = new Map(outreachSnap.prospects.map((p) => [p.id, p]));
    const isSameDay = dailyFiveState.date === today;
    const keptIds = isSameDay
      ? dailyFiveState.ids.filter((id) => {
          const rec = byId.get(id);
          return Boolean(rec);
        })
      : [];

    if (isSameDay && keptIds.length >= DAILY_FIVE_GOAL) return;
    if (isSameDay && keptIds.length === dailyFiveState.ids.length && keptIds.length > 0) {
      // Check if there are still extra unpicked candidates to top up to 5
      const exclude = new Set([
        ...keptIds,
        ...dailyFiveState.contactedIds,
        ...dailyFiveState.skippedIds,
      ]);
      const extra = pickDailyFiveIds(outreachSnap.prospects, exclude, DAILY_FIVE_GOAL - keptIds.length);
      if (extra.length === 0) return;
      setDailyFiveState((prev) => ({
        ...prev,
        date: today,
        ids: [...keptIds, ...extra].slice(0, DAILY_FIVE_GOAL),
      }));
      return;
    }

    const exclude = new Set([
      ...keptIds,
      ...(isSameDay ? dailyFiveState.contactedIds : []),
      ...dailyFiveState.skippedIds,
    ]);
    let picked = pickDailyFiveIds(outreachSnap.prospects, exclude, DAILY_FIVE_GOAL - keptIds.length);
    let nextSkipped = dailyFiveState.skippedIds;
    if (keptIds.length === 0 && picked.length === 0 && dailyFiveState.skippedIds.length > 0) {
      // Pool exhausted under skippedIds: reset skip history and pick fresh new prospects if any exist
      const freshExclude = new Set(isSameDay ? dailyFiveState.contactedIds : []);
      picked = pickDailyFiveIds(outreachSnap.prospects, freshExclude, DAILY_FIVE_GOAL);
      nextSkipped = [];
    }
    const nextIds = [...keptIds, ...picked].slice(0, DAILY_FIVE_GOAL);
    const changed =
      !isSameDay ||
      nextIds.length !== dailyFiveState.ids.length ||
      nextIds.some((id, idx) => id !== dailyFiveState.ids[idx]) ||
      nextSkipped.length !== dailyFiveState.skippedIds.length;
    if (changed) {
      setDailyFiveState({
        date: today,
        ids: nextIds,
        contactedIds: isSameDay ? dailyFiveState.contactedIds : [],
        skippedIds: nextSkipped,
      });
    }
  }, [outreachSnap.prospects, dailyFiveState]);

  const dailyFiveProspects = useMemo(() => {
    const byId = new Map(outreachSnap.prospects.map((p) => [p.id, p]));
    return dailyFiveState.ids
      .map((id) => byId.get(id))
      .filter((p): p is ProspectRecord => Boolean(p));
  }, [outreachSnap.prospects, dailyFiveState.ids]);

  const dailyFiveContactedSet = useMemo(() => {
    const s = new Set(dailyFiveState.contactedIds);
    for (const p of dailyFiveProspects) {
      if (p.status !== 'new') s.add(p.id);
    }
    return s;
  }, [dailyFiveState.contactedIds, dailyFiveProspects]);

  const dailyFiveDoneCount = useMemo(
    () => dailyFiveProspects.filter((p) => dailyFiveContactedSet.has(p.id)).length,
    [dailyFiveProspects, dailyFiveContactedSet]
  );

  const dailyFiveHasPreloaded = useMemo(
    () => dailyFiveProspects.some((p) => isPreloadedLeadId(p.id)),
    [dailyFiveProspects]
  );

  const dailyFiveProgressPct =
    dailyFiveProspects.length > 0
      ? Math.round((dailyFiveDoneCount / dailyFiveProspects.length) * 100)
      : 0;

  useEffect(() => {
    if (
      dailyFiveProspects.length > 0 &&
      dailyFiveDoneCount >= dailyFiveProspects.length &&
      !daily.outreachDone
    ) {
      setDaily((prev) => ({ ...prev, date: getTodayKey(), outreachDone: true }));
    }
  }, [dailyFiveDoneCount, dailyFiveProspects.length, daily.outreachDone]);

  const markDailyProspectContacted = (prospect: ProspectRecord, countAsSend = true) => {
    if (prospect.status === 'new') {
      updateProspectStatus(prospect.id, 'invited');
    }
    if (countAsSend && !dailyFiveContactedSet.has(prospect.id)) {
      incrementDailySendCount(1);
    }
    setDailyFiveState((prev) => ({
      ...prev,
      date: getTodayKey(),
      contactedIds: prev.contactedIds.includes(prospect.id)
        ? prev.contactedIds
        : [...prev.contactedIds, prospect.id],
    }));
  };

  const handleRotateDailyFive = () => {
    const today = getTodayKey();
    const skippedSet = new Set([
      ...dailyFiveState.skippedIds,
      ...dailyFiveState.ids,
    ]);
    const contactedSet = new Set(dailyFiveState.contactedIds);
    const exclude = new Set([...skippedSet, ...contactedSet]);
    let nextIds = pickDailyFiveIds(outreachSnap.prospects, exclude, DAILY_FIVE_GOAL);
    let nextSkipped = Array.from(skippedSet);
    if (nextIds.length === 0) {
      nextIds = pickDailyFiveIds(outreachSnap.prospects, contactedSet, DAILY_FIVE_GOAL);
      nextSkipped = [];
    }
    if (nextIds.length === 0) {
      flash(
        isAr
          ? 'ما فماش عملاء جدد آخرين توا — أضف أرقام أو اسحب مسجّلي تليغرام.'
          : 'Aucun autre nouveau contact disponible pour le moment.',
        false
      );
      return;
    }
    setDailyFiveState({
      date: today,
      ids: nextIds,
      contactedIds: [],
      skippedIds: nextSkipped,
    });
    flash(
      isAr
        ? `تم تحديث القائمة بـ ${nextIds.length} عملاء جدد لليوم.`
        : `${nextIds.length} nouveaux clients sélectionnés.`
    );
  };

  const handleOpenVoiceForDailyProspect = (prospectId: string) => {
    try {
      window.sessionStorage.setItem('texiar_pending_voice_id', prospectId);
    } catch {
      // Ignore storage errors
    }
    onJumpToTab('outreach_ai');
    window.setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent('texiar:open-outreach-voice', { detail: { prospectId } })
      );
    }, 80);
  };

  const handleCopyDailyMessage = async (prospect: ProspectRecord, idx: number) => {
    const cat: ProspectCategory = prospect.category || 'ferraille';
    const tpl = getCategoryTemplateVariant(outreachSnap, cat, idx);
    const rendered = renderInviteTemplate(tpl, prospect);
    const ok = await copyTextSafe(rendered);
    if (ok) {
      setCopiedDailyId(prospect.id);
      window.setTimeout(() => setCopiedDailyId((cur) => (cur === prospect.id ? null : cur)), 2000);
      flash(
        isAr
          ? `تم نسخ الرسالة المخصّصة لـ «${prospect.name}».`
          : `Message personnalisé copié pour « ${prospect.name} ».`
      );
    }
  };

  useEffect(() => {
    if (!adminToken) return;
    let active = true;
    fetch('/api/owner/daily-reminder', {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { enabled?: boolean } | null) => {
        if (active && typeof d?.enabled === 'boolean') setReminderEnabled(d.enabled);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [adminToken]);

  const flash = (text: string, ok = true) => {
    setFeedback({ ok, text });
    window.setTimeout(() => setFeedback((cur) => (cur?.text === text ? null : cur)), 5000);
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(daily));
    } catch {
      // Ignore storage errors
    }
  }, [daily]);

  const { dayNumber, daysRemaining } = useMemo(
    () => computeLaunchDay(launchStartDate),
    [launchStartDate]
  );

  const totalPosted50 = useMemo(
    () => CURATED_TUNISIA_FB_TARGETS.filter((t) => Boolean(postedMap[t.id])).length,
    [postedMap]
  );

  const nextGroup: CuratedGroupTarget | null = useMemo(
    () => CURATED_TUNISIA_FB_TARGETS.find((t) => !postedMap[t.id]) ?? null,
    [postedMap]
  );

  const pendingReviewTotal = pendingMerchantsCount + pendingMechanicsCount;

  // 4 core daily tasks tracked cleanly in one bar
  const task1Done = daily.fbPostedToday >= DAILY_FB_GOAL || !nextGroup;
  const task2Done = daily.promoCopiedCount >= 1;
  const task3Done = pendingReviewTotal === 0;
  const task4Done = daily.outreachDone;
  const completedCount =
    (task1Done ? 1 : 0) + (task2Done ? 1 : 0) + (task3Done ? 1 : 0) + (task4Done ? 1 : 0);
  const progressPct = Math.round((completedCount / 4) * 100);

  const buildPromoPost = (opts: {
    region: string;
    pitchGoal: 'merchants' | 'mechanics' | 'buyers' | 'mixed';
    utmSource: string;
  }): string => {
    const autoRegUrl = `${TELEGRAM_DIAG_BOT_URL}?start=${encodeURIComponent(opts.utmSource)}`;
    const clubUrl = getSafeTelegramGroupUrl(settings.telegram_group_url);
    const freeLine = isFreeLaunch
      ? `✅ التسجيل مجاني 100% خلال فترة الإطلاق (باقي ${daysRemaining} يوم من العرض المجاني).`
      : '✅ مقارنة شفافة بين التجار الموثقين في 24 ولاية.';

    const intro =
      opts.pitchGoal === 'merchants'
        ? `عسلامة أصحاب محلات قطع الغيار والفيراي في ${opts.region} 👋🚗\nعلى منصة Texiar توصلك طلبات حقيقية بالصورة ورقم الشاسي مباشرة على تاليفونك بلا وسيط.`
        : opts.pitchGoal === 'mechanics'
          ? `تحية طيبة لورشات الميكانيك والديانوستيك في ${opts.region} 🔧\nسجّل ورشتك في دليل Texiar باش يلقاوك الحرفاء بسهولة وتطلب أي قطعة في ثواني.`
          : `تلوّج على قطعة غيار لسيارتك في ${opts.region} ولا تحب تعرف العطب قبل ما تمشي للميكانيكي؟ 🚗🔧\nابعت تصويرة ولا فوكال على Texiar ووصلك الرد والعروض من محلات موثقة في كامل تونس.`;

    return `${intro}\n${freeLine}\n🔗 المنصة: ${baseShortUrl}\n⚡ تسجيل تلقائي وتشخيص فوري بضغطة وحدة: ${autoRegUrl}${
      clubUrl ? `\n👥 Groupe texiar: ${clubUrl}` : ''
    }`;
  };

  const handleCopyAndOpenNextGroup = async (target: CuratedGroupTarget) => {
    const post = buildPromoPost({
      region: isAr ? target.regionLabelAr : target.regionLabelFr,
      pitchGoal: target.pitchGoal,
      utmSource: target.utmSource,
    });
    await copyTextSafe(post);

    const nextMap = { ...postedMap, [target.id]: getTodayKey() };
    setPostedMap(nextMap);
    try {
      window.localStorage.setItem(FB_POSTED_STORAGE_KEY, JSON.stringify(nextMap));
    } catch {
      // Ignore storage errors
    }

    setDaily((prev) => ({
      ...prev,
      date: getTodayKey(),
      fbPostedToday: prev.fbPostedToday + 1,
    }));

    flash(
      isAr
        ? `تم نسخ الإشهار لـ «${target.titleAr}» — اعمل لصق (Paste) ثم نشر في فيسبوك.`
        : `Post copié pour « ${target.titleFr} » — collez puis publiez sur Facebook.`
    );
  };

  const handleCopyDailyCampaignAd = async () => {
    const cycle: Array<{ goal: 'merchants' | 'mechanics' | 'buyers'; labelAr: string; labelFr: string; tag: string }> = [
      { goal: 'merchants', labelAr: 'تجار الفيراي وقطع الغيار', labelFr: 'Vendeurs de pièces', tag: 'camp_merchants' },
      { goal: 'mechanics', labelAr: 'ورشات الميكانيك', labelFr: 'Ateliers mécanique', tag: 'camp_mechanics' },
      { goal: 'buyers', labelAr: 'أصحاب السيارات', labelFr: 'Conducteurs', tag: 'camp_buyers' },
    ];
    const picked = cycle[daily.promoCopiedCount % cycle.length];
    const post = buildPromoPost({
      region: isAr ? 'كامل ولايات تونس' : 'toute la Tunisie',
      pitchGoal: picked.goal,
      utmSource: picked.tag,
    });
    await copyTextSafe(post);
    setDaily((prev) => ({
      ...prev,
      date: getTodayKey(),
      promoCopiedCount: prev.promoCopiedCount + 1,
    }));
    flash(
      isAr
        ? `إشهار جاهز لـ «${picked.labelAr}» تنسخ! حطه في فيسبوك أو واتساب ستاتو أو تليغرام.`
        : `Annonce prête pour « ${picked.labelFr} » copiée !`
    );
  };

  const handleReset50Campaign = () => {
    setPostedMap({});
    try {
      window.localStorage.removeItem(FB_POSTED_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setDaily((prev) => ({ ...prev, fbPostedToday: 0 }));
    flash(isAr ? 'تم تصفير عداد الـ 50 مجموعة لحملة جديدة.' : 'Compteur des 50 groupes réinitialisé.');
  };

  const handleResetLaunchClock = () => {
    const today = getTodayKey();
    setLaunchStartDate(today);
    try {
      window.localStorage.setItem(LAUNCH_START_KEY, today);
    } catch {
      // Ignore storage errors
    }
    flash(isAr ? 'تم ضبط بداية فترة الـ 60 يوم المجانية من اليوم.' : 'Période de 60 jours redémarrée aujourd’hui.');
  };

  const handleSyncTelegramLeads = async () => {
    if (!adminToken) {
      flash(
        isAr
          ? 'اضغط «تأكيد Google» بالأعلى أولاً باش تنجم تسحب مسجّلي تليغرام.'
          : 'Connectez-vous en admin Google pour importer les inscrits Telegram.',
        false
      );
      return;
    }
    setSyncingTg(true);
    try {
      const res = await fetch('/api/telegram/leads', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        leads?: Array<{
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
      const seen = new Set<string>();
      for (const p of existing) {
        const digits = p.phone.replace(/\D/g, '');
        if (digits.length >= 7) seen.add(`ph:${digits}`);
        seen.add(`raw:${p.phone.trim().toLowerCase()}`);
        const match = p.notes?.match(/tg_(\d+)/);
        if (match) seen.add(`tg:${match[1]}`);
      }
      let added = 0;
      for (const lead of leads) {
        const sid = String(lead.senderId || '').trim();
        const digits = String(lead.phone || '').replace(/\D/g, '');
        const user = String(lead.username || '').replace(/^@+/, '').trim();
        const contact = lead.phone ? lead.phone.trim() : user ? `@${user}` : sid ? `tg:${sid}` : '';
        if (!contact) continue;
        if (
          (sid && seen.has(`tg:${sid}`)) ||
          (digits.length >= 7 && seen.has(`ph:${digits}`)) ||
          seen.has(`raw:${contact.toLowerCase()}`)
        ) {
          continue;
        }
        addProspect({
          name: (lead.firstName || (user ? `@${user}` : 'عميل تليغرام')).slice(0, 120),
          shopName: lead.source && lead.source !== 'telegram_direct' ? lead.source : 'تليغرام',
          phone: contact.slice(0, 120),
          governorate: 'تونس',
          specialtyBrands: 'Toutes marques',
          category: 'buyer',
          source: lead.source || 'telegram',
          notes: `مسجّل تلقائياً عبر بوت ${lead.roleBot || 'diag'}${user ? ` (@${user})` : ''}${sid ? ` [tg_${sid}]` : ''}`,
        });
        if (sid) seen.add(`tg:${sid}`);
        if (digits.length >= 7) seen.add(`ph:${digits}`);
        seen.add(`raw:${contact.toLowerCase()}`);
        added += 1;
      }
      flash(
        added > 0
          ? isAr
            ? `ممتاز! دخل ${added} عميل جديد من تليغرام مباشرة لقائمتك.`
            : `${added} nouveau(x) inscrit(s) Telegram importé(s).`
          : leads.length === 0
            ? isAr
              ? 'ما فماش مسجّلين جدد في بوت تليغرام توا.'
              : 'Aucun nouvel inscrit Telegram pour le moment.'
            : isAr
              ? `كل مسجّلي تليغرام (${leads.length}) موجودين مسبقاً في قائمتك.`
              : `Tous les inscrits Telegram (${leads.length}) sont déjà dans la liste.`
      );
    } catch {
      flash(
        isAr ? 'تعذّر سحب المسجلين توا — عاود جرب بعد شوية.' : 'Impossible de synchroniser les leads Telegram.',
        false
      );
    } finally {
      setSyncingTg(false);
    }
  };

  const handleSendDailyBriefing = async () => {
    if (!adminToken) {
      flash(
        isAr
          ? 'اضغط «تأكيد Google» بالأعلى أولاً لإرسال التقرير على تليغرام.'
          : 'Connectez-vous en admin Google pour envoyer le briefing Telegram.',
        false
      );
      return;
    }
    setSendingBriefing(true);
    try {
      const snap = getOutreachSnapshot().prospects;
      const res = await fetch('/api/owner/briefing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          channel: 'telegram',
          telegramHandle: settings.telegram_handle || '@Katounsi',
          snapshot: {
            requestsTotal,
            openRequests: openRequestsCount,
            openNoQuotes: openRequestsCount,
            merchantsTotal,
            verifiedMerchants,
            pendingMerchants: pendingMerchantsCount,
            mechanicsTotal,
            pendingMechanics: pendingMechanicsCount,
            quotesTotal,
            fbGroupsCount,
            fbGroupsPosted: fbGroupsPostedCount,
            outreachTotal: snap.length,
            outreachRegistered: snap.filter((p) => p.status === 'registered').length,
            gapGovernorates: [],
          },
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setDaily((prev) => ({ ...prev, date: getTodayKey(), briefingSent: true }));
      flash(isAr ? 'تبعتلك تقرير اليوم على تليغرام بنجاح!' : 'Rapport du jour envoyé sur Telegram !');
    } catch {
      flash(
        isAr ? 'تعذّر إرسال التقرير على تليغرام توا — ثبت الإعدادات التقنية.' : 'Échec d’envoi du rapport Telegram.',
        false
      );
    } finally {
      setSendingBriefing(false);
    }
  };

  const handleToggleDailyReminder = async () => {
    if (!adminToken) {
      flash(
        isAr
          ? 'اضغط «تأكيد Google» بالأعلى أولاً لتفعيل أو إيقاف التذكير اليومي.'
          : 'Connectez-vous en admin Google pour régler le rappel quotidien.',
        false
      );
      return;
    }
    const nextVal = !reminderEnabled;
    setSavingReminder(true);
    try {
      const res = await fetch('/api/owner/daily-reminder', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ enabled: nextVal }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setReminderEnabled(nextVal);
      flash(
        nextVal
          ? isAr
            ? 'تم تفعيل التذكير اليومي التلقائي على تليغرام (كل يوم 9:00 صباحاً بتوقيت تونس).'
            : 'Rappel quotidien activé sur Telegram (9h00 Tunis).'
          : isAr
            ? 'تم إيقاف التذكير اليومي التلقائي على تليغرام.'
            : 'Rappel quotidien désactivé.'
      );
    } catch {
      flash(isAr ? 'تعذّر حفظ إعداد التذكير اليومي.' : 'Échec de mise à jour du rappel.', false);
    } finally {
      setSavingReminder(false);
    }
  };

  const foundingPartnerText = useMemo(() => {
    const autoRegUrl = `${TELEGRAM_DIAG_BOT_URL}?start=${
      partnerType === 'merchant' ? 'partner_merchant_60d' : 'partner_mechanic_60d'
    }`;
    if (partnerType === 'mechanic') {
      return `عسلامة خويا الأسطى 🔧\nقاعدين نلمّو في أول 20 ورشة شريكة في منصة Texiar التونسية — تسجيلك معانا مجاني 100% كـ «ورشة مؤسسة» لمدة ${FREE_LAUNCH_DAYS} يوم (باقي ${daysRemaining} يوم من العرض).\nالحرفاء يلقاو ورشتك مباشرة وتنجم تطلب أي قطعة غيار بالصورة ولا رقم الشاسي.\n🔗 المنصة: ${baseShortUrl}\n⚡ تسجيل سريع بضغطة وحدة: ${autoRegUrl}`;
    }
    return `عسلامة خويا 👋🚗\nقاعدين نلمّو في أول 20 محل قطع غيار وفيراي كـ «شريك مؤسّس» في منصة Texiar التونسية — تسجيلك مجاني 100% لمدة ${FREE_LAUNCH_DAYS} يوم بلا اشتراك ولا عمولة (باقي ${daysRemaining} يوم من العرض).\nتوصلك طلبات حقيقية بالصورة ورقم الشاسي مباشرة على تاليفونك.\n🔗 المنصة: ${baseShortUrl}\n⚡ تسجيل سريع بضغطة وحدة: ${autoRegUrl}`;
  }, [partnerType, daysRemaining, baseShortUrl]);

  const handleCopyPartnerInvite = async () => {
    await copyTextSafe(foundingPartnerText);
    flash(
      partnerType === 'merchant'
        ? isAr
          ? 'تم نسخ عرض «التاجر المؤسّس» — ابعثه مباشرة لأي صاحب فيراي أو محل!'
          : 'Invitation « Partenaire vendeur » copiée !'
        : isAr
          ? 'تم نسخ عرض «الورشة المؤسّسة» — ابعثه مباشرة لأي ميكانيكي!'
          : 'Invitation « Atelier partenaire » copiée !'
    );
  };

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* 60-Day Free Launch & Today's Progress Banner */}
      <div className="fluent-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
              <span>
                {isAr
                  ? `فترة الإطلاق المجانية: اليوم ${dayNumber} من ${FREE_LAUNCH_DAYS}`
                  : `Lancement gratuit : Jour ${dayNumber} / ${FREE_LAUNCH_DAYS}`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-[#0F7B0F] dark:text-[#6CCB5F]">
                {isAr ? `باقي ${daysRemaining} يوم مجاني` : `${daysRemaining} j restants`}
              </span>
              <button
                type="button"
                onClick={handleResetLaunchClock}
                title={isAr ? 'أعد ضبط بداية الـ 60 يوم من اليوم' : 'Redémarrer les 60 jours aujourd’hui'}
                className="text-[11px] font-medium text-[#5C5C5C] dark:text-[#A3A3A3] hover:underline cursor-pointer"
              >
                {isAr ? '(تعديل البداية)' : '(réinitialiser)'}
              </button>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {isAr ? 'مهامي اليومية والحملات الإشهارية' : 'Mes tâches du jour & campagnes'}
            </h2>
            <p className="text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
              {completedCount === 4
                ? isAr
                  ? 'يعطيك الصحة! كمّلت كل مهام اليوم — تنجم تسكّر وتكمّل نهارك مرتاح.'
                  : 'Bravo ! Toutes vos tâches quotidiennes sont terminées.'
                : isAr
                  ? 'كل مهمة عندها زر واحد يفي بالغرض مباشرة. الأمور التقنية محفوظة في المساحة الأخرى.'
                  : 'Un seul bouton par tâche. Tous les réglages techniques sont rangés dans l’autre espace.'}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="text-center px-3.5 py-2 rounded-xl bg-black/[0.04] dark:bg-white/[0.06]">
              <div
                className={`text-lg font-bold tabular-nums leading-none ${
                  completedCount === 4
                    ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                    : 'text-[#0067C0] dark:text-[#4CC2FF]'
                }`}
              >
                {completedCount}/4
              </div>
              <div className="text-[10px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3] mt-1">
                {isAr ? 'إنجاز اليوم' : 'Aujourd’hui'}
              </div>
            </div>
          </div>
        </div>

        <div className="h-2.5 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              completedCount === 4 ? 'bg-[#0F7B0F] dark:bg-[#6CCB5F]' : 'bg-[#0067C0] dark:bg-[#4CC2FF]'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Calm 3-Number Launch Pulse */}
        <div className="grid grid-cols-3 gap-3 pt-1">
          <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] px-3.5 py-2.5 text-center">
            <div className="text-xl font-bold tabular-nums text-[#1B1B1B] dark:text-white leading-tight">
              {verifiedMerchants}
            </div>
            <div className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
              {isAr ? 'تجار موثّقين' : 'Vendeurs vérifiés'}
            </div>
          </div>
          <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] px-3.5 py-2.5 text-center">
            <div className="text-xl font-bold tabular-nums text-[#1B1B1B] dark:text-white leading-tight">
              {mechanicsTotal}
            </div>
            <div className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
              {isAr ? 'ورشات ميكانيك' : 'Ateliers'}
            </div>
          </div>
          <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] px-3.5 py-2.5 text-center">
            <div className="text-xl font-bold tabular-nums text-[#0067C0] dark:text-[#4CC2FF] leading-tight">
              {openRequestsCount}
            </div>
            <div className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
              {isAr ? 'طلبات مفتوحة' : 'Demandes ouvertes'}
            </div>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-semibold flex items-center justify-between gap-2 ${
            feedback.ok
              ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
              : 'border-[#D13438]/30 bg-[#D13438]/10 text-[#A4262C] dark:text-[#FF99A4]'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline cursor-pointer shrink-0"
          >
            {isAr ? 'إغلاق' : 'Fermer'}
          </button>
        </div>
      )}

      {/* Daily AI Promo Poster & Copy Studio */}
      <AdminDailyPromoCard
        lang={lang}
        daysRemaining={daysRemaining}
        baseShortUrl={baseShortUrl}
        adminToken={adminToken}
      />

      {/* Daily 5 New Customers to Contact */}
      <section className="fluent-card rounded-2xl p-5 space-y-4 border border-[#0067C0]/20">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
              <Users className="w-4 h-4 shrink-0" />
              <span>
                {isAr
                  ? `عملاء اليوم (${dailyFiveDoneCount}/${dailyFiveProspects.length || DAILY_FIVE_GOAL})`
                  : `Clients du jour (${dailyFiveDoneCount}/${dailyFiveProspects.length || DAILY_FIVE_GOAL})`}
              </span>
            </div>
            <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {dailyFiveProspects.length > 0 && dailyFiveDoneCount >= dailyFiveProspects.length
                ? isAr
                  ? 'يعطيك الصحة! راسلت 5 عملاء جدد اليوم'
                  : 'Bravo ! Vos 5 contacts du jour sont faits'
                : isAr
                  ? '5 عملاء جدد جاهزين تراسلهم اليوم'
                  : '5 nouveaux clients prêts à contacter aujourd’hui'}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRotateDailyFive}
              className="h-8 px-3 rounded-lg border border-[#CBD5E1] dark:border-white/[0.15] bg-white dark:bg-[#242424] hover:border-[#0067C0] text-[11px] font-bold text-[#1B1B1B] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 shrink-0" />
              <span>{isAr ? 'بدّل بـ 5 آخرين' : 'Changer les 5'}</span>
            </button>
            <button
              type="button"
              onClick={() => onJumpToTab('outreach_ai')}
              className="h-8 px-3 rounded-lg text-[11px] font-bold text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{isAr ? 'كل القائمة' : 'Voir tout'}</span>
              <ArrowIcon className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>

        <div className="h-1.5 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              dailyFiveProspects.length > 0 && dailyFiveDoneCount >= dailyFiveProspects.length
                ? 'bg-[#0F7B0F] dark:bg-[#6CCB5F]'
                : 'bg-[#0067C0] dark:bg-[#4CC2FF]'
            }`}
            style={{ width: `${dailyFiveProgressPct}%` }}
          />
        </div>

        {dailyFiveProspects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] dark:border-white/[0.15] p-4 text-center space-y-2">
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {isAr
                ? 'ما فماش عملاء جدد غير مراسلين حالياً. أضف أرقام جديدة أو اسحب مسجّلي تليغرام.'
                : 'Aucun nouveau contact non contacté pour le moment.'}
            </p>
            <button
              type="button"
              onClick={() => onJumpToTab('outreach_ai')}
              className="h-9 px-4 rounded-xl bg-[#0067C0] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              <span>{isAr ? 'افتح قائمة العملاء لإضافة أرقام' : 'Ajouter des contacts'}</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-white/[0.08] rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] overflow-hidden">
            {dailyFiveProspects.map((p, idx) => {
              const cat: ProspectCategory = p.category || 'ferraille';
              const isDone = dailyFiveContactedSet.has(p.id);
              const tpl = getCategoryTemplateVariant(outreachSnap, cat, idx);
              const waHref = buildProspectWhatsAppUrl(p, tpl);
              const telDigits = p.phone.replace(/\D/g, '');
              const telHref = `tel:${telDigits.length === 8 ? `+216${telDigits}` : p.phone.replace(/\s+/g, '')}`;
              const isStarter = isPreloadedLeadId(p.id);

              return (
                <div
                  key={p.id}
                  className={`px-3.5 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 transition-colors ${
                    isDone
                      ? 'bg-[#0F7B0F]/[0.04]'
                      : 'bg-white dark:bg-[#1E1E20] hover:bg-black/[0.015] dark:hover:bg-white/[0.02]'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-mono-tabular font-bold text-[#0067C0] dark:text-[#4CC2FF]">
                        {idx + 1}.
                      </span>
                      <span className="text-sm font-bold text-[#1B1B1B] dark:text-white truncate">
                        {p.name}
                      </span>
                      {isDone && (
                        <span className="text-[10px] font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
                          {isAr ? 'تمّ ✓' : 'Fait ✓'}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
                      <span>{categoryBadgeLabel(cat, isAr)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{p.governorate}</span>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr" className="font-mono-tabular font-semibold text-[#1B1B1B] dark:text-[#D4D4D4]">
                        {p.phone}
                      </span>
                      {(() => {
                        const ch = assessProspectContactChannel(p);
                        return (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              title={isAr ? ch.hintAr : ch.hintFr}
                              className={`font-bold inline-flex items-center gap-1 ${ch.toneClass}`}
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-current shrink-0"
                                aria-hidden="true"
                              />
                              <span>{isAr ? ch.labelAr : ch.labelFr}</span>
                            </span>
                            <select
                              value={p.verifiedChannel || ''}
                              onChange={(e) =>
                                updateProspectVerifiedChannel(
                                  p.id,
                                  e.target.value as VerifiedContactChannel | ''
                                )
                              }
                              aria-label={
                                isAr ? 'تسجيل نتيجة الاتصال' : 'Résultat du canal'
                              }
                              className="h-5 px-1 rounded border border-[#E2E8F0] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[10px] text-[#334155] dark:text-[#CBD5E1] cursor-pointer"
                            >
                              <option value="">
                                {isAr ? 'سجّل النتيجة...' : 'Résultat...'}
                              </option>
                              {VERIFIED_CHANNEL_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {isAr ? opt.labelAr : opt.labelFr}
                                </option>
                              ))}
                            </select>
                          </>
                        );
                      })()}
                      {isStarter && !p.verifiedChannel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#9A6700] dark:text-[#FCD34D]">
                            {isAr ? 'دليل مبدئي' : 'Annuaire initial'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Small circular contact actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => markDailyProspectContacted(p, true)}
                      title={isAr ? 'مراسلة واتساب' : 'WhatsApp'}
                      aria-label={isAr ? `واتساب ${p.name}` : `WhatsApp ${p.name}`}
                      className="h-8 w-8 rounded-full bg-[#25D366] hover:bg-[#1EBE5D] text-white inline-flex items-center justify-center transition-transform hover:scale-105"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleOpenVoiceForDailyProspect(p.id)}
                      title={isAr ? 'رسالة صوتية باسمه' : 'Note vocale IA'}
                      aria-label={isAr ? `رسالة صوتية ${p.name}` : `Note vocale ${p.name}`}
                      className="h-8 w-8 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white inline-flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
                    >
                      <Mic className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyDailyMessage(p, idx)}
                      title={isAr ? 'نسخ الرسالة' : 'Copier le message'}
                      aria-label={isAr ? `نسخ رسالة ${p.name}` : `Copier message ${p.name}`}
                      className="h-8 w-8 rounded-full border border-[#CBD5E1] dark:border-white/[0.15] bg-white dark:bg-[#242424] hover:border-[#0067C0] text-[#475569] dark:text-[#CBD5E1] inline-flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
                    >
                      {copiedDailyId === p.id ? (
                        <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <a
                      href={telHref}
                      target="_top"
                      onClick={() => markDailyProspectContacted(p, true)}
                      title={isAr ? 'اتصال هاتفي' : 'Appeler'}
                      aria-label={isAr ? `اتصال ${p.name}` : `Appeler ${p.name}`}
                      className="h-8 w-8 rounded-full border border-[#0067C0]/35 bg-[#0067C0]/10 hover:bg-[#0067C0]/15 text-[#0067C0] dark:text-[#4CC2FF] inline-flex items-center justify-center transition-transform hover:scale-105"
                    >
                      <Phone className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => markDailyProspectContacted(p, false)}
                      disabled={isDone}
                      title={isDone ? (isAr ? 'تمت المراسلة' : 'Déjà fait') : isAr ? 'علّم كتمّ' : 'Marquer fait'}
                      aria-label={isAr ? `تعليم ${p.name} كتمّ` : `Marquer ${p.name} fait`}
                      className={`h-8 w-8 rounded-full border inline-flex items-center justify-center transition-colors ${
                        isDone
                          ? 'border-[#0F7B0F] bg-[#0F7B0F] text-white'
                          : 'border-[#CBD5E1] dark:border-white/[0.15] bg-white dark:bg-[#242424] hover:border-[#0F7B0F] text-[#5C5C5C] dark:text-[#CBD5E1] cursor-pointer'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <p className="text-[11px] leading-relaxed text-[#5C5C5C] dark:text-[#A3A3A3]">
          {dailyFiveHasPreloaded
            ? isAr
              ? 'النظام يبدأ بأرقامك الحقيقية ومسجّلي تليغرام أولاً، ويكمّل الباقي من الدليل المبدئي (ثبّت الرقم قبل ما تتوقّع رد). كل يوم تتجدد القائمة تلقائياً.'
              : 'Les contacts réels et inscrits Telegram passent en premier, puis l’annuaire initial complète les 5 places.'
            : isAr
              ? 'كل الـ 5 عملاء اليوم من أرقامك المضافة أو مسجّلي المنصة وتليغرام.'
              : 'Les 5 contacts du jour proviennent de vos ajouts, du site ou de Telegram.'}
        </p>
      </section>

      {/* 1-Button-Per-Task Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* TASK 1: Next Facebook Group of 50 */}
        <section
          className={`fluent-card rounded-2xl p-5 flex flex-col justify-between gap-4 border ${
            task1Done ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/[0.025]' : 'border-[#1877F2]/25'
          }`}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-[#1877F2] dark:text-[#60A5FA]">
                <Share2 className="w-4 h-4" />
                <span>{isAr ? `1 · نشر فيسبوك (${Math.min(daily.fbPostedToday, DAILY_FB_GOAL)}/${DAILY_FB_GOAL} اليوم)` : `1 · Groupes FB (${Math.min(daily.fbPostedToday, DAILY_FB_GOAL)}/${DAILY_FB_GOAL})`}</span>
              </div>
              <span className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3] tabular-nums">
                {totalPosted50}/{CURATED_TUNISIA_FB_TARGETS.length}
              </span>
            </div>
            <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {nextGroup
                ? isAr
                  ? nextGroup.titleAr
                  : nextGroup.titleFr
                : isAr
                  ? 'كمّلت الـ 50 مجموعة كاملة!'
                  : 'Les 50 groupes sont faits !'}
            </h3>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {nextGroup
                ? isAr
                  ? `${nextGroup.regionLabelAr} — ينسخلك الإشهار ويفتح البحث (بعدها الصق وانشر).`
                  : `${nextGroup.regionLabelFr} — copie le post et ouvre Facebook.`
                : isAr
                  ? 'تنجم تبدأ دورة إشهار جديدة على نفس المجموعات.'
                  : 'Vous pouvez lancer une nouvelle tournée.'}
            </p>
          </div>
          {nextGroup ? (
            <a
              href={`https://www.facebook.com/search/groups/?q=${encodeURIComponent(nextGroup.searchQuery)}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void handleCopyAndOpenNextGroup(nextGroup)}
              className="h-11 px-4 rounded-xl bg-[#1877F2] hover:bg-[#166FE5] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <ExternalLink className="w-4 h-4 shrink-0" />
              <span>{isAr ? 'انسخ الإشهار وافتح فيسبوك' : 'Copier & ouvrir FB'}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={handleReset50Campaign}
              className="h-11 px-4 rounded-xl bg-[#0F7B0F] hover:bg-[#0C660C] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>{isAr ? 'ابدأ دورة جديدة (50 مجموعة)' : 'Nouvelle tournée'}</span>
            </button>
          )}
        </section>

        {/* TASK 2: Daily Ad Campaign Copy */}
        <section
          className={`fluent-card rounded-2xl p-5 flex flex-col justify-between gap-4 border ${
            task2Done ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/[0.025]' : 'border-[#E2E8F0] dark:border-white/[0.1]'
          }`}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
                <Megaphone className="w-4 h-4" />
                <span>{isAr ? '2 · حملة إشهار اليوم' : '2 · Annonce du jour'}</span>
              </div>
              {task2Done && <Check className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F]" />}
            </div>
            <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {isAr ? 'نسخ إعلان جاهز (فيسبوك / ستاتو واتساب / تليغرام)' : 'Copier une annonce prête à partager'}
            </h3>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {isAr
                ? `يبدّللك بين إعلان التجار والورشات وأصحاب السيارات (نسخت ${daily.promoCopiedCount} اليوم).`
                : `Alterne vendeurs, garages et conducteurs (${daily.promoCopiedCount} copiée(s) aujourd’hui).`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyDailyCampaignAd()}
            className="h-11 px-4 rounded-xl bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] dark:text-[#0B192C] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Copy className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'انسخ إعلان الحملة الآن' : 'Copier l’annonce'}</span>
          </button>
        </section>

        {/* TASK 3: Approve Pending Accounts */}
        <section
          className={`fluent-card rounded-2xl p-5 flex flex-col justify-between gap-4 border ${
            task3Done ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/[0.025]' : 'border-[#D13438]/35'
          }`}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div
                className={`inline-flex items-center gap-2 text-xs font-bold ${
                  task3Done ? 'text-[#0F7B0F] dark:text-[#6CCB5F]' : 'text-[#D13438] dark:text-[#FF99A4]'
                }`}
              >
                <Building2 className="w-4 h-4" />
                <span>{isAr ? '3 · مراجعة الحسابات الجديدة' : '3 · Comptes à valider'}</span>
              </div>
              {task3Done && <Check className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F]" />}
            </div>
            <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {task3Done
                ? isAr
                  ? 'ما فما حتى حساب معلّق توا'
                  : 'Aucun compte en attente'
                : isAr
                  ? `${pendingMerchantsCount} محلات فيراي · ${pendingMechanicsCount} ورشات`
                  : `${pendingMerchantsCount} ferraille(s) · ${pendingMechanicsCount} atelier(s)`}
            </h3>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {task3Done
                ? isAr
                  ? 'كل المحلات والورشات الحالية تمت مراجعتها.'
                  : 'Tous les pros sont à jour.'
                : isAr
                  ? 'خذني مباشرة للمكان اللي فيه الموافقة في نقرة وحدة.'
                  : 'Ouvre directement la ligne à valider.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onJumpToTab(pendingMerchantsCount > 0 ? 'ferraille' : 'mechanics')}
            className={`h-11 px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              task3Done
                ? 'border border-[#CBD5E1] dark:border-white/[0.15] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-white hover:border-[#0067C0]'
                : 'bg-[#D13438] hover:bg-[#B4272B] text-white'
            }`}
          >
            <span>
              {task3Done
                ? isAr
                  ? 'افتح قائمة المحلات والورشات'
                  : 'Voir l’annuaire'
                : isAr
                  ? 'وافق على الحسابات مباشرة'
                  : 'Valider maintenant'}
            </span>
            <ArrowIcon className="w-4 h-4 shrink-0" />
          </button>
        </section>

        {/* TASK 4: Outreach & Contacts */}
        <section
          className={`fluent-card rounded-2xl p-5 flex flex-col justify-between gap-4 border ${
            task4Done ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/[0.025]' : 'border-[#E2E8F0] dark:border-white/[0.1]'
          }`}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
                <MessageSquareText className="w-4 h-4" />
                <span>{isAr ? '4 · استقطاب العملاء (SMS / صوت / واتساب)' : '4 · Relance clients'}</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDaily((prev) => ({ ...prev, date: getTodayKey(), outreachDone: !prev.outreachDone }))
                }
                className={`text-[11px] font-bold px-2 py-0.5 rounded-md border cursor-pointer ${
                  task4Done
                    ? 'border-[#0F7B0F] bg-[#0F7B0F] text-white'
                    : 'border-[#CBD5E1] dark:border-white/[0.15] text-[#5C5C5C] dark:text-[#D4D4D4]'
                }`}
              >
                {task4Done ? (isAr ? 'تمّ ✓' : 'Fait ✓') : isAr ? 'علّم كتمّ' : 'Marquer fait'}
              </button>
            </div>
            <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {outreachNewCount > 0
                ? isAr
                  ? `${outreachNewCount} عميل جديد جاهز للتواصل`
                  : `${outreachNewCount} nouveau(x) contact(s) à joindre`
                : isAr
                  ? 'افتح قائمة العملاء للتواصل السريع'
                  : 'Ouvrir les contacts rapides'}
            </h3>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {isAr
                ? 'ابعث SMS مجاني، تسجيل صوتي بالذكاء الاصطناعي، أو واتساب بضغطة وحدة.'
                : 'SMS, message vocal IA ou WhatsApp en un clic.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onJumpToTab('outreach_ai')}
            className="h-11 px-4 rounded-xl bg-[#1B1B1B] hover:bg-[#333333] dark:bg-white dark:hover:bg-[#E5E5E5] text-white dark:text-[#1B1B1B] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <MessageSquareText className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'افتح قائمة التواصل الآن' : 'Ouvrir l’Outreach'}</span>
          </button>
        </section>
      </div>

      {/* Founding Partner 60-Day Free Invite Card (1-Tap Share) */}
      <section className="fluent-card rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-[#0F7B0F]/25 bg-[#0F7B0F]/[0.025]">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
              <Award className="w-4 h-4 shrink-0" />
              <span>
                {isAr
                  ? 'عرض الشريك المؤسّس (60 يوم مجاني)'
                  : 'Offre Partenaire Fondateur (60 j gratuits)'}
              </span>
            </div>
            <div className="inline-flex rounded-lg border border-[#CBD5E1] dark:border-white/[0.15] p-0.5 bg-white/80 dark:bg-[#242424]">
              <button
                type="button"
                onClick={() => setPartnerType('merchant')}
                className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                  partnerType === 'merchant'
                    ? 'bg-[#0F7B0F] text-white'
                    : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
                }`}
              >
                {isAr ? 'تاجر فيراي' : 'Vendeur'}
              </button>
              <button
                type="button"
                onClick={() => setPartnerType('mechanic')}
                className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                  partnerType === 'mechanic'
                    ? 'bg-[#0F7B0F] text-white'
                    : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
                }`}
              >
                {isAr ? 'ورشة ميكانيك' : 'Atelier'}
              </button>
            </div>
          </div>
          <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
            {isAr
              ? 'أول 20 محل أو ورشة نشيطة أهم من أي إعلان — انسخ العرض ولا ابعثه ديريكت على واتساب.'
              : 'Les 20 premiers pros actifs valent plus que toute publicité — copiez ou envoyez sur WhatsApp.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyPartnerInvite()}
            className="h-10 px-4 rounded-xl border border-[#CBD5E1] dark:border-white/[0.15] bg-white dark:bg-[#242424] hover:border-[#0F7B0F] text-xs font-bold text-[#1B1B1B] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 shrink-0" />
            <span>{isAr ? 'انسخ العرض' : 'Copier'}</span>
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(foundingPartnerText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="h-10 px-4 rounded-xl bg-[#25D366] hover:bg-[#1EBE5D] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{isAr ? 'شارك على واتساب' : 'WhatsApp'}</span>
          </a>
        </div>
      </section>

      {/* Extra 1-Button Daily Helpers Strip */}
      <div className="fluent-card rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <button
          type="button"
          onClick={() => void handleSyncTelegramLeads()}
          disabled={syncingTg}
          className="h-11 px-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white dark:bg-[#242424] hover:border-[#0067C0] text-xs font-bold text-[#1B1B1B] dark:text-white inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {syncingTg ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Send className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />}
          <span>{isAr ? 'سحب مسجّلي تليغرام' : 'Sync leads Telegram'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleToggleDailyReminder()}
          disabled={savingReminder}
          className={`h-11 px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors ${
            reminderEnabled
              ? 'border-[#0F7B0F]/40 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
              : 'border-[#E2E8F0] dark:border-white/[0.1] bg-white dark:bg-[#242424] text-[#5C5C5C] dark:text-[#A3A3A3]'
          }`}
          title={isAr ? 'اضغط لتشغيل أو إيقاف التذكير اليومي التلقائي على الساعة 9 صباحاً' : 'Activer/désactiver le rappel Telegram de 9h00'}
        >
          {savingReminder ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Bell className="w-4 h-4 shrink-0" />}
          <span>
            {reminderEnabled
              ? isAr
                ? 'تذكير 9:00 ص: شغّال ✓'
                : 'Rappel 9h : Actif ✓'
              : isAr
                ? 'تذكير 9:00 ص: متوقف'
                : 'Rappel 9h : Off'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void handleSendDailyBriefing()}
          disabled={sendingBriefing}
          className="h-11 px-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white dark:bg-[#242424] hover:border-[#0067C0] text-xs font-bold text-[#1B1B1B] dark:text-white inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {sendingBriefing ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Send className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />}
          <span>{daily.briefingSent ? (isAr ? 'تقرير اليوم تبعت ✓' : 'Briefing envoyé ✓') : isAr ? 'أرسل تقريري توا' : 'Envoyer briefing'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenPlaybook}
          className="h-11 px-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white dark:bg-[#242424] hover:border-[#0067C0] text-xs font-bold text-[#1B1B1B] dark:text-white inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <BookOpen className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
          <span>{isAr ? `خطة الإطلاق (${playbookDoneCount}/${playbookTotalSteps})` : `Playbook (${playbookDoneCount}/${playbookTotalSteps})`}</span>
        </button>
      </div>

      {/* Clear Footer Link to Technical Space */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => onJumpToTab('fb_groups')} className="hover:text-[#0067C0] dark:hover:text-[#4CC2FF] hover:underline inline-flex items-center gap-1 cursor-pointer">
            <Share2 className="w-3.5 h-3.5" />
            <span>{isAr ? 'كل الـ 50 مجموعة' : 'Les 50 groupes'}</span>
          </button>
          <button type="button" onClick={() => onJumpToTab('mechanics')} className="hover:text-[#0067C0] dark:hover:text-[#4CC2FF] hover:underline inline-flex items-center gap-1 cursor-pointer">
            <Wrench className="w-3.5 h-3.5" />
            <span>{isAr ? 'دليل الورشات' : 'Ateliers'}</span>
          </button>
        </div>
        <button
          type="button"
          onClick={onOpenTechnicalSpace}
          className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{isAr ? 'فتح المساحة التقنية والتفاصيل الكاملة' : 'Ouvrir l’espace technique complet'}</span>
        </button>
      </div>
    </div>
  );
};
