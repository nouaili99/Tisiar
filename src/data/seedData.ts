import {
  AdCampaign,
  AdCopyTemplate,
  MechanicWorkshop,
  Merchant,
  PartQuote,
  PartRequest,
} from '../types/marketplace';

export const ASSET_IMAGES = {
  hero: '/src/assets/images/hero_automotive_precision_1797447172282.jpg',
  steeringRack: '/src/assets/images/part_steering_rack_1797447172514.jpg',
  clutchKit: '/src/assets/images/part_clutch_kit_1797447172703.jpg',
  headlightLed: '/src/assets/images/part_headlight_led_1797447172857.jpg',
  turboAssembly: '/src/assets/images/part_turbo_assembly_1797447173825.jpg',
  adVinPrecision: '/src/assets/images/ad_campaign_vin_precision_1797450642551.jpg',
  adMerchantNetwork: '/src/assets/images/ad_campaign_merchant_network_1797450642068.jpg',
  promoPartsShop: '/src/assets/images/promo_parts_shop_hub_1797814345941.jpg',
  promoFerrailleNetwork: '/src/assets/images/promo_ferraille_network_1797814345987.jpg',
  promoMechanicDiag: '/src/assets/images/promo_mechanic_diag_1797814347101.jpg',
  promoMechanicSync: '/src/assets/images/promo_mechanic_sync_3d_1797814353875.jpg',
  promoVinBanner: '/src/assets/images/promo_vin_precision_banner_1797814358501.jpg',
  promoTunisiaGlass: '/src/assets/images/promo_tunisia_b2b_glass_1797814347858.jpg',
} as const;

export const LEGACY_SEED_MERCHANT_IDS = [
  'm-benarous-pro',
  'm-charguia-german',
  'm-mourouj-ferraille',
  'm-sfax-gabes',
  'm-sousse-msaken',
  'm-nabeul-capbon',
  'm-ariana-soukra',
  'm-bizerte-nord',
  'm-gabes-sud',
] as const;

export const LEGACY_SEED_REQUEST_IDS = [
  'req-101',
  'req-102',
  'req-103',
  'req-104',
] as const;

export const LEGACY_SEED_QUOTE_IDS = [
  'q-501',
  'q-502',
  'q-503',
  'q-504',
  'q-505',
  'q-506',
  'q-507',
  'q-508',
  'q-509',
  'q-510',
] as const;

export const LEGACY_SEED_AD_IDS = [
  'ad-launch-tunis-vin',
  'ad-merchant-onboarding',
] as const;

import {
  TUNISIAN_FERRAILLE_SHOPS,
  TUNISIAN_MECHANIC_WORKSHOPS,
} from './tunisianDirectory';

// Authentic Tunisian directory of verified ferraille shops and mechanic workshops
export const SEED_MERCHANTS: Merchant[] = TUNISIAN_FERRAILLE_SHOPS;
export const SEED_MECHANICS: MechanicWorkshop[] = TUNISIAN_MECHANIC_WORKSHOPS;
export const SEED_REQUESTS: PartRequest[] = [];
export const SEED_QUOTES: PartQuote[] = [];
export const SEED_AD_CAMPAIGNS: AdCampaign[] = [];

