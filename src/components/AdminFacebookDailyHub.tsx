import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  MessageCircle,
  Send,
  Share2,
  Sparkles,
  Users,
  Webhook,
} from 'lucide-react';
import { getSafeTelegramGroupUrl, useAppSettings } from '../context/SettingsContext';
import { ProspectRecord, buildTrackedCampaignUrl } from '../services/outreachService';
import { Language } from '../types/marketplace';

type DailyChannel = 'page' | 'groups' | 'individuals' | 'replies';

interface DailyLogState {
  date: string;
  pageDone: number;
  groupsDone: number;
  individualsDone: number;
  repliesDone: number;
  postedGroupIds: string[];
}

const DAILY_LOG_KEY = 'qita_tn_fb_daily_hub_v1';

const getTodayKey = () => new Date().toISOString().slice(0, 10);

function loadDailyLog(): DailyLogState {
  const today = getTodayKey();
  try {
    const raw = localStorage.getItem(DAILY_LOG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DailyLogState>;
      if (parsed.date === today) {
        return {
          date: today,
          pageDone: Number(parsed.pageDone ?? 0),
          groupsDone: Number(parsed.groupsDone ?? 0),
          individualsDone: Number(parsed.individualsDone ?? 0),
          repliesDone: Number(parsed.repliesDone ?? 0),
          postedGroupIds: Array.isArray(parsed.postedGroupIds)
            ? parsed.postedGroupIds.map(String)
            : [],
        };
      }
    }
  } catch {
    // Fallback to fresh day
  }
  return {
    date: today,
    pageDone: 0,
    groupsDone: 0,
    individualsDone: 0,
    repliesDone: 0,
    postedGroupIds: [],
  };
}

