import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  Megaphone,
  Plus,
} from 'lucide-react';
import { AD_COPY_TEMPLATES, ASSET_IMAGES } from '../data/seedData';
import { sanitizeHttpUrl } from '../services/marketplaceRepository';
import {
  getCachedShortUrl,
  getPromoBaseOrigin,
  shortenPromoUrl,
} from '../services/shortLinkService';
import { AdCampaign, AdPlacement, Language } from '../types/marketplace';
import { PartImage } from './BrandMark';

interface AdminCampaignsStudioProps {
  lang: Language;
  adCampaigns: AdCampaign[];
  onAddCampaign: (campaign: AdCampaign) => void;
  onUpdatePlacement: (id: string, placement: AdPlacement) => void;
}

const STUDIO_IMAGES = [
  {
    id: 'promo-parts-shop',
    labelAr: 'ترويج 4:3 — محل قطع غيار متصل بالمنصة',
    labelFr: 'Promo 4:3 — Magasin de pièces connecté',
    src: ASSET_IMAGES.promoPartsShop,
  },
  {
    id: 'promo-ferraille',
    labelAr: 'ترويج 4:3 — شبكة الفيراي والقطع المستعملة',
    labelFr: 'Promo 4:3 — Réseau Ferrailles Pro',
    src: ASSET_IMAGES.promoFerrailleNetwork,
  },
  {
    id: 'promo-mechanic-diag',
    labelAr: 'ترويج 4:3 — ورشة الميكانيك والتشخيص',
    labelFr: 'Promo 4:3 — Garage & Diagnostic',
    src: ASSET_IMAGES.promoMechanicDiag,
  },
  {
    id: 'promo-mechanic-sync',
    labelAr: 'ترويج 1:1 — ربط الورشة بمحلات القطع',
    labelFr: 'Promo 1:1 — Synchronisation Atelier/Vendeur',
    src: ASSET_IMAGES.promoMechanicSync,
  },
  {
    id: 'promo-vin-banner',
    labelAr: 'ترويج 16:9 — دقة القطع برقم الهيكل (VIN)',
    labelFr: 'Promo 16:9 — Précision Châssis VIN',
    src: ASSET_IMAGES.promoVinBanner,
  },
  {
    id: 'promo-tunisia-glass',
    labelAr: 'ترويج 1:1 — شبكة تونس 24 ولاية (Fluent)',
    labelFr: 'Promo 1:1 — Réseau Tunisie 24 Gouv.',
    src: ASSET_IMAGES.promoTunisiaGlass,
  },
  {
    id: 'vin',
    labelAr: 'بانر إعلاني 16:9 — دقة رقم الهيكل (VIN)',
    labelFr: 'Bannière 16:9 — Précision Châssis VIN',
    src: ASSET_IMAGES.adVinPrecision,
  },
  {
    id: 'merchant',
    labelAr: 'صورة مربعة 1:1 — استقطاب التجار والفيراي',
    labelFr: 'Visuel 1:1 — Réseau Vendeurs & Ferrailles',
    src: ASSET_IMAGES.adMerchantNetwork,
  },
  {
    id: 'hero',
    labelAr: 'صورة استوديو — قطع أصلية فاخرة',
    labelFr: 'Studio — Pièces OEM Premium',
    src: ASSET_IMAGES.hero,
  },
];