export const AD_COPY_TEMPLATES: AdCopyTemplate[] = [
  {
    id: 'copy-fb-buyer',
    channel: 'facebook',
    labelAr: 'إعلان فيسبوك / إنستغرام لأصحاب السيارات',
    labelFr: 'Annonce Facebook / Instagram — Automobilistes',
    textAr: `🔧 تلوّج على قطعة غيار لسيارتك وخايف لا تطلعش متوافقة ولا غالية؟
مع منصة **تيكسيار (Texiar)**، ابعث طلبك في 30 ثانية برقم الشاسي (VIN) أو بصورة القطعة، وخلي التجار الموثقين والفيراي في كامل الولايات الـ 24 يبعثولك عروضهم بالدينار التونسي مع الضمان والتوصيل!
✅ بدون تسجيل حساب
✅ مقارنة واضحة: جديد أصلي / تجاري / فيراي
✅ تواصل مباشر على الواتساب
👇 اطلب قطعتك توا مجانًا:
https://is.gd/HWcfFd`,
    textFr: `🔧 Besoin d'une pièce auto sans perdre votre journée au téléphone ?
Sur **Texiar (تيكسيار)**, décrivez votre pièce avec votre N° de Châssis (VIN) en 30 secondes et recevez des devis vérifiés en TND avec garantie et livraison dans les 24 gouvernorats.
✅ Sans inscription obligatoire
✅ Neuf Origine (OEM), Adaptable ou Ferraille contrôlée
✅ Contact direct WhatsApp & Téléphone
👇 Publiez votre demande gratuitement :
https://is.gd/HWcfFd`,
  },
  {
    id: 'copy-tiktok-hook',
    channel: 'tiktok',
    labelAr: 'سيناريو فيديو قصير (TikTok / Reels)',
    labelFr: 'Script Vidéo Courte (TikTok / Reels)',
    textAr: `🎥 [أول 3 ثواني - Hook]: "تخسّر في نهار كامل تدور في الشارع على كريمايير ولا فانو؟ فمّا حل أسهل في تونس!"
📱 [عرض الشاشة]: تدخل لـ Texiar، تختار نوع سيارتك، تحط الـ VIN ولا تصوّر القطعة.
⚡ [النتيجة]: في دقائق يجوك عروض من بن عروس، صفاقس وسوسة بالسوم والضمان وطريقة التسليم أو التوصيل حسب الاتفاق مع البائع.
👉 جرّبها مجانًا من الرابط:
https://is.gd/HWcfFd`,
    textFr: `🎥 [Hook 3 sec] : "Stop aux appels sans fin pour trouver une pièce auto en Tunisie !"
📱 [Démo écran] : Choisissez votre marque sur Texiar, saisissez le VIN et envoyez.
⚡ [Résultat] : Recevez des devis chiffrés avec garantie et modalités de livraison convenues directement.
👉 Lien gratuit :
https://is.gd/HWcfFd`,
  },
  {
    id: 'copy-wa-merchant',
    channel: 'whatsapp',
    labelAr: 'رسالة واتساب لاستقطاب التجار والفيراي (الشهرين المجانيين)',
    labelFr: 'Message WhatsApp — Recrutement Vendeurs & Ferrailles',
    textAr: `السلام عليكم ورحمة الله، مرحبًا بكم مع فريق **تيكسيار (Texiar)** 🇹🇳
نربط أصحاب السيارات والميكانيكيين مباشرة بأفضل تجار قطع الغيار والفيراي في تونس.
بمناسبة الإطلاق، نمنحكم **اشتراكًا مجانيًا بالكامل لمدة شهرين (0 د.ت)** لاستقبال طلبات القطع حسب علامات السيارات التي تتخصصون فيها وارسال عروضكم خلال ثوانٍ.
🔗 رابط المنصة: https://is.gd/HWcfFd
هل نفعّل حسابكم اليوم لتصلكم أولى الطلبات؟`,
    textFr: `Bonjour, ici l'équipe **Texiar (تيكسيار)** 🇹🇳
Nous connectons directement les garages certifiés et particuliers aux distributeurs de pièces et ferrailles vérifiés en Tunisie.
Pour notre lancement, profitez de **2 mois 100% gratuits (0 TND)** pour recevoir des demandes ciblées par marque et répondre en 10 secondes.
🔗 Lien plateforme : https://is.gd/HWcfFd
Souhaitez-vous activer votre fiche Vendeur Vérifié dès aujourd'hui ?`,
  },
  {
    id: 'copy-wa-mechanic',
    channel: 'whatsapp',
    labelAr: 'رسالة واتساب لاستقطاب الميكانيكيين والورشات المعتمدة',
    labelFr: 'Message WhatsApp — Partenariat Mécaniciens & Garages',
    textAr: `السلام عليكم شاف الورشة، معكم فريق **تيكسيار (Texiar)** 🔧🇹🇳
أنشأنا **مساحة خاصة بالميكانيكيين والورشات** في تونس لربطكم مباشرة بشبكة تجار قطع الغيار والفيراي ولجلب زبائن جدد يحتاجون للتركيب والتشخيص الإلكتروني (سكانار) في ولايتكم.
✅ اطلب القطعة لورشتك بالـ VIN وقارن الأسعار في دقائق بدون إضاعة وقت في المكالمات
✅ سجّل ورشتك مجانًا (0 د.ت) لتظهر لأصحاب السيارات الباحثين عن ميكانيكي موثوق لتركيب قطعهم
🔗 رابط المنصة: https://is.gd/HWcfFd
هل تحبون أن نفعّل بطاقة ورشتكم في الدليل اليوم؟`,
    textFr: `Bonjour Chef d'atelier, ici l'équipe **Texiar (تيكسيار)** 🔧🇹🇳
Nous avons ouvert un **Espace Mécaniciens & Garages** pour vous faire gagner du temps sur la recherche de pièces (par VIN en 30 sec) et vous apporter de nouveaux automobilistes pour le montage et le diagnostic dans votre gouvernorat.
✅ Inscription 100% gratuite dans notre annuaire vérifié
✅ Commandes de pièces directes pour votre atelier avec retrait ou livraison convenue
🔗 Lien plateforme : https://is.gd/HWcfFd
Souhaitez-vous activer la fiche de votre garage dès aujourd'hui ?`,
  },
];