function saveDailyLog(state: DailyLogState): void {
  try {
    localStorage.setItem(DAILY_LOG_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function getSafeFacebookUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (/^https:\/\/(www\.|m\.|web\.)?facebook\.com\//i.test(trimmed)) return trimmed;
  if (/^https:\/\/fb\.com\//i.test(trimmed)) return trimmed;
  return 'https://www.facebook.com/';
}

interface AdminFacebookDailyHubProps {
  lang: Language;
  savedGroups: ProspectRecord[];
  shortUrl: string;
  requestsCount: number;
  openNoQuotesCount: number;
  merchantsCount: number;
  mechanicsCount: number;
  adminToken?: string | null;
  telegramBotConfigured?: boolean;
}

const REPLY_SCENARIOS = [
  {
    id: 'how',
    labelAr: 'بقداه / كيفاش نسجّل؟',
    labelFr: 'Prix / Comment s’inscrire ?',
    prompt: 'شخص علّق على فيسبوك يسأل: بقداه وكيفاش نسجّل في المنصة؟',
  },
  {
    id: 'merchant',
    labelAr: 'تاجر / محل فيراي',
    labelFr: 'Vendeur / Ferraille',
    prompt: 'تاجر قطع غيار أو محل فيراي مهتم بتجربة المنصة واستقبال طلبات الزبائن.',
  },
  {
    id: 'mechanic',
    labelAr: 'ميكانيسيان / ورشة',
    labelFr: 'Mécanicien / Atelier',
    prompt: 'صاحب ورشة ميكانيك يحب يضيف ورشته في الدليل ويجلب حرفاء جدد.',
  },
  {
    id: 'diag',
    labelAr: 'تشخيص العطل بالصورة/الصوت',
    labelFr: 'Diagnostic photo / audio',
    prompt: 'شخص يسأل كيف يعمل تشخيص أعطال السيارة بالصورة أو صوت المحرك مجاناً على الهاتف وبوت Texiar Club؟',
  },
  {
    id: 'buyer',
    labelAr: 'حريف يلوّج على قطعة',
    labelFr: 'Client cherche une pièce',
    prompt: 'سائق يلوّج على قطعة غيار لسيارته ويريد أسرع طريقة لتشخيص العطل والحصول على عروض أسعار.',
  },
] as const;

export const AdminFacebookDailyHub: React.FC<AdminFacebookDailyHubProps> = ({
  lang,
  savedGroups,
  shortUrl,
  requestsCount,
  openNoQuotesCount,
  merchantsCount,
  mechanicsCount,
  adminToken = null,
  telegramBotConfigured = false,
}) => {
  const { settings } = useAppSettings();
  const isAr = lang === 'ar';

  const [channel, setChannel] = useState<DailyChannel>('page');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [commentInput, setCommentInput] = useState('');
  const [draft, setDraft] = useState('');
  const [generating, setGenerating] = useState(false);
  const [sendingTg, setSendingTg] = useState(false);
  const [sendingWebhook, setSendingWebhook] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [dailyLog, setDailyLog] = useState<DailyLogState>(() => loadDailyLog());

  useEffect(() => {
    if (!selectedGroupId && savedGroups.length > 0) {
      const firstUnposted =
        savedGroups.find((g) => !dailyLog.postedGroupIds.includes(g.id)) || savedGroups[0];
      setSelectedGroupId(firstUnposted.id);
    }
  }, [savedGroups, selectedGroupId, dailyLog.postedGroupIds]);

  const selectedGroup = useMemo(
    () => savedGroups.find((g) => g.id === selectedGroupId) || null,
    [savedGroups, selectedGroupId]
  );

  const trackedUrl = useMemo(() => {
    const campaign =
      channel === 'page'
        ? 'fb-page-daily'
        : channel === 'groups'
          ? 'fb-group-daily'
          : channel === 'individuals'
            ? 'fb-dm-daily'
            : 'fb-reply-daily';
    return shortUrl && /^https?:\/\//i.test(shortUrl)
      ? shortUrl
      : buildTrackedCampaignUrl('facebook', campaign);
  }, [channel, shortUrl]);

  const updateLog = (mutator: (prev: DailyLogState) => DailyLogState) => {
    setDailyLog((prev) => {
      const next = mutator(prev);
      saveDailyLog(next);
      return next;
    });
  };

  const [autoClubUrl, setAutoClubUrl] = useState<string>('');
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

  const tgGroupUrl = useMemo(
    () => getSafeTelegramGroupUrl(settings.telegram_group_url) || autoClubUrl,
    [settings.telegram_group_url, autoClubUrl]
  );

  const buildLocalFallback = (targetChannel: DailyChannel, customComment?: string): string => {
    const tg = settings.telegram_handle || '@Katounsi';
    const clubLine = tgGroupUrl
      ? `👥 انضم لنقاشات Texiar Club على تليغرام: ${tgGroupUrl}`
      : '';
    const stamp = Math.floor((Date.now() / 60000) % 3);
    if (targetChannel === 'page') {
      const openers = [
        `📱 والآن… بهذا التطبيق، أصبح لهاتفك قيمة أخرى! صوّر عطل سيارتك ولا سجّل صوت المحرك وشخّص القطعة في ثواني!`,
        `🔧 جديد منصة Texiar: تليفونك يولّي مشخّص أعطال ذكي + يربطك بعشرات تجار القطع الموثقين في 24 ولاية!`,
        `💡 علاش تبقى حاير في العطل وتدور بالتليفون؟ شخّص بالصورة ولا الصوت وابعث طلبك وخلي العروض توصلك!`,
      ];
      return [
        openers[stamp],
        `• لحرفاء السيارات: تشخيص مبدئي بالصورة أو الصوت وطلب القطع مجاني 100% خلال شهرين الانطلاقة.`,
        `• لتجار الفيراي والميكانيك: شهرين مجاناً عند التسجيل الآن (أكثر من ${merchantsCount || 1}+ محل و${mechanicsCount || 1}+ ورشة في الشبكة).`,
        `🔗 ابدأ بهاتفك الآن: ${trackedUrl}`,
        clubLine,
        `📩 تواصل الإدارة: ${tg}`,
      ]
        .filter(Boolean)
        .join('\n');
    }
    if (targetChannel === 'groups') {
      const groupName = selectedGroup?.name || (isAr ? 'مجموعتكم المحترمة' : 'votre groupe');
      const region = selectedGroup?.governorate || 'تونس';
      return [
        `السلام عليكم جماعة ${groupName} 👋`,
        `📱 والآن بهذا التطبيق أصبح لهاتفك قيمة أخرى: تنجم تصوّر القطعة المكسورة ولا لمبة الطبلون ولا تسجّل صوت المحرك، ومنصة Texiar تشخّصلك العطل وتسمّيلك القطعة الصحيحة وتربطك بتجار ${region} وكل تونس!`,
        openNoQuotesCount > 0
          ? `🔥 فمّا حالياً ${openNoQuotesCount} طلبات قطع غيار مفتوحة وتستنى عروض التجار في ${region} وباقي الولايات!`
          : `✅ التشخيص والطلب مجاني تماماً طيلة شهرين الانطلاقة، وشهرين مجاناً لتجار الفيراي وورشات الميكانيك.`,
        `🔗 جرّبه بهاتفك ولا سجّل محلك من هنا: ${trackedUrl}`,
        clubLine,
        `أي استفسار تواصلوا معي هنا أو على تليغرام: ${tg}`,
      ]
        .filter(Boolean)
        .join('\n');
    }
    if (targetChannel === 'individuals') {
      return [
        `السلام عليكم خويا 👋 شفتك مهتم بمجال السيارات / القطع في تونس.`,
        `حبيت نقلك على منصة "Texiar" — والآن بهذا التطبيق أصبح للهاتف قيمة أخرى: تشخيص ذكي للأعطال بالصورة والصوت + طلب القطع واستقبال عروض الحرفاء والورشات مباشرة.`,
        `حالياً التجربة مجانية 100% لمدة شهرين: ${trackedUrl}`,
        clubLine,
        `كان عندك أي سؤال جاوبني هنا ولا على تليغرام ${tg} 🙏`,
      ]
        .filter(Boolean)
        .join('\n');
    }
    const hint = (customComment || commentInput).trim();
    return [
      hint ? `يعطيك الصحة على تعليقك 👋` : `أهلاً بك خويا 👋`,
      `📱 مع Texiar، صوّر القطعة ولا سجّل صوت المحرك بهاتفك بش يعطيك التشخيص واسم القطعة وتوصلك الأسعار في أقل من دقيقة — مجاني حالياً لمدة شهرين:`,
      `🔗 ${trackedUrl}`,
      clubLine,
      `ولأي مساعدة مباشرة راسلني على تليغرام: ${tg} 🙏`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleGenerate = async (overrideComment?: string) => {
    setGenerating(true);
    setFeedback(null);
    const activeComment = (overrideComment ?? commentInput).trim();
    if (overrideComment !== undefined) {
      setCommentInput(overrideComment);
    }

    const tg = settings.telegram_handle || '@Katounsi';
    const variationSeed = `${getTodayKey()}-${Date.now().toString().slice(-4)}`;
    let question = '';

    const clubHint = tgGroupUrl
      ? ` وأضف رابط الانضمام لبوت ومجموعة Texiar Club على تليغرام: ${tgGroupUrl}.`
      : '';
    if (channel === 'page') {
      question = `اكتب منشوراً يومياً مبدعاً وقصيراً لصفحة فيسبوك منصة Texiar يبرز فكرة: "والآن بهذا التطبيق أصبح لهاتفك قيمة أخرى — حوّل هاتفك لمشخّص أعطال بالصورة أو صوت المحرك مجاناً لمدة شهرين". الأرقام الحالية: ${requestsCount} طلب، ${merchantsCount} تاجر، ${mechanicsCount} ورشة. التنويع: ${variationSeed}. وجّه الناس لتجربة التشخيص أو التسجيل عبر ${trackedUrl} وتليغرام ${tg}.${clubHint}`;
    } else if (channel === 'groups') {
      question = `اكتب منشوراً طبيعياً بالدارجة التونسية المحترمة لنشره في مجموعة سيارات على فيسبوك باسم "${selectedGroup?.name || 'مجموعة سيارات تونس'}" (${selectedGroup?.governorate || 'تونس'})، يدمج بسلاسة جملة "بهذا التطبيق أصبح لهاتفك قيمة أخرى" ويشرح ميزة التشخيص الذكي بالصورة أو صوت المحرك وطلب القطع برقم الهيكل (شهرين مجاناً). عدد الطلبات المفتوحة: ${openNoQuotesCount}. التنويع: ${variationSeed}. الرابط: ${trackedUrl}.${clubHint} بدون هاشتاغات كثيرة حتى لا يُرفض المنشور.`;
    } else if (channel === 'individuals') {
      question = `اكتب رسالة قصيرة ودودة بالدارجة التونسية لمراسلة فرد أو تاجر أو ميكانيكي على ماسنجر لتعريفه بمنصة Texiar وكيف أصبح للهاتف قيمة أخرى مع التشخيص الذكي بالصورة والصوت وشهرين مجاناً للتجار والورشات: ${trackedUrl}.${clubHint} التنويع: ${variationSeed}.`;
    } else {
      question = `شخص كتب هذا التعليق أو السؤال على فيسبوك: "${activeComment || 'كيفاش نسجّل في المنصة؟'}". اكتب رداً قصيراً ومقنعاً بالدارجة التونسية المحترمة يجاوب على سؤاله ويبرز أن الهاتف مع Texiar يشخص العطل بالصورة/الصوت مجاناً لمدة شهرين، ويوجهه للرابط ${trackedUrl} أو تليغرام ${tg}.${clubHint}`;
    }

    try {
      const res = await fetch('/api/outreach-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          systemPrompt: `You write short, high-converting, friendly Tunisian Arabic Facebook copy for Texiar. Highlight the signature hook "والآن بهذا التطبيق أصبح لهاتفك قيمة أخرى" (phone turns into an AI car-fault & part diagnostician by photo, audio, or description + spare parts quotes across 24 governorates, free during the 2-month launch). Vary opening hooks every time to avoid spam flags. Keep posts under 80 words and replies under 40 words. Always include ${trackedUrl}${tgGroupUrl ? ` and Texiar Club link ${tgGroupUrl}` : ''}. Never invent numbers.`,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; reply?: string };
      if (data.ok && data.reply) {
        let finalReply = data.reply.trim();
        if (tgGroupUrl && !finalReply.includes(tgGroupUrl)) {
          finalReply = `${finalReply}\n👥 Texiar Club (تليغرام): ${tgGroupUrl}`;
        }
        setDraft(finalReply);
        setFeedback({
          ok: true,
          text: isAr
            ? 'تمت صياغة نسخة فريدة جديدة بالذكاء الاصطناعي — جاهزة للنسخ والنشر!'
            : 'Nouvelle variante IA générée — prête à publier !',
        });
      } else {
        setDraft(buildLocalFallback(channel, activeComment));
      }
    } catch {
      setDraft(buildLocalFallback(channel, activeComment));
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyAndOpen = async (markDone = true) => {
    const textToCopy = draft.trim() || buildLocalFallback(channel);
    if (!draft.trim()) setDraft(textToCopy);
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard fallback ignored
    }

    let targetUrl = 'https://www.facebook.com/';
    if (channel === 'page') {
      targetUrl = getSafeFacebookUrl(settings.facebook_page_url);
      if (markDone) {
        updateLog((p) => ({ ...p, pageDone: p.pageDone + 1 }));
      }
    } else if (channel === 'groups') {
      targetUrl = selectedGroup
        ? getSafeFacebookUrl(selectedGroup.phone)
        : 'https://www.facebook.com/groups/feed/';
      if (markDone) {
        updateLog((p) => ({
          ...p,
          groupsDone: p.groupsDone + 1,
          postedGroupIds:
            selectedGroup && !p.postedGroupIds.includes(selectedGroup.id)
              ? [...p.postedGroupIds, selectedGroup.id]
              : p.postedGroupIds,
        }));
      }
    } else if (channel === 'individuals') {
      targetUrl = 'https://www.facebook.com/messages/';
      if (markDone) {
        updateLog((p) => ({ ...p, individualsDone: p.individualsDone + 1 }));
      }
    } else {
      targetUrl = 'https://www.facebook.com/notifications';
      if (markDone) {
        updateLog((p) => ({ ...p, repliesDone: p.repliesDone + 1 }));
      }
    }

    window.open(targetUrl, '_blank', 'noopener,noreferrer');
    setFeedback({
      ok: true,
      text: isAr
        ? 'تم نسخ النص وفتح فيسبوك! الصق النص (Ctrl+V / لصق مطوّل على الهاتف) وانشره في ثانية.'
        : 'Texte copié et Facebook ouvert ! Collez et publiez.',
    });
  };

  const handleSendToTelegram = async () => {
    if (!adminToken) return;
    const textToSend = draft.trim() || buildLocalFallback(channel);
    if (!draft.trim()) setDraft(textToSend);
    setSendingTg(true);
    setFeedback(null);
    const labelMap: Record<DailyChannel, string> = {
      page: '📣 مسودة منشور صفحتك على فيسبوك',
      groups: `👥 مسودة مجموعة فيسبوك${selectedGroup ? ` (${selectedGroup.name})` : ''}`,
      individuals: '💬 مسودة رسالة خاصة على فيسبوك',
      replies: '↩️ مسودة رد على تعليق فيسبوك',
    };
    try {
      const res = await fetch('/api/telegram/send-draft', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: labelMap[channel],
          text: textToSend,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        setFeedback({
          ok: true,
          text: isAr
            ? 'وصلت المسودة لهاتفك على تليغرام الآن! انسخها وانشرها مباشرةً في فيسبوك.'
            : 'Brouillon envoyé sur votre Telegram !',
        });
      } else {
        setFeedback({
          ok: false,
          text: isAr
            ? 'تأكد من تفعيل بوت تليغرام وربط الـ Webhook من «إعدادات المنصة والاتصال».'
            : 'Vérifiez la configuration du bot Telegram dans Paramètres.',
        });
      }
    } finally {
      setSendingTg(false);
    }
  };

  const handleSendToWebhook = async () => {
    if (!adminToken || !settings.outreach_webhook_url) return;
    const textToSend = draft.trim() || buildLocalFallback(channel);
    if (!draft.trim()) setDraft(textToSend);
    setSendingWebhook(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/outreach-webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          webhookUrl: settings.outreach_webhook_url,
          recipients: [
            {
              name:
                channel === 'groups' && selectedGroup
                  ? selectedGroup.name
                  : `Facebook ${channel}`,
              channel: 'facebook',
              targetType: channel,
              targetUrl:
                channel === 'page'
                  ? settings.facebook_page_url || 'https://www.facebook.com/'
                  : channel === 'groups' && selectedGroup
                    ? selectedGroup.phone
                    : 'https://www.facebook.com/',
              message: textToSend,
              url: trackedUrl,
            },
          ],
        }),
      });
      if (res.ok) {
        setFeedback({
          ok: true,
          text: isAr
            ? 'تم دفع المسودة إلى رابط الأتمتة (Make / Zapier / n8n) بنجاح!'
            : 'Brouillon envoyé au Webhook d’automatisation !',
        });
      } else {
        setFeedback({
          ok: false,
          text: isAr
            ? 'تعذر إرسال المسودة لرابط الأتمتة — تحقق من الرابط في إعدادات المنصة.'
            : 'Échec de l’envoi vers le Webhook.',
        });
      }
    } finally {
      setSendingWebhook(false);
    }
  };

  const facebookSharerUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
    trackedUrl
  )}`;
  const totalGoal = 9; // 1 page + 3 groups + 5 replies/DMs
  const totalDone = Math.min(
    totalGoal,
    Math.min(1, dailyLog.pageDone) +
      Math.min(3, dailyLog.groupsDone) +
      Math.min(5, dailyLog.individualsDone + dailyLog.repliesDone)
  );
  const progressPct = Math.round((totalDone / totalGoal) * 100);

  return (
    <section className="fluent-card rounded-2xl p-5 sm:p-6 space-y-5 border border-[#1877F2]/25 bg-gradient-to-br from-[#1877F2]/[0.04] via-transparent to-[#0284C7]/[0.04]">
      {/* Header + 5-Minute Daily Progress */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#1877F2] dark:text-[#60A5FA]">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>
              {isAr
                ? 'روتين الـ 5 دقائق اليومي — أقصر طريقة للنشر في كامل فيسبوك'
                : 'Routine quotidienne 5 min — Publication Facebook complète'}
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {isAr
              ? 'مركز النشر اليومي: صفحتي · المجموعات والنوادي · الأفراد · الرد على الإشعارات'
              : 'Centre quotidien : Ma page · Groupes & Clubs · Privé · Réponses'}
          </h2>
          <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
            {isAr
              ? 'الذكاء الاصطناعي وتليغرام والأتمتة جاهزين يولّدوا لك منشورات وردود فريدة بلا حظر — وأنت تضغط «نسخ وفتح» وتنشر في ثوانٍ (فيسبوك لا يسمح بالنشر الآلي في المجموعات والحسابات الشخصية).'
              : 'L’IA, Telegram et le Webhook préparent vos contenus uniques — vous cliquez sur « Copier & Ouvrir » pour publier en sécurité.'}
          </p>
        </div>

        <div className="min-w-[210px] p-3 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.03] space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-[#1B1B1B] dark:text-[#F5F5F5]">
              {isAr ? 'هدف اليوم' : 'Objectif du jour'}
            </span>
            <span className="text-[#1877F2] dark:text-[#60A5FA] font-mono-tabular">
              {totalDone}/{totalGoal} ({progressPct}%)
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#E2E8F0] dark:bg-white/[0.1] overflow-hidden">
            <div
              className="h-full bg-[#1877F2] dark:bg-[#60A5FA] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px] text-[#5C5C5C] dark:text-[#A3A3A3] font-mono-tabular">
            <span>{isAr ? `صفحة ${dailyLog.pageDone}/1` : `Page ${dailyLog.pageDone}/1`}</span>
            <span>{isAr ? `مجموعات ${dailyLog.groupsDone}/3` : `Groupes ${dailyLog.groupsDone}/3`}</span>
            <span>
              {isAr
                ? `ردود/خاص ${dailyLog.individualsDone + dailyLog.repliesDone}/5`
                : `DM/Rép ${dailyLog.individualsDone + dailyLog.repliesDone}/5`}
            </span>
          </div>
        </div>
      </div>

      {/* 4 Channel Selector Buttons */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {(
          [
            {
              id: 'page',
              icon: Globe,
              labelAr: 'صفحتي (1 يومياً)',
              labelFr: 'Ma Page (1/j)',
              done: dailyLog.pageDone >= 1,
            },
            {
              id: 'groups',
              icon: Users,
              labelAr: 'المجموعات والنوادي (3)',
              labelFr: 'Groupes & Clubs (3)',
              done: dailyLog.groupsDone >= 3,
            },
            {
              id: 'individuals',
              icon: MessageCircle,
              labelAr: 'الأفراد والخاص',
              labelFr: 'Individus / DM',
              done: dailyLog.individualsDone >= 2,
            },
            {
              id: 'replies',
              icon: Bell,
              labelAr: 'الإشعارات والتعليقات',
              labelFr: 'Notifications & Réponses',
              done: dailyLog.repliesDone >= 3,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = channel === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setChannel(tab.id);
                setFeedback(null);
              }}
              className={`h-11 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                active
                  ? 'border-[#1877F2] bg-[#1877F2] text-white shadow-sm'
                  : 'border-[#E2E8F0] dark:border-white/[0.1] bg-white/75 dark:bg-white/[0.03] text-[#1B1B1B] dark:text-[#F5F5F5] hover:border-[#1877F2]/50'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{isAr ? tab.labelAr : tab.labelFr}</span>
              {tab.done && (
                <CheckCircle2
                  className={`w-3.5 h-3.5 shrink-0 ${
                    active ? 'text-white' : 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Contextual Picker */}
      {channel === 'groups' && (
        <div className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {isAr
                ? 'اختر المجموعة أو النادي التالي اليوم:'
                : 'Choisissez le prochain groupe ou club :'}
            </span>
            <span className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
              {savedGroups.length > 0
                ? isAr
                  ? `${savedGroups.length} محفوظة`
                  : `${savedGroups.length} enregistrés`
                : isAr
                  ? 'أضف مجموعاتك من المكتبة بالأسفل'
                  : 'Ajoutez vos groupes ci-dessous'}
            </span>
          </div>
          {savedGroups.length > 0 ? (
            <select
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(e.target.value)}
              className="w-full h-10 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20]"
            >
              {savedGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {dailyLog.postedGroupIds.includes(g.id) ? '✅ ' : '⏳ '}
                  {g.name} — {g.governorate}
                </option>
              ))}
            </select>
          ) : (
            <div className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
              {isAr
                ? 'يمكنك الضغط على «نسخ وفتح» مباشرةً للذهاب لقائمة مجموعاتك على فيسبوك.'
                : 'Cliquez sur « Copier & Ouvrir » pour ouvrir vos groupes Facebook.'}
            </div>
          )}
        </div>
      )}

      {channel === 'replies' && (
        <div className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {isAr
                ? 'الصق أي تعليق أو إشعار من فيسبوك ليجهّز لك الذكاء الاصطناعي الرد:'
                : 'Collez un commentaire Facebook pour générer la réponse IA :'}
            </span>
            <a
              href="https://www.facebook.com/notifications"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-bold text-[#1877F2] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>{isAr ? 'فتح إشعارات فيسبوك' : 'Ouvrir notifications FB'}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {REPLY_SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => void handleGenerate(sc.prompt)}
                className="h-8 px-2.5 rounded-lg border border-[#1877F2]/30 bg-[#1877F2]/[0.07] hover:bg-[#1877F2]/15 text-[11px] font-semibold text-[#1877F2] dark:text-[#93C5FD] transition-colors cursor-pointer"
              >
                {isAr ? sc.labelAr : sc.labelFr}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={commentInput}
            onChange={(e) => setCommentInput(e.target.value)}
            placeholder={
              isAr
                ? 'مثال: السلام عليكم عندي كوليزو بياس بيچو 206 كيفاش نخدم معاكم؟'
                : 'Ex : Bonjour, comment inscrire mon magasin ?'
            }
            className="w-full h-10 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20]"
          />
        </div>
      )}

      {/* Composer Box */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {channel === 'replies'
              ? isAr
                ? 'الرد الجاهز للتسجيل في المنصة:'
                : 'Réponse prête :'
              : isAr
                ? 'النص اليومي الجاهز (فريد لتفادي الحظر):'
                : 'Texte quotidien prêt (unique anti-spam) :'}
          </span>
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={generating}
            className="btn-secondary !min-h-[32px] h-8 px-3 text-xs"
          >
            {generating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[#1877F2]" />
            )}
            <span>
              {generating
                ? isAr
                  ? 'جاري الصياغة...'
                  : 'Génération...'
                : isAr
                  ? 'صياغة نسخة جديدة (Gemini)'
                  : 'Nouvelle variante IA'}
            </span>
          </button>
        </div>
        <textarea
          rows={4}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={
            isAr
              ? 'اضغط «صياغة نسخة جديدة (Gemini)» أو «نسخ وفتح» لتجهيز منشور/رد فوري...'
              : 'Cliquez sur « Nouvelle variante IA » ou « Copier & Ouvrir »...'
          }
          className="w-full p-3.5 text-xs sm:text-sm leading-relaxed rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
        />
        {!tgGroupUrl && (
          <div className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
            {isAr
              ? '💡 أضف البوت كـ Admin في مجموعة «Texiar Club» واكتب /club مرة واحدة — وسيُربط رابط المجموعة هنا تلقائياً في كل منشور!'
              : '💡 Ajoutez le bot en Admin dans votre groupe et tapez /club une seule fois pour lier le groupe automatiquement !'}
          </div>
        )}
      </div>

      {/* Primary Action Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => void handleCopyAndOpen(true)}
          className="h-10 px-4 inline-flex items-center justify-center gap-2 rounded-lg text-xs font-bold bg-[#1877F2] hover:bg-[#166FE5] text-white transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          <span>
            {channel === 'page'
              ? isAr
                ? 'نسخ وفتح صفحتي'
                : 'Copier & Ouvrir Page'
              : channel === 'groups'
                ? isAr
                  ? 'نسخ وفتح المجموعة'
                  : 'Copier & Ouvrir Groupe'
                : channel === 'individuals'
                  ? isAr
                    ? 'نسخ وفتح ماسنجر'
                    : 'Copier & Ouvrir Messenger'
                  : isAr
                    ? 'نسخ الرد وفتح الإشعارات'
                    : 'Copier & Ouvrir Notifications'}
          </span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>

        <a
          href={facebookSharerUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-secondary h-10 px-3.5 text-xs inline-flex items-center gap-1.5"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>{isAr ? 'مشاركة رابط مباشر' : 'Partager le lien'}</span>
        </a>

        {telegramBotConfigured && (
          <button
            type="button"
            disabled={sendingTg}
            onClick={() => void handleSendToTelegram()}
            className="h-10 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0284C7] hover:bg-[#0369A1] text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            {sendingTg ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>{isAr ? 'إرسال لهاتفي (تليغرام)' : 'Envoyer sur Telegram'}</span>
          </button>
        )}

        {settings.outreach_webhook_url && (
          <button
            type="button"
            disabled={sendingWebhook}
            onClick={() => void handleSendToWebhook()}
            className="btn-secondary h-10 px-3.5 text-xs disabled:opacity-50"
          >
            {sendingWebhook ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Webhook className="w-3.5 h-3.5" />
            )}
            <span>{isAr ? 'دفع للأتمتة (Webhook)' : 'Envoyer au Webhook'}</span>
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold ${
            feedback.ok
              ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
              : 'border-[#B45309]/30 bg-[#B45309]/10 text-[#B45309] dark:text-[#FBBF24]'
          }`}
        >
          {feedback.text}
        </div>
      )}
    </section>
  );
};
