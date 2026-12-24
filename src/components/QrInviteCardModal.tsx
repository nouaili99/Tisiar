import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, Copy, Download, Link2, Loader2, Printer, QrCode, X } from 'lucide-react';
import {
  getSafeTelegramGroupUrl,
  getWhatsAppUrl,
  useAppSettings,
} from '../context/SettingsContext';
import { getCachedShortUrl, getPromoBaseOrigin, shortenPromoUrl } from '../services/shortLinkService';
import { Language } from '../types/marketplace';

interface QrInviteCardModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
}

type InviteTargetPreset =
  | 'general'
  | 'merchant'
  | 'mechanic'
  | 'buyer'
  | 'whatsapp_diag'
  | 'telegram_club';

export const QrInviteCardModal: React.FC<QrInviteCardModalProps> = ({ open, onClose, lang }) => {
  const { settings } = useAppSettings();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [preset, setPreset] = useState<InviteTargetPreset>('whatsapp_diag');
  const [sourceTag, setSourceTag] = useState('qr_field');
  const [customTitle, setCustomTitle] = useState('');
  const [customSubtitle, setCustomSubtitle] = useState('');
  const [waGreeting, setWaGreeting] = useState(
    'عسلامة Texiar! أريد تشخيص عطل سيارتي أو البحث عن قطعة غيار.'
  );
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [shortening, setShortening] = useState(false);
  const [shortenedMap, setShortenedMap] = useState<Record<string, string>>({});
  const [qrError, setQrError] = useState<string | null>(null);

  const origin = useMemo(
    () => getPromoBaseOrigin(settings.custom_promo_url),
    [settings.custom_promo_url]
  );

  const rawTargetUrl = useMemo(() => {
    if (preset === 'whatsapp_diag') {
      const greeting =
        waGreeting.trim() || 'عسلامة Texiar! أريد تشخيص عطل سيارتي أو البحث عن قطعة غيار.';
      return getWhatsAppUrl(settings.whatsapp_number, greeting);
    }
    if (preset === 'telegram_club') {
      return (
        getSafeTelegramGroupUrl(settings.telegram_group_url) || 'https://t.me/+TD18jnYbPGgwNWJk'
      );
    }
    const cleanSource = sourceTag.trim().toLowerCase().replace(/[^a-z0-9_\-]/g, '_') || 'qr_card';
    const params = new URLSearchParams({
      utm_source: cleanSource,
      utm_medium: 'qr_invite',
      utm_campaign: `free_launch_${preset}`,
    });
    if (preset === 'merchant') params.set('join', 'merchant');
    if (preset === 'mechanic') params.set('join', 'mechanic');
    return `${origin}/?${params.toString()}`;
  }, [origin, preset, settings.telegram_group_url, settings.whatsapp_number, sourceTag, waGreeting]);

  const targetUrl =
    shortenedMap[rawTargetUrl] || getCachedShortUrl(rawTargetUrl) || rawTargetUrl;
  const isUrlShortened = targetUrl !== rawTargetUrl;

  const handleShortenQrUrl = async () => {
    setShortening(true);
    const cleanSource = sourceTag.trim().toLowerCase().replace(/[^a-z0-9_\-]/g, '_') || 'qr';
    const res = await shortenPromoUrl(rawTargetUrl, {
      alias: `qr-${preset}-${cleanSource}`.slice(0, 28),
      preferExternal: true,
    });
    setShortening(false);
    if (res.shortUrl && res.shortUrl !== rawTargetUrl) {
      setShortenedMap((prev) => ({ ...prev, [rawTargetUrl]: res.shortUrl }));
    }
  };

  const cardHeadline = useMemo(() => {
    if (customTitle.trim()) return customTitle.trim();
    switch (preset) {
      case 'whatsapp_diag':
        return 'شخّص عطل سيارتك عبر واتساب فوراً';
      case 'telegram_club':
        return 'انضم لنادي وبوت Texiar Club';
      case 'merchant':
        return 'دعوة خاصة لتجار قطع الغيار والفيراي';
      case 'mechanic':
        return 'دعوة خاصة لورشات الميكانيك والديانوستيك';
      case 'buyer':
        return 'اطلب قطعة سيارتك من 24 ولاية';
      default:
        return 'منصة Texiar';
    }
  }, [customTitle, preset]);

  const cardSubtitle = useMemo(() => {
    if (customSubtitle.trim()) return customSubtitle.trim();
    switch (preset) {
      case 'whatsapp_diag':
        return 'والآن بهذا التطبيق أصبح لهاتفك قيمة أخرى — أرسل رسالة وابدأ التشخيص';
      case 'telegram_club':
        return 'تشخيص بالصورة والصوت وعروض قطع الغيار مجاناً عبر 24 ولاية';
      case 'merchant':
        return 'استقبل طلبات حقيقية مجاناً لمدة شهرين — بلا معاليم';
      case 'mechanic':
        return 'عرّف بورشتك واستقبل طلبات تركيب وقطع غيار مجاناً';
      case 'buyer':
        return 'قارن الأسعار وتواصل مباشرة مع المحلات والورشات الموثقة';
      default:
        return 'سوق قطع الغيار والورشات في تونس — مجاني بالكامل حالياً';
    }
  }, [customSubtitle, preset]);

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    let cancelled = false;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;

    const drawCard = async () => {
      try {
        setQrError(null);
        // Clean Windows 11 Fluent light-blue gradient backdrop
        const bgGrad = ctx.createLinearGradient(0, 0, W, H);
        bgGrad.addColorStop(0, '#0B3A75');
        bgGrad.addColorStop(0.55, '#0067C0');
        bgGrad.addColorStop(1, '#0F766E');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);

        // Subtle geometric sheen accents
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.beginPath();
        ctx.arc(W * 0.9, H * 0.1, 260, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(W * 0.1, H * 0.92, 300, 0, Math.PI * 2);
        ctx.fill();

        // Main frosted card container
        const pad = 64;
        const cardX = pad;
        const cardY = 82;
        const cardW = W - pad * 2;
        const cardH = H - 164;
        const r = 44;

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.roundRect(cardX, cardY, cardW, cardH, r);
        ctx.fill();

        // Top accent bar inside card
        ctx.fillStyle = '#0067C0';
        ctx.beginPath();
        ctx.roundRect(cardX, cardY, cardW, 20, [r, r, 0, 0]);
        ctx.fill();

        // Brand title
        ctx.textAlign = 'center';
        ctx.direction = 'rtl';
        ctx.fillStyle = '#0067C0';
        ctx.font = 'bold 62px "Segoe UI", system-ui, sans-serif';
        ctx.fillText('Texiar', W / 2, cardY + 130);

        ctx.direction = 'ltr';
        ctx.fillStyle = '#475569';
        ctx.font = '600 28px "Segoe UI", system-ui, sans-serif';
        ctx.fillText('TEXIAR · TUNISIA AUTO PARTS', W / 2, cardY + 178);

        // Free launch badge pill
        const badgeText = 'إطلاق مجاني 100% — شهرين دون معاليم';
        ctx.fillStyle = '#DCFCE7';
        ctx.beginPath();
        ctx.roundRect(W / 2 - 310, cardY + 216, 620, 62, 31);
        ctx.fill();
        ctx.direction = 'rtl';
        ctx.fillStyle = '#15803D';
        ctx.font = 'bold 30px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(badgeText, W / 2, cardY + 258);

        // Headline
        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 42px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(cardHeadline.slice(0, 42), W / 2, cardY + 356);

        // Subtitle
        ctx.fillStyle = '#475569';
        ctx.font = '500 28px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(cardSubtitle.slice(0, 56), W / 2, cardY + 412);

        // Real QR code rendered offscreen then drawn crisp
        const qrCanvas = document.createElement('canvas');
        await QRCode.toCanvas(qrCanvas, targetUrl, {
          width: 460,
          margin: 2,
          errorCorrectionLevel: 'H',
          color: {
            dark: '#0F172A',
            light: '#FFFFFF',
          },
        });
        if (cancelled) return;

        // QR Frame box
        const qrBoxSize = 516;
        const qrBoxX = (W - qrBoxSize) / 2;
        const qrBoxY = cardY + 462;
        ctx.fillStyle = '#F8FAFC';
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 32);
        ctx.fill();
        ctx.stroke();

        ctx.drawImage(qrCanvas, (W - 460) / 2, qrBoxY + 28, 460, 460);

        // Call to action under QR
        ctx.direction = 'rtl';
        ctx.fillStyle = '#0067C0';
        ctx.font = 'bold 34px "Segoe UI", system-ui, sans-serif';
        ctx.fillText('امسح الكود بكاميرا هاتفك للدخول مباشرةً', W / 2, qrBoxY + qrBoxSize + 64);

        // Footer contact strip
        ctx.direction = 'ltr';
        ctx.fillStyle = '#334155';
        ctx.font = '600 26px "Segoe UI", system-ui, sans-serif';
        const tg = settings.telegram_handle || '@Katounsi';
        const contactLine = `Telegram: ${tg}`;
        ctx.fillText(contactLine, W / 2, cardY + cardH - 54);
      } catch (err) {
        if (!cancelled) {
          setQrError(err instanceof Error ? err.message : 'QR error');
        }
      }
    };

    void drawCard();
    return () => {
      cancelled = true;
    };
  }, [open, targetUrl, cardHeadline, cardSubtitle, settings.telegram_handle]);

  if (!open) return null;

  const handleDownloadPng = () => {
    if (!canvasRef.current) return;
    const dataUrl = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `texiar-qr-${preset}-${sourceTag.replace(/[^a-z0-9_\-]/gi, '_') || 'invite'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handlePrint = () => {
    if (!canvasRef.current) return;
    const dataUrl = canvasRef.current.toDataURL('image/png');
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(`
        <!doctype html>
        <html>
          <head><title>Texiar QR Invite</title>
          <style>body{margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;}img{max-width:100%;max-height:100vh;}</style>
          </head>
          <body><img src="${dataUrl}" onload="window.print();setTimeout(()=>parent.document.body.removeChild(window.frameElement),500);" /></body>
        </html>
      `);
      doc.close();
    }
  };

  const handleCopyUrl = () => {
    try {
      void navigator.clipboard?.writeText(targetUrl);
    } catch {
      // Ignore
    }
    setCopiedUrl(true);
    window.setTimeout(() => setCopiedUrl(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="fluent-card w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#CBD5E1] dark:border-white/[0.14] bg-white dark:bg-[#1E1E22] p-5 sm:p-6 space-y-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <QrCode className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
            <div>
              <h3 className="text-base font-bold text-[#1B1B1B] dark:text-white">
                {lang === 'ar'
                  ? 'بطاقة دعوة جاهزة برمز QR (للمحلات والواتساب والطباعة)'
                  : 'Carte d’invitation QR (WhatsApp & Impression)'}
              </h3>
              <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar'
                  ? 'يتضمن رابط تتبّع الحملة لتعرف من أين جاء كل تاجر أو ميكانيكي.'
                  : 'Inclut un lien UTM pour mesurer vos campagnes terrain.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.1] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Controls */}
          <div className="md:col-span-6 space-y-3.5">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                {lang === 'ar' ? 'الجمهور المستهدف بالبطاقة' : 'Public cible'}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'whatsapp_diag', ar: 'واتساب (فتح الرد الآلي 24س)', fr: 'WhatsApp (IA 24h)' },
                    { id: 'telegram_club', ar: 'نادي تليغرام Texiar Club', fr: 'Club Telegram' },
                    { id: 'merchant', ar: 'فيراي وقطع غيار', fr: 'Ferraille / Pièces' },
                    { id: 'mechanic', ar: 'ورشة ميكانيك', fr: 'Garage mécanicien' },
                    { id: 'buyer', ar: 'أصحاب السيارات', fr: 'Acheteurs' },
                    { id: 'general', ar: 'دعوة عامة', fr: 'Général' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPreset(item.id)}
                    className={`h-9 px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                      preset === item.id
                        ? 'bg-[#0067C0] text-white border-[#0067C0] dark:bg-[#4CC2FF] dark:text-[#0B192C]'
                        : 'bg-white dark:bg-[#27272B] border-[#D4DBE4] dark:border-white/[0.12] text-[#334155] dark:text-[#E2E8F0]'
                    }`}
                  >
                    {item[lang]}
                  </button>
                ))}
              </div>
            </div>

            {preset === 'whatsapp_diag' ? (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                  {lang === 'ar'
                    ? 'رسالة الدخول الجاهزة (تفتح نافذة الـ 24 ساعة وتُفعّل الرد الآلي)'
                    : 'Message pré-rempli (ouvre la fenêtre IA 24h)'}
                </label>
                <input
                  type="text"
                  value={waGreeting}
                  onChange={(e) => setWaGreeting(e.target.value)}
                  className="w-full h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#27272B]"
                />
                <p className="text-[11px] text-[#0F7B0F] dark:text-[#6CCB5F]">
                  {lang === 'ar'
                    ? 'آمن 100% وفق قواعد Meta: بمجرد إرسال الحريف هذه الرسالة يبدأ الذكاء الاصطناعي بالرد عليه آلياً.'
                    : '100% conforme Meta : dès que le client envoie ce message, l’assistant IA répond automatiquement.'}
                </p>
              </div>
            ) : preset !== 'telegram_club' ? (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                  {lang === 'ar' ? 'وسم المصدر (UTM) لتتبّع الولاية أو الحملة' : 'Tag Source (UTM)'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={sourceTag}
                  onChange={(e) => setSourceTag(e.target.value)}
                  placeholder="qr_ben_arous"
                  className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#27272B]"
                />
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                {lang === 'ar' ? 'عنوان مخصّص (اختياري)' : 'Titre personnalisé (optionnel)'}
              </label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={lang === 'ar' ? 'مثال: مرحباً بتجار فيراي بن عروس' : 'Ex : Ferrailles de Ben Arous'}
                className="w-full h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#27272B]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#334155] dark:text-[#CBD5E1]">
                {lang === 'ar' ? 'سطر توضيحي مخصّص (اختياري)' : 'Sous-titre (optionnel)'}
              </label>
              <input
                type="text"
                value={customSubtitle}
                onChange={(e) => setCustomSubtitle(e.target.value)}
                placeholder={lang === 'ar' ? 'مثال: سجّل الآن واستقبل الطلبات مباشرة' : 'Sous-titre...'}
                className="w-full h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#27272B]"
              />
            </div>

            <div className="p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-[#E2E8F0] dark:border-white/[0.08] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {isUrlShortened
                    ? lang === 'ar'
                      ? 'رابط مختصر احترافي مدمج داخل الكود:'
                      : 'Lien court professionnel inclus :'
                    : lang === 'ar'
                      ? 'رابط التتبّع المضمّن داخل الكود:'
                      : 'Lien suivi inclus :'}
                </div>
                {isUrlShortened && (
                  <span className="text-[10px] font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
                    {lang === 'ar' ? '✓ مختصر' : '✓ Court'}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  readOnly
                  dir="ltr"
                  value={targetUrl}
                  className="flex-1 min-w-[140px] h-8 px-2.5 text-[11px] font-mono rounded-lg border border-[#D4DBE4] dark:border-white/[0.1] bg-white dark:bg-[#1E1E20]"
                />
                <button
                  type="button"
                  disabled={shortening || isUrlShortened}
                  onClick={() => void handleShortenQrUrl()}
                  className="btn-crystal-soft !min-h-[32px] h-8 !px-2.5 text-[11px] shrink-0 disabled:opacity-60"
                >
                  {shortening ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {shortening
                      ? '...'
                      : isUrlShortened
                        ? lang === 'ar'
                          ? 'مختصر'
                          : 'Court'
                        : lang === 'ar'
                          ? 'اختصار'
                          : 'Raccourcir'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="btn-secondary !min-h-[32px] h-8 !px-2.5 text-[11px] shrink-0"
                >
                  {copiedUrl ? <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedUrl ? (lang === 'ar' ? 'تم النسخ' : 'Copié') : lang === 'ar' ? 'نسخ' : 'Copier'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="btn-primary h-10 px-4 text-xs flex-1"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>{lang === 'ar' ? 'تحميل بطاقة PNG عالية الدقة' : 'Télécharger PNG'}</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="btn-secondary h-10 px-4 text-xs"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>{lang === 'ar' ? 'طباعة' : 'Imprimer'}</span>
              </button>
            </div>
          </div>

          {/* Live Canvas Preview */}
          <div className="md:col-span-6 flex flex-col items-center gap-2">
            {qrError && (
              <div className="text-xs text-[#DC2626] font-semibold">{qrError}</div>
            )}
            <div className="w-full max-w-[320px] rounded-2xl overflow-hidden border border-[#CBD5E1] dark:border-white/[0.12] shadow-lg bg-[#0067C0]">
              <canvas
                ref={canvasRef}
                className="w-full h-auto block"
              />
            </div>
            <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              1080 × 1350 px · {lang === 'ar' ? 'مناسب لواتساب، فيسبوك والطباعة A4/A5' : 'Prêt WhatsApp / Impression'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
