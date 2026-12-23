import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Images,
  Maximize2,
  X,
} from 'lucide-react';
import { ASSET_IMAGES } from '../data/seedData';
import { getFacebookShareUrl } from '../context/SettingsContext';
import { getPlatformShortUrl, getPromoBaseOrigin } from '../services/shortLinkService';
import { Language } from '../types/marketplace';

interface AdminPromoMediaKitProps {
  lang: Language;
}

type MediaAudience = 'all' | 'shops' | 'mechanics';

interface PromoMediaAsset {
  id: string;
  audience: Exclude<MediaAudience, 'all'>;
  ratio: '4:3' | '1:1' | '16:9';
  src: string;
  downloadName: string;
  badgeAr: string;
  badgeFr: string;
  titleAr: string;
  titleFr: string;
  platformsAr: string;
  platformsFr: string;
  captionAr: (link: string) => string;
  captionFr: (link: string) => string;
}

const PROMO_MEDIA_ASSETS: PromoMediaAsset[] = [
  {
    id: 'parts_shop_hub',
    audience: 'shops',
    ratio: '4:3',
    src: ASSET_IMAGES.promoPartsShop,
    downloadName: 'texiar-promo-magasin-pieces.jpg',
    badgeAr: 'محلات القطع',
    badgeFr: 'Magasins de pièces',
    titleAr: 'محل قطع الغيار الذكي — طلبات مباشرة جاهزة',
    titleFr: 'Magasin connecté — Demandes directes',
    platformsAr: 'فيسبوك · إنستغرام · لينكدإن',
    platformsFr: 'Facebook · Instagram · LinkedIn',
    captionAr: (link) =>
      `🏪 صاحب محل قطع غيار في تونس؟\nانضم لمنصة Texiar واستقبل طلبات الحرفاء والميكانيكيين مصفّاة حسب الماركة والولاية مع رقم الهيكل (VIN).\n✅ تسجيل مجاني 100% حالياً (0 د.ت)\n✅ تواصل مباشر على الواتساب والهاتف\n👇 فعّل محلك الآن:\n${link}/?utm_source=facebook&utm_campaign=shops_hub`,
    captionFr: (link) =>
      `🏪 Gérant de magasin de pièces auto en Tunisie ?\nRejoignez Texiar et recevez des demandes qualifiées par marque et N° VIN directement sur votre tableau de bord.\n✅ Inscription 100% gratuite (0 TND)\n✅ Contact direct WhatsApp & Téléphone\n👇 Activez votre boutique :\n${link}/?utm_source=facebook&utm_campaign=shops_hub`,
  },
  {
    id: 'ferraille_network',
    audience: 'shops',
    ratio: '4:3',
    src: ASSET_IMAGES.promoFerrailleNetwork,
    downloadName: 'texiar-promo-ferraille-pro.jpg',
    badgeAr: 'محلات الفيراي',
    badgeFr: 'Ferrailles Pro',
    titleAr: 'شبكة الفيراي والقطع المستعملة الأصلية',
    titleFr: 'Réseau Ferrailles & Pièces d’origine',
    platformsAr: 'مجموعات فيسبوك · واتساب',
    platformsFr: 'Groupes Facebook · WhatsApp',
    captionAr: (link) =>
      `⚙️ عندك محل فيراي أو قطع غيار أصلية مستعملة؟\nوصل قطعك لحرفاء من كامل الـ 24 ولاية في دقائق بدون وسطاء وبدون مكالمات عشوائية.\n✅ أرسل سعرك في 10 ثواني\n✅ مجاناً بالكامل في فترة الإطلاق\n👇 سجّل محلّك:\n${link}/?utm_source=facebook&utm_campaign=ferraille_network`,
    captionFr: (link) =>
      `⚙️ Vous gérez une ferraille ou vendez des pièces OEM d'occasion ?\nConnectez votre stock aux automobilistes et ateliers des 24 gouvernorats sans intermédiaire.\n✅ Répondez aux demandes en 10 secondes\n✅ Gratuit au lancement (0 TND)\n👇 Inscrivez votre atelier :\n${link}/?utm_source=facebook&utm_campaign=ferraille_network`,
  },
  {
    id: 'vin_precision_banner',
    audience: 'shops',
    ratio: '16:9',
    src: ASSET_IMAGES.promoVinBanner,
    downloadName: 'texiar-promo-precision-vin-16x9.jpg',
    badgeAr: 'قطع أصلية + VIN',
    badgeFr: 'Précision VIN',
    titleAr: 'مطابقة دقيقة برقم الهيكل (VIN) وتشخيص ذكي بالصورة',
    titleFr: 'Précision VIN & Diagnostic photo IA',
    platformsAr: 'غلاف فيسبوك · إعلانات مموّلة',
    platformsFr: 'Couverture Facebook · Ads',
    captionAr: (link) =>
      `📱 والآن… بهذا التطبيق، أصبح لهاتفك قيمة أخرى!\nصوّر القطعة المكسورة أو لمبة الطبلون أو ابعث رقم الشاسي (VIN)، وخلي Texiar يحدّدلك القطعة الصح ويوصلّك عروض التجار بلا غلط وبلا إرجاع.\n🎁 مجاني خلال شهرين الانطلاقة على الموقع وبوت Texiar Club:\n${link}/?utm_source=facebook&utm_campaign=vin_precision`,
    captionFr: (link) =>
      `📱 Avec Texiar, votre téléphone prend une toute autre valeur !\nPhotographiez la pièce cassée ou envoyez votre N° VIN : notre IA identifie la panne et vous connecte aux vendeurs sans erreur de référence.\n🎁 Gratuit pendant 2 mois :\n${link}/?utm_source=facebook&utm_campaign=vin_precision`,
  },
  {
    id: 'mechanic_diag',
    audience: 'mechanics',
    ratio: '4:3',
    src: ASSET_IMAGES.promoMechanicDiag,
    downloadName: 'texiar-promo-mecanicien-diag.jpg',
    badgeAr: 'تشخيص الهاتف + الورشات',
    badgeFr: 'Diag IA + Garages',
    titleAr: 'هاتفك يولّي سكانار جيب + دليل الورشات المعتمدة',
    titleFr: 'Diagnostic IA de poche & Garages certifiés',
    platformsAr: 'فيسبوك · إنستغرام · تيك توك',
    platformsFr: 'Facebook · Instagram · TikTok',
    captionAr: (link) =>
      `📱 والآن… بهذا التطبيق أصبح لهاتفك قيمة أخرى!\nسواء كنت سائق أو ميكانيكي محترف: صوّر القطعة، أو سجّل صوت المحرك، وخلي الذكاء الاصطناعي في Texiar يشخّصلك العطل ويسمّيلك القطعة الصحيحة فوراً!\n✅ تشخيص بالصورة والصوت مجاني لمدة شهرين\n✅ دليل معتمد للورشات في 24 ولاية\n👇 جرّب التشخيص أو سجّل ورشتك الآن:\n${link}/?utm_source=facebook&utm_campaign=mechanics_diag`,
    captionFr: (link) =>
      `📱 Et maintenant, avec cette appli, votre téléphone a une tout autre valeur !\nConducteur ou mécanicien : prenez une photo ou enregistrez le bruit moteur, l’IA Texiar pré-diagnostique la panne et identifie la pièce exacte !\n✅ Gratuit 2 mois (Web & Bot Texiar Club)\n✅ Annuaire garages 24 gouvernorats\n👇 Essayez ou inscrivez votre garage :\n${link}/?utm_source=facebook&utm_campaign=mechanics_diag`,
  },
  {
    id: 'mechanic_sync_3d',
    audience: 'mechanics',
    ratio: '1:1',
    src: ASSET_IMAGES.promoMechanicSync,
    downloadName: 'texiar-promo-sync-atelier-1x1.jpg',
    badgeAr: 'الورشة + المحل',
    badgeFr: 'Atelier + Magasin',
    titleAr: 'من تشخيص الهاتف في الورشة إلى وصول القطعة الصحيحة',
    titleFr: 'Du diagnostic mobile jusqu’à la bonne pièce',
    platformsAr: 'منشور مربع فيسبوك / إنستغرام',
    platformsFr: 'Post carré Facebook / Instagram',
    captionAr: (link) =>
      `⚡ والآن بهذا التطبيق أصبح لهاتفك قيمة أخرى داخل الورشة!\nمن تشخيص العطل بالصورة والصوت في ثواني، إلى وصول القطعة المناسبة بأحسن سعر من تجار 24 ولاية.\n✅ مجاني لمدة شهرين على المنصة وفي بوت Texiar Club\n👇 جرّبها لورشتك الآن:\n${link}/?utm_source=facebook&utm_campaign=workshop_sync`,
    captionFr: (link) =>
      `⚡ Votre téléphone devient le copilote de l'atelier !\nDu pré-diagnostic photo/audio en quelques secondes jusqu'à la bonne pièce au meilleur prix dans les 24 gouvernorats.\n👇 Testez gratuitement pendant 2 mois :\n${link}/?utm_source=facebook&utm_campaign=workshop_sync`,
  },
  {
    id: 'tunisia_b2b_glass',
    audience: 'mechanics',
    ratio: '1:1',
    src: ASSET_IMAGES.promoTunisiaGlass,
    downloadName: 'texiar-promo-tunisie-24-gov-1x1.jpg',
    badgeAr: '24 ولاية',
    badgeFr: '24 Gouvernorats',
    titleAr: 'لهاتفك قيمة أخرى في الـ 24 ولاية (شهرين مجاناً)',
    titleFr: 'Nouvelle valeur à votre mobile dans 24 gouvernorats',
    platformsAr: 'بوست فيسبوك · ستوري · واتساب',
    platformsFr: 'Post Facebook · Story · WhatsApp',
    captionAr: (link) =>
      `🇹🇳 في جميع الولايات الـ 24 — مع تطبيق Texiar أصبح لهاتفك قيمة أخرى!\n📸 للسائق: شخّص عطل سيارتك بالصورة والصوت واطلب القطعة الصحيحة مجاناً.\n🏪 للتاجر والميكانيكي: شهرين مجاناً (0 د.ت) لاستقبال طلبات مشخصة وجاهزة.\n👇 ابدأ الآن:\n${link}/?utm_source=facebook&utm_campaign=tunisia_24gov`,
    captionFr: (link) =>
      `🇹🇳 Dans les 24 gouvernorats — avec Texiar, votre téléphone prend une toute autre valeur !\n📸 Conducteurs : pré-diagnostic photo/audio & devis gratuits.\n🏪 Garages & vendeurs : 2 mois gratuits (0 TND) pour recevoir des demandes qualifiées.\n👇 Démarrer :\n${link}/?utm_source=facebook&utm_campaign=tunisia_24gov`,
  },
];

