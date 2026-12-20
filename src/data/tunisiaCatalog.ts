import { CarBrand, Governorate } from '../types/marketplace';

export const TUNISIA_GOVERNORATES: Governorate[] = [
  { id: 'tunis', ar: 'تونس', fr: 'Tunis', region: 'grand_tunis' },
  { id: 'ariana', ar: 'أريانة', fr: 'Ariana', region: 'grand_tunis' },
  { id: 'ben_arous', ar: 'بن عروس', fr: 'Ben Arous', region: 'grand_tunis' },
  { id: 'manouba', ar: 'منوبة', fr: 'La Manouba', region: 'grand_tunis' },
  { id: 'nabeul', ar: 'نابل', fr: 'Nabeul', region: 'cap_bon' },
  { id: 'zaghouan', ar: 'زغوان', fr: 'Zaghouan', region: 'nord' },
  { id: 'bizerte', ar: 'بنزرت', fr: 'Bizerte', region: 'nord' },
  { id: 'beja', ar: 'باجة', fr: 'Béja', region: 'nord' },
  { id: 'jendouba', ar: 'جندوبة', fr: 'Jendouba', region: 'nord' },
  { id: 'kef', ar: 'الكاف', fr: 'Le Kef', region: 'nord' },
  { id: 'siliana', ar: 'سليانة', fr: 'Siliana', region: 'nord' },
  { id: 'sousse', ar: 'سوسة', fr: 'Sousse', region: 'sahel' },
  { id: 'monastir', ar: 'المنستير', fr: 'Monastir', region: 'sahel' },
  { id: 'mahdia', ar: 'المهدية', fr: 'Mahdia', region: 'sahel' },
  { id: 'sfax', ar: 'صفاقس', fr: 'Sfax', region: 'sahel' },
  { id: 'kairouan', ar: 'القيروان', fr: 'Kairouan', region: 'centre' },
  { id: 'kasserine', ar: 'القصرين', fr: 'Kasserine', region: 'centre' },
  { id: 'sidi_bouzid', ar: 'سيدي بوزيد', fr: 'Sidi Bouzid', region: 'centre' },
  { id: 'gabes', ar: 'قابس', fr: 'Gabès', region: 'sud' },
  { id: 'medenine', ar: 'مدنين', fr: 'Médenine', region: 'sud' },
  { id: 'tataouine', ar: 'تطاوين', fr: 'Tataouine', region: 'sud' },
  { id: 'gafsa', ar: 'قفصة', fr: 'Gafsa', region: 'sud' },
  { id: 'tozeur', ar: 'توزر', fr: 'Tozeur', region: 'sud' },
  { id: 'kebili', ar: 'قبلي', fr: 'Kébili', region: 'sud' },
];

