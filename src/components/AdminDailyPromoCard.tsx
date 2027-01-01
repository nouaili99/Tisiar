import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
} from 'lucide-react';
import { Language } from '../types/marketplace';
import { AdminPromoVideoBoard } from './AdminPromoVideoBoard';

export type PromoMood =
  | 'celebration'
  | 'friday'
  | 'weekend'
  | 'winter'
  | 'summer'
  | 'rain'
  | 'focus';

interface DailyPromoPayload {
  source: 'gemini' | 'template';
  dateStr: string;
  arabicDate: string;
  occasionLabel: string;
  headline: string;
  subline: string;
  postCopy: string;
  hashtags: string[];
  themeMood: PromoMood;
  shortUrl: string;
}

interface AdminDailyPromoCardProps {
  lang: Language;
  daysRemaining: number;
  baseShortUrl: string;
  adminToken?: string | null;
}

const DAILY_PROMO_CACHE_KEY = 'texiar_daily_promo_v1';

interface MoodPalette {
  bg1: string;
  bg2: string;
  bg3: string;
  accent: string;
  accentSoft: string;
  badgeBg: string;
  badgeText: string;
  ring: string;
  labelAr: string;
  labelFr: string;
}

const MOOD_PALETTES: Record<PromoMood, MoodPalette> = {
  celebration: {
    bg1: '#0B132B',
    bg2: '#1C2541',
    bg3: '#2E1F47',
    accent: '#F5C451',
    accentSoft: 'rgba(245, 196, 81, 0.22)',
    badgeBg: 'rgba(245, 196, 81, 0.16)',
    badgeText: '#FDE68A',
    ring: 'rgba(245, 196, 81, 0.35)',
    labelAr: 'مناسبة واحتفال',
    labelFr: 'Fête & occasion',
  },
  friday: {
    bg1: '#062C22',
    bg2: '#0B4635',
    bg3: '#134E4A',
    accent: '#E9C46A',
    accentSoft: 'rgba(233, 196, 106, 0.22)',
    badgeBg: 'rgba(233, 196, 106, 0.16)',
    badgeText: '#FDE68A',
    ring: 'rgba(110, 231, 183, 0.28)',
    labelAr: 'أجواء الجمعة',
    labelFr: 'Vendredi',
  },
  weekend: {
    bg1: '#1E293B',
    bg2: '#334155',
    bg3: '#7C2D12',
    accent: '#FDBA74',
    accentSoft: 'rgba(253, 186, 116, 0.24)',
    badgeBg: 'rgba(251, 146, 60, 0.18)',
    badgeText: '#FFEDD5',
    ring: 'rgba(253, 186, 116, 0.35)',
    labelAr: 'نهاية الأسبوع',
    labelFr: 'Week-end',
  },
  winter: {
    bg1: '#0F172A',
    bg2: '#1E3A5F',
    bg3: '#0C4A6E',
    accent: '#7DD3FC',
    accentSoft: 'rgba(125, 211, 252, 0.24)',
    badgeBg: 'rgba(56, 189, 248, 0.18)',
    badgeText: '#E0F2FE',
    ring: 'rgba(125, 211, 252, 0.32)',
    labelAr: 'شتاء وبرد',
    labelFr: 'Hiver',
  },
  summer: {
    bg1: '#083344',
    bg2: '#0E7490',
    bg3: '#B45309',
    accent: '#FDE047',
    accentSoft: 'rgba(253, 224, 71, 0.22)',
    badgeBg: 'rgba(253, 224, 71, 0.16)',
    badgeText: '#FEF9C3',
    ring: 'rgba(253, 224, 71, 0.32)',
    labelAr: 'صيف وسفر',
    labelFr: 'Été & route',
  },
  rain: {
    bg1: '#0B192C',
    bg2: '#1E293B',
    bg3: '#155E75',
    accent: '#38BDF8',
    accentSoft: 'rgba(56, 189, 248, 0.24)',
    badgeBg: 'rgba(56, 189, 248, 0.16)',
    badgeText: '#BAE6FD',
    ring: 'rgba(56, 189, 248, 0.3)',
    labelAr: 'أمطار وسلامة',
    labelFr: 'Pluie & sécurité',
  },
  focus: {
    bg1: '#0A192F',
    bg2: '#004B8D',
    bg3: '#0F172A',
    accent: '#4CC2FF',
    accentSoft: 'rgba(76, 194, 255, 0.24)',
    badgeBg: 'rgba(76, 194, 255, 0.16)',
    badgeText: '#E0F2FE',
    ring: 'rgba(76, 194, 255, 0.34)',
    labelAr: 'عرض يومي',
    labelFr: 'Focus du jour',
  },
};

function getTodayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function buildLocalDefaultPromo(daysRemaining: number, shortUrl: string): DailyPromoPayload {
  const now = new Date();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const dow = now.getDay();
  const arabicDate = new Intl.DateTimeFormat('ar-TN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);

  let themeMood: PromoMood = 'focus';
  let occasionLabel = 'يوم جديد لخدمة سائقي تونس ومحلات قطع الغيار';
  let headline = 'كرهبتك عاطلة؟ الحل في ثواني';
  let subline = 'صوّر القطعة ولا سجّل الصوت وخلّي تاكسيار يعاونك';

  if ((month === 12 && day === 31) || (month === 1 && day === 1)) {
    themeMood = 'celebration';
    occasionLabel =
      month === 12
        ? 'ليلة رأس السنة الميلادية — بداية جديدة وسلامة على الطريق'
        : 'أول يوم في السنة الجديدة — انطلاقة قوية وكرهبتك جاهزة';
    headline = 'سنة جديدة وطريقك ديما سالمة';
    subline = 'منصة تاكسيار تربطك بكل محلات قطع الغيار في تونس';
  } else if (dow === 5) {
    themeMood = 'friday';
    occasionLabel = 'يوم الجمعة المبارك — راحة بال وكرهبتك حاضرة';
    headline = 'جمعة مباركة وكرهبتك في أمان';
    subline = 'تشخيص ذكي بالصورة والصوت وعروض من 24 ولاية';
  } else if (dow === 6 || dow === 0) {
    themeMood = 'weekend';
    occasionLabel = 'عطلة نهاية الأسبوع — تحضير الكرهبة قبل الطريق';
    headline = 'قبل خرجة الويكاند… ثبّت كرهبتك';
    subline = 'القطعة الصحيحة بأحسن سعر من تجار موثّقين';
  } else if (month === 12 || month === 1 || month === 2) {
    themeMood = 'winter';
    occasionLabel = 'أيام الشتاء والبرد — تفقد البطارية والفرامل مهم';
    headline = 'في الشتاء والبرد… ما تتعطّلش';
    subline = 'بطارية، فرامل ولا أي قطعة في دقائق عبر تاكسيار';
  } else if (month >= 6 && month <= 8) {
    themeMood = 'summer';
    occasionLabel = 'موسم الصيف والسفر — التبريد والمكيف قبل الطريق';
    headline = 'سافر في الصيف وانت مطمئن';
    subline = 'كل قطع الغيار وميكانيكيي تونس في جيبك';
  }

  const freeLine =
    daysRemaining > 0
      ? `التسجيل مجاني 100% خلال فترة الإطلاق (باقي ${daysRemaining} يوم).`
      : 'مقارنة شفافة بين تجار موثّقين في 24 ولاية تونسية.';
  const postCopy = `${occasionLabel} 🚗✨\n\n${headline}\nصوّر القطعة ولا سجّل صوت المحرك، وتلقى التشخيص المبدئي وأحسن عروض محلات قطع الغيار والورشات.\n${freeLine}\n\n🔗 ادخل مباشرة من هنا: ${shortUrl}`;

  return {
    source: 'template',
    dateStr: getTodayStr(),
    arabicDate,
    occasionLabel,
    headline,
    subline,
    postCopy,
    hashtags: ['#تاكسيار', '#قطع_غيار_تونس', '#فيراي_تونس', '#ميكانيك_تونس'],
    themeMood,
    shortUrl,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i + 1).join(' ');
        current = rest ? `${current} ${rest}` : current;
        break;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function drawMoodArtwork(
  ctx: CanvasRenderingContext2D,
  mood: PromoMood,
  palette: MoodPalette,
  size: number
) {
  ctx.save();
  // Soft radial light bursts
  const topGlow = ctx.createRadialGradient(size * 0.5, size * 0.28, 10, size * 0.5, size * 0.28, 420);
  topGlow.addColorStop(0, palette.accentSoft);
  topGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, size, size);

  // Subtle decorative circles
  ctx.strokeStyle = palette.ring;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.3, 210, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.4;
  ctx.setLineDash([8, 10]);
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.3, 265, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // Mood-specific crisp vector motif
  if (mood === 'celebration') {
    const stars = [
      [190, 175, 16],
      [880, 185, 18],
      [140, 420, 11],
      [930, 440, 12],
      [250, 290, 8],
      [810, 310, 10],
      [340, 130, 9],
      [740, 145, 9],
    ];
    ctx.fillStyle = palette.accent;
    for (const [cx, cy, r] of stars) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.quadraticCurveTo(cx + r * 0.15, cy - r * 0.15, cx + r, cy);
      ctx.quadraticCurveTo(cx + r * 0.15, cy + r * 0.15, cx, cy + r);
      ctx.quadraticCurveTo(cx - r * 0.15, cy + r * 0.15, cx - r, cy);
      ctx.quadraticCurveTo(cx - r * 0.15, cy - r * 0.15, cx, cy - r);
      ctx.closePath();
      ctx.fill();
    }
  } else if (mood === 'friday') {
    // Elegant crescent moon silhouette
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(size * 0.5, 225, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.bg2;
    ctx.beginPath();
    ctx.arc(size * 0.5 - 16, 214, 35, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === 'rain') {
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.25;
    for (let i = 0; i < 16; i += 1) {
      const rx = 80 + ((i * 63) % 920);
      const ry = 80 + ((i * 97) % 380);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 22, ry + 58);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (mood === 'winter') {
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = 0.3;
    const flakes = [
      [180, 180, 18],
      [900, 210, 22],
      [260, 350, 12],
      [820, 360, 14],
    ];
    for (const [fx, fy, r] of flakes) {
      for (let a = 0; a < 3; a += 1) {
        const ang = (a * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(fx - Math.cos(ang) * r, fy - Math.sin(ang) * r);
        ctx.lineTo(fx + Math.cos(ang) * r, fy + Math.sin(ang) * r);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  } else if (mood === 'weekend' || mood === 'summer') {
    // Horizon sun arc
    const sunGrad = ctx.createRadialGradient(size * 0.5, 290, 12, size * 0.5, 290, 120);
    sunGrad.addColorStop(0, palette.accent);
    sunGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(size * 0.5, 290, 120, Math.PI, Math.PI * 2);
    ctx.fill();
  }

  // Minimalist stylized car silhouette emblem in center ring
  const cy = 325;
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Sleek modern car body outline
  ctx.beginPath();
  ctx.moveTo(size * 0.5 - 120, cy + 28);
  ctx.lineTo(size * 0.5 - 106, cy - 8);
  ctx.quadraticCurveTo(size * 0.5 - 66, cy - 62, size * 0.5 - 10, cy - 62);
  ctx.lineTo(size * 0.5 + 32, cy - 62);
  ctx.quadraticCurveTo(size * 0.5 + 78, cy - 60, size * 0.5 + 104, cy - 10);
  ctx.lineTo(size * 0.5 + 122, cy + 28);
  ctx.stroke();

  // Chassis base line
  ctx.beginPath();
  ctx.moveTo(size * 0.5 - 134, cy + 28);
  ctx.lineTo(size * 0.5 + 134, cy + 28);
  ctx.stroke();

  // Wheels
  for (const wx of [size * 0.5 - 72, size * 0.5 + 72]) {
    ctx.fillStyle = palette.bg1;
    ctx.beginPath();
    ctx.arc(wx, cy + 28, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(wx, cy + 28, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle road perspective lines near bottom
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(120, size - 150);
  ctx.lineTo(size - 120, size - 150);
  ctx.stroke();

  ctx.restore();
}

async function renderPromoPosterToCanvas(
  canvas: HTMLCanvasElement,
  promo: DailyPromoPayload,
  daysRemaining: number
): Promise<void> {
  const size = 1080;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback fonts
    }
  }

  const palette = MOOD_PALETTES[promo.themeMood] || MOOD_PALETTES.focus;

  // Layered diagonal background gradient
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, palette.bg1);
  grad.addColorStop(0.55, palette.bg2);
  grad.addColorStop(1, palette.bg3);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle outer frame border
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 42, 42, size - 84, size - 84, 38);
  ctx.stroke();

  // Draw mood artwork & stylized car emblem
  drawMoodArtwork(ctx, promo.themeMood, palette, size);

  // Top brand & date header
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Date capsule
  ctx.font = '700 28px "Cairo", system-ui, sans-serif';
  const dateText = promo.arabicDate || promo.dateStr;
  const dateW = Math.min(760, Math.max(280, ctx.measureText(dateText).width + 72));
  ctx.fillStyle = palette.badgeBg;
  drawRoundedRect(ctx, (size - dateW) / 2, 96, dateW, 56, 28);
  ctx.fill();
  ctx.strokeStyle = palette.ring;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = palette.badgeText;
  ctx.fillText(dateText, size / 2, 125);

  // Main Arabic headline
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 68px "Cairo", system-ui, sans-serif';
  const headlineLines = wrapTextLines(ctx, promo.headline, 860, 2);
  const headlineStartY = 505;
  headlineLines.forEach((line, i) => {
    ctx.fillText(line, size / 2, headlineStartY + i * 90);
  });

  // Accent divider
  const divY = headlineStartY + headlineLines.length * 90 + 18;
  ctx.fillStyle = palette.accent;
  drawRoundedRect(ctx, (size - 160) / 2, divY, 160, 7, 4);
  ctx.fill();

  // Subtitle
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '500 36px "Cairo", system-ui, sans-serif';
  const subLines = wrapTextLines(ctx, promo.subline, 860, 2);
  const subStartY = divY + 58;
  subLines.forEach((line, i) => {
    ctx.fillText(line, size / 2, subStartY + i * 52);
  });

  // Free launch highlight chip
  const freeLabel =
    daysRemaining > 0
      ? `التسجيل مجاني · باقي ${daysRemaining} يوم من عرض الانطلاقة`
      : 'تشخيص ذكي بالصورة والصوت في 24 ولاية';
  ctx.font = '700 28px "Cairo", system-ui, sans-serif';
  const freeW = Math.min(820, Math.max(360, ctx.measureText(freeLabel).width + 72));
  const freeY = 785;
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  drawRoundedRect(ctx, (size - freeW) / 2, freeY, freeW, 58, 29);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(freeLabel, size / 2, freeY + 30);

  // Footer brand + short link
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 40px "Cairo", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('منصة تاكسيار', size - 96, size - 102);

  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.accent;
  ctx.font = '600 30px "JetBrains Mono", monospace';
  const cleanLink = (promo.shortUrl || '').replace(/^https?:\/\//i, '');
  ctx.fillText(cleanLink, 96, size - 102);
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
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

export const AdminDailyPromoCard: React.FC<AdminDailyPromoCardProps> = ({
  lang,
  daysRemaining,
  baseShortUrl,
  adminToken = null,
}) => {
  const isAr = lang === 'ar';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [audience, setAudience] = useState<'all' | 'merchants' | 'mechanics' | 'buyers'>('all');
  const [variation, setVariation] = useState(0);
  const [boardMode, setBoardMode] = useState<'video' | 'poster'>('video');
  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [sendingNotify, setSendingNotify] = useState(false);
  const [fbConfigured, setFbConfigured] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [promo, setPromo] = useState<DailyPromoPayload>(() => {
    try {
      const raw = window.localStorage.getItem(DAILY_PROMO_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DailyPromoPayload;
        if (parsed?.dateStr === getTodayStr() && parsed.headline && parsed.postCopy) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return buildLocalDefaultPromo(daysRemaining, baseShortUrl);
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(DAILY_PROMO_CACHE_KEY, JSON.stringify(promo));
    } catch {
      // ignore storage errors
    }
  }, [promo]);

  useEffect(() => {
    if (!canvasRef.current) return;
    void renderPromoPosterToCanvas(canvasRef.current, promo, daysRemaining);
  }, [promo, daysRemaining]);

  useEffect(() => {
    if (!adminToken) return;
    let active = true;
    fetch('/api/owner/facebook-status', {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { configured?: boolean } | null) => {
        if (active && typeof d?.configured === 'boolean') {
          setFbConfigured(d.configured);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [adminToken]);

  const flash = useCallback((text: string, ok = true) => {
    setStatusMsg({ ok, text });
    window.setTimeout(() => setStatusMsg((cur) => (cur?.text === text ? null : cur)), 5500);
  }, []);

  const handleGenerateDailyPromo = useCallback(
    async (opts?: { nextAudience?: typeof audience; nextVariation?: number }) => {
      const targetAudience = opts?.nextAudience ?? audience;
      const targetVariation = opts?.nextVariation ?? variation + 1;
      setVariation(targetVariation);
      if (!adminToken) {
        setPromo(buildLocalDefaultPromo(daysRemaining, baseShortUrl));
        flash(
          isAr
            ? 'جهزتلك نسخة يومية محلية — سجّل دخول الإدارة لتوليد أفكار جديدة بالذكاء الاصطناعي.'
            : 'Version locale prête — connectez-vous en admin pour générer via IA.'
        );
        return;
      }
      setGenerating(true);
      try {
        const res = await fetch('/api/owner/daily-promo', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            audience: targetAudience,
            daysRemaining,
            variation: targetVariation,
          }),
        });
        const data = (await res.json()) as { ok?: boolean; promo?: DailyPromoPayload };
        if (!res.ok || !data.ok || !data.promo) {
          throw new Error('PROMO_FAILED');
        }
        setPromo(data.promo);
        flash(
          data.promo.source === 'gemini'
            ? isAr
              ? 'تم توليد نص وصورة جديدة لليوم بالذكاء الاصطناعي.'
              : 'Nouveau texte et visuel générés par IA.'
            : isAr
              ? 'تم تحديث النص والصورة بقالب اليوم الجاهز.'
              : 'Texte et visuel mis à jour.'
        );
      } catch {
        setPromo(buildLocalDefaultPromo(daysRemaining, baseShortUrl));
        flash(
          isAr
            ? 'تعذّر الاتصال بخدمة التوليد توا — عرضتلك قالب اليوم الجاهز.'
            : 'Impossible de joindre le générateur — modèle local affiché.',
          false
        );
      } finally {
        setGenerating(false);
      }
    },
    [adminToken, audience, baseShortUrl, daysRemaining, flash, isAr, variation]
  );

  const fullCaption = `${promo.postCopy.trim()}${
    promo.hashtags.length ? `\n\n${promo.hashtags.join(' ')}` : ''
  }`;

  const getPosterBlob = async (): Promise<Blob | null> => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    await renderPromoPosterToCanvas(canvas, promo, daysRemaining);
    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
  };

  const handleCopyCaption = async () => {
    const ok = await copyTextSafe(fullCaption);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      flash(isAr ? 'تم نسخ النص الإشهاري — الصقه في فيسبوك أو واتساب.' : 'Texte copié !');
    }
  };

  const handleDownloadPoster = async () => {
    const blob = await getPosterBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `texiar-promo-${promo.dateStr}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    flash(isAr ? 'تم تحميل الصورة الإشهارية بنجاح.' : 'Image téléchargée.');
  };

  const handleSharePoster = async () => {
    const blob = await getPosterBlob();
    if (!blob) return;
    const file = new File([blob], `texiar-promo-${promo.dateStr}.png`, { type: 'image/png' });
    if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: promo.headline,
          text: fullCaption,
        });
        return;
      } catch {
        // cancelled or unsupported
      }
    }
    await copyTextSafe(fullCaption);
    await handleDownloadPoster();
    flash(
      isAr
        ? 'تم نسخ النص وتحميل الصورة — ارفعهم مباشرة في صفحتك على فيسبوك أو واتساب ستاتو.'
        : 'Texte copié et image téléchargée.'
    );
  };

  const handlePublishFacebook = async () => {
    if (!adminToken || !fbConfigured) return;
    setPublishing(true);
    try {
      const canvas = canvasRef.current;
      if (!canvas) throw new Error('NO_CANVAS');
      await renderPromoPosterToCanvas(canvas, promo, daysRemaining);
      const dataUrl = canvas.toDataURL('image/png');
      const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
      const res = await fetch('/api/owner/facebook-publish', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          caption: fullCaption,
          imageBase64: base64,
          mimeType: 'image/png',
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'PUBLISH_FAILED');
      }
      flash(isAr ? 'تم نشر الصورة والنص في صفحتك على فيسبوك بنجاح!' : 'Publié sur votre page Facebook !');
    } catch {
      flash(
        isAr
          ? 'تعذّر النشر التلقائي على فيسبوك — تأكد من رمز صلاحية الصفحة أو حمّل الصورة وانشرها.'
          : 'Échec de publication Facebook — vérifiez la configuration de la page.',
        false
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleNotifyOwner = async () => {
    if (!adminToken) {
      flash(
        isAr
          ? 'سجّل دخول الإدارة أولاً لإرسال الإشعار.'
          : 'Connectez-vous en admin pour envoyer l’alerte.',
        false
      );
      return;
    }
    setSendingNotify(true);
    try {
      const res = await fetch('/api/owner/daily-promo-notify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          headline: promo.headline,
          occasionLabel: promo.occasionLabel,
          postCopy: fullCaption,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        telegramOk?: boolean;
        ntfyOk?: boolean;
      };
      if (data.telegramOk && data.ntfyOk) {
        flash(isAr ? 'تبعتلك إشعار «إشهار اليوم حاضر للنشر» على تليغرام وعلى الهاتف بنجاح!' : 'Alerte envoyée sur Telegram et ntfy !');
      } else if (data.ntfyOk) {
        flash(isAr ? 'وصلك إشعار الهاتف بنجاح (تليغرام غير مربوط حالياً).' : 'Alerte ntfy envoyée (Telegram non configuré).');
      } else if (data.telegramOk) {
        flash(isAr ? 'وصلك إشعار تليغرام بنجاح (إشعار الهاتف تعذّر).' : 'Alerte Telegram envoyée (ntfy indisponible).');
      } else {
        flash(isAr ? 'تعذّر إرسال الإشعار حالياً — ثبت إعدادات الإشعارات.' : 'Échec d’envoi de l’alerte.', false);
      }
    } catch {
      flash(isAr ? 'تعذّر الاتصال بالخادم لإرسال الإشعار.' : 'Erreur réseau.', false);
    } finally {
      setSendingNotify(false);
    }
  };

  const palette = MOOD_PALETTES[promo.themeMood] || MOOD_PALETTES.focus;

  return (
    <section className="fluent-card rounded-2xl p-5 space-y-4 border border-[#0067C0]/20">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-[#7C3AED] dark:text-[#C4B5FD]">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>{isAr ? 'استوديو الإشهار اليومي بالذكاء الاصطناعي' : 'Studio promo quotidien IA'}</span>
          </div>
          <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {promo.occasionLabel}
          </h3>
          <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
            {promo.arabicDate} · {isAr ? palette.labelAr : palette.labelFr}
          </p>
        </div>

        <button
          type="button"
          disabled={generating}
          onClick={() => void handleGenerateDailyPromo()}
          className="h-9 px-3.5 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          {generating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>
            {generating
              ? isAr
                ? 'جارٍ التوليد...'
                : 'Génération...'
              : isAr
                ? 'ولّد فكرة وصورة جديدة'
                : 'Régénérer'}
          </span>
        </button>
      </div>

      {/* Mode switcher: animated video board with voiceover vs daily static poster */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-3">
        <button
          type="button"
          onClick={() => setBoardMode('video')}
          className={`h-8 px-3.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
            boardMode === 'video'
              ? 'bg-[#0B1F44] text-white border-[#0B1F44] dark:bg-[#4CC2FF] dark:text-[#0B192C] dark:border-[#4CC2FF]'
              : 'border-[#D4DBE4] dark:border-white/[0.14] text-[#475569] dark:text-[#CBD5E1] hover:border-[#0067C0]'
          }`}
        >
          <Film className="w-3.5 h-3.5 shrink-0" />
          <span>{isAr ? 'لوحة فيديو مع بيان صوتي' : 'Vidéo avec voix off'}</span>
        </button>
        <button
          type="button"
          onClick={() => setBoardMode('poster')}
          className={`h-8 px-3.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
            boardMode === 'poster'
              ? 'bg-[#0067C0] text-white border-[#0067C0]'
              : 'border-[#D4DBE4] dark:border-white/[0.14] text-[#475569] dark:text-[#CBD5E1] hover:border-[#0067C0]'
          }`}
        >
          <ImageIcon className="w-3.5 h-3.5 shrink-0" />
          <span>{isAr ? 'صورة يومية ثابتة' : 'Image du jour'}</span>
        </button>
      </div>

      {boardMode === 'video' ? (
        <AdminPromoVideoBoard
          lang={lang}
          initialBrandTitle="منصة تاكسيار"
          initialAnnouncement={promo.headline}
          initialWebsiteText="qit-a-tn.ai.studio"
          dateStr={promo.dateStr}
          daysRemaining={daysRemaining}
          adminToken={adminToken}
        />
      ) : (
        <>
          {/* Audience selector */}
          <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'all', ar: 'الكل', fr: 'Tous' },
            { id: 'merchants', ar: 'تجار فيراي', fr: 'Vendeurs' },
            { id: 'mechanics', ar: 'ميكانيكيين', fr: 'Ateliers' },
            { id: 'buyers', ar: 'أصحاب سيارات', fr: 'Conducteurs' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setAudience(item.id);
              void handleGenerateDailyPromo({ nextAudience: item.id, nextVariation: variation + 1 });
            }}
            className={`h-7 px-3 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
              audience === item.id
                ? 'bg-[#0067C0] text-white border-[#0067C0]'
                : 'border-[#D4DBE4] dark:border-white/[0.14] text-[#475569] dark:text-[#CBD5E1] hover:border-[#0067C0]'
            }`}
          >
            {isAr ? item.ar : item.fr}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
        {/* Live 1080x1080 Canvas Poster Preview */}
        <div className="md:col-span-5">
          <div className="rounded-2xl overflow-hidden border border-[#E2E8F0] dark:border-white/[0.12] bg-[#0F172A] aspect-square shadow-sm">
            <canvas
              ref={canvasRef}
              className="w-full h-full block object-contain"
              aria-label={promo.headline}
            />
          </div>
        </div>

        {/* Editable Daily Promotional Copy & Action Buttons */}
        <div className="md:col-span-7 flex flex-col gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
              {isAr ? 'النص الإشهاري القابل للنسخ والتعديل:' : 'Texte publicitaire modifiable :'}
            </label>
            <textarea
              rows={7}
              dir="rtl"
              value={promo.postCopy}
              onChange={(e) => setPromo((prev) => ({ ...prev, postCopy: e.target.value }))}
              className="w-full p-3 rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#141416] text-xs leading-relaxed text-[#1B1B1B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
            />
            {promo.hashtags.length > 0 && (
              <div className="text-[11px] font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                {promo.hashtags.join(' ')}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => void handleCopyCaption()}
              className="h-9 px-3 rounded-xl bg-[#0067C0] hover:bg-[#005A9E] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? (isAr ? 'تم النسخ ✓' : 'Copié ✓') : isAr ? 'نسخ النص' : 'Copier'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadPoster()}
              className="h-9 px-3 rounded-xl border border-[#CBD5E1] dark:border-white/[0.15] bg-white dark:bg-[#242424] hover:border-[#0067C0] text-[#1B1B1B] dark:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isAr ? 'تحميل الصورة' : 'Télécharger'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSharePoster()}
              className="col-span-2 sm:col-span-1 h-9 px-3 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'مشاركة مباشرة' : 'Partager'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={sendingNotify}
              onClick={() => void handleNotifyOwner()}
              className="h-10 px-4 rounded-xl border border-[#0067C0]/35 bg-[#0067C0]/10 hover:bg-[#0067C0]/15 text-[#0067C0] dark:text-[#4CC2FF] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {sendingNotify ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Bell className="w-4 h-4 shrink-0" />
              )}
              <span>
                {isAr
                  ? 'أرسل إشعار «حاضر للنشر» (تليغرام + هاتف)'
                  : 'M’alerter (Telegram + ntfy)'}
              </span>
            </button>

            <button
              type="button"
              disabled={!fbConfigured || publishing}
              onClick={() => void handlePublishFacebook()}
              className={`h-10 px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors ${
                fbConfigured
                  ? 'bg-[#1877F2] hover:bg-[#166FE5] text-white cursor-pointer disabled:opacity-60'
                  : 'border border-dashed border-[#CBD5E1] dark:border-white/[0.15] bg-black/[0.02] dark:bg-white/[0.03] text-[#5C5C5C] dark:text-[#A3A3A3] cursor-not-allowed'
              }`}
            >
              {publishing ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Send className="w-4 h-4 shrink-0" />
              )}
              <span>
                {fbConfigured
                  ? isAr
                    ? 'انشر الآن على صفحتي في فيسبوك'
                    : 'Publier sur Facebook'
                  : isAr
                    ? 'النشر التلقائي على فيسبوك (غير مربوط)'
                    : 'Auto-publication FB (off)'}
              </span>
            </button>
          </div>

          <p className="text-[11px] leading-relaxed text-[#5C5C5C] dark:text-[#A3A3A3]">
            {fbConfigured
              ? isAr
                ? 'صفحتك مربوطة وجاهزة — وتنجم توصلك تنبيهات الصباح تلقائياً على تليغرام والهاتف الساعة التاسعة.'
                : 'Votre page Facebook est connectée et les rappels quotidiens sont actifs.'
              : isAr
                ? 'الإشعار اليومي الصباحي مفعّل تلقائياً على تليغرام وعلى تطبيق التنبيهات بالهاتف الساعة التاسعة صباحاً. وللنشر المباشر في فيسبوك يلزم إضافة بيانات الصفحة في إعدادات الخادم السرية.'
                : 'Les rappels quotidiens sont envoyés sur Telegram et ntfy chaque matin à 9h00.'}
          </p>
        </div>
      </div>
        </>
      )}

      {statusMsg && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            statusMsg.ok
              ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
              : 'border-[#D13438]/30 bg-[#D13438]/10 text-[#A4262C] dark:text-[#FF99A4]'
          }`}
        >
          {statusMsg.text}
        </div>
      )}
    </section>
  );
};
