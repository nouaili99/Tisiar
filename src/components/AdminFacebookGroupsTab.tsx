import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Bot,
  Check,
  CheckCircle2,
  CloudUpload,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { TELEGRAM_DIAG_BOT_URL } from '../config/appConfig';
import { getSafeTelegramGroupUrl, getTelegramUrl, useAppSettings } from '../context/SettingsContext';
import { AdminFacebookDailyHub } from './AdminFacebookDailyHub';
import { buildNtfySubscribeUrls, getStoredNtfyConfig } from '../lib/ntfy';
import { TUNISIA_GOVERNORATES, getGovernorateLabel } from '../data/tunisiaCatalog';
import {
  OutreachSnapshot,
  ProspectStatus,
  addProspect,
  askOutreachAiAssistant,
  buildTrackedCampaignUrl,
  deleteProspect,
  getOutreachSnapshot,
  loadProspectsFromFirestore,
  pushAllProspectsToFirestore,
  subscribeOutreach,
  updateProspectNotes,
  updateProspectStatus,
} from '../services/outreachService';
import {
  getPlatformShortUrl,
  shortenPromoUrl,
} from '../services/shortLinkService';
import {
  AdCampaign,
  Language,
  MechanicWorkshop,
  Merchant,
  PartQuote,
  PartRequest,
} from '../types/marketplace';

interface AdminFacebookGroupsTabProps {
  lang: Language;
  merchants: Merchant[];
  mechanics: MechanicWorkshop[];
  requests: PartRequest[];
  quotes: PartQuote[];
  adCampaigns: AdCampaign[];
  isFirebaseAdmin: boolean;
  adminToken?: string | null;
  onConnectGoogleAdmin?: () => void;
}

type GroupNiche = 'ferraille' | 'mechanics' | 'brands' | 'markets';

export interface CuratedGroupTarget {
  id: string;
  niche: GroupNiche;
  titleAr: string;
  titleFr: string;
  searchQuery: string;
  regionLabelAr: string;
  regionLabelFr: string;
  audienceTargetAr: string;
  audienceTargetFr: string;
  pitchGoal: 'merchants' | 'buyers' | 'mechanics' | 'mixed';
  utmSource: string;
}

interface LiveAiStatusResponse {
  configured?: boolean;
  tokenLiveValid?: boolean;
  businessPhoneDisplay?: string;
  autoReplyReady?: boolean;
  aiAvailable?: boolean;
  inboxCount?: number;
  optOutCount?: number;
  telegramHandle?: string;
  telegramBotConfigured?: boolean;
  defaultNtfyTopic?: string;
  defaultNtfyServerUrl?: string;
  aiMetrics?: {
    aiDraftsGenerated?: number;
    waAutoRepliesSent?: number;
    waOutboundSent?: number;
    shortLinksCount?: number;
  };
}

