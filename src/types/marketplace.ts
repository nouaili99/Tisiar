export type Language = 'ar' | 'fr';
export type ThemeMode = 'light' | 'dark';
export type AppTab = 'buyer' | 'quotes' | 'mechanics' | 'merchant' | 'admin';

export type FuelType = 'essence' | 'diesel' | 'hybrid' | 'electric';
export type PartCondition = 'oem_new' | 'aftermarket_new' | 'used_ferraille';
export type PreferredCondition = 'any' | PartCondition;
export type BuyerRole = 'owner' | 'mechanic';
export type DeliveryOption = 'nationwide_24h' | 'same_day_local' | 'store_pickup';
export type MerchantTier = 'pro' | 'standard';
export type VerificationStatus = 'verified' | 'pending' | 'revoked';
export type MechanicServiceType =
  | 'general_mechanics'
  | 'diagnostics_scanner'
  | 'auto_electric'
  | 'ac_cooling'
  | 'suspension_brakes'
  | 'bodywork'
  | 'pre_purchase_check'
  | 'roadside_sos';

export interface Governorate {
  id: string;
  ar: string;
  fr: string;
  region: 'grand_tunis' | 'nord' | 'cap_bon' | 'sahel' | 'centre' | 'sud';
}

export interface CarBrand {
  id: string;
  name: string;
  arName: string;
  origin: string;
  models: string[];
  code: string;
}

export interface Merchant {
  id: string;
  nameAr: string;
  nameFr: string;
  type: 'dealer' | 'ferraille' | 'hybrid';
  governorateId: string;
  districtAr: string;
  districtFr: string;
  specialties: string[]; // brand IDs
  phone: string;
  whatsapp: string;
  matriculeFiscal: string;
  verificationStatus: VerificationStatus;
  tier: MerchantTier;
  trustScore: number; // 1.0 - 5.0
  completedDeals: number;
  avgResponseMinutes: number;
  joinedDate: string;
}

export interface PartRequest {
  id: string;
  referenceCode: string;
  brandId: string;
  model: string;
  year: number;
  fuelType: FuelType;
  engineSpec: string;
  partName: string;
  description: string;
  vin?: string;
  photoUrl?: string;
  preferredCondition: PreferredCondition;
  governorateId: string;
  buyerName: string;
  buyerRole: BuyerRole;
  buyerPhone: string;
  createdAt: string; // ISO string
  status: 'open' | 'awarded' | 'closed';
  acceptedQuoteId?: string;
}

export interface PartQuote {
  id: string;
  requestId: string;
  merchantId: string;
  priceTnd: number;
  condition: PartCondition;
  partBrand: string; // e.g., Valeo, Bosch, Original PSA, Ferraille Import
  warrantyDays: number; // 0, 7, 15, 30, 90, 180, 365
  deliveryOption: DeliveryOption;
  deliveryFeeTnd: number;
  notesAr: string;
  notesFr: string;
  stockPhotoUrl?: string;
  createdAt: string;
}

export interface CreateRequestInput {
  brandId: string;
  model: string;
  year: number;
  fuelType: FuelType;
  engineSpec: string;
  partName: string;
  description: string;
  vin?: string;
  photoUrl?: string;
  preferredCondition: PreferredCondition;
  governorateId: string;
  buyerName: string;
  buyerRole: BuyerRole;
  buyerPhone: string;
}

export interface CreateQuoteInput {
  requestId: string;
  merchantId: string;
  priceTnd: number;
  condition: PartCondition;
  partBrand: string;
  warrantyDays: number;
  deliveryOption: DeliveryOption;
  deliveryFeeTnd: number;
  notesAr: string;
  notesFr: string;
  stockPhotoUrl?: string;
}

export interface MonetizationConfig {
  isCommercialActive: boolean; // false = 2-month free launch phase
  launchGraceDaysRemaining: number; // e.g., 60 days
  proSubscriptionEnabled: boolean;
  proMonthlyTnd: number;
  leadCreditEnabled: boolean;
  leadFeeTnd: number;
  escrowDeliveryEnabled: boolean;
  escrowFeeTnd: number;
  featuredSpotEnabled: boolean;
  featuredWeeklyTnd: number;
  projectedPayingMerchants: number;
  projectedMonthlyOrders: number;
}

export type AdPlacement = 'buyer_banner' | 'quotes_banner' | 'paused';

export interface AdCampaign {
  id: string;
  titleAr: string;
  titleFr: string;
  subtitleAr: string;
  subtitleFr: string;
  imageUrl: string;
  targetUrl: string;
  placement: AdPlacement;
  utmCampaign: string;
  clicks: number;
  createdAt: string;
}

export interface AdCopyTemplate {
  id: string;
  channel: 'facebook' | 'tiktok' | 'whatsapp';
  labelAr: string;
  labelFr: string;
  textAr: string;
  textFr: string;
}

export interface MechanicWorkshop {
  id: string;
  workshopNameAr: string;
  workshopNameFr: string;
  governorateId: string;
  districtAr: string;
  districtFr: string;
  specialtyBrands: string[];
  services: MechanicServiceType[];
  phone: string;
  whatsapp: string;
  matriculeFiscal: string;
  hasDiagnosticTool: boolean;
  emergencyRoadside: boolean;
  verificationStatus: VerificationStatus;
  rating: number;
  completedInstallations: number;
  joinedDate: string;
}

export interface CreateMechanicInput {
  workshopNameAr: string;
  workshopNameFr: string;
  governorateId: string;
  districtAr: string;
  districtFr: string;
  specialtyBrands: string[];
  services: MechanicServiceType[];
  phone: string;
  whatsapp: string;
  matriculeFiscal: string;
  hasDiagnosticTool: boolean;
  emergencyRoadside: boolean;
  verificationStatus: VerificationStatus;
}