export const AdminCampaignsStudio: React.FC<AdminCampaignsStudioProps> = ({
  lang,
  adCampaigns,
  onAddCampaign,
  onUpdatePlacement,
}) => {
  const [titleAr, setTitleAr] = useState('');
  const [titleFr, setTitleFr] = useState('');
  const [targetUrl, setTargetUrl] = useState('https://');
  const [utmCampaign, setUtmCampaign] = useState('tunis_launch_2026');
  const [selectedImage, setSelectedImage] = useState<string>(ASSET_IMAGES.adVinPrecision);
  const [placement, setPlacement] = useState<AdPlacement>('paused');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [utmSource, setUtmSource] = useState('facebook');
  const [utmMedium, setUtmMedium] = useState('paid_social');
  const [shorteningUtm, setShorteningUtm] = useState(false);
  const [shortAlias, setShortAlias] = useState('');
  const [shortenedUtmMap, setShortenedUtmMap] = useState<Record<string, string>>({});

  const generatedUtmLink = `${getPromoBaseOrigin()}/?utm_source=${encodeURIComponent(utmSource)}&utm_medium=${encodeURIComponent(utmMedium)}&utm_campaign=${encodeURIComponent(utmCampaign || 'launch')}`;
  const activeUtmDisplay =
    shortenedUtmMap[generatedUtmLink] || getCachedShortUrl(generatedUtmLink) || generatedUtmLink;
  const isUtmShortened = activeUtmDisplay !== generatedUtmLink;

  const handleShortenUtm = async () => {
    setShorteningUtm(true);
    const res = await shortenPromoUrl(generatedUtmLink, {
      alias: shortAlias.trim() || undefined,
      preferExternal: true,
    });
    setShorteningUtm(false);
    if (res.shortUrl && res.shortUrl !== generatedUtmLink) {
      setShortenedUtmMap((prev) => ({ ...prev, [generatedUtmLink]: res.shortUrl }));
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const handleImageUpload = (file?: File) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSelectedImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    setUrlError(null);
    const safeUrl = sanitizeHttpUrl(targetUrl);
    if (!safeUrl) {
      setUrlError(
        lang === 'ar'
          ? 'يرجى إدخال رابط إشهاري صحيح يبدأ بـ https://'
          : 'Veuillez saisir une URL valide commençant par https://'
      );
      return;
    }
    if (!titleAr.trim() && !titleFr.trim()) return;

    const newAd: AdCampaign = {
      id: `ad-${Date.now()}`,
      titleAr: titleAr.trim() || titleFr.trim(),
      titleFr: titleFr.trim() || titleAr.trim(),
      subtitleAr: 'عرض ترويجي موثق على منصة تيكسيار',
      subtitleFr: 'Offre partenaire vérifiée sur Texiar',
      imageUrl: selectedImage,
      targetUrl: safeUrl,
      placement,
      utmCampaign: utmCampaign.trim() || 'launch_tn',
      clicks: 0,
      createdAt: new Date().toISOString(),
    };

    onAddCampaign(newAd);
    setTitleAr('');
    setTitleFr('');
    setTargetUrl('https://');
  };

  return (
    <section className="fluent-card rounded-xl p-6 sm:p-8 space-y-7">
      <div className="border-b border-[#E2E8F0] dark:border-white/[0.08] pb-5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
          <Megaphone className="w-4 h-4" />
          <span>
            {lang === 'ar' ? 'أدوات النمو والتسويق (الإدارة فقط)' : 'Studio Marketing & Liens (Admin)'}
          </span>
        </div>
        <h2 className="mt-1 text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
          {lang === 'ar'
            ? 'الروابط الإشهارية، الصور الترويجية ونصوص الحملات'
            : 'Liens sponsorisés, visuels publicitaires & textes de campagne'}
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
          {lang === 'ar'
            ? 'أدر الروابط الإشهارية داخل المنصة (تبقى متوقفة حتى تقرر عرضها)، وحمّل الصور والنصوص الجاهزة لحملات فيسبوك وتيك توك وواتساب.'
            : 'Pilotez les bannières sponsorisées dans l’application et copiez les visuels et textes prêts pour Facebook, TikTok et WhatsApp.'}
        </p>
      </div>

      {/* 1. Promotional Banners & Links List + Creator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {lang === 'ar' ? 'البانرات والروابط الإشهارية المبرمجة' : 'Bannières & Liens configurés'}
          </h3>

          <div className="space-y-3">
            {adCampaigns.map((ad) => {
              const safeHref = sanitizeHttpUrl(ad.targetUrl) ?? '#';
              return (
                <div
                  key={ad.id}
                  className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/75 dark:bg-white/[0.03] flex flex-col sm:flex-row gap-4"
                >
                  <div className="w-full sm:w-32 h-24 rounded-lg overflow-hidden border border-[#E2E8F0] dark:border-white/[0.08] shrink-0">
                    <PartImage
                      src={ad.imageUrl}
                      alt={lang === 'ar' ? ad.titleAr : ad.titleFr}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {lang === 'ar' ? ad.titleAr : ad.titleFr}
                      </h4>
                      <span className="text-xs font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3] shrink-0">
                        {ad.clicks} {lang === 'ar' ? 'نقرة' : 'clics'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                      <a
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#0067C0] dark:text-[#4CC2FF] hover:underline truncate max-w-[240px]"
                        dir="ltr"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{ad.targetUrl}</span>
                      </a>
                      <a
                        href={ad.imageUrl}
                        download={`qita-tn-${ad.id}.jpg`}
                        className="inline-flex items-center gap-1 font-semibold text-[#1B1B1B] dark:text-[#E5E5E5] hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'تحميل الصورة' : 'Télécharger image'}</span>
                      </a>
                    </div>

                    <div className="pt-1 flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'paused', ar: 'مخفي (مؤقت)', fr: 'En pause' },
                          { id: 'buyer_banner', ar: 'ظاهر في صفحة الطلب', fr: 'Page Demande' },
                          { id: 'quotes_banner', ar: 'ظاهر في صفحة العروض', fr: 'Page Devis' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdatePlacement(ad.id, opt.id)}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                            ad.placement === opt.id
                              ? opt.id === 'paused'
                                ? 'bg-[#1B1B1B] dark:bg-white text-white dark:text-[#1B1B1B]'
                                : 'bg-[#0F7B0F] text-white'
                              : 'bg-black/[0.045] dark:bg-white/[0.06] text-[#5C5C5C] dark:text-[#A3A3A3]'
                          }`}
                        >
                          {opt[lang]}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Add New Promotional Link Form */}
        <form
          onSubmit={handleCreateCampaign}
          className="lg:col-span-5 p-5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.025] space-y-4"
        >
          <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
            <span>{lang === 'ar' ? 'إضافة رابط أو بانر إشهاري جديد' : 'Nouveau lien / bannière pub'}</span>
          </h3>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold">
              {lang === 'ar' ? 'عنوان الإعلان (عربي)' : 'Titre (Arabe)'}
            </label>
            <input
              type="text"
              value={titleAr}
              onChange={(e) => setTitleAr(e.target.value)}
              placeholder="مثال: تخفيض 15% على زيوت وفلاتر Bosch..."
              className="w-full h-10 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold">
              {lang === 'ar' ? 'عنوان الإعلان (فرنسي)' : 'Titre (Français)'}
            </label>
            <input
              type="text"
              value={titleFr}
              onChange={(e) => setTitleFr(e.target.value)}
              placeholder="Ex : -15% sur les kits distribution..."
              className="w-full h-10 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold">
              {lang === 'ar' ? 'الرابط الإشهاري (URL)' : 'Lien de destination (URL)'}
            </label>
            <input
              type="url"
              dir="ltr"
              required
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://..."
              className="w-full h-10 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold">
              {lang === 'ar' ? 'اختيار صورة إشهارية جاهزة أو رفع صورة' : 'Visuel publicitaire'}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {STUDIO_IMAGES.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setSelectedImage(img.src)}
                  className={`h-14 rounded-lg overflow-hidden border-2 transition-all ${
                    selectedImage === img.src
                      ? 'border-[#0067C0] dark:border-[#4CC2FF]'
                      : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <img
                    src={img.src}
                    alt={img[lang === 'ar' ? 'labelAr' : 'labelFr']}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
            <label className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#0067C0] dark:text-[#4CC2FF] cursor-pointer hover:underline">
              <ImagePlus className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'أو رفع صورة من جهازك' : 'Ou importer un visuel'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleImageUpload(e.target.files?.[0])}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block text-xs font-semibold">
                {lang === 'ar' ? 'مكان الظهور' : 'Emplacement'}
              </label>
              <select
                value={placement}
                onChange={(e) => setPlacement(e.target.value as AdPlacement)}
                className="w-full h-9 px-2.5 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              >
                <option value="paused">{lang === 'ar' ? 'مخفي مؤقتًا' : 'En pause'}</option>
                <option value="buyer_banner">{lang === 'ar' ? 'صفحة الطلب' : 'Page Demande'}</option>
                <option value="quotes_banner">{lang === 'ar' ? 'صفحة العروض' : 'Page Devis'}</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold">UTM Campaign</label>
              <input
                type="text"
                dir="ltr"
                value={utmCampaign}
                onChange={(e) => setUtmCampaign(e.target.value)}
                className="w-full h-9 px-2.5 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
            </div>
          </div>

          {urlError && (
            <p className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">{urlError}</p>
          )}

          <button
            type="submit"
            className="btn-primary w-full h-10 text-xs"
          >
            {lang === 'ar' ? 'حفظ الرابط الإشهاري' : 'Enregistrer le lien publicitaire'}
          </button>
        </form>
      </div>

      {/* 2. UTM Campaign Link Builder */}
      <div className="p-5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.025] space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
          <Link2 className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
          <span>
            {lang === 'ar'
              ? 'مولّد روابط التتبع للحملات الإعلانية (UTM)'
              : 'Générateur de liens de suivi UTM'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <select
            value={utmSource}
            onChange={(e) => setUtmSource(e.target.value)}
            className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
          >
            <option value="facebook">Facebook Ads</option>
            <option value="instagram">Instagram Reels</option>
            <option value="tiktok">TikTok Tunisia</option>
            <option value="whatsapp">WhatsApp Broadcast</option>
            <option value="google">Google Search</option>
          </select>
          <select
            value={utmMedium}
            onChange={(e) => setUtmMedium(e.target.value)}
            className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
          >
            <option value="paid_social">paid_social</option>
            <option value="direct_outreach">direct_outreach</option>
            <option value="cpc">cpc</option>
          </select>
          <input
            type="text"
            dir="ltr"
            value={utmCampaign}
            onChange={(e) => setUtmCampaign(e.target.value)}
            placeholder="campaign_name"
            className="h-9 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
          />
          <input
            type="text"
            dir="ltr"
            value={shortAlias}
            onChange={(e) => setShortAlias(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))}
            placeholder={lang === 'ar' ? 'اسم مخصّص (اختياري)' : 'Alias court (optionnel)'}
            className="h-9 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <code
            dir="ltr"
            className="flex-1 min-w-[200px] max-w-full px-3 py-2 rounded-lg bg-white dark:bg-[#1E1E1E] border border-[#E2E8F0] dark:border-white/[0.08] text-xs font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5] truncate"
          >
            {activeUtmDisplay}
          </code>
          <button
            type="button"
            disabled={shorteningUtm}
            onClick={() => void handleShortenUtm()}
            className="btn-crystal-soft !min-h-[36px] h-9 !px-3.5 !rounded-lg text-xs disabled:opacity-60"
          >
            {shorteningUtm ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Link2 className="w-3.5 h-3.5" />
            )}
            <span>
              {shorteningUtm
                ? lang === 'ar'
                  ? 'جارٍ الاختصار...'
                  : 'Création...'
                : isUtmShortened
                  ? lang === 'ar'
                    ? '✓ رابط مختصر'
                    : '✓ Lien court'
                  : lang === 'ar'
                    ? 'اختصار الرابط'
                    : 'Raccourcir'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleCopy('utm-link', activeUtmDisplay)}
            className="btn-primary !min-h-[36px] h-9 !px-4 !rounded-lg text-xs"
          >
            {copiedId === 'utm-link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>
              {copiedId === 'utm-link'
                ? lang === 'ar'
                  ? 'تم النسخ'
                  : 'Copié'
                : isUtmShortened
                  ? lang === 'ar'
                    ? 'نسخ المختصر'
                    : 'Copier court'
                  : lang === 'ar'
                    ? 'نسخ الرابط'
                    : 'Copier le lien'}
            </span>
          </button>
        </div>
        {isUtmShortened && (
          <p className="text-[11px] text-[#0F7B0F] dark:text-[#6CCB5F] font-medium">
            {lang === 'ar'
              ? 'الرابط المختصر جاهز للنشر في فيسبوك وواتساب وتيك توك مع تتبّع المصدر تلقائياً.'
              : 'Lien court prêt pour Facebook, WhatsApp et TikTok avec suivi UTM inclus.'}
          </p>
        )}
      </div>

      {/* 3. Ready-to-Publish Ad Copy Library */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
          {lang === 'ar'
            ? 'نصوص إشهارية جاهزة للنسخ والنشر (فيسبوك · تيك توك · واتساب)'
            : 'Textes publicitaires prêts à copier (Facebook · TikTok · WhatsApp)'}
        </h3>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {AD_COPY_TEMPLATES.map((tpl) => {
            const copyKey = `${tpl.id}-${lang}`;
            const content = lang === 'ar' ? tpl.textAr : tpl.textFr;
            return (
              <div
                key={tpl.id}
                className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/75 dark:bg-white/[0.03] flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
                    {lang === 'ar' ? tpl.labelAr : tpl.labelFr}
                  </div>
                  <p className="text-xs text-[#3F3F46] dark:text-[#D4D4D8] whitespace-pre-line leading-relaxed">
                    {content}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopy(copyKey, content)}
                  className="h-9 px-3 w-full inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold border border-[#D4DBE4] dark:border-white/[0.12] text-[#1B1B1B] dark:text-[#F5F5F5] hover:bg-black/[0.03] dark:hover:bg-white/[0.05]"
                >
                  {copiedId === copyKey ? (
                    <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedId === copyKey
                      ? lang === 'ar'
                        ? 'تم نسخ النص'
                        : 'Texte copié'
                      : lang === 'ar'
                        ? 'نسخ نص الحملة'
                        : 'Copier le texte'}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