export const CURATED_TUNISIA_FB_TARGETS: CuratedGroupTarget[] = [
  // ── 1. Ferraille & Pièces Détachées (10) ──
  {
    id: 'fb_ferraille_grand_tunis',
    niche: 'ferraille',
    titleAr: 'فيراي تونس الكبرى وبن عروس (اليهودية / المروج)',
    titleFr: 'Ferraille Grand Tunis & Ben Arous',
    searchQuery: 'فيراي وقطع غيار السيارات تونس بن عروس',
    regionLabelAr: 'تونس الكبرى وبن عروس',
    regionLabelFr: 'Grand Tunis & Ben Arous',
    audienceTargetAr: 'تجار الفيراي وباحثون عن قطع أصلية مستعملة',
    audienceTargetFr: 'Vendeurs de ferraille et acheteurs de pièces d’occasion',
    pitchGoal: 'merchants',
    utmSource: 'fb_ferraille_tunis',
  },
  {
    id: 'fb_pieces_detachees_tn',
    niche: 'ferraille',
    titleAr: 'بيع وشراء قطع غيار السيارات في تونس',
    titleFr: 'Vente & Achat Pièces Détachées Auto Tunisie',
    searchQuery: 'بيع وشراء قطع غيار السيارات تونس',
    regionLabelAr: 'كامل الجمهورية (24 ولاية)',
    regionLabelFr: 'Toute la Tunisie (24 gouv.)',
    audienceTargetAr: 'مشترون يبحثون يومياً عن قطع نادرة + بائعون محترفون',
    audienceTargetFr: 'Acheteurs quotidiens et revendeurs actifs',
    pitchGoal: 'mixed',
    utmSource: 'fb_pieces_tn',
  },
  {
    id: 'fb_casse_auto_sfax_sahel',
    niche: 'ferraille',
    titleAr: 'كاس وقطع غيار صفاقس والساحل (سوسة والمنستير)',
    titleFr: 'Casse Auto & Pièces Sfax / Sahel',
    searchQuery: 'قطع غيار السيارات صفاقس سوسة فيراي',
    regionLabelAr: 'صفاقس · سوسة · المنستير',
    regionLabelFr: 'Sfax · Sousse · Monastir',
    audienceTargetAr: 'محلات الفيراي وتجار الجملة في الوسط والجنوب',
    audienceTargetFr: 'Ferrailles et grossistes Centre & Sud',
    pitchGoal: 'merchants',
    utmSource: 'fb_sahel_sfax',
  },
  {
    id: 'fb_pieces_neuves_tn',
    niche: 'ferraille',
    titleAr: 'مستوردي وبائعي قطع الغيار الجديدة (OEM & Aftermarket)',
    titleFr: 'Pièces Auto Neuves Tunisie (Importateurs & Boutiques)',
    searchQuery: 'pieces auto tunisie neuf',
    regionLabelAr: 'تونس · أريانة · نابل',
    regionLabelFr: 'Tunis · Ariana · Nabeul',
    audienceTargetAr: 'محلات القطع الجديدة وقطع التبديل السريع',
    audienceTargetFr: 'Magasins de pièces neuves et distributeurs',
    pitchGoal: 'merchants',
    utmSource: 'fb_dealers_new',
  },
  {
    id: 'fb_ferraille_ariana_manouba',
    niche: 'ferraille',
    titleAr: 'فيراي وقطع غيار أريانة ومنوبة ورواد',
    titleFr: 'Ferraille & Pièces Ariana / Manouba / Raoued',
    searchQuery: 'فيراي قطع غيار أريانة منوبة',
    regionLabelAr: 'أريانة · منوبة',
    regionLabelFr: 'Ariana · Manouba',
    audienceTargetAr: 'تجار الكاس والقطع المستعملة شمال العاصمة',
    audienceTargetFr: 'Casses auto et vendeurs nord de Tunis',
    pitchGoal: 'merchants',
    utmSource: 'fb_ferraille_ariana',
  },
  {
    id: 'fb_ferraille_nabeul_capbon',
    niche: 'ferraille',
    titleAr: 'فيراي وقطع غيار نابل والوطن القبلي (الحمامات / قربة)',
    titleFr: 'Ferraille & Pièces Nabeul / Cap Bon',
    searchQuery: 'قطع غيار سيارات نابل الحمامات فيراي',
    regionLabelAr: 'نابل · الوطن القبلي',
    regionLabelFr: 'Nabeul · Cap Bon',
    audienceTargetAr: 'محلات قطع الغيار والورشات بالوطن القبلي',
    audienceTargetFr: 'Magasins et garages du Cap Bon',
    pitchGoal: 'merchants',
    utmSource: 'fb_ferraille_nabeul',
  },
  {
    id: 'fb_ferraille_bizerte',
    niche: 'ferraille',
    titleAr: 'فيراي وقطع غيار بنزرت ومنزل بورقيبة',
    titleFr: 'Ferraille & Pièces Bizerte',
    searchQuery: 'قطع غيار سيارات بنزرت فيراي',
    regionLabelAr: 'بنزرت',
    regionLabelFr: 'Bizerte',
    audienceTargetAr: 'تجار القطع والفيراي بالشمال',
    audienceTargetFr: 'Commerçants de pièces du Nord',
    pitchGoal: 'merchants',
    utmSource: 'fb_ferraille_bizerte',
  },
  {
    id: 'fb_ferraille_kairouan_kasserine',
    niche: 'ferraille',
    titleAr: 'فيراي وقطع غيار القيروان والقصرين وسيدي بوزيد',
    titleFr: 'Ferraille & Pièces Kairouan / Kasserine / Sidi Bouzid',
    searchQuery: 'قطع غيار سيارات القيروان القصرين فيراي',
    regionLabelAr: 'الوسط الغربي',
    regionLabelFr: 'Centre-Ouest',
    audienceTargetAr: 'تجار الوسط وطلبات شحن القطع من العاصمة',
    audienceTargetFr: 'Vendeurs Centre-Ouest et commandes livrées',
    pitchGoal: 'mixed',
    utmSource: 'fb_ferraille_centre',
  },
  {
    id: 'fb_ferraille_gabes_medenine',
    niche: 'ferraille',
    titleAr: 'فيراي وقطع غيار قابس ومدنين وجربة وتطاوين',
    titleFr: 'Ferraille & Pièces Gabès / Médenine / Djerba',
    searchQuery: 'قطع غيار سيارات قابس مدنين جربة',
    regionLabelAr: 'الجنوب الشرقي',
    regionLabelFr: 'Sud-Est',
    audienceTargetAr: 'طلب قوي على القطع المستوردة والمستعملة بالجنوب',
    audienceTargetFr: 'Forte demande pièces neuves et occasion Sud',
    pitchGoal: 'merchants',
    utmSource: 'fb_ferraille_sud',
  },
  {
    id: 'fb_moteurs_boites_tn',
    niche: 'ferraille',
    titleAr: 'بيع وشراء المحركات وعلب السرعة (Moteurs & Boîtes)',
    titleFr: 'Moteurs, Boîtes de Vitesses & Culasses Tunisie',
    searchQuery: 'moteur boite vitesse occasion tunisie',
    regionLabelAr: 'كامل الجمهورية',
    regionLabelFr: 'National',
    audienceTargetAr: 'قطع ثقيلة مرتفعة القيمة (موتورات، بواط فيتاس، كيلاس)',
    audienceTargetFr: 'Pièces majeures à fort panier (moteurs, boîtes)',
    pitchGoal: 'merchants',
    utmSource: 'fb_moteurs_tn',
  },

  // ── 2. Mécanique, Électricité, Diagnostic & Services (8) ──
  {
    id: 'fb_mechanics_tn',
    niche: 'mechanics',
    titleAr: 'مجموعات ميكانيك وكهرباء السيارات في تونس',
    titleFr: 'Mécanique & Électricité Automobile Tunisie',
    searchQuery: 'ميكانيك وكهرباء السيارات تونس',
    regionLabelAr: '24 ولاية تونسية',
    regionLabelFr: '24 gouvernorats',
    audienceTargetAr: 'أصحاب ورشات الميكانيك الذين يحتاجون قطعاً يومياً بالـ VIN',
    audienceTargetFr: 'Garagistes cherchant des pièces rapides par VIN',
    pitchGoal: 'mechanics',
    utmSource: 'fb_mechanics_tn',
  },
  {
    id: 'fb_diag_auto_tn',
    niche: 'mechanics',
    titleAr: 'خبراء التشخيص الإلكتروني (Diagnostic Auto / Scanner)',
    titleFr: 'Diagnostic Auto, Calculateur & Électronique Tunisie',
    searchQuery: 'diagnostic auto tunisie',
    regionLabelAr: 'وطني (مختصون)',
    regionLabelFr: 'National (Spécialistes)',
    audienceTargetAr: 'ورشات الديانوستيك والبرمجة والمستشعرات',
    audienceTargetFr: 'Centres de diagnostic et électriciens auto',
    pitchGoal: 'mechanics',
    utmSource: 'fb_diag_tn',
  },
  {
    id: 'fb_depannage_sos_tn',
    niche: 'mechanics',
    titleAr: 'خدمات الديباناج وإنقاذ السيارات على الطريق (SOS)',
    titleFr: 'Dépannage & Remorquage Auto Tunisie',
    searchQuery: 'ديباناج سيارات تونس',
    regionLabelAr: 'كامل الطرقات والولايات',
    regionLabelFr: 'Tout le réseau routier',
    audienceTargetAr: 'سائقو الديباناج وورشات التدخل السريع',
    audienceTargetFr: 'Dépanneurs et ateliers SOS 24/7',
    pitchGoal: 'mechanics',
    utmSource: 'fb_sos_tn',
  },
  {
    id: 'fb_tolerie_peinture_tn',
    niche: 'mechanics',
    titleAr: 'طولي ودهن السيارات (Tôlerie & Peinture)',
    titleFr: 'Tôlerie, Peinture & Carrosserie Tunisie',
    searchQuery: 'tolerie peinture voiture tunisie',
    regionLabelAr: '24 ولاية',
    regionLabelFr: '24 gouvernorats',
    audienceTargetAr: 'حرفيو الكاروسري الباحثون عن بارشوكات وأبواب وفوانيس',
    audienceTargetFr: 'Carrossiers cherchant pare-chocs, ailes et portes',
    pitchGoal: 'mechanics',
    utmSource: 'fb_tolerie_tn',
  },
  {
    id: 'fb_climatisation_auto_tn',
    niche: 'mechanics',
    titleAr: 'تكييف السيارات والرادياتور (Climatisation Auto)',
    titleFr: 'Climatisation Auto & Radiateurs Tunisie',
    searchQuery: 'climatisation voiture tunisie',
    regionLabelAr: 'وطني (موسمي وقوي)',
    regionLabelFr: 'National',
    audienceTargetAr: 'مختصو التبريد والكمبريسور والكوندونسور',
    audienceTargetFr: 'Spécialistes clim, compresseurs et radiateurs',
    pitchGoal: 'mechanics',
    utmSource: 'fb_clim_tn',
  },
  {
    id: 'fb_turbo_injecteurs_tn',
    niche: 'mechanics',
    titleAr: 'مختصو التيربو والانجكتور والديازل (Turbo & Injecteurs)',
    titleFr: 'Turbo, Injecteurs & Pompes Diesel Tunisie',
    searchQuery: 'turbo injecteur diesel tunisie',
    regionLabelAr: 'وطني',
    regionLabelFr: 'National',
    audienceTargetAr: 'ورشات الديازل ذات الطلب العالي على القطع الدقيقة',
    audienceTargetFr: 'Ateliers diesel demandant des pièces techniques',
    pitchGoal: 'mechanics',
    utmSource: 'fb_diesel_tn',
  },
  {
    id: 'fb_pneus_suspension_tn',
    niche: 'mechanics',
    titleAr: 'العجلات والجانط والتعليق (Pneus, Jantes & Suspension)',
    titleFr: 'Pneus, Jantes, Parallélisme & Suspension Tunisie',
    searchQuery: 'pneus jantes occasion tunisie',
    regionLabelAr: 'كامل الجمهورية',
    regionLabelFr: 'National',
    audienceTargetAr: 'محلات البنوات وقطع أفان تران (أمورتيسور، تريانغل)',
    audienceTargetFr: 'Vendeurs pneus/jantes et pièces train avant',
    pitchGoal: 'mixed',
    utmSource: 'fb_pneus_tn',
  },
  {
    id: 'fb_parebrise_optiques_tn',
    niche: 'mechanics',
    titleAr: 'بلّار السيارات والباربريز والأضواء (Pare-brise & Optiques)',
    titleFr: 'Pare-brise, Rétroviseurs & Optiques Tunisie',
    searchQuery: 'pare brise phare optique voiture tunisie',
    regionLabelAr: 'كامل الجمهورية',
    regionLabelFr: 'National',
    audienceTargetAr: 'محلات الزجاج والفوانيس والمرايا الخارجية',
    audienceTargetFr: 'Spécialistes vitrage auto et optiques',
    pitchGoal: 'merchants',
    utmSource: 'fb_optiques_tn',
  },

  // ── 3. Clubs Marques & Modèles Populaires en Tunisie (18) ──
  {
    id: 'fb_peugeot_citroen',
    niche: 'brands',
    titleAr: 'نوادي بيجو تونس (206 / 207 / 208 / 301 / 308)',
    titleFr: 'Clubs Peugeot Tunisie (206 / 208 / 301 / 308)',
    searchQuery: 'Club Peugeot Tunisie pieces',
    regionLabelAr: 'كل الولايات',
    regionLabelFr: 'Toutes régions',
    audienceTargetAr: 'أكثر ماركة طلباً لقطع المحرك والهيكل في تونس',
    audienceTargetFr: 'Marque la plus demandée en pièces en Tunisie',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_peugeot',
  },
  {
    id: 'fb_citroen_berlingo',
    niche: 'brands',
    titleAr: 'نوادي سيتروين تونس (C3 / C4 / C-Élysée / Berlingo)',
    titleFr: 'Clubs Citroën Tunisie (C3 / C4 / Berlingo)',
    searchQuery: 'Club Citroen Tunisie C3 C4 Berlingo',
    regionLabelAr: 'كل الولايات',
    regionLabelFr: 'Toutes régions',
    audienceTargetAr: 'أصحاب سيارات سيتروين الباحثين عن قطع موثوقة',
    audienceTargetFr: 'Propriétaires Citroën actifs',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_citroen',
  },
  {
    id: 'fb_partner_utilitaires',
    niche: 'brands',
    titleAr: 'أصحاب بيجو بارتنر وبرلينغو (السيارات النفعية)',
    titleFr: 'Peugeot Partner & Berlingo Utilitaires Tunisie',
    searchQuery: 'Peugeot Partner Berlingo Tunisie pieces',
    regionLabelAr: 'كل الولايات',
    regionLabelFr: 'Toutes régions',
    audienceTargetAr: 'سيارات عمل يومية تحتاج صيانة وقطعاً باستمرار',
    audienceTargetFr: 'Véhicules pros à forte rotation de pièces',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_partner',
  },
  {
    id: 'fb_renault_clio',
    niche: 'brands',
    titleAr: 'نوادي رينو كليو تونس (Clio 2 / 3 / 4 / 5)',
    titleFr: 'Club Renault Clio Tunisie (Clio 2/3/4/5)',
    searchQuery: 'Renault Clio Tunisie pieces',
    regionLabelAr: 'كل الولايات',
    regionLabelFr: 'Toutes régions',
    audienceTargetAr: 'من أكبر مجتمعات السيارات في تونس وأكثرها تفاعلاً',
    audienceTargetFr: 'Une des plus grandes communautés auto en Tunisie',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_clio',
  },
  {
    id: 'fb_renault_symbol_megane',
    niche: 'brands',
    titleAr: 'نوادي رينو سيمبول وميغان (Symbol / Mégane / Scenic)',
    titleFr: 'Renault Symbol / Mégane / Scenic Tunisie',
    searchQuery: 'Renault Symbol Megane Tunisie pieces',
    regionLabelAr: 'كل الولايات',
    regionLabelFr: 'Toutes régions',
    audienceTargetAr: 'آلاف المالكين وأصحاب التاكسي الباحثين عن قطع رينو',
    audienceTargetFr: 'Très forte demande pièces Symbol et Mégane',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_symbol',
  },
  {
    id: 'fb_dacia_tn',
    niche: 'brands',
    titleAr: 'نوادي داسيا تونس (Logan / Sandero / Duster / Dokker)',
    titleFr: 'Club Dacia Tunisie (Logan / Sandero / Duster)',
    searchQuery: 'Dacia Logan Sandero Duster Tunisie',
    regionLabelAr: 'كل الولايات',
    regionLabelFr: 'Toutes régions',
    audienceTargetAr: 'طلب مرتفع يومياً على قطع داسيا الشعبية والنفعية',
    audienceTargetFr: 'Forte communauté Dacia Logan et Dokker',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_dacia',
  },
  {
    id: 'fb_vag_golf_polo',
    niche: 'brands',
    titleAr: 'نوادي فولكسفاغن غولف تونس (Golf 4 / 5 / 6 / 7 / 8)',
    titleFr: 'VW Golf Club Tunisie (Golf 4/5/6/7/8)',
    searchQuery: 'VW Golf Tunisie club pieces',
    regionLabelAr: 'تونس · الساحل · صفاقس',
    regionLabelFr: 'Tunis · Sahel · Sfax',
    audienceTargetAr: 'شباب يبحثون عن قطع أصلية وإكسسوارات غولف',
    audienceTargetFr: 'Passionnés Golf à fort panier moyen',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_golf',
  },
  {
    id: 'fb_vw_polo_passat',
    niche: 'brands',
    titleAr: 'نوادي بولو وباسات وكادي (VW Polo / Passat / Caddy)',
    titleFr: 'VW Polo / Passat / Caddy Tunisie',
    searchQuery: 'Volkswagen Polo Passat Caddy Tunisie',
    regionLabelAr: 'كل الولايات',
    regionLabelFr: 'Toutes régions',
    audienceTargetAr: 'سيارات ألمانية مطلوبة جداً لدى التجار والمشترين',
    audienceTargetFr: 'Modèles allemands très répandus en Tunisie',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_polo',
  },
  {
    id: 'fb_seat_skoda_tn',
    niche: 'brands',
    titleAr: 'نوادي سيات وسكودا تونس (Ibiza / Leon / Octavia / Fabia)',
    titleFr: 'Clubs Seat & Skoda Tunisie',
    searchQuery: 'Seat Ibiza Leon Skoda Tunisie',
    regionLabelAr: 'تونس · سوسة · صفاقس',
    regionLabelFr: 'Tunis · Sousse · Sfax',
    audienceTargetAr: 'مجموعة VAG — بحث متواصل عن قطع بديلة وأصلية',
    audienceTargetFr: 'Groupe VAG à forte recherche de pièces',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_seat_skoda',
  },
  {
    id: 'fb_audi_bmw_tn',
    niche: 'brands',
    titleAr: 'نوادي أودي وبي إم دبليو تونس (Audi / BMW)',
    titleFr: 'Clubs Audi & BMW Tunisie',
    searchQuery: 'Audi BMW Tunisie pieces club',
    regionLabelAr: 'تونس · الساحل · صفاقس',
    regionLabelFr: 'Tunis · Sahel · Sfax',
    audienceTargetAr: 'قطع فاخرة ذات هامش ربح عالٍ للتجار المختصين',
    audienceTargetFr: 'Pièces premium à forte valeur ajoutée',
    pitchGoal: 'mixed',
    utmSource: 'fb_club_audi_bmw',
  },
  {
    id: 'fb_mercedes_tn',
    niche: 'brands',
    titleAr: 'نوادي مرسيدس تونس (Mercedes-Benz / Sprinter)',
    titleFr: 'Club Mercedes-Benz Tunisie',
    searchQuery: 'Mercedes Tunisie club pieces',
    regionLabelAr: 'وطني',
    regionLabelFr: 'National',
    audienceTargetAr: 'أصحاب المرسيدس والسيارات التجارية سبرينتر',
    audienceTargetFr: 'Propriétaires Mercedes et utilitaires Sprinter',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_mercedes',
  },
  {
    id: 'fb_fiat_alfa',
    niche: 'brands',
    titleAr: 'نوادي فيات تونس (Punto / Palio / 500 / Doblo / Fiorino)',
    titleFr: 'Clubs Fiat Punto / Doblo / Fiorino Tunisie',
    searchQuery: 'Fiat Punto Doblo Fiorino Tunisie',
    regionLabelAr: 'كامل الجمهورية',
    regionLabelFr: 'National',
    audienceTargetAr: 'أصحاب السيارات النفعية والشعبية في تونس',
    audienceTargetFr: 'Utilitaires et citadines très fréquentes',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_fiat',
  },
  {
    id: 'fb_hyundai_tn',
    niche: 'brands',
    titleAr: 'نوادي هيونداي تونس (i10 / Grand i10 / i20 / Tucson)',
    titleFr: 'Club Hyundai Tunisie (i10 / i20 / Tucson)',
    searchQuery: 'Hyundai i10 i20 Tucson Tunisie pieces',
    regionLabelAr: 'تونس · نابل · بنزرت · سوسة',
    regionLabelFr: 'Tunis · Nabeul · Bizerte · Sousse',
    audienceTargetAr: 'طلب مرتفع على قطع التبريد والفوانيس والهيكل الكوري',
    audienceTargetFr: 'Forte demande pièces et carrosserie Hyundai',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_hyundai',
  },
  {
    id: 'fb_kia_tn',
    niche: 'brands',
    titleAr: 'نوادي كيا تونس (Picanto / Rio / Cerato / Sportage)',
    titleFr: 'Club Kia Tunisie (Picanto / Rio / Sportage)',
    searchQuery: 'Kia Picanto Rio Sportage Tunisie',
    regionLabelAr: 'كل الولايات',
    regionLabelFr: 'Toutes régions',
    audienceTargetAr: 'مالكو كيا الباحثون عن قطع أصلية ومطابقة للـ VIN',
    audienceTargetFr: 'Propriétaires Kia très actifs sur Facebook',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_kia',
  },
  {
    id: 'fb_toyota_tn',
    niche: 'brands',
    titleAr: 'نوادي تويوتا تونس (Yaris / Corolla / Hilux / Prado)',
    titleFr: 'Club Toyota Tunisie (Yaris / Corolla / Hilux)',
    searchQuery: 'Toyota Yaris Corolla Hilux Tunisie',
    regionLabelAr: 'كل الولايات',
    regionLabelFr: 'Toutes régions',
    audienceTargetAr: 'طلب كبير على قطع تويوتا الأصلية في تونس والجنوب',
    audienceTargetFr: 'Forte demande pièces Toyota d’origine',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_toyota',
  },
  {
    id: 'fb_isuzu_utility',
    niche: 'brands',
    titleAr: 'نوادي إيسوزو وبيك آب (Isuzu D-Max / Mazda / Mitsubishi L200)',
    titleFr: 'Pick-up Isuzu D-Max / L200 / Navara Tunisie',
    searchQuery: 'Isuzu D-Max Tunisie pieces',
    regionLabelAr: 'الوسط · الشمال الغربي · الجنوب',
    regionLabelFr: 'Centre · Nord-Ouest · Sud',
    audienceTargetAr: 'فلاحون وحرفيون يحتاجون قطعاً عاجلة بين الولايات',
    audienceTargetFr: 'Professionnels demandant livraison inter-gouvernorats',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_pickup',
  },
  {
    id: 'fb_ford_opel_tn',
    niche: 'brands',
    titleAr: 'نوادي فورد وأوبل تونس (Fiesta / Focus / Corsa / Astra)',
    titleFr: 'Clubs Ford & Opel Tunisie',
    searchQuery: 'Ford Fiesta Focus Opel Corsa Tunisie',
    regionLabelAr: 'كل الولايات',
    regionLabelFr: 'Toutes régions',
    audienceTargetAr: 'أصحاب سيارات تبحث عن قطع نادرة بأسعار معقولة',
    audienceTargetFr: 'Propriétaires cherchant pièces rares au juste prix',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_ford_opel',
  },
  {
    id: 'fb_chinese_cars_tn',
    niche: 'brands',
    titleAr: 'السيارات الصينية في تونس (Chery / MG / Geely / Haval / BYD)',
    titleFr: 'Clubs Voitures Chinoises Tunisie (Chery / MG / Geely)',
    searchQuery: 'Chery MG Geely Haval Tunisie pieces',
    regionLabelAr: 'تونس · سوسة · صفاقس',
    regionLabelFr: 'Tunis · Sousse · Sfax',
    audienceTargetAr: 'سوق متنامية جداً تحتاج قطعاً يصعب العثور عليها محلياً',
    audienceTargetFr: 'Marché en plein essor où les pièces sont rares',
    pitchGoal: 'buyers',
    utmSource: 'fb_club_chinese',
  },

  // ── 4. Souks Régions & Communautés Pros (14) ──
  {
    id: 'fb_market_tunis',
    niche: 'markets',
    titleAr: 'سوق السيارات المستعملة في تونس الكبرى والوطن القبلي',
    titleFr: 'Souk Voitures Occasion Grand Tunis & Cap Bon',
    searchQuery: 'سوق السيارات تونس نابل',
    regionLabelAr: 'تونس · أريانة · بن عروس · منوبة · نابل',
    regionLabelFr: 'Grand Tunis & Nabeul',
    audienceTargetAr: 'مشترون يفحصون السيارات ويحتاجون إصلاحات وقطعاً',
    audienceTargetFr: 'Acheteurs/vendeurs ayant besoin de révision et pièces',
    pitchGoal: 'mixed',
    utmSource: 'fb_souk_nord',
  },
  {
    id: 'fb_market_sahel',
    niche: 'markets',
    titleAr: 'سوق السيارات بالساحل (سوسة، المنستير، المهدية)',
    titleFr: 'Souk Auto Sahel (Sousse, Monastir, Mahdia)',
    searchQuery: 'سوق السيارات سوسة المنستير المهدية',
    regionLabelAr: 'الساحل التونسي',
    regionLabelFr: 'Sahel Tunisien',
    audienceTargetAr: 'جمهور واسع من أصحاب السيارات والورشات المحلية',
    audienceTargetFr: 'Large audience propriétaires et ateliers',
    pitchGoal: 'mixed',
    utmSource: 'fb_souk_sahel',
  },
  {
    id: 'fb_market_south',
    niche: 'markets',
    titleAr: 'سوق السيارات بصفاقس والجنوب (صفاقس، قابس، مدنين)',
    titleFr: 'Souk Auto Sfax & Sud Tunisien',
    searchQuery: 'بيع وشراء السيارات صفاقس قابس مدنين',
    regionLabelAr: 'صفاقس · قابس · مدنين',
    regionLabelFr: 'Sfax · Gabès · Médenine',
    audienceTargetAr: 'بحث كبير عن قطع غير متوفرة محلياً وتُشحن من تونس',
    audienceTargetFr: 'Forte demande de pièces expédiées depuis Tunis/Sfax',
    pitchGoal: 'buyers',
    utmSource: 'fb_souk_sud',
  },
  {
    id: 'fb_market_bizerte_beja',
    niche: 'markets',
    titleAr: 'سوق السيارات ببنزرت وباجة (الشمال)',
    titleFr: 'Souk Auto Bizerte & Béja',
    searchQuery: 'سوق السيارات بنزرت باجة',
    regionLabelAr: 'بنزرت · باجة',
    regionLabelFr: 'Bizerte · Béja',
    audienceTargetAr: 'بيع وشراء سيارات وطلبات قطع غيار يومية بالشمال',
    audienceTargetFr: 'Annonces auto et pièces dans le Nord',
    pitchGoal: 'mixed',
    utmSource: 'fb_souk_bizerte',
  },
  {
    id: 'fb_market_nord_ouest',
    niche: 'markets',
    titleAr: 'سوق السيارات بالشمال الغربي (جندوبة، الكاف، سليانة)',
    titleFr: 'Souk Auto Nord-Ouest (Jendouba, Le Kef, Siliana)',
    searchQuery: 'بيع وشراء السيارات جندوبة الكاف سليانة',
    regionLabelAr: 'الشمال الغربي',
    regionLabelFr: 'Nord-Ouest',
    audienceTargetAr: 'جهات تعتمد كثيراً على الشحن السريع للقطع',
    audienceTargetFr: 'Régions très demandeuses de livraison de pièces',
    pitchGoal: 'buyers',
    utmSource: 'fb_souk_no',
  },
  {
    id: 'fb_market_kairouan_centre',
    niche: 'markets',
    titleAr: 'سوق السيارات بالوسط (القيروان، القصرين، سيدي بوزيد)',
    titleFr: 'Souk Auto Kairouan / Kasserine / Sidi Bouzid',
    searchQuery: 'سوق السيارات القيروان القصرين سيدي بوزيد',
    regionLabelAr: 'الوسط التونسي',
    regionLabelFr: 'Centre Tunisien',
    audienceTargetAr: 'مشترون وتجار قطع غيار بالولايات الداخلية',
    audienceTargetFr: 'Acheteurs et revendeurs du Centre',
    pitchGoal: 'mixed',
    utmSource: 'fb_souk_centre',
  },
  {
    id: 'fb_market_gafsa_tozeur',
    niche: 'markets',
    titleAr: 'سوق السيارات بالجنوب الغربي (قفصة، توزر، قبلي)',
    titleFr: 'Souk Auto Gafsa / Tozeur / Kébili',
    searchQuery: 'بيع وشراء السيارات قفصة توزر قبلي',
    regionLabelAr: 'قفصة · توزر · قبلي',
    regionLabelFr: 'Gafsa · Tozeur · Kébili',
    audienceTargetAr: 'أصحاب بيك آب وسيارات عمل في الجنوب الغربي',
    audienceTargetFr: 'Pick-up et véhicules particuliers Sud-Ouest',
    pitchGoal: 'buyers',
    utmSource: 'fb_souk_so',
  },
  {
    id: 'fb_market_djerba_zarzis',
    niche: 'markets',
    titleAr: 'سوق السيارات جربة وجرجيس وتطاوين',
    titleFr: 'Souk Auto Djerba / Zarzis / Tataouine',
    searchQuery: 'سوق السيارات جربة جرجيس تطاوين',
    regionLabelAr: 'جربة · جرجيس · تطاوين',
    regionLabelFr: 'Djerba · Zarzis · Tataouine',
    audienceTargetAr: 'سيارات سياحية وتجارية تطلب قطعاً مضمونة بسرعة',
    audienceTargetFr: 'Flottes locales et particuliers à Djerba/Zarzis',
    pitchGoal: 'buyers',
    utmSource: 'fb_souk_djerba',
  },
  {
    id: 'fb_accidentees_epaves_tn',
    niche: 'markets',
    titleAr: 'سيارات مصدومة وأباف (Voitures Accidentées / Épaves)',
    titleFr: 'Voitures Accidentées & Épaves Tunisie',
    searchQuery: 'voiture accidentee epave tunisie',
    regionLabelAr: 'كامل الجمهورية',
    regionLabelFr: 'National',
    audienceTargetAr: 'تجار الكاس والطولي الذين يشترون ويفكّكون القطع',
    audienceTargetFr: 'Ferrailles et acheteurs de pièces carrosserie/moteur',
    pitchGoal: 'merchants',
    utmSource: 'fb_epaves_tn',
  },
  {
    id: 'fb_taxi_louage_tn',
    niche: 'markets',
    titleAr: 'مجموعات التاكسي واللواج في تونس (مستهلكون يوميون للقطع)',
    titleFr: 'Taxis & Louages Tunisie (Gros acheteurs pièces)',
    searchQuery: 'تاكسي لواج تونس سيارات',
    regionLabelAr: 'كامل الولايات',
    regionLabelFr: 'Toutes régions',
    audienceTargetAr: 'أكثر فئة تشتري قطع غيار وصيانة أسبوعياً في تونس',
    audienceTargetFr: 'Acheteurs récurrents à très haute fréquence',
    pitchGoal: 'buyers',
    utmSource: 'fb_taxi_louage',
  },
  {
    id: 'fb_location_voiture_tn',
    niche: 'markets',
    titleAr: 'وكالات كراء السيارات (Location de Voitures / Flottes)',
    titleFr: 'Agences Location de Voitures Tunisie',
    searchQuery: 'location de voiture tunisie agence',
    regionLabelAr: 'تونس · الساحل · جربة',
    regionLabelFr: 'Tunis · Sahel · Djerba',
    audienceTargetAr: 'أصحاب أساطيل يبحثون عن أسعار جملة وقطع سريعة',
    audienceTargetFr: 'Flottes cherchant prix pro et disponibilité rapide',
    pitchGoal: 'mixed',
    utmSource: 'fb_location_tn',
  },
  {
    id: 'fb_moto_scooter_tn',
    niche: 'markets',
    titleAr: 'بيع وشراء الدراجات النارية وقطعها (Moto & Scooter TN)',
    titleFr: 'Moto, Scooter & Pièces Détachées Tunisie',
    searchQuery: 'moto scooter pieces tunisie',
    regionLabelAr: 'كامل الجمهورية',
    regionLabelFr: 'National',
    audienceTargetAr: 'مجتمع نشط جداً من الشباب وأصحاب محلات الدراجات',
    audienceTargetFr: 'Communauté jeune très active',
    pitchGoal: 'buyers',
    utmSource: 'fb_moto_tn',
  },
  {
    id: 'fb_poids_lourd_camion_tn',
    niche: 'markets',
    titleAr: 'الشاحنات الثقيلة والنقل البري (Camions & Poids Lourds)',
    titleFr: 'Camions, Poids Lourds & Pièces Tunisie',
    searchQuery: 'camion poids lourd pieces tunisie',
    regionLabelAr: 'وطني',
    regionLabelFr: 'National',
    audienceTargetAr: 'أصحاب شاحنات وورشات نقل بضائع بصفقات عالية القيمة',
    audienceTargetFr: 'Transporteurs et garages poids lourds',
    pitchGoal: 'mixed',
    utmSource: 'fb_poids_lourd',
  },
  {
    id: 'fb_tuning_accessoires_tn',
    niche: 'markets',
    titleAr: 'إكسسوارات السيارات والتعديل (Tuning & Accessoires LED)',
    titleFr: 'Accessoires Auto, LED & Tuning Tunisie',
    searchQuery: 'accessoires voiture tuning tunisie',
    regionLabelAr: 'كامل الجمهورية',
    regionLabelFr: 'National',
    audienceTargetAr: 'شباب مهتمون بتجهيز السيارة واستخدام تطبيق التشخيص الذكي',
    audienceTargetFr: 'Passionnés réceptifs au diagnostic IA sur mobile',
    pitchGoal: 'buyers',
    utmSource: 'fb_tuning_tn',
  },
];