export const AdminPromoMediaKit: React.FC<AdminPromoMediaKitProps> = ({ lang }) => {
  // Collapsed by default so the admin workspace stays calm and focused
  const [isOpen, setIsOpen] = useState(false);
  const [audience, setAudience] = useState<MediaAudience>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<PromoMediaAsset | null>(null);

  const baseOrigin = getPromoBaseOrigin();
  const shortPlatformUrl = getPlatformShortUrl();

  const filteredAssets = useMemo(
    () =>
      audience === 'all'
        ? PROMO_MEDIA_ASSETS
        : PROMO_MEDIA_ASSETS.filter((item) => item.audience === audience),
    [audience]
  );

  const handleCopyCaption = (asset: PromoMediaAsset) => {
    const text =
      lang === 'ar'
        ? asset.captionAr(shortPlatformUrl)
        : asset.captionFr(shortPlatformUrl);
    try {
      void navigator.clipboard?.writeText(text);
    } catch {
      // Ignore clipboard failures
    }
    setCopiedId(asset.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === asset.id ? null : prev)), 1800);
  };

  return (
    <>
      <section className="fluent-card rounded-xl p-4 sm:p-5 space-y-4">
        {/* Compact, non-distracting header bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
              <Images className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar'
                  ? 'حقيبة صور النشر على فيسبوك والمنصات (6 تصاميم جاهزة)'
                  : 'Médiathèque promo Facebook & Réseaux (6 visuels)'}
              </h3>
              <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar'
                  ? 'تصاميم متناسقة مع واجهة Windows 11 لاستهداف محلات القطع والميكانيكيين — مطوية للحفاظ على تركيز العمل.'
                  : 'Visuels Fluent Windows 11 ciblant vendeurs et garages — repliée par défaut pour rester concentré.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            className="btn-crystal-soft h-9 px-3.5 text-xs shrink-0 self-start sm:self-center"
          >
            {isOpen ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
            <span>
              {isOpen
                ? lang === 'ar'
                  ? 'طي المكتبة'
                  : 'Masquer'
                : lang === 'ar'
                  ? 'فتح الصور الـ 6'
                  : 'Ouvrir les 6 visuels'}
            </span>
          </button>
        </div>

        {isOpen && (
          <div className="pt-3 border-t border-[#E2E8F0] dark:border-white/[0.08] space-y-4">
            {/* Calm Audience Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap p-1 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] gap-1">
                {(
                  [
                    { id: 'all', ar: 'الكل (6)', fr: 'Tous (6)' },
                    { id: 'shops', ar: 'محلات القطع والفيراي (3)', fr: 'Magasins & Ferrailles (3)' },
                    { id: 'mechanics', ar: 'الميكانيكيين والورشات (3)', fr: 'Mécaniciens & Garages (3)' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAudience(tab.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      audience === tab.id
                        ? 'bg-white dark:bg-[#333333] text-[#1B1B1B] dark:text-white shadow-xs'
                        : 'text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#1B1B1B] dark:hover:text-white'
                    }`}
                  >
                    {lang === 'ar' ? tab.ar : tab.fr}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar'
                  ? 'لإظهار الصورة كاملة في البوست: اضغط «تحميل» وأرفقها في فيسبوك · وزر FB ينشر معاينة الرابط بعد Publish'
                  : 'Pour publier l’image en entier : « Télécharger » puis joignez-la sur Facebook · Le bouton FB affiche l’aperçu du lien après Publish'}
              </span>
            </div>

            {/* Clean 6-Card Fluent Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredAssets.map((asset) => {
                const caption =
                  lang === 'ar'
                    ? asset.captionAr(shortPlatformUrl)
                    : asset.captionFr(shortPlatformUrl);
                const shareTargetUrl = `${baseOrigin}/?promo=${encodeURIComponent(asset.id)}&utm_source=facebook`;
                const fbShareHref = getFacebookShareUrl(shareTargetUrl, caption);

                return (
                  <article
                    key={asset.id}
                    className="rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.03] overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <div className="relative h-44 bg-[#EAEFF5] dark:bg-[#1B1F24] overflow-hidden group">
                        <img
                          src={asset.src}
                          alt={lang === 'ar' ? asset.titleAr : asset.titleFr}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                        <button
                          type="button"
                          onClick={() => setPreviewAsset(asset)}
                          aria-label={lang === 'ar' ? 'معاينة الصورة' : 'Agrandir'}
                          className="absolute top-2.5 end-2.5 w-8 h-8 rounded-lg bg-black/55 hover:bg-black/75 text-white inline-flex items-center justify-center backdrop-blur-sm transition-colors cursor-pointer"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                          <span className="text-[#0067C0] dark:text-[#4CC2FF]">
                            {lang === 'ar' ? asset.badgeAr : asset.badgeFr}
                          </span>
                          <span className="font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3]">
                            {asset.ratio} · {lang === 'ar' ? asset.platformsAr : asset.platformsFr}
                          </span>
                        </div>
                        <h4 className="text-xs sm:text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] leading-snug">
                          {lang === 'ar' ? asset.titleAr : asset.titleFr}
                        </h4>
                        <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3] line-clamp-3 whitespace-pre-line leading-relaxed">
                          {caption}
                        </p>
                      </div>
                    </div>

                    <div className="px-3.5 pb-3.5 pt-1 flex flex-wrap items-center gap-1.5">
                      <a
                        href={asset.src}
                        download={asset.downloadName}
                        className="btn-primary !min-h-[34px] h-8 !px-2.5 !rounded-lg text-[11px] flex-1"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>{lang === 'ar' ? 'تحميل' : 'Télécharger'}</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => handleCopyCaption(asset)}
                        className="btn-secondary !min-h-[34px] h-8 !px-2.5 !rounded-lg text-[11px] flex-1"
                      >
                        {copiedId === asset.id ? (
                          <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedId === asset.id
                            ? lang === 'ar'
                              ? 'تم النسخ'
                              : 'Copié'
                            : lang === 'ar'
                              ? 'نسخ النص'
                              : 'Copier'}
                        </span>
                      </button>

                      <a
                        href={fbShareHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-8 px-2.5 inline-flex items-center justify-center gap-1 rounded-lg text-[11px] font-semibold bg-[#1877F2] hover:bg-[#166FE5] text-white transition-colors shrink-0"
                        title={lang === 'ar' ? 'فتح مشاركة فيسبوك' : 'Partager sur Facebook'}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>FB</span>
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Full-Resolution Preview Modal */}
      {previewAsset && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm p-4 flex items-center justify-center"
          onClick={() => setPreviewAsset(null)}
        >
          <div
            className="fluent-card rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl border border-white/15"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#E2E8F0] dark:border-white/[0.1] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] truncate">
                  {lang === 'ar' ? previewAsset.titleAr : previewAsset.titleFr}
                </div>
                <div className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {previewAsset.ratio} · {lang === 'ar' ? previewAsset.platformsAr : previewAsset.platformsFr}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewAsset.src}
                  download={previewAsset.downloadName}
                  className="btn-primary !min-h-[34px] h-8 !px-3 text-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'تحميل الصورة' : 'Télécharger'}</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewAsset(null)}
                  aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
                  className="w-8 h-8 rounded-lg btn-secondary !p-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="bg-[#111418] max-h-[75vh] flex items-center justify-center overflow-hidden">
              <img
                src={previewAsset.src}
                alt={lang === 'ar' ? previewAsset.titleAr : previewAsset.titleFr}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
