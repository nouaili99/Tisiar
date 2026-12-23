import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Award, Check, Copy, Download, ShieldCheck, Wrench, X } from 'lucide-react';
import { TUNISIA_GOVERNORATES, getGovernorateLabel } from '../data/tunisiaCatalog';
import { useAppSettings, getSafeTelegramGroupUrl } from '../context/SettingsContext';
import { TELEGRAM_GROUP_URL } from '../config/appConfig';
import { getPlatformShortUrl } from '../services/shortLinkService';
import { Language, MechanicWorkshop, Merchant } from '../types/marketplace';

export type FounderRole = 'mechanic' | 'merchant' | 'expert';

export const FOUNDER_QUOTA_PER_GOV = 50;

interface FounderCardModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  merchants: Merchant[];
  mechanics: MechanicWorkshop[];
  initialName?: string;
  initialGovernorateId?: string;
  initialRole?: FounderRole;
  challengeScore?: { score: number; total: number } | null;
  onRegisterWorkshop?: () => void;
}

export const FounderCardModal: React.FC<FounderCardModalProps> = ({
  open,
  onClose,
  lang,
  merchants,
  mechanics,
  initialName = '',
  initialGovernorateId = 'tunis',
  initialRole = 'mechanic',
  challengeScore = null,
  onRegisterWorkshop,
}) => {
  const { settings } = useAppSettings();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [role, setRole] = useState<FounderRole>(initialRole);
  const [partnerName, setPartnerName] = useState(initialName);
  const [governorateId, setGovernorateId] = useState(initialGovernorateId);
  const [copiedPost, setCopiedPost] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialName) setPartnerName(initialName);
    if (initialGovernorateId) setGovernorateId(initialGovernorateId);
    setRole(initialRole);
  }, [open, initialName, initialGovernorateId, initialRole]);

  const platformShortUrl = useMemo(
    () => getPlatformShortUrl(settings.custom_promo_url),
    [settings.custom_promo_url]
  );
  const clubUrl = useMemo(
    () => getSafeTelegramGroupUrl(settings.telegram_group_url) || TELEGRAM_GROUP_URL,
    [settings.telegram_group_url]
  );

  const govStats = useMemo(() => {
    const activeMerchants = merchants.filter(
      (m) => m.governorateId === governorateId && m.verificationStatus !== 'revoked'
    ).length;
    const activeMechanics = mechanics.filter(
      (w) => w.governorateId === governorateId && w.verificationStatus !== 'revoked'
    ).length;
    const occupied = activeMerchants + activeMechanics;
    const remaining = Math.max(0, FOUNDER_QUOTA_PER_GOV - occupied);
    return { occupied, remaining };
  }, [merchants, mechanics, governorateId]);

  const govLabelAr = getGovernorateLabel(governorateId, 'ar');
  const govLabelFr = getGovernorateLabel(governorateId, 'fr');

  const resolvedDisplayName = useMemo(() => {
    const trimmed = partnerName.trim();
    if (trimmed) return trimmed;
    if (role === 'mechanic') {
      return lang === 'ar' ? `ورشة ${govLabelAr} النموذجية` : `Garage Partenaire · ${govLabelFr}`;
    }
    if (role === 'merchant') {
      return lang === 'ar' ? `محل ${govLabelAr} لقطع الغيار` : `Pièces Auto · ${govLabelFr}`;
    }
    return lang === 'ar' ? `خبير سيارات · ${govLabelAr}` : `Expert Auto · ${govLabelFr}`;
  }, [partnerName, role, lang, govLabelAr, govLabelFr]);

  const roleSubtitle = useMemo(() => {
    if (role === 'mechanic') {
      return lang === 'ar'
        ? 'شريك مؤسس · ورشة ميكانيك وتشخيص معتمدة'
        : 'Partenaire Fondateur · Garage & Diagnostic Certifié';
    }
    if (role === 'merchant') {
      return lang === 'ar'
        ? 'شريك مؤسس · موزع قطع غيار وفيراي معتمد'
        : 'Partenaire Fondateur · Distributeur & Ferraille';
    }
    return lang === 'ar'
      ? 'عضو مميز · اجتاز تحدي خبير Texiar'
      : 'Membre Certifié · Défi Expert Texiar';
  }, [role, lang]);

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

    const renderCard = async () => {
      try {
        // Executive deep automotive slate backdrop
        const bgGrad = ctx.createLinearGradient(0, 0, W, H);
        bgGrad.addColorStop(0, '#0B1628');
        bgGrad.addColorStop(0.55, '#10243E');
        bgGrad.addColorStop(1, '#09111F');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);

        // Crisp subtle hairline border frame
        ctx.strokeStyle = 'rgba(212, 167, 44, 0.42)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(44, 44, W - 88, H - 88, 36);
        ctx.stroke();

        // Inner card surface
        const cardX = 72;
        const cardY = 72;
        const cardW = W - 144;
        const cardH = H - 144;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.roundRect(cardX, cardY, cardW, cardH, 28);
        ctx.fill();

        // Top gold + azure accent header band
        const headerGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY);
        headerGrad.addColorStop(0, '#0056A3');
        headerGrad.addColorStop(1, '#0B2F59');
        ctx.fillStyle = headerGrad;
        ctx.beginPath();
        ctx.roundRect(cardX, cardY, cardW, 220, [28, 28, 0, 0]);
        ctx.fill();

        // Thin metallic gold divider line under header
        ctx.fillStyle = '#D4A72C';
        ctx.fillRect(cardX, cardY + 216, cardW, 8);

        // Brand Wordmark
        ctx.textAlign = 'center';
        ctx.direction = 'ltr';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 64px "Plus Jakarta Sans", "Segoe UI", sans-serif';
        ctx.fillText('Texiar', W / 2, cardY + 114);

        ctx.fillStyle = '#BAE6FD';
        ctx.font = '600 24px "Plus Jakarta Sans", "Segoe UI", sans-serif';
        ctx.fillText('TUNISIA CERTIFIED AUTO NETWORK · 24 GOVERNORATES', W / 2, cardY + 168);

        // Certificate Classification
        ctx.direction = lang === 'ar' ? 'rtl' : 'ltr';
        ctx.fillStyle = '#8C6200';
        ctx.font = 'bold 30px "Cairo", "Segoe UI", sans-serif';
        ctx.fillText(
          lang === 'ar'
            ? `بطاقة شريك مؤسس · الدفعة الأولى (${FOUNDER_QUOTA_PER_GOV} أوائل)`
            : `CARTE PARTENAIRE FONDATEUR · TOP ${FOUNDER_QUOTA_PER_GOV}`,
          W / 2,
          cardY + 305
        );

        // Main Shop / Partner Name
        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 54px "Cairo", "Segoe UI", sans-serif';
        ctx.fillText(resolvedDisplayName.slice(0, 34), W / 2, cardY + 402);

        // Role subtitle
        ctx.fillStyle = '#0067C0';
        ctx.font = '600 30px "Cairo", "Segoe UI", sans-serif';
        ctx.fillText(roleSubtitle, W / 2, cardY + 462);

        // Governorate & Challenge achievement line
        ctx.fillStyle = '#475569';
        ctx.font = '600 27px "Cairo", "Segoe UI", sans-serif';
        const metaLine =
          challengeScore && challengeScore.score > 0
            ? lang === 'ar'
              ? `ولاية ${govLabelAr}  ·  نتيجة تحدي الخبير: ${challengeScore.score}/${challengeScore.total}`
              : `${govLabelFr}  ·  Score Défi Expert : ${challengeScore.score}/${challengeScore.total}`
            : lang === 'ar'
              ? `ولاية ${govLabelAr}  ·  إطلاق مجاني 100%`
              : `${govLabelFr}  ·  Lancement 100% gratuit`;
        ctx.fillText(metaLine, W / 2, cardY + 522);

        // Subtle horizontal hairline divider
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cardX + 90, cardY + 572);
        ctx.lineTo(cardX + cardW - 90, cardY + 572);
        ctx.stroke();

        // QR Code Box
        const qrDataUrl = await QRCode.toDataURL(platformShortUrl, {
          width: 340,
          margin: 1,
          color: { dark: '#0B1628', light: '#FFFFFF' },
          errorCorrectionLevel: 'M',
        });
        if (cancelled) return;

        const img = new Image();
        img.onload = () => {
          if (cancelled) return;
          const qrSize = 310;
          const qrX = (W - qrSize) / 2;
          const qrY = cardY + 615;

          ctx.fillStyle = '#F8FAFC';
          ctx.strokeStyle = '#CBD5E1';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(qrX - 24, qrY - 24, qrSize + 48, qrSize + 48, 22);
          ctx.fill();
          ctx.stroke();

          ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

          ctx.direction = lang === 'ar' ? 'rtl' : 'ltr';
          ctx.fillStyle = '#1E293B';
          ctx.font = 'bold 28px "Cairo", "Segoe UI", sans-serif';
          ctx.fillText(
            lang === 'ar'
              ? 'امسح الكود لطلب قطعة غيار أو التواصل معنا على Texiar'
              : 'Scannez pour demander une pièce ou nous contacter sur Texiar',
            W / 2,
            qrY + qrSize + 78
          );

          ctx.direction = 'ltr';
          ctx.fillStyle = '#0067C0';
          ctx.font = 'bold 28px "JetBrains Mono", monospace';
          ctx.fillText(platformShortUrl.replace(/^https?:\/\//i, ''), W / 2, qrY + qrSize + 132);
        };
        img.src = qrDataUrl;
      } catch {
        // Ignore transient canvas errors
      }
    };

    void renderCard();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    lang,
    resolvedDisplayName,
    roleSubtitle,
    govLabelAr,
    govLabelFr,
    challengeScore,
    platformShortUrl,
  ]);

  if (!open) return null;

  const handleDownloadPng = () => {
    if (!canvasRef.current) return;
    const url = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `texiar-founder-${governorateId}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const buildShareText = () => {
    if (lang === 'ar') {
      return `انضممنا رسمياً كشريك مؤسس في منصة Texiar بولاية ${govLabelAr} (${resolvedDisplayName}).\nلأصحاب السيارات والميكانيكيين: اطلب قطعة سيارتك أو قارن الأسعار في ثوانٍ مجاناً:\n${platformShortUrl}\nنادي Texiar على تليغرام:\n${clubUrl}`;
    }
    return `Nous sommes désormais Partenaire Fondateur Texiar à ${govLabelFr} (${resolvedDisplayName}).\nDemandez vos pièces auto et comparez les devis gratuitement sur :\n${platformShortUrl}\nClub Texiar : ${clubUrl}`;
  };

  const handleCopyShareText = () => {
    navigator.clipboard?.writeText(buildShareText()).catch(() => {});
    setCopiedPost(true);
    setTimeout(() => setCopiedPost(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl fluent-card rounded-2xl overflow-hidden shadow-2xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Award className="w-5 h-5 text-[#C59B27] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5] truncate">
                {lang === 'ar'
                  ? 'بطاقة الشريك المؤسس — Texiar'
                  : 'Carte Partenaire Fondateur — Texiar'}
              </h2>
              <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] truncate">
                {lang === 'ar'
                  ? `الدفعة التأسيسية لأوائل ${FOUNDER_QUOTA_PER_GOV} شريك في كل ولاية — جاهزة للنشر على فيسبوك`
                  : `Premiers ${FOUNDER_QUOTA_PER_GOV} partenaires par gouvernorat — prête pour Facebook`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
            className="w-9 h-9 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          {/* Left: High-Resolution Canvas Card Preview */}
          <div className="md:col-span-6 flex flex-col items-center gap-3">
            <div className="w-full max-w-[330px] rounded-xl overflow-hidden border border-[#E2E8F0] dark:border-white/[0.12] shadow-lg bg-[#0B1628]">
              <canvas
                ref={canvasRef}
                className="w-full h-auto block"
                aria-label="Texiar Founder Certificate Preview"
              />
            </div>
          </div>

          {/* Right: Customization & Share Controls */}
          <div className="md:col-span-6 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar' ? 'الصفة على البطاقة' : 'Rôle affiché'}
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/[0.045] dark:bg-white/[0.06]">
                {(
                  [
                    {
                      id: 'mechanic',
                      label: lang === 'ar' ? 'ورشة ميكانيك' : 'Garage',
                    },
                    {
                      id: 'merchant',
                      label: lang === 'ar' ? 'فيراي / قطع' : 'Vendeur',
                    },
                    {
                      id: 'expert',
                      label: lang === 'ar' ? 'خبير سيارات' : 'Expert',
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setRole(item.id)}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      role === item.id
                        ? 'bg-white dark:bg-[#323232] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                        : 'text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#1B1B1B] dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar' ? 'اسم الورشة أو المحل (أو اسمك)' : 'Nom du garage, magasin ou expert'}
              </label>
              <input
                type="text"
                value={partnerName}
                onChange={(e) => setPartnerName(e.target.value)}
                maxLength={40}
                placeholder={
                  lang === 'ar' ? 'مثلاً: ورشة النور للميكانيك' : 'Ex : Garage El Nour'
                }
                className="w-full h-11 px-3.5 rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#242424] text-sm text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar' ? 'الولاية' : 'Gouvernorat'}
              </label>
              <select
                value={governorateId}
                onChange={(e) => setGovernorateId(e.target.value)}
                className="w-full h-11 px-3.5 rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#242424] text-sm text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
              >
                {TUNISIA_GOVERNORATES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g[lang]}
                  </option>
                ))}
              </select>
              <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] pt-0.5">
                {lang === 'ar'
                  ? `الدفعة التأسيسية في ولاية ${govLabelAr}: مازال `
                  : `Places fondateurs à ${govLabelFr} : encore `}
                <span className="font-mono-tabular font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
                  {govStats.remaining}/{FOUNDER_QUOTA_PER_GOV}
                </span>
                {lang === 'ar' ? ' مكان مجاني.' : ' disponible(s).'}
              </p>
            </div>

            <div className="pt-2 space-y-2.5">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="btn-primary w-full min-h-[44px] h-11 px-4 text-sm"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'ar' ? 'تنزيل البطاقة صورة (PNG)' : 'Télécharger la carte (PNG)'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCopyShareText}
                className="btn-secondary w-full min-h-[44px] h-11 px-4 text-sm"
              >
                {copiedPost ? (
                  <Check className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0" />
                ) : (
                  <Copy className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                )}
                <span>
                  {copiedPost
                    ? lang === 'ar'
                      ? 'تم نسخ نص المنشور لفيسبوك!'
                      : 'Texte Facebook copié !'
                    : lang === 'ar'
                      ? 'نسخ نص جاهز للنشر على فيسبوك'
                      : 'Copier le texte pour Facebook'}
                </span>
              </button>

              {onRegisterWorkshop && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRegisterWorkshop();
                  }}
                  className="w-full min-h-[44px] h-11 px-4 rounded-xl border border-[#0067C0]/30 dark:border-[#4CC2FF]/30 bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08] text-xs sm:text-sm font-semibold text-[#0067C0] dark:text-[#4CC2FF] inline-flex items-center justify-center gap-2 hover:bg-[#0067C0]/12 transition-colors cursor-pointer"
                >
                  <Wrench className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'أكمل تسجيل ورشتك في دليل Texiar مجاناً'
                      : 'Inscrire votre garage gratuitement sur Texiar'}
                  </span>
                </button>
              )}
            </div>

            <div className="pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08] flex items-center gap-2 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              <ShieldCheck className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'كل بطاقة تتضمن QR Code يوجّه حرفاءك مباشرة لحسابك عبر Texiar.'
                  : 'Chaque carte inclut un QR Code officiel redirigeant vos clients vers Texiar.'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