export const CAR_BRANDS: CarBrand[] = [
  {
    id: 'peugeot',
    name: 'Peugeot',
    arName: 'بيجو',
    origin: 'FR',
    code: 'PEU',
    models: ['206', '207', '208', '301', '308', '2008', '3008', '508', 'Partner', 'Expert'],
  },
  {
    id: 'renault',
    name: 'Renault',
    arName: 'رينو',
    origin: 'FR',
    code: 'REN',
    models: ['Clio 3', 'Clio 4', 'Clio 5', 'Symbol', 'Mégane 3', 'Mégane 4', 'Captur', 'Kadjar', 'Kangoo', 'Express'],
  },
  {
    id: 'volkswagen',
    name: 'Volkswagen',
    arName: 'فولكسفاغن',
    origin: 'DE',
    code: 'VW',
    models: ['Polo 5', 'Polo 6', 'Golf 6', 'Golf 7', 'Golf 8', 'Passat', 'Tiguan', 'Caddy', 'T-Roc', 'Amarok'],
  },
  {
    id: 'mercedes',
    name: 'Mercedes-Benz',
    arName: 'مرسيدس',
    origin: 'DE',
    code: 'MB',
    models: ['Classe A', 'Classe B', 'Classe C (W204/W205)', 'Classe E', 'CLA', 'GLA', 'GLC', 'Vito', 'Sprinter'],
  },
  {
    id: 'bmw',
    name: 'BMW',
    arName: 'بي إم دبليو',
    origin: 'DE',
    code: 'BMW',
    models: ['Série 1', 'Série 3 (E90/F30/G20)', 'Série 4', 'Série 5', 'X1', 'X3', 'X5'],
  },
  {
    id: 'audi',
    name: 'Audi',
    arName: 'أودي',
    origin: 'DE',
    code: 'AUD',
    models: ['A1', 'A3', 'A4', 'A5', 'A6', 'Q2', 'Q3', 'Q5'],
  },
  {
    id: 'fiat',
    name: 'Fiat',
    arName: 'فيات',
    origin: 'IT',
    code: 'FIA',
    models: ['Punto', 'Grande Punto', '500', 'Panda', 'Tipo', 'Fiorino', 'Doblo', 'Ducato'],
  },
  {
    id: 'hyundai',
    name: 'Hyundai',
    arName: 'هيونداي',
    origin: 'KR',
    code: 'HYU',
    models: ['Grand i10', 'i20', 'i30', 'Accent', 'Elantra', 'Bayon', 'Kona', 'Tucson', 'Santa Fe'],
  },
  {
    id: 'kia',
    name: 'Kia',
    arName: 'كيا',
    origin: 'KR',
    code: 'KIA',
    models: ['Picanto', 'Rio', 'Ceed', 'Cerato', 'Stonic', 'Seltos', 'Sportage', 'Sorento'],
  },
  {
    id: 'toyota',
    name: 'Toyota',
    arName: 'تويوتا',
    origin: 'JP',
    code: 'TOY',
    models: ['Aygo', 'Yaris', 'Corolla', 'C-HR', 'RAV4', 'Hilux', 'Land Cruiser', 'Prado'],
  },
  {
    id: 'citroen',
    name: 'Citroën',
    arName: 'ستروين',
    origin: 'FR',
    code: 'CIT',
    models: ['C3', 'C-Elysée', 'C4', 'C4 Cactus', 'C5 Aircross', 'Berlingo', 'Jumper'],
  },
  {
    id: 'seat',
    name: 'Seat',
    arName: 'سيات',
    origin: 'ES',
    code: 'SEA',
    models: ['Ibiza', 'Leon', 'Arona', 'Ateca', 'Tarraco'],
  },
  {
    id: 'dacia',
    name: 'Dacia',
    arName: 'داسيا',
    origin: 'RO',
    code: 'DAC',
    models: ['Sandero', 'Sandero Stepway', 'Logan', 'Duster', 'Dokker', 'Lodgy'],
  },
  {
    id: 'suzuki',
    name: 'Suzuki',
    arName: 'سوزوكي',
    origin: 'JP',
    code: 'SUZ',
    models: ['Celerio', 'Swift', 'Baleno', 'Dzire', 'Vitara', 'Jimny', 'S-Presso'],
  },
  {
    id: 'ford',
    name: 'Ford',
    arName: 'فورد',
    origin: 'US',
    code: 'FRD',
    models: ['Fiesta', 'Focus', 'EcoSport', 'Kuga', 'Ranger', 'Transit'],
  },
  {
    id: 'nissan',
    name: 'Nissan',
    arName: 'نيسان',
    origin: 'JP',
    code: 'NIS',
    models: ['Micra', 'Juke', 'Qashqai', 'X-Trail', 'Navara'],
  },
];

export const COMMON_TUNISIAN_PARTS = [
  { ar: 'كريمايير (Crémaillère)', fr: 'Crémaillère de direction' },
  { ar: 'ديسك أمبرياج كامل', fr: "Kit d'embrayage complet" },
  { ar: 'فانو أمامي LED', fr: 'Phare avant LED' },
  { ar: 'تيربو (Turbo)', fr: 'Turbocompresseur' },
  { ar: 'كابتور ABS / كابتور هواء', fr: 'Capteur ABS / Débitmètre' },
  { ar: 'أمورتيسور أمامي (زوج)', fr: 'Amortisseurs avant (paire)' },
  { ar: 'رادياتور ماء', fr: 'Radiateur moteur' },
  { ar: 'بومبا انجكسيون', fr: 'Pompe haute pression / injection' },
  { ar: 'ديسك وبلاكات فران', fr: 'Disques et plaquettes de frein' },
  { ar: 'ألتيرناتور (Alternateur)', fr: 'Alternateur' },
];

export const VEHICLE_YEARS: number[] = Array.from({ length: 27 }, (_, i) => 2026 - i);

export const WARRANTY_PRESETS = [
  { days: 0, ar: 'بدون ضمان', fr: 'Sans garantie' },
  { days: 7, ar: 'ضمان 7 أيام', fr: 'Garantie 7 jours' },
  { days: 15, ar: 'ضمان 15 يوم', fr: 'Garantie 15 jours' },
  { days: 30, ar: 'ضمان شهر', fr: 'Garantie 1 mois' },
  { days: 90, ar: 'ضمان 3 أشهر', fr: 'Garantie 3 mois' },
  { days: 180, ar: 'ضمان 6 أشهر', fr: 'Garantie 6 mois' },
  { days: 365, ar: 'ضمان سنة', fr: 'Garantie 1 an' },
];

export function getGovernorateLabel(id: string, lang: 'ar' | 'fr'): string {
  const gov = TUNISIA_GOVERNORATES.find((g) => g.id === id);
  return gov ? gov[lang] : id;
}

export function getBrandById(id: string): CarBrand | undefined {
  return CAR_BRANDS.find((b) => b.id === id);
}

export function getWarrantyLabel(days: number, lang: 'ar' | 'fr'): string {
  const preset = WARRANTY_PRESETS.find((w) => w.days === days);
  if (preset) return preset[lang];
  if (days <= 0) return lang === 'ar' ? 'بدون ضمان' : 'Sans garantie';
  return lang === 'ar' ? `ضمان ${days} يوم` : `Garantie ${days} jours`;
}

