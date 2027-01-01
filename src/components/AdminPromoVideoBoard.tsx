import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Film,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { Language } from '../types/marketplace';

interface AdminPromoVideoBoardProps {
  lang: Language;
  initialBrandTitle?: string;
  initialAnnouncement?: string;
  initialWebsiteText?: string;
  dateStr: string;
  daysRemaining: number;
  adminToken?: string | null;
}

type VoiceId = 'Charon' | 'Kore' | 'Puck';

const VIDEO_W = 1280;
const VIDEO_H = 720;

const easeOutCubic = (x: number): number => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
const easeInOutCubic = (x: number): number => {
  const t = Math.max(0, Math.min(1, x));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};

function drawRoundRect(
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

function wrapLines(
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

function drawTexiarBadgeIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Clean stylized automotive swoop + gear accent (navy & gold)
  ctx.strokeStyle = '#0B1F44';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, 34, Math.PI * 0.75, Math.PI * 2.05);
  ctx.stroke();

  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-26, 18);
  ctx.quadraticCurveTo(0, -16, 36, -24);
  ctx.stroke();

  ctx.fillStyle = '#1D4ED8';
  ctx.beginPath();
  ctx.moveTo(22, -26);
  ctx.lineTo(42, -27);
  ctx.lineTo(31, -10);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0B1F44';
  ctx.beginPath();
  ctx.arc(0, 4, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawMegaphone(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  t: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  const bob = Math.sin(t * 4.2) * 5;
  ctx.translate(0, bob);
  ctx.rotate(-0.22 + Math.sin(t * 3.1) * 0.04);

  // Soft shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.beginPath();
  ctx.ellipse(0, 56, 46, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Handle
  ctx.fillStyle = '#0B1F44';
  drawRoundRect(ctx, -28, 12, 18, 38, 8);
  ctx.fill();

  // Cone body
  const coneGrad = ctx.createLinearGradient(-40, -30, 52, 20);
  coneGrad.addColorStop(0, '#E2E8F0');
  coneGrad.addColorStop(0.55, '#F8FAFC');
  coneGrad.addColorStop(1, '#CBD5E1');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(-36, -12);
  ctx.lineTo(40, -40);
  ctx.lineTo(40, 32);
  ctx.lineTo(-36, 10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Blue rim & back cap
  ctx.fillStyle = '#1D4ED8';
  drawRoundRect(ctx, -46, -16, 20, 30, 8);
  ctx.fill();
  ctx.fillStyle = '#2563EB';
  ctx.beginPath();
  ctx.ellipse(40, -4, 12, 36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1E3A8A';
  ctx.beginPath();
  ctx.ellipse(40, -4, 6, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Animated sound wave arcs
  const pulse = (t * 2.2) % 1;
  ctx.strokeStyle = '#0B1F44';
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i += 1) {
    const waveAlpha = Math.max(0.15, 1 - Math.abs(pulse - i * 0.28) * 2.2);
    ctx.globalAlpha = waveAlpha;
    ctx.lineWidth = 4;
    const dist = 62 + i * 16;
    ctx.beginPath();
    ctx.arc(36, -4, dist, -0.52, 0.52);
    ctx.stroke();
  }
  ctx.restore();
}

function renderScene1(
  ctx: CanvasRenderingContext2D,
  t: number,
  sceneProgress: number,
  brandTitle: string,
  announcement: string
) {
  // Bright clean silver-slate broadcast background
  const bg = ctx.createRadialGradient(
    VIDEO_W * 0.55,
    VIDEO_H * 0.42,
    40,
    VIDEO_W * 0.5,
    VIDEO_H * 0.5,
    820
  );
  bg.addColorStop(0, '#F8FAFC');
  bg.addColorStop(0.55, '#DCE4EE');
  bg.addColorStop(1, '#94A3B8');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIDEO_W, VIDEO_H);

  // Faint floating tech grid & bokeh dots
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = 1.5;
  for (let x = -40; x < VIDEO_W + 80; x += 96) {
    ctx.beginPath();
    ctx.moveTo(x + ((t * 14) % 96), 0);
    ctx.lineTo(x + ((t * 14) % 96), VIDEO_H);
    ctx.stroke();
  }
  for (let i = 0; i < 14; i += 1) {
    const px = ((i * 113 + t * (12 + (i % 4) * 5)) % (VIDEO_W + 80)) - 40;
    const py = 70 + ((i * 89) % (VIDEO_H - 140));
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.55)' : 'rgba(59,130,246,0.12)';
    const sz = 10 + (i % 4) * 8;
    ctx.fillRect(px, py, sz, sz);
  }
  ctx.restore();

  // Left logo panel (matches screenshot layout)
  const logoSlide = easeOutCubic(sceneProgress * 2.4);
  ctx.save();
  ctx.translate(-90 * (1 - logoSlide), 0);
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  drawRoundRect(ctx, 76, 178, 250, 360, 34);
  ctx.fill();
  ctx.strokeStyle = 'rgba(11,31,68,0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();

  drawTexiarBadgeIcon(ctx, 201, 290, 1.55);

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0B1F44';
  ctx.font = '700 44px "Cairo", system-ui, sans-serif';
  ctx.fillText('تاكسيار', 201, 412);

  ctx.direction = 'ltr';
  ctx.fillStyle = '#1D4ED8';
  ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('TEXIAR TUNISIE', 201, 464);
  ctx.restore();

  // Animated Megaphone hovering above capsules
  const megaIn = easeOutCubic((sceneProgress - 0.04) * 2.6);
  ctx.save();
  ctx.globalAlpha = megaIn;
  ctx.translate(0, -35 * (1 - megaIn));
  drawMegaphone(ctx, 790, 178, t);
  ctx.restore();

  // Top Navy Brand Capsule
  const cap1In = easeOutCubic((sceneProgress - 0.08) * 2.6);
  ctx.save();
  ctx.globalAlpha = cap1In;
  ctx.translate(80 * (1 - cap1In), 0);
  const cap1X = 390;
  const cap1Y = 266;
  const cap1W = 810;
  const cap1H = 112;
  ctx.shadowColor = 'rgba(11, 31, 68, 0.28)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#0B1F44';
  drawRoundRect(ctx, cap1X, cap1Y, cap1W, cap1H, 34);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  // Sheen sweep inside navy capsule
  const sheenX = cap1X + ((t * 280) % (cap1W + 260)) - 130;
  ctx.save();
  drawRoundRect(ctx, cap1X, cap1Y, cap1W, cap1H, 34);
  ctx.clip();
  const sheenGrad = ctx.createLinearGradient(sheenX - 60, 0, sheenX + 60, 0);
  sheenGrad.addColorStop(0, 'rgba(255,255,255,0)');
  sheenGrad.addColorStop(0.5, 'rgba(255,255,255,0.16)');
  sheenGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheenGrad;
  ctx.fillRect(cap1X, cap1Y, cap1W, cap1H);
  ctx.restore();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 58px "Cairo", system-ui, sans-serif';
  ctx.fillText(brandTitle || 'منصة تاكسيار', cap1X + cap1W / 2, cap1Y + cap1H / 2 + 2);
  ctx.restore();

  // Bottom Frosted Announcement Capsule
  const cap2In = easeOutCubic((sceneProgress - 0.16) * 2.5);
  ctx.save();
  ctx.globalAlpha = cap2In;
  ctx.translate(0, 48 * (1 - cap2In));
  const cap2X = 390;
  const cap2Y = 406;
  const cap2W = 810;
  const cap2H = 192;
  ctx.shadowColor = 'rgba(15, 23, 42, 0.18)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
  drawRoundRect(ctx, cap2X, cap2Y, cap2W, cap2H, 38);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 46px "Cairo", system-ui, sans-serif';
  const lines = wrapLines(ctx, announcement, cap2W - 76, 2);
  if (lines.length === 1) {
    ctx.fillText(lines[0], cap2X + cap2W / 2, cap2Y + cap2H / 2 + 2);
  } else {
    ctx.fillText(lines[0], cap2X + cap2W / 2, cap2Y + cap2H / 2 - 30);
    ctx.fillStyle = '#1D4ED8';
    ctx.fillText(lines[1], cap2X + cap2W / 2, cap2Y + cap2H / 2 + 34);
  }
  ctx.restore();
}

function renderScene2(
  ctx: CanvasRenderingContext2D,
  t: number,
  sceneProgress: number,
  websiteText: string
) {
  // Dramatic midnight-cyan tech background (matches screenshot 202446)
  const bg = ctx.createRadialGradient(
    VIDEO_W * 0.5,
    VIDEO_H * 0.45,
    30,
    VIDEO_W * 0.5,
    VIDEO_H * 0.5,
    840
  );
  bg.addColorStop(0, '#0C3B5E');
  bg.addColorStop(0.5, '#071D33');
  bg.addColorStop(1, '#020914');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIDEO_W, VIDEO_H);

  // Subtle circuit-board lines & glowing nodes
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.lineWidth = 2;
  const circuits: Array<Array<[number, number]>> = [
    [[0, 140], [190, 140], [230, 180], [340, 180]],
    [[0, 520], [140, 520], [185, 475], [270, 475]],
    [[1280, 120], [1080, 120], [1020, 180], [920, 180]],
    [[1280, 490], [1120, 490], [1060, 430], [960, 430]],
    [[260, 0], [260, 90], [320, 150]],
    [[1010, 720], [1010, 620], [960, 570]],
    [[140, 720], [140, 610], [210, 540]],
    [[1160, 0], [1160, 75], [1095, 140]],
  ];
  for (const pts of circuits) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.stroke();
    const last = pts[pts.length - 1];
    ctx.fillStyle = 'rgba(125, 211, 252, 0.45)';
    ctx.beginPath();
    ctx.arc(last[0], last[1], 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sweeping golden-cyan light wave ribbons
  for (let w = 0; w < 2; w += 1) {
    ctx.beginPath();
    const grad = ctx.createLinearGradient(0, 0, VIDEO_W, 0);
    if (w === 0) {
      grad.addColorStop(0, 'rgba(56,189,248,0)');
      grad.addColorStop(0.5, 'rgba(253,224,71,0.34)');
      grad.addColorStop(1, 'rgba(56,189,248,0)');
    } else {
      grad.addColorStop(0, 'rgba(56,189,248,0)');
      grad.addColorStop(0.5, 'rgba(56,189,248,0.35)');
      grad.addColorStop(1, 'rgba(56,189,248,0)');
    }
    ctx.strokeStyle = grad;
    ctx.lineWidth = w === 0 ? 4 : 2.5;
    for (let x = 0; x <= VIDEO_W; x += 24) {
      const y =
        390 +
        Math.sin(x * 0.0055 + t * (w === 0 ? 1.8 : 1.2) + w * 2) * (w === 0 ? 64 : 88) +
        (w === 0 ? -15 : 22);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Drifting golden/cyan sparks
  for (let i = 0; i < 24; i += 1) {
    const sx = (i * 197 + t * (28 + (i % 5) * 8)) % VIDEO_W;
    const sy = 90 + ((i * 131 + Math.sin(t * 2 + i) * 30) % (VIDEO_H - 180));
    const sr = 2 + (i % 3) * 1.5;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(253, 230, 138, 0.72)' : 'rgba(125, 211, 252, 0.72)';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Top-left white curved corner logo badge (matches screenshot)
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(255, 0);
  ctx.quadraticCurveTo(220, 170, 0, 195);
  ctx.closePath();
  ctx.fill();
  drawTexiarBadgeIcon(ctx, 88, 66, 0.85);
  ctx.fillStyle = '#0B1F44';
  ctx.font = '700 26px "Cairo", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.direction = 'rtl';
  ctx.fillText('تاكسيار', 88, 128);
  ctx.restore();

  // Glowing central glassmorphism CTA box
  const boxIn = easeOutCubic(sceneProgress * 2.2);
  ctx.save();
  ctx.globalAlpha = boxIn;
  const scale = 0.92 + 0.08 * boxIn;
  ctx.translate(VIDEO_W / 2, 310);
  ctx.scale(scale, scale);

  const bw = 820;
  const bh = 250;
  ctx.shadowColor = 'rgba(56, 189, 248, 0.65)';
  ctx.shadowBlur = 38;
  ctx.fillStyle = 'rgba(7, 25, 48, 0.64)';
  drawRoundRect(ctx, -bw / 2, -bh / 2, bw, bh, 42);
  ctx.fill();

  ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.shadowColor = 'transparent';

  // Inner subtle highlight line at top
  const topHighlight = ctx.createLinearGradient(-bw / 3, 0, bw / 3, 0);
  topHighlight.addColorStop(0, 'rgba(255,255,255,0)');
  topHighlight.addColorStop(0.5, 'rgba(255,255,255,0.9)');
  topHighlight.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.strokeStyle = topHighlight;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-bw / 3, -bh / 2);
  ctx.lineTo(bw / 3, -bh / 2);
  ctx.stroke();

  // Text inside glowing box
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '700 46px "Cairo", system-ui, sans-serif';
  ctx.fillText('بقية التفاصيل على موقع', 0, -48);

  ctx.direction = 'ltr';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 56px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
  ctx.shadowBlur = 18;
  ctx.fillText(websiteText || 'qit-a-tn.ai.studio', 0, 38);
  ctx.shadowColor = 'transparent';
  ctx.restore();

  // Glowing glass search bar below the card with typing animation
  const barIn = easeOutCubic((sceneProgress - 0.12) * 2.4);
  ctx.save();
  ctx.globalAlpha = barIn;
  const barW = 860;
  const barH = 82;
  const barX = (VIDEO_W - barW) / 2;
  const barY = 515;
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  drawRoundRect(ctx, barX, barY, barW, barH, 41);
  ctx.fill();
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.52)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Magnifying glass icon on right side
  ctx.strokeStyle = '#E0F2FE';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(barX + barW - 52, barY + barH / 2 - 4, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(barX + barW - 41, barY + barH / 2 + 7);
  ctx.lineTo(barX + barW - 28, barY + barH / 2 + 20);
  ctx.stroke();

  // Typed text inside search bar
  const fullTyping = websiteText || 'qit-a-tn.ai.studio';
  const typeProg = Math.max(0, Math.min(1, (sceneProgress - 0.2) / 0.52));
  const typedLen = Math.round(fullTyping.length * typeProg);
  const typed = fullTyping.slice(0, typedLen);
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(240, 249, 255, 0.92)';
  ctx.font = '600 32px "JetBrains Mono", monospace';
  const caret = Math.floor(t * 3) % 2 === 0 && typeProg < 1 ? '|' : '';
  ctx.fillText(`${typed}${caret}`, barX + 44, barY + barH / 2 + 1);
  ctx.restore();

  // Animated pointer arrow gliding to the URL and clicking
  const curProg = easeInOutCubic((sceneProgress - 0.25) / 0.45);
  const cx = 980 + (785 - 980) * curProg;
  const cy = 485 + (382 - 485) * curProg;
  if (sceneProgress > 0.68) {
    const rippleP = Math.min(1, (sceneProgress - 0.68) / 0.25);
    ctx.save();
    ctx.strokeStyle = `rgba(125, 211, 252, ${1 - rippleP})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(785, 382, 16 + rippleP * 54, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#E2E8F0';
  ctx.strokeStyle = '#0B1F44';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 44);
  ctx.lineTo(13, 33);
  ctx.lineTo(24, 52);
  ctx.lineTo(32, 47);
  ctx.lineTo(22, 29);
  ctx.lineTo(37, 29);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function renderVideoFrame(
  ctx: CanvasRenderingContext2D,
  currentSec: number,
  totalSec: number,
  brandTitle: string,
  announcement: string,
  websiteText: string
) {
  const safeTotal = Math.max(4, totalSec);
  const splitSec = safeTotal * 0.56;
  const fadeDur = 0.65;

  if (currentSec < splitSec - fadeDur / 2) {
    const p = Math.max(0, Math.min(1, currentSec / splitSec));
    renderScene1(ctx, currentSec, p, brandTitle, announcement);
  } else if (currentSec > splitSec + fadeDur / 2) {
    const p = Math.max(0, Math.min(1, (currentSec - splitSec) / (safeTotal - splitSec)));
    renderScene2(ctx, currentSec, p, websiteText);
  } else {
    const mix = (currentSec - (splitSec - fadeDur / 2)) / fadeDur;
    renderScene1(ctx, currentSec, 1, brandTitle, announcement);
    ctx.save();
    ctx.globalAlpha = easeInOutCubic(mix);
    renderScene2(ctx, currentSec, Math.max(0, mix * 0.25), websiteText);
    ctx.restore();
  }
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mimeType || 'audio/wav' });
}

export const AdminPromoVideoBoard: React.FC<AdminPromoVideoBoardProps> = ({
  lang,
  initialBrandTitle,
  initialAnnouncement,
  initialWebsiteText,
  dateStr,
  daysRemaining,
  adminToken = null,
}) => {
  const isAr = lang === 'ar';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);

  const [brandTitle, setBrandTitle] = useState(initialBrandTitle || 'منصة تاكسيار');
  const [announcement, setAnnouncement] = useState(
    initialAnnouncement ||
      (daysRemaining > 0
        ? `تعلن عن تسجيل مجاني شهرين لسنة 2027`
        : 'تشخيص أعطال السيارات وقطع الغيار في تونس')
  );
  const [websiteText, setWebsiteText] = useState(initialWebsiteText || 'qit-a-tn.ai.studio');
  const [voice, setVoice] = useState<VoiceId>('Charon');
  const [voiceScript, setVoiceScript] = useState(
    `منصة تاكسيار تعلن عن تسجيل مجاني لمدة شهرين لجميع أصحاب السيارات وتجار قطع الغيار والورشات في كامل تونس. بقية التفاصيل على موقعنا.`
  );

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioDurationSec, setAudioDurationSec] = useState<number>(0);
  const [generatingVoice, setGeneratingVoice] = useState(false);

  const [playing, setPlaying] = useState(false);
  const [progressSec, setProgressSec] = useState(0);
  const [recording, setRecording] = useState(false);
  const [recordPct, setRecordPct] = useState(0);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const totalDuration = Math.max(9.5, audioDurationSec > 0 ? audioDurationSec + 1.2 : 10);

  const flash = useCallback((text: string, ok = true) => {
    setNotice({ ok, text });
    window.setTimeout(() => setNotice((cur) => (cur?.text === text ? null : cur)), 5500);
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  // Draw initial / scrubbed frame when paused
  useEffect(() => {
    if (playing || recording) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderVideoFrame(ctx, progressSec, totalDuration, brandTitle, announcement, websiteText);
  }, [brandTitle, announcement, websiteText, progressSec, totalDuration, playing, recording]);

  const stopPlayback = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
    }
    setPlaying(false);
  }, []);

  const handleTogglePlay = async () => {
    if (playing) {
      stopPlayback();
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      try {
        await document.fonts.ready;
      } catch {
        // continue
      }
    }

    const startOffset = progressSec >= totalDuration - 0.15 ? 0 : progressSec;
    if (audioElRef.current && audioUrl) {
      audioElRef.current.currentTime = Math.min(startOffset, audioDurationSec || startOffset);
      void audioElRef.current.play().catch(() => {});
    }

    const startMs = performance.now() - startOffset * 1000;
    setPlaying(true);

    const tick = () => {
      const elapsed = (performance.now() - startMs) / 1000;
      const clamped = Math.min(elapsed, totalDuration);
      renderVideoFrame(ctx, clamped, totalDuration, brandTitle, announcement, websiteText);
      setProgressSec(clamped);
      if (elapsed < totalDuration) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setPlaying(false);
        rafRef.current = null;
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleReplay = () => {
    stopPlayback();
    setProgressSec(0);
    window.setTimeout(() => {
      void handleTogglePlay();
    }, 30);
  };

  const handleGenerateVoiceover = async () => {
    if (!adminToken) {
      flash(
        isAr
          ? 'سجّل دخول الإدارة أولاً لتوليد البيان الصوتي.'
          : 'Connectez-vous en admin pour générer la voix off.',
        false
      );
      return;
    }
    if (voiceScript.trim().length < 8) {
      flash(isAr ? 'اكتب نص قصير للبيان الصوتي أولاً.' : 'Texte trop court.', false);
      return;
    }
    setGeneratingVoice(true);
    try {
      const resp = await fetch('/api/outreach-voice', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          script: voiceScript.trim().slice(0, 700),
          lang: 'ar',
          voice,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.audioBase64) {
        throw new Error(data.error || 'VOICE_FAILED');
      }
      const blob = base64ToBlob(data.audioBase64, data.mimeType || 'audio/wav');
      const nextUrl = URL.createObjectURL(blob);
      const arrBuf = await blob.arrayBuffer();
      const tempCtx = new AudioContext();
      const decoded = await tempCtx.decodeAudioData(arrBuf.slice(0));
      void tempCtx.close();

      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setAudioBlob(blob);
      setAudioDurationSec(decoded.duration);
      setProgressSec(0);
      flash(
        isAr
          ? `تم توليد البيان الصوتي بنجاح (${Math.round(decoded.duration)} ثانية) ومزامنته مع الفيديو.`
          : `Voix off générée (${Math.round(decoded.duration)} s) et synchronisée.`
      );
    } catch {
      flash(
        isAr
          ? 'تعذّر توليد البيان الصوتي حالياً — عاود جرب بعد شوية.'
          : 'Échec de génération de la voix off.',
        false
      );
    } finally {
      setGeneratingVoice(false);
    }
  };

  const handleExportVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      flash(
        isAr
          ? 'متصفحك الحالي ما يدعمش تسجيل الفيديو مباشرة — استعمل متصفح أحدث.'
          : 'Votre navigateur ne supporte pas l’export vidéo direct.',
        false
      );
      return;
    }

    stopPlayback();
    setRecording(true);
    setRecordPct(0);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setRecording(false);
      return;
    }

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      try {
        await document.fonts.ready;
      } catch {
        // ignore
      }
    }

    const canvasStream = canvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    let audioCtx: AudioContext | null = null;
    let sourceNode: AudioBufferSourceNode | null = null;

    if (audioBlob) {
      try {
        audioCtx = new AudioContext();
        await audioCtx.resume();
        const buf = await audioBlob.arrayBuffer();
        const decoded = await audioCtx.decodeAudioData(buf.slice(0));
        const dest = audioCtx.createMediaStreamDestination();
        sourceNode = audioCtx.createBufferSource();
        sourceNode.buffer = decoded;
        sourceNode.connect(dest);
        tracks.push(...dest.stream.getAudioTracks());
      } catch {
        // Proceed with video-only if audio track merge fails
      }
    }

    const combinedStream = new MediaStream(tracks);
    const mimeCandidates = [
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    const pickedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const recorder = new MediaRecorder(
      combinedStream,
      pickedMime ? { mimeType: pickedMime, videoBitsPerSecond: 3_500_000 } : undefined
    );

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (evt) => {
      if (evt.data && evt.data.size > 0) chunks.push(evt.data);
    };

    const donePromise = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    recorder.start(200);
    if (sourceNode) sourceNode.start(0);

    const startMs = performance.now();
    await new Promise<void>((resolve) => {
      const step = () => {
        const elapsed = (performance.now() - startMs) / 1000;
        const clamped = Math.min(elapsed, totalDuration);
        renderVideoFrame(ctx, clamped, totalDuration, brandTitle, announcement, websiteText);
        setProgressSec(clamped);
        setRecordPct(Math.round((clamped / totalDuration) * 100));
        if (elapsed < totalDuration) {
          requestAnimationFrame(step);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(step);
    });

    recorder.stop();
    if (sourceNode) {
      try {
        sourceNode.stop();
      } catch {
        // already stopped
      }
    }
    await donePromise;
    if (audioCtx) {
      void audioCtx.close();
    }

    const outType = pickedMime.startsWith('video/mp4') ? 'video/mp4' : 'video/webm';
    const ext = outType === 'video/mp4' ? 'mp4' : 'webm';
    const outBlob = new Blob(chunks, { type: outType });
    const url = URL.createObjectURL(outBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `texiar-promo-video-${dateStr}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);

    setRecording(false);
    setRecordPct(0);
    flash(
      audioBlob
        ? isAr
          ? 'تم تحميل الفيديو مع البيان الصوتي بنجاح — جاهز لرفعه في فيسبوك وواتساب!'
          : 'Vidéo exportée avec voix off !'
        : isAr
          ? 'تم تحميل الفيديو بنجاح (بلا صوت — اضغط «ولّد البيان الصوتي» إذا تحبو مع صوت).'
          : 'Vidéo exportée (sans audio).'
    );
  };

  return (
    <div className="space-y-4">
      {audioUrl && <audio ref={audioElRef} src={audioUrl} preload="auto" className="hidden" />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Live 16:9 Broadcast Promo Canvas */}
        <div className="lg:col-span-7 space-y-2.5">
          <div className="rounded-2xl overflow-hidden border border-[#E2E8F0] dark:border-white/[0.12] bg-[#071D33] aspect-video shadow-md">
            <canvas
              ref={canvasRef}
              width={VIDEO_W}
              height={VIDEO_H}
              className="w-full h-full block"
              aria-label={announcement}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={recording}
              onClick={() => void handleTogglePlay()}
              className="h-9 px-3.5 rounded-xl bg-[#0067C0] hover:bg-[#005A9E] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{playing ? (isAr ? 'إيقاف' : 'Pause') : isAr ? 'معاينة الفيديو' : 'Lire'}</span>
            </button>

            <button
              type="button"
              disabled={recording}
              onClick={handleReplay}
              className="h-9 px-3 rounded-xl border border-[#CBD5E1] dark:border-white/[0.15] bg-white dark:bg-[#242424] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isAr ? 'إعادة' : 'Revoir'}</span>
            </button>

            <input
              type="range"
              min={0}
              max={totalDuration}
              step={0.05}
              value={progressSec}
              disabled={recording}
              onChange={(e) => {
                stopPlayback();
                setProgressSec(Number(e.target.value));
              }}
              className="flex-1 min-w-[120px] accent-[#0067C0] cursor-pointer"
              aria-label={isAr ? 'تقدم الفيديو' : 'Progression'}
            />
            <span className="text-[11px] font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3]">
              {Math.floor(progressSec)}s / {Math.ceil(totalDuration)}s
            </span>
          </div>
        </div>

        {/* Editable Text & Voiceover Controls */}
        <div className="lg:col-span-5 space-y-3">
          <div className="grid grid-cols-1 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-[#5C5C5C] dark:text-[#A3A3A3]">
                {isAr ? 'عنوان الشريط العلوي (المشهد الأول):' : 'Bandeau principal :'}
              </label>
              <input
                type="text"
                value={brandTitle}
                onChange={(e) => setBrandTitle(e.target.value)}
                maxLength={40}
                className="w-full h-9 px-3 rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#141416] text-xs font-semibold text-[#1B1B1B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-[#5C5C5C] dark:text-[#A3A3A3]">
                {isAr ? 'نص الإعلان البارز (المشهد الأول):' : 'Annonce principale :'}
              </label>
              <input
                type="text"
                value={announcement}
                onChange={(e) => setAnnouncement(e.target.value)}
                maxLength={70}
                className="w-full h-9 px-3 rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#141416] text-xs font-semibold text-[#1B1B1B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-[#5C5C5C] dark:text-[#A3A3A3]">
                {isAr ? 'رابط الموقع في اللوحة الأخيرة:' : 'Adresse affichée à la fin :'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={websiteText}
                onChange={(e) => setWebsiteText(e.target.value)}
                maxLength={36}
                className="w-full h-9 px-3 rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#141416] text-xs font-mono-tabular font-semibold text-[#1B1B1B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {isAr ? 'نص البيان الصوتي المرافق للفيديو:' : 'Script de la voix off :'}
                </label>
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value as VoiceId)}
                  className="h-6 px-2 rounded-md border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#141416] text-[10px] font-semibold"
                >
                  <option value="Charon">{isAr ? 'صوت رجالي واثق' : 'Voix masculine'}</option>
                  <option value="Puck">{isAr ? 'صوت شبابي نشيط' : 'Voix dynamique'}</option>
                  <option value="Kore">{isAr ? 'صوت نسائي ودود' : 'Voix féminine'}</option>
                </select>
              </div>
              <textarea
                rows={3}
                dir="rtl"
                maxLength={650}
                value={voiceScript}
                onChange={(e) => setVoiceScript(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#141416] text-xs leading-relaxed text-[#1B1B1B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C3AED]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              disabled={generatingVoice || recording}
              onClick={() => void handleGenerateVoiceover()}
              className="h-9 px-3.5 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {generatingVoice ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {generatingVoice
                  ? isAr
                    ? 'جارٍ توليد البيان الصوتي...'
                    : 'Génération...'
                  : audioUrl
                    ? isAr
                      ? 'أعد توليد البيان الصوتي'
                      : 'Regénérer la voix off'
                    : isAr
                      ? 'ولّد البيان الصوتي للفيديو'
                      : 'Générer la voix off'}
              </span>
            </button>

            <button
              type="button"
              disabled={recording || generatingVoice}
              onClick={() => void handleExportVideo()}
              className="h-10 px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {recording ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Film className="w-4 h-4 shrink-0" />
              )}
              <span>
                {recording
                  ? isAr
                    ? `جارٍ تسجيل الفيديو... ${recordPct}%`
                    : `Export en cours... ${recordPct}%`
                  : isAr
                    ? 'حمّل الفيديو مع البيان الصوتي'
                    : 'Télécharger la vidéo'}
              </span>
            </button>

            {audioUrl && (
              <a
                href={audioUrl}
                download={`texiar-voiceover-${dateStr}.wav`}
                className="h-8 px-3 rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#242424] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Volume2 className="w-3.5 h-3.5 text-[#7C3AED]" />
                <span>{isAr ? 'تحميل ملف الصوت وحده' : 'Télécharger l’audio'}</span>
                <Download className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            notice.ok
              ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
              : 'border-[#D13438]/30 bg-[#D13438]/10 text-[#A4262C] dark:text-[#FF99A4]'
          }`}
        >
          {notice.text}
        </div>
      )}
    </div>
  );
};