export const FB_POSTED_STORAGE_KEY = 'texiar_fb_50_posted_v1';

function isSafeHttpsUrl(raw?: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export const AdminFacebookGroupsTab: React.FC<AdminFacebookGroupsTabProps> = ({
  lang,
  merchants,
  mechanics,
  requests,
  quotes,
  adCampaigns,
  isFirebaseAdmin,
  adminToken = null,
  onConnectGoogleAdmin,
}) => {
  const { settings } = useAppSettings();
  const [autoClubUrl, setAutoClubUrl] = useState('');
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
  const baseShortUrl = getPlatformShortUrl(settings.custom_promo_url);
  const isFreeLaunch = settings.free_launch_mode !== false;

  const [outreachSnap, setOutreachSnap] = useState<OutreachSnapshot>(() =>
    getOutreachSnapshot()
  );
  useEffect(() => subscribeOutreach(setOutreachSnap), []);

  // Live server status + AI acquisition metrics
  const [liveStatus, setLiveStatus] = useState<LiveAiStatusResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  const refreshLiveStatus = async () => {
    setLoadingStats(true);
    try {
      const res = await fetch('/api/whatsapp/status?verify=1', { cache: 'no-store' });
      if (res.ok) {
        setLiveStatus((await res.json()) as LiveAiStatusResponse);
      }
    } catch {
      // Ignore network failures
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    void refreshLiveStatus();
  }, []);

  const loadedCloudGroupsRef = React.useRef(false);
  useEffect(() => {
    if (isFirebaseAdmin && !loadedCloudGroupsRef.current) {
      loadedCloudGroupsRef.current = true;
      void loadProspectsFromFirestore();
    }
  }, [isFirebaseAdmin]);

  // Curated library filter + persistent posted tracking
  const [nicheFilter, setNicheFilter] = useState<'all' | GroupNiche>('all');
  const [postedFilter, setPostedFilter] = useState<'all' | 'unposted' | 'posted'>('all');
  const [curatedSearch, setCuratedSearch] = useState('');
  const [postedTargets, setPostedTargets] = useState<Record<string, string>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(FB_POSTED_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });

  const persistPostedTargets = (next: Record<string, string>) => {
    setPostedTargets(next);
    try {
      window.localStorage.setItem(FB_POSTED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const toggleTargetPosted = (id: string, forcePosted?: boolean) => {
    const currentlyPosted = Boolean(postedTargets[id]);
    const shouldPost = forcePosted ?? !currentlyPosted;
    const next = { ...postedTargets };
    if (shouldPost) {
      next[id] = new Date().toISOString().slice(0, 10);
    } else {
      delete next[id];
    }
    persistPostedTargets(next);
  };

  const handleResetPostedTargets = () => {
    persistPostedTargets({});
    flashNotice(
      lang === 'ar'
        ? 'تم تصفير عداد النشر — جاهز لحملة جديدة على الـ 50 مجموعة.'
        : 'Compteur réinitialisé pour une nouvelle campagne.',
      true
    );
  };

  // Saved Facebook Groups (stored in outreach_prospects with category: 'facebook_group')
  const savedGroups = useMemo(
    () => outreachSnap.prospects.filter((p) => p.category === 'facebook_group'),
    [outreachSnap.prospects]
  );

  const [savedSearch, setSavedSearch] = useState('');
  const [savedStatusFilter, setSavedStatusFilter] = useState<'all' | ProspectStatus>('all');
  useEffect(() => {
    const onFocusUnposted = () => setSavedStatusFilter('new');
    window.addEventListener('texiar:focus-fb-unposted', onFocusUnposted);
    return () => window.removeEventListener('texiar:focus-fb-unposted', onFocusUnposted);
  }, []);
  const [showAddForm, setShowAddForm] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupUrl, setGroupUrl] = useState('');
  const [groupGov, setGroupGov] = useState(TUNISIA_GOVERNORATES[0]?.ar ?? 'تونس');
  const [groupNicheDesc, setGroupNicheDesc] = useState('');
  const [groupNotes, setGroupNotes] = useState('');
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Interactive Post Composer / AI Draft Workbench
  const [composerTitle, setComposerTitle] = useState('');
  const [composerText, setComposerText] = useState('');
  const [composerFbUrl, setComposerFbUrl] = useState<string>('https://www.facebook.com/');
  const [composerSourceTag, setComposerSourceTag] = useState<string>('fb_groups');
  const [aiGeneratingId, setAiGeneratingId] = useState<string | null>(null);
  const [shorteningComposer, setShorteningComposer] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Owner AI Diagnostic Briefing (Telegram + Urgent ntfy) state
  const ntfyCfg = getStoredNtfyConfig();
  const activeNtfyTopic = ntfyCfg.topic || liveStatus?.defaultNtfyTopic || 'qitatn_tunis_alerts_2026';
  const secondaryNtfyTopic = settings.ntfy_topic?.trim() || '';
  const ntfySubscribe = buildNtfySubscribeUrls(ntfyCfg);
  const ownerTelegramHandle =
    settings.telegram_handle || liveStatus?.telegramHandle || '@Katounsi';

  const [ownerReportText, setOwnerReportText] = useState<string>('');
  const [ownerReportSource, setOwnerReportSource] = useState<'gemini' | 'structured' | null>(null);
  const [ownerReportUrgent, setOwnerReportUrgent] = useState(false);
  const [ownerTelegramUrl, setOwnerTelegramUrl] = useState<string>('');
  const [runningOwnerChannel, setRunningOwnerChannel] = useState<
    'preview' | 'ntfy' | 'telegram' | 'both' | null
  >(null);
  const [ownerReportFeedback, setOwnerReportFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const flashNotice = (text: string, ok = true) => {
    setNotice({ ok, text });
    window.setTimeout(() => setNotice((prev) => (prev?.text === text ? null : prev)), 4500);
  };

  const handleCopy = (id: string, text: string) => {
    try {
      void navigator.clipboard?.writeText(text);
    } catch {
      // Ignore clipboard error
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  // Real acquisition & AI metrics computed from live server + app + CRM state
  const stats = useMemo(() => {
    const verifiedMerchants = merchants.filter((m) => m.verificationStatus === 'verified').length;
    const verifiedMechanics = mechanics.filter((m) => m.verificationStatus === 'verified').length;
    const openRequests = requests.filter((r) => r.status === 'open').length;

    const allProspects = outreachSnap.prospects;
    const totalProspects = allProspects.length;
    const invitedProspects = allProspects.filter((p) => p.status === 'invited').length;
    const repliedProspects = allProspects.filter((p) => p.status === 'replied').length;
    const registeredProspects = allProspects.filter((p) => p.status === 'registered').length;
    const conversionPct =
      totalProspects > 0 ? Math.round((registeredProspects / totalProspects) * 100) : 0;

    const fbTotal = savedGroups.length;
    const fbPosted = savedGroups.filter((g) => g.status === 'invited').length;
    const fbEngaged = savedGroups.filter(
      (g) => g.status === 'replied' || g.status === 'registered'
    ).length;

    const totalAdClicks = adCampaigns.reduce((acc, c) => acc + (c.clicks || 0), 0);
    const aiTotalActivity =
      (liveStatus?.aiMetrics?.aiDraftsGenerated ?? 0) +
      (liveStatus?.aiMetrics?.waAutoRepliesSent ?? 0);

    return {
      verifiedMerchants,
      verifiedMechanics,
      openRequests,
      totalProspects,
      invitedProspects,
      repliedProspects,
      registeredProspects,
      conversionPct,
      fbTotal,
      fbPosted,
      fbEngaged,
      totalAdClicks,
      aiTotalActivity,
    };
  }, [merchants, mechanics, requests, outreachSnap.prospects, savedGroups, adCampaigns, liveStatus]);

  const nicheCounts = useMemo(() => {
    const counts = { all: CURATED_TUNISIA_FB_TARGETS.length, ferraille: 0, mechanics: 0, brands: 0, markets: 0 };
    for (const item of CURATED_TUNISIA_FB_TARGETS) {
      counts[item.niche] += 1;
    }
    return counts;
  }, []);

  const postedTargetsCount = useMemo(
    () => CURATED_TUNISIA_FB_TARGETS.filter((item) => Boolean(postedTargets[item.id])).length,
    [postedTargets]
  );

  const filteredCuratedTargets = useMemo(() => {
    const q = curatedSearch.trim().toLowerCase();
    return CURATED_TUNISIA_FB_TARGETS.filter((item) => {
      if (nicheFilter !== 'all' && item.niche !== nicheFilter) return false;
      const isPosted = Boolean(postedTargets[item.id]);
      if (postedFilter === 'posted' && !isPosted) return false;
      if (postedFilter === 'unposted' && isPosted) return false;
      if (q) {
        const hay = `${item.titleAr} ${item.titleFr} ${item.regionLabelAr} ${item.audienceTargetAr} ${item.searchQuery}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [nicheFilter, postedFilter, postedTargets, curatedSearch]);

  const filteredSavedGroups = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    return savedGroups.filter((g) => {
      if (savedStatusFilter !== 'all' && g.status !== savedStatusFilter) return false;
      if (q) {
        const hay = `${g.name} ${g.shopName} ${g.phone} ${g.governorate} ${g.specialtyBrands} ${g.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [savedGroups, savedStatusFilter, savedSearch]);

  const buildStandardGroupPost = (opts: {
    groupName: string;
    region: string;
    pitchGoal: 'merchants' | 'buyers' | 'mechanics' | 'mixed';
    shortUrl?: string;
    utmSource?: string;
  }) => {
    const link = opts.shortUrl || baseShortUrl;
    const autoRegUrl = opts.utmSource
      ? `${TELEGRAM_DIAG_BOT_URL}?start=${encodeURIComponent(opts.utmSource)}`
      : TELEGRAM_DIAG_BOT_URL;
    const autoRegLine = `\n⚡ تسجيل تلقائي وتشخيص فوري بضغطة وحدة (بلا فورمولار): ${autoRegUrl}`;
    const clubUrl = getSafeTelegramGroupUrl(settings.telegram_group_url) || autoClubUrl;
    const clubLine = `${autoRegLine}${clubUrl ? `\n👥 انضم لTexiar Club على تليغرام: ${clubUrl}` : ''}`;
    const freeNoteAr = isFreeLaunch
      ? '✅ التسجيل والخدمة **مجانية 100%** الآن خلال فترة الإطلاق (60 يوم بلا أي اشتراك أو عمولة).'
      : '✅ مقارنة شفافة بين التجار الموثقين في 24 ولاية.';

    if (opts.pitchGoal === 'merchants') {
      return `عسلامة أصحاب محلات قطع الغيار والفيراي في ${opts.region} 👋🚗
أطلقنا منصة **Texiar** باش نربطوكم مباشرة بالمشترين والميكانيكيين اللي يلوّجوا يومياً على القطع بالماركة ورقم الهيكل (VIN).
${freeNoteAr}
📲 سجّل محلك في دقيقة واحدة واستقبل الطلبات على هاتفك:
🔗 ${link}${clubLine}`;
    }

    if (opts.pitchGoal === 'mechanics') {
      return `تحية طيبة لأسطاوات وورشات الميكانيك والديانوستيك في ${opts.region} 🔧⚡
مع منصة **Texiar** تنجم تنشر ورشتك في الدليل التونسي باش يلقاوك الحرفاء بسهولة، وفي نفس الوقت تطلب أي قطعة غيار بالـ VIN وتجيك عروض الأسعار مباشرة من محلات الفيراي والقطع الجديدة.
${freeNoteAr}
🔗 ادخل سجّل ورشتك من هنا: ${link}${clubLine}`;
    }

    if (opts.pitchGoal === 'buyers') {
      return `تلوّج على قطعة غيار لسيارتك في ${opts.region} وما لقيتهاش ولا تخاف من الأسعار؟ 🚗🔧
في منصة **Texiar** تكتب نوع سيارتك والقطعة المطلوبة مرة واحدة، ويوصلك الرد وعروض الأسعار من محلات الفيراي وقطع الغيار الموثقة في كامل ولايات تونس.
${freeNoteAr}
🔗 جرب اطلب قطعتك توا: ${link}${clubLine}`;
    }

    return `عسلامة شباب ${opts.region} 👋🔧
منصة **Texiar** تجمع أصحاب السيارات، محلات الفيراي، قطع الغيار الجديدة، وورشات الميكانيك في بلاصة وحدة لكل ولايات تونس.
${freeNoteAr}
🚗 تحب تشري قطعة أو تسجّل محلك/ورشتك؟ ادخل من هنا:
🔗 ${link}${clubLine}`;
  };

  const handleGenerateAiPost = async (opts: {
    id: string;
    title: string;
    region: string;
    audience: string;
    pitchGoal: 'merchants' | 'buyers' | 'mechanics' | 'mixed';
    fbUrl: string;
    utmSource: string;
  }) => {
    setAiGeneratingId(opts.id);
    const clubUrl = getSafeTelegramGroupUrl(settings.telegram_group_url) || autoClubUrl;
    const goalPrompt =
      opts.pitchGoal === 'merchants'
        ? 'جذب أصحاب محلات الفيراي وقطع الغيار للتسجيل واستقبال طلبات المشترين'
        : opts.pitchGoal === 'mechanics'
          ? 'جذب أصحاب ورشات الميكانيك والديانوستيك للانضمام للدليل واستخدام المنصة لطلب القطع'
          : opts.pitchGoal === 'buyers'
            ? 'دعوة أصحاب السيارات لطلب قطع غيارهم عبر المنصة ومقارنة الأسعار مجاناً'
            : 'جذب التجار والمشترين والميكانيكيين معاً بأسلوب طبيعي غير إعلاني مزعج';

    const autoRegUrl = opts.utmSource
      ? `${TELEGRAM_DIAG_BOT_URL}?start=${encodeURIComponent(opts.utmSource)}`
      : TELEGRAM_DIAG_BOT_URL;
    const prompt = `اكتب منشوراً قصيراً، طبيعياً ومقنعاً بالدارجة التونسية الممزوجة ببعض المصطلحات الفرنسية المألوفة في قطاع السيارات لنشره في مجموعة فيسبوك بعنوان: "${opts.title}" (الجهة: ${opts.region}، الجمهور: ${opts.audience}).
الهدف: ${goalPrompt}.
الشروط:
- 4 إلى 6 أسطر فقط، بدون إطالة أو مبالغة حتى لا يرفضه مديرو المجموعة.
- أذكر أن المنصة ${isFreeLaunch ? 'مجانية 100% حالياً لمدة شهرين (60 يوم) بدون أي عمولة أو معاليم' : 'تساعد على مقارنة العروض الموثوقة في 24 ولاية'}.
- اترك سطراً في النهاية يحتوي على الرابط المختصر ${baseShortUrl}.
- أضف سطراً للتسجيل التلقائي الفوري بضغطة وحدة عبر بوت تليغرام: ${autoRegUrl}.${clubUrl ? `\n- أضف سطراً للانضمام لTexiar Club على تليغرام: ${clubUrl}.` : ''}`;

    const res = await askOutreachAiAssistant({
      question: prompt,
      systemPrompt: outreachSnap.systemPrompt,
      lang: lang === 'fr' ? 'fr' : 'ar',
    });

    let finalPost = res.reply.trim();
    if (!finalPost.includes(autoRegUrl)) {
      finalPost = `${finalPost}\n⚡ تسجيل تلقائي وتشخيص فوري بضغطة وحدة: ${autoRegUrl}`;
    }
    if (clubUrl && !finalPost.includes(clubUrl)) {
      finalPost = `${finalPost}\n👥 Texiar Club (تليغرام): ${clubUrl}`;
    }

    setComposerTitle(opts.title);
    setComposerFbUrl(opts.fbUrl);
    setComposerSourceTag(opts.utmSource);
    setComposerText(finalPost);
    setAiGeneratingId(null);

    flashNotice(
      res.source === 'gemini'
        ? lang === 'ar'
          ? 'تمت صياغة منشور حصري بالذكاء الاصطناعي — يمكنك نسخه ونشره مباشرة في المجموعة.'
          : 'Publication générée par IA avec succès.'
        : lang === 'ar'
          ? 'تم تجهيز قالب منشور ذكي للمجموعة.'
          : 'Modèle de publication prêt.',
      true
    );
  };

  const handleOpenTemplateInComposer = (opts: {
    title: string;
    region: string;
    pitchGoal: 'merchants' | 'buyers' | 'mechanics' | 'mixed';
    fbUrl: string;
    utmSource: string;
  }) => {
    const draft = buildStandardGroupPost({
      groupName: opts.title,
      region: opts.region,
      pitchGoal: opts.pitchGoal,
      utmSource: opts.utmSource,
    });
    setComposerTitle(opts.title);
    setComposerFbUrl(opts.fbUrl);
    setComposerSourceTag(opts.utmSource);
    setComposerText(draft);
    handleCopy(`composer_quick_${opts.utmSource}`, draft);
  };

  const handleShortenComposerTrackedLink = async () => {
    setShorteningComposer(true);
    const tracked = buildTrackedCampaignUrl(composerSourceTag || 'fb_group', 'fb_library');
    const { shortUrl } = await shortenPromoUrl(tracked, { preferExternal: true });
    setComposerText((prev) => {
      if (!prev.trim()) return `🔗 ${shortUrl}`;
      if (prev.includes(baseShortUrl)) {
        return prev.split(baseShortUrl).join(shortUrl);
      }
      return `${prev.trim()}\n🔗 ${shortUrl}`;
    });
    setShorteningComposer(false);
    flashNotice(
      lang === 'ar'
        ? `تم إدراج رابط متتبع خاص بهذه المجموعة: ${shortUrl}`
        : `Lien tracké inséré : ${shortUrl}`,
      true
    );
  };

  const handlePreFillFromCurated = (item: CuratedGroupTarget) => {
    setGroupName(lang === 'ar' ? item.titleAr : item.titleFr);
    setGroupUrl(`https://www.facebook.com/search/groups/?q=${encodeURIComponent(item.searchQuery)}`);
    setGroupGov(item.regionLabelAr.slice(0, 55));
    setGroupNicheDesc(
      lang === 'ar' ? item.audienceTargetAr.slice(0, 150) : item.audienceTargetFr.slice(0, 150)
    );
    setGroupNotes('');
    setShowAddForm(true);
  };

  const handleAddGroupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (groupName.trim().length < 2) return;
    const cleanUrl = groupUrl.trim() || 'https://www.facebook.com/groups/';
    addProspect({
      name: groupName.trim().slice(0, 130),
      shopName: (groupNicheDesc.trim() || 'مجموعة فيسبوك مستهدفة').slice(0, 150),
      phone: cleanUrl.slice(0, 240),
      governorate: groupGov.trim().slice(0, 55) || 'تونس',
      specialtyBrands: (groupNicheDesc.trim() || 'قطع غيار السيارات والميكانيك').slice(0, 190),
      category: 'facebook_group',
      source: 'مكتبة فيسبوك',
      notes: groupNotes.trim().slice(0, 580) || undefined,
    });
    setGroupName('');
    setGroupUrl('');
    setGroupNicheDesc('');
    setGroupNotes('');
    setShowAddForm(false);
    flashNotice(
      lang === 'ar'
        ? isFirebaseAdmin
          ? 'تمت إضافة المجموعة إلى مكتبتك وحفظها في Firestore.'
          : 'تمت إضافة المجموعة محلياً (اضغط «تأكيد Google» بالأعلى لحفظها سحابياً).'
        : 'Groupe Facebook ajouté à votre bibliothèque.'
    );
  };

  const handleSyncCloud = async () => {
    if (!isFirebaseAdmin) {
      onConnectGoogleAdmin?.();
      return;
    }
    setSyncingCloud(true);
    const pushRes = await pushAllProspectsToFirestore();
    const pullRes = await loadProspectsFromFirestore();
    setSyncingCloud(false);
    if (pushRes.ok && pullRes.ok) {
      flashNotice(
        lang === 'ar'
          ? `تمت مزامنة المكتبة مع السحابة بنجاح (${pullRes.mergedCount} سجل).`
          : `Bibliothèque synchronisée (${pullRes.mergedCount} entrées).`
      );
    } else {
      flashNotice(
        lang === 'ar'
          ? 'تعذرت المزامنة — تأكد من تسجيل الدخول بحساب Google الإدارة.'
          : 'Échec de synchronisation Cloud.',
        false
      );
    }
  };

  const handleRunOwnerBriefing = async (channel: 'preview' | 'ntfy' | 'telegram' | 'both') => {
    if (!adminToken) {
      setOwnerReportFeedback({
        ok: false,
        text: lang === 'ar' ? 'يرجى تسجيل دخول الإدارة أولاً.' : 'Connexion admin requise.',
      });
      return;
    }

    setRunningOwnerChannel(channel);
    setOwnerReportFeedback(null);

    const openReqs = requests.filter((r) => r.status === 'open');
    const quotedReqIds = new Set(quotes.map((q) => q.requestId));
    const openNoQuotes = openReqs.filter((r) => !quotedReqIds.has(r.id)).length;
    const verifiedMerchantGovs = new Set(
      merchants.filter((m) => m.verificationStatus === 'verified').map((m) => m.governorateId)
    );
    const gapGovNames = Array.from(
      new Set(
        openReqs
          .filter((r) => !verifiedMerchantGovs.has(r.governorateId))
          .map((r) => getGovernorateLabel(r.governorateId, 'ar'))
      )
    ).slice(0, 6);

    try {
      const res = await fetch('/api/owner/briefing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          channel,
          ntfyTopic: activeNtfyTopic,
          ntfyTopicSecondary: secondaryNtfyTopic,
          ntfyServerUrl: ntfyCfg.serverUrl,
          telegramHandle: ownerTelegramHandle,
          snapshot: {
            requestsTotal: requests.length,
            openRequests: openReqs.length,
            openNoQuotes,
            merchantsTotal: merchants.length,
            verifiedMerchants: stats.verifiedMerchants,
            pendingMerchants: merchants.filter((m) => m.verificationStatus === 'pending').length,
            mechanicsTotal: mechanics.length,
            pendingMechanics: mechanics.filter((w) => w.verificationStatus === 'pending').length,
            quotesTotal: quotes.length,
            fbGroupsCount: stats.fbTotal,
            fbGroupsPosted: stats.fbPosted + stats.fbEngaged,
            outreachTotal: stats.totalProspects,
            outreachRegistered: stats.registeredProspects,
            gapGovernorates: gapGovNames,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        reportText?: string;
        ntfySummary?: string;
        hasUrgentIssues?: boolean;
        urgentCount?: number;
        source?: 'gemini' | 'structured';
        ntfySent?: boolean;
        ntfyTopic?: string;
        ntfyError?: string;
        telegramBotConfigured?: boolean;
        telegramBotSent?: boolean;
        telegramError?: string;
        telegramDirectUrl?: string;
        telegramShareUrl?: string;
        error?: string;
      };

      if (data.reportText) {
        setOwnerReportText(data.reportText);
        setOwnerReportSource(data.source || 'structured');
        setOwnerReportUrgent(Boolean(data.hasUrgentIssues));
      }
      if (data.telegramDirectUrl) {
        setOwnerTelegramUrl(data.telegramDirectUrl);
      }

      let finalNtfySent = Boolean(data.ntfySent);
      if (
        (channel === 'ntfy' || channel === 'both') &&
        res.ok &&
        !finalNtfySent &&
        (data.ntfySummary || data.reportText)
      ) {
        const directServer = (ntfyCfg.serverUrl || 'https://ntfy.sh').replace(/\/+$/, '');
        const directTitle = data.hasUrgentIssues
          ? `🚨 تنبيه عاجل — Texiar (${data.urgentCount || 1} حالات)`
          : "📊 تقرير Texiar";
        const directBody = (data.ntfySummary || data.reportText || '').slice(0, 900);
        const topicsToTry = Array.from(
          new Set(
            [activeNtfyTopic, secondaryNtfyTopic].filter(
              (t) => Boolean(t) && /^[a-zA-Z0-9_-]{3,80}$/.test(t)
            )
          )
        );
        for (const topic of topicsToTry) {
          try {
            const directRes = await fetch(`${directServer}/`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                topic,
                title: directTitle,
                message: directBody,
                priority: data.hasUrgentIssues ? 5 : 3,
                tags: data.hasUrgentIssues
                  ? ['rotating_light', 'wrench']
                  : ['chart_with_upwards_trend', 'car'],
                click: window.location.origin,
              }),
            });
            if (directRes.ok) finalNtfySent = true;
          } catch {
            // Continue silently
          }
        }
      }

      if (res.ok && (data.ok || finalNtfySent)) {
        if (channel === 'ntfy') {
          setOwnerReportFeedback({
            ok: true,
            text:
              lang === 'ar'
                ? `تم إرسال التنبيه العاجل والتلخيص مباشرة إلى هاتفك عبر ntfy (${data.ntfyTopic || activeNtfyTopic})! ويمكنك فتح التقرير الكامل على تليغرام بنقرة واحدة بالأسفل.`
                : `Alerte ntfy envoyée sur ${data.ntfyTopic || activeNtfyTopic}.`,
          });
        } else if (channel === 'telegram' || channel === 'both') {
          const msgParts: string[] = [];
          if (finalNtfySent) {
            msgParts.push(
              lang === 'ar'
                ? `تم الدفع العاجل إلى ntfy (${data.ntfyTopic || activeNtfyTopic})`
                : `ntfy envoyé (${data.ntfyTopic || activeNtfyTopic})`
            );
          }
          if (data.telegramBotSent) {
            msgParts.push(
              lang === 'ar'
                ? 'وتم إرسال التقرير تلقائياً عبر بوت تليغرام'
                : 'et envoyé via le Bot Telegram'
            );
          } else {
            msgParts.push(
              lang === 'ar'
                ? 'التقرير جاهز للإرسال الفوري عبر زر تليغرام بالأزرق'
                : 'rapport prêt à ouvrir sur Telegram ci-dessous'
            );
          }
          setOwnerReportFeedback({ ok: true, text: `${msgParts.join(' · ')}.` });
        } else {
          setOwnerReportFeedback({
            ok: true,
            text:
              lang === 'ar'
                ? 'تم إعداد التقرير الذكي وتحليل المشاكل والاقتراحات — يمكنك إرساله إلى ntfy أو فتحه على تليغرام فوراً.'
                : 'Rapport diagnostic IA généré — prêt pour ntfy et Telegram.',
          });
        }
        await refreshLiveStatus();
      } else {
        const isQuota = /429|quota|limit reached/i.test(data.ntfyError || '');
        setOwnerReportFeedback({
          ok: false,
          text: isQuota
            ? lang === 'ar'
              ? 'خادم ntfy.sh العام وصل الحد اليومي المجاني مؤقتاً. التقرير جاهز بالأسفل — اضغط زر تليغرام الأزرق لاستلامه فوراً.'
              : 'Quota journalier ntfy.sh atteint — utilisez le bouton Telegram ci-dessous.'
            : lang === 'ar'
              ? `تعذّر الإرسال (${data.ntfyError || data.telegramError || data.error || `HTTP ${res.status}`}).`
              : `Échec (${data.ntfyError || data.error || res.status}).`,
        });
      }
    } catch {
      setOwnerReportFeedback({
        ok: false,
        text: lang === 'ar' ? 'خطأ في الاتصال بالخادم.' : 'Erreur réseau.',
      });
    } finally {
      setRunningOwnerChannel(null);
    }
  };

  const groupStatusLabel = (s: ProspectStatus) => {
    if (lang === 'ar') {
      switch (s) {
        case 'new':
          return 'جديدة (لم يُنشر بعد)';
        case 'invited':
          return 'تم النشر فيها';
        case 'replied':
          return 'جلبت تفاعلاً / حرفاء';
        case 'registered':
          return 'مجموعة شريكة فعّالة';
        case 'ignored':
          return 'مؤجلة';
        case 'do_not_contact':
          return 'مغلقة / غير مناسبة';
      }
    }
    switch (s) {
      case 'new':
        return 'Nouveau';
      case 'invited':
        return 'Publié';
      case 'replied':
        return 'Engagé / Leads';
      case 'registered':
        return 'Partenaire actif';
      case 'ignored':
        return 'En pause';
      case 'do_not_contact':
        return 'Inadapté';
    }
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            notice.ok
              ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
              : 'border-[#B45309]/30 bg-[#B45309]/10 text-[#B45309] dark:text-[#FBBF24]'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="underline cursor-pointer shrink-0"
          >
            {lang === 'ar' ? 'إغلاق' : 'Fermer'}
          </button>
        </div>
      )}

      <AdminFacebookDailyHub
        lang={lang}
        savedGroups={savedGroups}
        shortUrl={baseShortUrl}
        requestsCount={requests.length}
        openNoQuotesCount={
          requests.filter(
            (r) => r.status === 'open' && !quotes.some((q) => q.requestId === r.id)
          ).length
        }
        merchantsCount={merchants.length}
        mechanicsCount={mechanics.length}
        adminToken={adminToken}
        telegramBotConfigured={Boolean(liveStatus?.telegramBotConfigured)}
      />

      {/* SECTION 1: Honest AI Acquisition Status & Real Analytics */}
      <section className="fluent-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'لوحة إحصائيات الاستقطاب والذكاء الاصطناعي'
                  : 'Analytique d’acquisition & état IA'}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar'
                ? 'هل الذكاء الاصطناعي شغّال الآن لاستقطاب الناس؟ (الحقيقة والأرقام المباشرة)'
                : 'L’IA recrute-t-elle actuellement ? (État réel et chiffres)'}
            </h2>
          </div>

          <button
            type="button"
            disabled={loadingStats}
            onClick={() => void refreshLiveStatus()}
            className="btn-secondary h-9 px-3.5 text-xs whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
            <span>{lang === 'ar' ? 'تحديث الإحصائيات المباشرة' : 'Actualiser les stats'}</span>
          </button>
        </div>

        {/* Transparent 3-channel AI status breakdown */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] space-y-1.5">
            <div className="flex items-center justify-between gap-2 font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              <span className="inline-flex items-center gap-1.5">
                <MessageCircle className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F]" />
                <span>{lang === 'ar' ? 'بوت واتساب الذكي (24/7)' : 'Bot WhatsApp IA (24/7)'}</span>
              </span>
              <span
                className={`font-semibold ${
                  liveStatus?.autoReplyReady
                    ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                    : 'text-[#0284C7] dark:text-[#7DD3FC]'
                }`}
              >
                {liveStatus?.autoReplyReady
                  ? lang === 'ar'
                    ? 'شغّال'
                    : 'Actif'
                  : lang === 'ar'
                    ? 'بديل تليغرام جاهز'
                    : 'Telegram actif'}
              </span>
            </div>
            <p className="text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
              {lang === 'ar'
                ? liveStatus?.autoReplyReady
                  ? `شغّال فعلياً الآن على ${liveStatus.businessPhoneDisplay || 'واتساب'}: يردّ تلقائياً على أي تاجر أو مرسل بالدارجة/الفرنسية ويدعوه للتسجيل مجاناً.`
                  : 'Meta Cloud API مؤجّل مؤقتاً — التشخيص والرد التلقائي 24/7 شغّالان الآن عبر @Diagnostictexiar_bot ورسالة ترحيب WhatsApp Business.'
                : liveStatus?.autoReplyReady
                  ? 'Répond automatiquement 24/7 sur WhatsApp.'
                  : 'Meta en pause — les réponses IA 24/7 tournent sur @Diagnostictexiar_bot et WhatsApp Business.'}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] space-y-1.5">
            <div className="flex items-center justify-between gap-2 font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                <span>{lang === 'ar' ? 'كاتب الإعلانات والرسائل (Gemini)' : 'Rédacteur IA (Gemini)'}</span>
              </span>
              <span
                className={`font-semibold ${
                  liveStatus?.aiAvailable !== false
                    ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                    : 'text-[#B45309] dark:text-[#FBBF24]'
                }`}
              >
                {liveStatus?.aiAvailable !== false
                  ? lang === 'ar'
                    ? 'شغّال'
                    : 'Actif'
                  : lang === 'ar'
                    ? 'غير مفعّل'
                    : 'Inactif'}
              </span>
            </div>
            <p className="text-[#5C5C5C] dark:text-[#A3A3A3] leading-relaxed">
              {lang === 'ar'
                ? 'يصوغ لك منشورات مخصصة لكل مجموعة فيسبوك ورسائل واتساب بدون تكرار لتفادي الحظر.'
                : 'Génère des publications et messages uniques adaptés à chaque groupe.'}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] space-y-1.5">
            <div className="flex items-center justify-between gap-2 font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              <span className="inline-flex items-center gap-1.5">
                <Share2 className="w-4 h-4 text-[#B45309] dark:text-[#FBBF24]" />
                <span>{lang === 'ar' ? 'النشر في مجموعات فيسبوك' : 'Publication Groupes FB'}</span>
              </span>
              <span className="font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                {lang === 'ar' ? 'بإشرافك (بضغطة زر)' : 'Assisté (1-clic)'}
              </span>
            </div>
            <p className="text-[#5C5C5C] dark:text-[#A3A3A3] leading-relaxed">
              {lang === 'ar'
                ? 'الذكاء الاصطناعي لا ينشر وحده داخل مجموعات فيسبوك لأن فيسبوك يحظر الحسابات الآلية؛ هذه المكتبة تفتح لك المجموعات المستهدفة مع منشور جاهز بالرابط المختصر.'
                : 'Facebook bloque les bots externes : utilisez cette bibliothèque pour ouvrir et publier vos textes IA en 1 clic.'}
            </p>
          </div>
        </div>

        {/* 6 Live Real KPI Tiles */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            {
              label: lang === 'ar' ? 'الطلبات الحقيقية' : 'Demandes réelles',
              val: requests.length,
              sub: lang === 'ar' ? `${stats.openRequests} مفتوح` : `${stats.openRequests} actives`,
              color: 'text-[#0067C0] dark:text-[#4CC2FF]',
            },
            {
              label: lang === 'ar' ? 'التجار والورشات' : 'Commerçants & Garages',
              val: merchants.length + mechanics.length,
              sub:
                lang === 'ar'
                  ? `${stats.verifiedMerchants} تاجر · ${stats.verifiedMechanics} ورشة`
                  : `${stats.verifiedMerchants} pro · ${stats.verifiedMechanics} gar.`,
              color: 'text-[#0F7B0F] dark:text-[#6CCB5F]',
            },
            {
              label: lang === 'ar' ? 'عروض الأسعار' : 'Devis envoyés',
              val: quotes.length,
              sub: lang === 'ar' ? 'إجمالي العروض المسجلة' : 'Devis enregistrés',
              color: 'text-[#1B1B1B] dark:text-[#F5F5F5]',
            },
            {
              label: lang === 'ar' ? 'نشاط الذكاء الاصطناعي' : 'Actions IA en direct',
              val: stats.aiTotalActivity,
              sub:
                lang === 'ar'
                  ? `${liveStatus?.aiMetrics?.waAutoRepliesSent ?? 0} رد واتساب · ${liveStatus?.aiMetrics?.aiDraftsGenerated ?? 0} صياغة`
                  : `${liveStatus?.aiMetrics?.waAutoRepliesSent ?? 0} WA · ${liveStatus?.aiMetrics?.aiDraftsGenerated ?? 0} IA`,
              color: 'text-[#7C3AED] dark:text-[#C4B5FD]',
            },
            {
              label: lang === 'ar' ? 'سجل الاستقطاب (CRM)' : 'Contacts CRM',
              val: stats.totalProspects,
              sub:
                lang === 'ar'
                  ? `${stats.registeredProspects} مسجّل (${stats.conversionPct}%)`
                  : `${stats.registeredProspects} inscrits (${stats.conversionPct}%)`,
              color: 'text-[#B45309] dark:text-[#FBBF24]',
            },
            {
              label: lang === 'ar' ? 'مجموعات فيسبوك ونقرات' : 'Groupes FB & Clics',
              val: stats.fbTotal,
              sub:
                lang === 'ar'
                  ? `${stats.fbPosted + stats.fbEngaged} منشور · ${stats.totalAdClicks} نقرة إعلان`
                  : `${stats.fbPosted + stats.fbEngaged} publiés · ${stats.totalAdClicks} clics`,
              color: 'text-[#0067C0] dark:text-[#4CC2FF]',
            },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/60 dark:bg-white/[0.02] space-y-1"
            >
              <div className="text-[11px] font-medium text-[#5C5C5C] dark:text-[#A3A3A3]">
                {kpi.label}
              </div>
              <div className={`text-2xl font-bold font-mono-tabular ${kpi.color}`}>
                {kpi.val}
              </div>
              <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate">
                {kpi.sub}
              </div>
            </div>
          ))}
        </div>

        {/* Real Funnel Summary Strip */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              <span>{lang === 'ar' ? 'مسار الاستقطاب الفعلي (CRM)' : 'Entonnoir d’acquisition réel'}</span>
              <span className="font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3]">
                {stats.totalProspects} {lang === 'ar' ? 'جهة' : 'contacts'}
              </span>
            </div>
            <div className="space-y-2 text-xs">
              {[
                {
                  label: lang === 'ar' ? 'بانتظار الدعوة (جديد)' : 'Nouveaux',
                  count: outreachSnap.prospects.filter((p) => p.status === 'new').length,
                  barColor: 'bg-[#0284C7] dark:bg-[#38BDF8]',
                },
                {
                  label: lang === 'ar' ? 'تمت دعوتهم / نُشر فيهم' : 'Invités / Publiés',
                  count: stats.invitedProspects,
                  barColor: 'bg-[#D97706] dark:bg-[#FBBF24]',
                },
                {
                  label: lang === 'ar' ? 'تفاعلوا وردّوا' : 'Ont répondu',
                  count: stats.repliedProspects,
                  barColor: 'bg-[#7C3AED] dark:bg-[#A78BFA]',
                },
                {
                  label: lang === 'ar' ? 'انضموا وسجّلوا بالمنصة' : 'Inscrits',
                  count: stats.registeredProspects,
                  barColor: 'bg-[#0F7B0F] dark:bg-[#6CCB5F]',
                },
              ].map((step) => {
                const pct =
                  stats.totalProspects > 0
                    ? Math.round((step.count / stats.totalProspects) * 100)
                    : 0;
                return (
                  <div key={step.label} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-[#5C5C5C] dark:text-[#A3A3A3]">{step.label}</span>
                      <span className="font-mono-tabular font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {step.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                      <div className={`h-full rounded-full ${step.barColor}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              <span>
                {lang === 'ar' ? 'سجل نشاط واتساب والحملات المباشر' : 'Activité WhatsApp & Campagnes'}
              </span>
              <span className="font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3]">
                {baseShortUrl.replace(/^https?:\/\//, '')}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs pt-1">
              <div className="flex justify-between border-b border-[#E2E8F0] dark:border-white/[0.06] pb-1.5">
                <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'رسائل واردة (Webhook)' : 'Reçus Webhook'}
                </dt>
                <dd className="font-mono-tabular font-bold">{liveStatus?.inboxCount ?? 0}</dd>
              </div>
              <div className="flex justify-between border-b border-[#E2E8F0] dark:border-white/[0.06] pb-1.5">
                <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'مرسلة عبر Meta API' : 'Envoyés Meta API'}
                </dt>
                <dd className="font-mono-tabular font-bold">
                  {liveStatus?.aiMetrics?.waOutboundSent ?? 0}
                </dd>
              </div>
              <div className="flex justify-between border-b border-[#E2E8F0] dark:border-white/[0.06] pb-1.5">
                <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'رسائل يدوية اليوم' : 'Envois manuels jour'}
                </dt>
                <dd className="font-mono-tabular font-bold">
                  {outreachSnap.dailySendLog.count} / {outreachSnap.dailySendLog.limit}
                </dd>
              </div>
              <div className="flex justify-between border-b border-[#E2E8F0] dark:border-white/[0.06] pb-1.5">
                <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'حملات الإعلان النشطة' : 'Bannières actives'}
                </dt>
                <dd className="font-mono-tabular font-bold">
                  {adCampaigns.filter((c) => c.placement !== 'paused').length} / {adCampaigns.length}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'مجموعات تم النشر فيها' : 'Groupes FB publiés'}
                </dt>
                <dd className="font-mono-tabular font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
                  {stats.fbPosted + stats.fbEngaged}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'إلغاء اشتراك (STOP)' : 'Opt-outs (STOP)'}
                </dt>
                <dd className="font-mono-tabular font-bold">{liveStatus?.optOutCount ?? 0}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* SECTION 1.5: Owner AI Briefing (Telegram + Urgent ntfy) */}
      <section className="fluent-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0284C7] dark:text-[#4CC2FF]">
              <Send className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'مستشار المالك الذكي — تليغرام وتنبيهات ntfy العاجلة'
                  : 'Conseiller IA & Alertes Telegram + ntfy'}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar'
                ? 'تقارير الذكاء الاصطناعي والمشاكل والاقتراحات عبر تليغرام و ntfy'
                : 'Rapports IA, urgences et suggestions via Telegram et ntfy'}
            </h2>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'كل التنبيهات العاجلة وتقارير الذكاء الاصطناعي والتواصل معك كمُدير للمنصة محصورة الآن في تليغرام و ntfy فقط بدون إزعاج على واتساب.'
                : 'Toutes les alertes urgentes et rapports IA passent exclusivement par Telegram et ntfy.'}
            </p>
          </div>
        </div>

        {/* Active Owner Channels Summary */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] flex items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5 font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                <Bell className="w-3.5 h-3.5 text-[#D97706] dark:text-[#FBBF24] shrink-0" />
                <span>{lang === 'ar' ? 'قناة ntfy للحالات العاجلة' : 'Canal urgent ntfy'}</span>
              </div>
              <div className="font-mono-tabular text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3] truncate" dir="ltr">
                {activeNtfyTopic}
                {secondaryNtfyTopic && secondaryNtfyTopic !== activeNtfyTopic
                  ? ` + ${secondaryNtfyTopic}`
                  : ''}
              </div>
            </div>
            <a
              href={ntfySubscribe.webUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary !min-h-[30px] h-8 !px-2.5 text-[11px] shrink-0"
            >
              <ExternalLink className="w-3 h-3" />
              <span>{lang === 'ar' ? 'فتح للاشتراك' : 'Ouvrir'}</span>
            </a>
          </div>

          <div className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.02] flex items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5 font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                <Send className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#38BDF8] shrink-0" />
                <span>{lang === 'ar' ? 'حسابك على تليغرام' : 'Votre Telegram'}</span>
              </div>
              <div className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3] truncate" dir="ltr">
                {ownerTelegramHandle} ·{' '}
                {liveStatus?.telegramBotConfigured
                  ? lang === 'ar'
                    ? 'بوت الإرسال الآلي مفعل'
                    : 'Bot auto actif'
                  : lang === 'ar'
                    ? 'إرسال فوري بنقرة واحدة'
                    : 'Envoi 1-clic prêt'}
              </div>
            </div>
            <a
              href={getTelegramUrl(ownerTelegramHandle)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary !min-h-[30px] h-8 !px-2.5 text-[11px] shrink-0"
            >
              <ExternalLink className="w-3 h-3" />
              <span>{lang === 'ar' ? 'فتح تليغرام' : 'Telegram'}</span>
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={runningOwnerChannel !== null}
            onClick={() => void handleRunOwnerBriefing('preview')}
            className="btn-secondary h-10 px-3.5 text-xs whitespace-nowrap disabled:opacity-60"
          >
            {runningOwnerChannel === 'preview' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>
              {lang === 'ar' ? 'توليد التقرير والمشاكل والاقتراحات' : 'Générer le rapport IA'}
            </span>
          </button>

          <button
            type="button"
            disabled={runningOwnerChannel !== null}
            onClick={() => void handleRunOwnerBriefing('ntfy')}
            className="h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold bg-[#D97706] hover:bg-[#B45309] text-white transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {runningOwnerChannel === 'ntfy' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Bell className="w-3.5 h-3.5" />
            )}
            <span>
              {lang === 'ar' ? 'إرسال تنبيه عاجل إلى ntfy الآن' : 'Pousser alerte ntfy'}
            </span>
          </button>

          {liveStatus?.telegramBotConfigured && (
            <button
              type="button"
              disabled={runningOwnerChannel !== null}
              onClick={() => void handleRunOwnerBriefing('both')}
              className="h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0284C7] hover:bg-[#0369A1] text-white transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {runningOwnerChannel === 'both' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>
                {lang === 'ar' ? 'إرسال آلي إلى تليغرام + ntfy' : 'Envoyer Telegram + ntfy'}
              </span>
            </button>
          )}

          <a
            href={
              ownerTelegramUrl ||
              getTelegramUrl(ownerTelegramHandle, ownerReportText || undefined)
            }
            target="_blank"
            rel="noopener noreferrer"
            className="btn-crystal-active h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span>
              {lang === 'ar'
                ? `فتح وحفظ التقرير في تليغرام (${ownerTelegramHandle})`
                : `Ouvrir dans Telegram (${ownerTelegramHandle})`}
            </span>
          </a>
        </div>

        {ownerReportFeedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-semibold ${
              ownerReportFeedback.ok
                ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
                : 'border-[#B45309]/30 bg-[#B45309]/10 text-[#B45309] dark:text-[#FBBF24]'
            }`}
          >
            {ownerReportFeedback.text}
          </div>
        )}

        {ownerReportText && (
          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-white/80 dark:bg-[#1E1E1E] space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              <span className="font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {ownerReportSource === 'gemini'
                  ? lang === 'ar'
                    ? 'تقرير الذكاء الاصطناعي (Gemini)'
                    : 'Rapport IA (Gemini)'
                  : lang === 'ar'
                    ? 'التقرير المباشر'
                    : 'Rapport direct'}
                {ownerReportUrgent && (
                  <span className="ms-2 text-[#B45309] dark:text-[#FBBF24]">
                    {lang === 'ar' ? '· يحتوي حالات عاجلة' : '· Cas urgents détectés'}
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() => handleCopy('owner_report_copy', ownerReportText)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline cursor-pointer"
              >
                {copiedId === 'owner_report_copy' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === 'owner_report_copy' ? '✓' : lang === 'ar' ? 'نسخ' : 'Copier'}</span>
              </button>
            </div>
            <pre className="whitespace-pre-wrap font-sans text-xs sm:text-sm text-[#1B1B1B] dark:text-[#F5F5F5] leading-relaxed">
              {ownerReportText}
            </pre>
          </div>
        )}
      </section>

      {/* SECTION 2: Interactive Post Composer / AI Ad Workbench */}
      {composerText && (
        <section className="fluent-card rounded-2xl p-5 sm:p-6 space-y-3.5 border-[#0067C0]/35 dark:border-[#4CC2FF]/30">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF] flex items-center gap-1.5">
                <Bot className="w-4 h-4" />
                <span>
                  {lang === 'ar'
                    ? 'منشور جاهز للنشر في المجموعة'
                    : 'Publication prête pour le groupe'}
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5] mt-0.5">
                {composerTitle}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={shorteningComposer}
                onClick={() => void handleShortenComposerTrackedLink()}
                className="btn-secondary h-9 px-3 text-xs whitespace-nowrap"
              >
                {shorteningComposer ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Link2 className="w-3.5 h-3.5" />
                )}
                <span>{lang === 'ar' ? 'إدراج رابط متتبّع (is.gd)' : 'Lien tracké is.gd'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopy('composer_main', composerText)}
                className="btn-primary h-9 px-3.5 text-xs whitespace-nowrap"
              >
                {copiedId === 'composer_main' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>
                  {copiedId === 'composer_main'
                    ? lang === 'ar'
                      ? 'تم النسخ!'
                      : 'Copié !'
                    : lang === 'ar'
                      ? 'نسخ المنشور'
                      : 'Copier le texte'}
                </span>
              </button>
              <a
                href={composerFbUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#1877F2] hover:bg-[#166FE5] text-white transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'فتح على فيسبوك' : 'Ouvrir Facebook'}</span>
              </a>
            </div>
          </div>

          <textarea
            rows={5}
            value={composerText}
            onChange={(e) => setComposerText(e.target.value)}
            className="w-full p-3 text-xs sm:text-sm rounded-xl border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E] text-[#1B1B1B] dark:text-[#F5F5F5] leading-relaxed"
          />
        </section>
      )}

      {/* SECTION 3: Curated Tunisian Facebook Groups Discovery Map */}
      <section id="admin-fb-50-map" className="fluent-card rounded-2xl p-5 sm:p-6 space-y-4 scroll-mt-24">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-4">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
              <Users className="w-5 h-5 text-[#1877F2]" />
              <span>
                {lang === 'ar'
                  ? `خريطة الـ ${nicheCounts.all} مجموعة فيسبوك التونسية للإشهار الذكي`
                  : `Annuaire des ${nicheCounts.all} groupes Facebook ciblés en Tunisie`}
              </span>
            </h2>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'فيسبوك يمنع الروابط المباشرة التلقائية لمحركات البحث؛ كل زر هنا يفتح لك البحث المباشر للمجموعات الحقيقية مع نسخ إعلان مخصّص وتتبع ما نشرته.'
                : 'Chaque cible ouvre la recherche exacte des groupes réels sur Facebook, copie un post adapté et suit votre progression.'}
            </p>
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="w-4 h-4 text-[#71717A] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={curatedSearch}
              onChange={(e) => setCuratedSearch(e.target.value)}
              placeholder={lang === 'ar' ? 'ابحث عن ولاية أو ماركة أو فئة...' : 'Chercher région, marque...'}
              className="w-full h-9 ps-9 pe-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424]"
            />
          </div>
        </div>

        {/* Progress Bar & Posted Tracker */}
        <div className="p-3.5 rounded-xl border border-[#1877F2]/20 bg-[#1877F2]/[0.04] dark:bg-[#1877F2]/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 space-y-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#1B1B1B] dark:text-white flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                <span>
                  {lang === 'ar'
                    ? `تقدّم حملة الإشهار: ${postedTargetsCount} / ${nicheCounts.all} مجموعة`
                    : `Progression : ${postedTargetsCount} / ${nicheCounts.all} groupes`}
                </span>
              </span>
              <span className="font-mono-tabular font-bold text-[#1877F2] dark:text-[#60A5FA]">
                {Math.round((postedTargetsCount / Math.max(1, nicheCounts.all)) * 100)}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-black/[0.08] dark:bg-white/[0.12] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#16A34A] transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.round((postedTargetsCount / Math.max(1, nicheCounts.all)) * 100))}%`,
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {(
              [
                { id: 'all', ar: 'الكل', fr: 'Tous' },
                { id: 'unposted', ar: `متبقّية (${nicheCounts.all - postedTargetsCount})`, fr: `Restants (${nicheCounts.all - postedTargetsCount})` },
                { id: 'posted', ar: `تم النشر (${postedTargetsCount})`, fr: `Publiés (${postedTargetsCount})` },
              ] as const
            ).map((pf) => (
              <button
                key={pf.id}
                type="button"
                onClick={() => setPostedFilter(pf.id)}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer border transition-colors ${
                  postedFilter === pf.id
                    ? 'bg-[#1877F2] text-white border-[#1877F2]'
                    : 'bg-white dark:bg-[#242424] border-[#D4DBE4] dark:border-white/[0.12] text-[#475569] dark:text-[#CBD5E1]'
                }`}
              >
                {lang === 'ar' ? pf.ar : pf.fr}
              </button>
            ))}
            {postedTargetsCount > 0 && (
              <button
                type="button"
                onClick={handleResetPostedTargets}
                className="h-7 px-2 rounded-lg text-[11px] font-semibold text-[#B91C1C] dark:text-[#FCA5A5] hover:bg-[#DC2626]/10 cursor-pointer"
                title={lang === 'ar' ? 'تصفير لبدء موجة إشهار جديدة' : 'Réinitialiser la vague'}
              >
                {lang === 'ar' ? 'تصفير' : 'Reset'}
              </button>
            )}
          </div>
        </div>

        {/* Niche Segmented Filter */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.05] w-fit max-w-full">
          {(
            [
              { id: 'all', ar: `الكل (${nicheCounts.all})`, fr: `Tous (${nicheCounts.all})` },
              { id: 'ferraille', ar: `فيراي وقطع (${nicheCounts.ferraille})`, fr: `Ferraille (${nicheCounts.ferraille})` },
              { id: 'mechanics', ar: `ميكانيك وديانوستيك (${nicheCounts.mechanics})`, fr: `Mécanique (${nicheCounts.mechanics})` },
              { id: 'brands', ar: `نوادي الماركات (${nicheCounts.brands})`, fr: `Marques (${nicheCounts.brands})` },
              { id: 'markets', ar: `أسواق والمهن (${nicheCounts.markets})`, fr: `Souks & Pros (${nicheCounts.markets})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setNicheFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                nicheFilter === tab.id
                  ? 'bg-white dark:bg-[#333333] text-[#1B1B1B] dark:text-white shadow-xs'
                  : 'text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#1B1B1B] dark:hover:text-white'
              }`}
            >
              {lang === 'ar' ? tab.ar : tab.fr}
            </button>
          ))}
        </div>

        {/* Grid of 50 Curated Targets */}
        {filteredCuratedTargets.length === 0 ? (
          <div className="py-8 px-4 text-center rounded-xl border border-dashed border-[#CBD5E1] dark:border-white/[0.15] text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
            {lang === 'ar' ? 'لا توجد مجموعات مطابقة للتصفية الحالية.' : 'Aucun groupe ne correspond au filtre.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {filteredCuratedTargets.map((item) => {
              const fbSearchUrl = `https://www.facebook.com/search/groups/?q=${encodeURIComponent(item.searchQuery)}`;
              const globalIdx = CURATED_TUNISIA_FB_TARGETS.findIndex((t) => t.id === item.id) + 1;
              const postedDate = postedTargets[item.id];
              const isPosted = Boolean(postedDate);
              const goalLabel =
                lang === 'ar'
                  ? item.pitchGoal === 'merchants'
                    ? 'تجار'
                    : item.pitchGoal === 'mechanics'
                      ? 'ورشات'
                      : item.pitchGoal === 'buyers'
                        ? 'أصحاب سيارات'
                        : 'مختلط'
                  : item.pitchGoal === 'merchants'
                    ? 'Vendeurs'
                    : item.pitchGoal === 'mechanics'
                      ? 'Garages'
                      : item.pitchGoal === 'buyers'
                        ? 'Acheteurs'
                        : 'Mixte';

              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 transition-colors ${
                    isPosted
                      ? 'border-[#16A34A]/45 bg-[#16A34A]/[0.05] dark:bg-[#16A34A]/[0.08]'
                      : 'border-[#E2E8F0] dark:border-white/[0.08] bg-white/75 dark:bg-white/[0.02]'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#5C5C5C] dark:text-[#A3A3A3]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono-tabular text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] shrink-0">
                          #{String(globalIdx).padStart(2, '0')}
                        </span>
                        <span className="truncate">{lang === 'ar' ? item.regionLabelAr : item.regionLabelFr}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleTargetPosted(item.id)}
                        className={`shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded cursor-pointer border transition-colors ${
                          isPosted
                            ? 'border-[#16A34A]/40 bg-[#16A34A]/15 text-[#0F7B0F] dark:text-[#6CCB5F]'
                            : 'border-[#D4DBE4] dark:border-white/[0.12] text-[#64748B] hover:border-[#16A34A]/40'
                        }`}
                        title={
                          isPosted
                            ? lang === 'ar'
                              ? `تم النشر بتاريخ ${postedDate} — اضغط لإلغاء التحديد`
                              : `Publié le ${postedDate}`
                            : lang === 'ar'
                              ? 'تحديد كـ «تم النشر»'
                              : 'Marquer comme publié'
                        }
                      >
                        {isPosted ? '✓ منشور' : lang === 'ar' ? goalLabel : goalLabel}
                      </button>
                    </div>
                    <h3 className="text-[13px] font-bold text-[#1B1B1B] dark:text-[#F5F5F5] leading-snug">
                      {lang === 'ar' ? item.titleAr : item.titleFr}
                    </h3>
                    <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3] line-clamp-2">
                      {lang === 'ar' ? item.audienceTargetAr : item.audienceTargetFr}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.06]">
                    <a
                      href={fbSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        handleOpenTemplateInComposer({
                          title: lang === 'ar' ? item.titleAr : item.titleFr,
                          region: lang === 'ar' ? item.regionLabelAr : item.regionLabelFr,
                          pitchGoal: item.pitchGoal,
                          fbUrl: fbSearchUrl,
                          utmSource: item.utmSource,
                        });
                        toggleTargetPosted(item.id, true);
                      }}
                      className="flex-1 min-w-[115px] h-8 px-2.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-[11px] font-bold bg-[#1877F2] hover:bg-[#166FE5] text-white transition-colors whitespace-nowrap"
                      title={
                        lang === 'ar'
                          ? 'ينسخ إعلان مخصّص للمجموعة + يفتح البحث على فيسبوك + يعلّمها كمنشورة'
                          : 'Copie le post + ouvre Facebook + marque publié'
                      }
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span>{lang === 'ar' ? 'نسخ وفتح فيسبوك' : 'Copier + Ouvrir FB'}</span>
                    </a>

                    <button
                      type="button"
                      disabled={aiGeneratingId === item.id}
                      onClick={() =>
                        void handleGenerateAiPost({
                          id: item.id,
                          title: lang === 'ar' ? item.titleAr : item.titleFr,
                          region: lang === 'ar' ? item.regionLabelAr : item.regionLabelFr,
                          audience: lang === 'ar' ? item.audienceTargetAr : item.audienceTargetFr,
                          pitchGoal: item.pitchGoal,
                          fbUrl: fbSearchUrl,
                          utmSource: item.utmSource,
                        })
                      }
                      className="h-8 px-2 inline-flex items-center gap-1 rounded-lg text-[11px] font-semibold border border-[#0067C0]/35 text-[#0067C0] dark:border-[#4CC2FF]/35 dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                      title={lang === 'ar' ? 'توليد منشور حصري بالذكاء الاصطناعي' : 'Post IA unique'}
                    >
                      {aiGeneratingId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>AI</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handlePreFillFromCurated(item)}
                      className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#0F7B0F] dark:text-[#6CCB5F] border border-[#0F7B0F]/30 hover:bg-[#0F7B0F]/10 cursor-pointer"
                      title={lang === 'ar' ? 'حفظ رابط مجموعة منضَمّ لها' : 'Enregistrer un lien exact'}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SECTION 4: Saved Facebook Groups Library (Persisted in Firestore) */}
      <section id="admin-fb-saved-groups" className="fluent-card rounded-2xl p-5 sm:p-6 space-y-4 scroll-mt-24">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-4">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar'
                ? `مكتبتك الخاصة لمجموعات فيسبوك (${savedGroups.length})`
                : `Vos groupes Facebook enregistrés (${savedGroups.length})`}
            </h2>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'أضف الروابط المباشرة للمجموعات التي تنضم إليها لتتابع النشر فيها وتتجنب التكرار وتقيس التفاعل.'
                : 'Enregistrez les liens exacts des groupes rejoints pour suivre vos publications et résultats.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingCloud}
              onClick={() => void handleSyncCloud()}
              className="btn-secondary h-9 px-3 text-xs whitespace-nowrap"
            >
              {syncingCloud ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CloudUpload className="w-3.5 h-3.5" />
              )}
              <span>
                {isFirebaseAdmin
                  ? lang === 'ar'
                    ? 'مزامنة Firestore'
                    : 'Sync Cloud'
                  : lang === 'ar'
                    ? 'ربط Google للحفظ السحابي'
                    : 'Connecter Cloud'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="btn-primary h-9 px-3.5 text-xs whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'إضافة مجموعة فيسبوك' : 'Ajouter un groupe FB'}</span>
            </button>
          </div>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddGroupSubmit}
            className="p-4 rounded-xl border border-[#0067C0]/30 bg-[#0067C0]/[0.03] dark:bg-[#4CC2FF]/[0.04] space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم المجموعة على فيسبوك *' : 'Nom du groupe FB *'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="url"
                dir="ltr"
                required
                value={groupUrl}
                onChange={(e) => setGroupUrl(e.target.value)}
                placeholder="https://www.facebook.com/groups/..."
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="text"
                value={groupGov}
                onChange={(e) => setGroupGov(e.target.value)}
                placeholder={lang === 'ar' ? 'الولاية / النطاق (تونس، صفاقس...)' : 'Région / Gouvernorat'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="text"
                value={groupNicheDesc}
                onChange={(e) => setGroupNicheDesc(e.target.value)}
                placeholder={lang === 'ar' ? 'الجمهور (فيراي / ميكانيك / Peugeot...)' : 'Audience / Marques'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
              <input
                type="text"
                value={groupNotes}
                onChange={(e) => setGroupNotes(e.target.value)}
                placeholder={lang === 'ar' ? 'ملاحظات (مثلاً: 45 ألف عضو · يقبل النشر اليومي)' : 'Notes (ex: 45k membres...)'}
                className="flex-1 h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button type="submit" className="btn-primary h-9 px-4 text-xs">
                  {lang === 'ar' ? 'حفظ المجموعة' : 'Enregistrer'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="btn-secondary h-9 px-3 text-xs"
                >
                  {lang === 'ar' ? 'إلغاء' : 'Annuler'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Filters for saved groups */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-black/[0.04] dark:bg-white/[0.05]">
            {(
              [
                { id: 'all', ar: 'الكل', fr: 'Tous' },
                { id: 'new', ar: 'جديدة', fr: 'Nouveaux' },
                { id: 'invited', ar: 'تم النشر', fr: 'Publiés' },
                { id: 'replied', ar: 'تفاعل', fr: 'Engagés' },
                { id: 'registered', ar: 'شريكة', fr: 'Partenaires' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSavedStatusFilter(s.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                  savedStatusFilter === s.id
                    ? 'bg-white dark:bg-[#333333] text-[#1B1B1B] dark:text-white shadow-xs font-semibold'
                    : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
                }`}
              >
                {lang === 'ar' ? s.ar : s.fr}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-[#71717A] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={savedSearch}
              onChange={(e) => setSavedSearch(e.target.value)}
              placeholder={lang === 'ar' ? 'بحث في مجموعاتك...' : 'Filtrer vos groupes...'}
              className="w-full h-8 ps-8 pe-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424]"
            />
          </div>
        </div>

        {/* Saved Groups List */}
        {filteredSavedGroups.length === 0 ? (
          <div className="py-8 px-4 text-center rounded-xl border border-dashed border-[#CBD5E1] dark:border-white/[0.15] space-y-2.5">
            <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'لم تحفظ روابط مجموعات فيسبوك بعد. ابحث من الخريطة بالأعلى واضغط «حفظ رابط مجموعة» أو أضف مجموعة مباشرة.'
                : 'Aucun groupe Facebook enregistré pour le moment.'}
            </p>
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="btn-primary h-9 px-4 text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'أضف أول مجموعة الآن' : 'Ajouter un premier groupe'}</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-white/[0.08] border border-[#E2E8F0] dark:border-white/[0.08] rounded-xl overflow-hidden">
            {filteredSavedGroups.map((group) => {
              const safeUrl = isSafeHttpsUrl(group.phone);
              return (
                <div
                  key={group.id}
                  className="p-4 bg-white/60 dark:bg-white/[0.02] flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                      <span className="font-bold text-sm text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {group.name}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{group.governorate}</span>
                      {group.specialtyBrands && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-xs">{group.specialtyBrands}</span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                      {safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          dir="ltr"
                          className="inline-flex items-center gap-1 text-[#1877F2] hover:underline truncate max-w-xs"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{safeUrl}</span>
                        </a>
                      ) : (
                        <span>{group.phone}</span>
                      )}
                      {group.lastContactedAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            {lang === 'ar' ? 'آخر نشر:' : 'Dernier post :'}{' '}
                            {group.lastContactedAt.slice(0, 10)}
                          </span>
                        </>
                      )}
                    </div>

                    {group.notes && (
                      <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">{group.notes}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={aiGeneratingId === group.id}
                      onClick={() =>
                        void handleGenerateAiPost({
                          id: group.id,
                          title: group.name,
                          region: group.governorate,
                          audience: group.specialtyBrands || group.shopName,
                          pitchGoal: 'mixed',
                          fbUrl: safeUrl || 'https://www.facebook.com/',
                          utmSource: `fb_${group.id.slice(0, 12)}`,
                        })
                      }
                      className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg text-xs font-semibold border border-[#0067C0]/35 text-[#0067C0] dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 cursor-pointer whitespace-nowrap"
                    >
                      {aiGeneratingId === group.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{lang === 'ar' ? 'توليد منشور AI' : 'Post IA'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        handleOpenTemplateInComposer({
                          title: group.name,
                          region: group.governorate,
                          pitchGoal: 'mixed',
                          fbUrl: safeUrl || 'https://www.facebook.com/',
                          utmSource: `fb_${group.id.slice(0, 12)}`,
                        });
                        updateProspectStatus(group.id, 'invited');
                      }}
                      className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white cursor-pointer whitespace-nowrap"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'نسخ + تسجيل نشر' : 'Copier & marquer'}</span>
                    </button>

                    <select
                      value={group.status}
                      onChange={(e) => {
                        const next = e.target.value as ProspectStatus;
                        updateProspectStatus(group.id, next);
                        if (next === 'replied') {
                          updateProspectNotes(
                            group.id,
                            group.notes ||
                              (lang === 'ar' ? 'جلب تفاعلاً / حرفاء للمنصة' : 'A généré des leads')
                          );
                        }
                      }}
                      aria-label={lang === 'ar' ? 'حالة المجموعة' : 'Statut du groupe'}
                      className="h-8 px-2 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424]"
                    >
                      {(['new', 'invited', 'replied', 'registered', 'ignored'] as ProspectStatus[]).map(
                        (st) => (
                          <option key={st} value={st}>
                            {groupStatusLabel(st)}
                          </option>
                        )
                      )}
                    </select>

                    <button
                      type="button"
                      onClick={() => deleteProspect(group.id)}
                      title={lang === 'ar' ? 'حذف المجموعة' : 'Supprimer'}
                      aria-label={lang === 'ar' ? 'حذف المجموعة' : 'Supprimer'}
                      className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171] hover:bg-[#DC2626]/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