export interface RegionInfo {
  id: Governorate['region'];
  ar: string;
  fr: string;
  deliveryEtaAr: string;
  deliveryEtaFr: string;
}

export const TUNISIA_REGIONS: RegionInfo[] = [
  {
    id: 'grand_tunis',
    ar: 'تونس الكبرى',
    fr: 'Grand Tunis',
    deliveryEtaAr: 'حسب الاتفاق مع البائع (غالباً نفس اليوم أو 24 ساعة)',
    deliveryEtaFr: 'Selon accord vendeur (souvent même jour ou 24h)',
  },
  {
    id: 'cap_bon',
    ar: 'الوطن القبلي',
    fr: 'Cap Bon',
    deliveryEtaAr: 'حسب الاتفاق مع البائع (تقديراً 24 ساعة)',
    deliveryEtaFr: 'Selon accord vendeur (env. 24h estimées)',
  },
  {
    id: 'sahel',
    ar: 'الساحل وصفاقس',
    fr: 'Sahel & Sfax',
    deliveryEtaAr: 'حسب الاتفاق مع البائع (24 - 48 ساعة تقديراً)',
    deliveryEtaFr: 'Selon accord vendeur (24 à 48h estimées)',
  },
  {
    id: 'nord',
    ar: 'الشمال',
    fr: 'Nord',
    deliveryEtaAr: 'حسب الاتفاق وشركة النقل (24 - 48 ساعة تقديراً)',
    deliveryEtaFr: 'Selon transporteur et vendeur (24 à 48h estimées)',
  },
  {
    id: 'centre',
    ar: 'الوسط',
    fr: 'Centre',
    deliveryEtaAr: 'حسب الاتفاق وشركة النقل (24 - 48 ساعة تقديراً)',
    deliveryEtaFr: 'Selon transporteur et vendeur (24 à 48h estimées)',
  },
  {
    id: 'sud',
    ar: 'الجنوب التونسي',
    fr: 'Sud Tunisien',
    deliveryEtaAr: 'حسب الاتفاق وشركة النقل (24 - 72 ساعة تقديراً)',
    deliveryEtaFr: 'Selon transporteur et vendeur (24 à 72h estimées)',
  },
];

export function getRegionForGovernorate(govId: string): RegionInfo {
  const gov = TUNISIA_GOVERNORATES.find((g) => g.id === govId);
  return (
    TUNISIA_REGIONS.find((r) => r.id === gov?.region) ?? TUNISIA_REGIONS[0]
  );
}

export const BRAND_SAMPLE_VINS: Record<string, string> = {
  peugeot: 'VF3CCHMZ6KT094512',
  renault: 'VF15R040H57821903',
  volkswagen: 'WVWZZZAUZJW142809',
  mercedes: 'WDD2050401R518204',
  bmw: 'WBA3A5C51DF358910',
  audi: 'WAUZZZ8V4KA072341',
  fiat: 'ZFA3120000J849201',
  hyundai: 'KMHD35LH5FU248912',
  kia: 'KNADN412AF6519082',
  toyota: 'JTDKB20U807841290',
  citroen: 'VF7SXHMZ6GT591024',
  seat: 'VSSZZZ5FZJR084129',
  dacia: 'UU15SDC4558291043',
  suzuki: 'JS2ZC82S400391820',
  ford: 'WF0FXXWPMFJR48120',
  nissan: 'SJNFAAJ11U1482901',
};

const WMI_MANUFACTURERS: Record<string, string> = {
  VF3: 'Peugeot (PSA France)',
  VF7: 'Citroën (PSA France)',
  VF1: 'Renault (France)',
  UU1: 'Dacia / Renault Group',
  WVW: 'Volkswagen (Allemagne)',
  WVG: 'Volkswagen SUV (Allemagne)',
  WDD: 'Mercedes-Benz (Allemagne)',
  W1K: 'Mercedes-Benz (Allemagne)',
  WDB: 'Mercedes-Benz (Allemagne)',
  WBA: 'BMW (Allemagne)',
  WBS: 'BMW M (Allemagne)',
  WAU: 'Audi (Allemagne)',
  VSS: 'SEAT (Espagne)',
  ZFA: 'Fiat (Italie)',
  KMH: 'Hyundai (Corée)',
  KNA: 'Kia (Corée)',
  JTD: 'Toyota (Japon)',
  JS2: 'Suzuki (Japon)',
  WF0: 'Ford Europe',
  SJN: 'Nissan Europe',
};

export interface VinAnalysis {
  cleaned: string;
  length: number;
  isComplete: boolean;
  wmiCode: string;
  manufacturerLabel: string | null;
}

export function analyzeVin(rawVin: string): VinAnalysis {
  const cleaned = rawVin.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 17);
  const wmiCode = cleaned.slice(0, 3);
  const manufacturerLabel =
    wmiCode.length === 3 ? WMI_MANUFACTURERS[wmiCode] ?? null : null;
  return {
    cleaned,
    length: cleaned.length,
    isComplete: cleaned.length === 17,
    wmiCode,
    manufacturerLabel,
  };
}

