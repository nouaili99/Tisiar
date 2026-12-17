import React, { useMemo, useState } from 'react';
import {
  Award,
  CalendarClock,
  CheckCircle2,
  CloudUpload,
  Coins,
  Database,
  Eye,
  Lock,
  LogOut,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Star,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  CAR_BRANDS,
  TUNISIA_GOVERNORATES,
  getBrandById,
  getGovernorateLabel,
} from '../data/tunisiaCatalog';
import { TranslationBundle } from '../i18n/translations';
import { isFirebaseConfigured } from '../lib/firebase';
import { CreateMerchantInput } from '../services/marketplaceRepository';
import {
  AdCampaign,
  AdPlacement,
  CreateMechanicInput,
  Language,
  MechanicServiceType,
  MechanicWorkshop,
  Merchant,
  MonetizationConfig,
  PartQuote,
  PartRequest,
  VerificationStatus,
} from '../types/marketplace';
import { PlatformIconId } from '../lib/brandIcon';
import { AdminCampaignsStudio } from './AdminCampaignsStudio';
import { AdminIconStudio } from './AdminIconStudio';
import { AdminNtfyStudio } from './AdminNtfyStudio';

interface AdminControlPanelProps {
  lang: Language;
  t: TranslationBundle;
  merchants: Merchant[];
  mechanics: MechanicWorkshop[];
  requests: PartRequest[];
  quotes: PartQuote[];
  monetization: MonetizationConfig;
  adCampaigns: AdCampaign[];
  activeIconId: PlatformIconId;
  adminEmail: string | null;
  isFirebaseAdmin: boolean;
  isPurgingCloud: boolean;
  cloudPurgeDone: boolean;
  onSelectPlatformIcon: (iconId: PlatformIconId) => void;
  onConnectGoogleAdmin: () => void;
  onPurgeCloudSeedData: () => void;
  onCreateMerchant: (input: CreateMerchantInput) => void;
  onCreateMechanic: (input: CreateMechanicInput) => void;
  onUpdateMechanicVerification: (mechanicId: string, status: VerificationStatus) => void;
  onAddAdCampaign: (campaign: AdCampaign) => void;
  onUpdateAdPlacement: (id: string, placement: AdPlacement) => void;
  onUpdateMonetization: (patch: Partial<MonetizationConfig>) => void;
  onUpdateVerification: (merchantId: string, status: VerificationStatus) => void;
  onToggleProTier: (merchantId: string) => void;
  onLockAdmin: () => void;
}

export const AdminControlPanel: React.FC<AdminControlPanelProps> = ({
  lang,
  t,
  merchants,
  mechanics,
  requests,
  quotes,
  monetization,
  adCampaigns,
  activeIconId,
  adminEmail,
  isFirebaseAdmin,
  isPurgingCloud,
  cloudPurgeDone,
  onSelectPlatformIcon,
  onConnectGoogleAdmin,
  onPurgeCloudSeedData,
  onCreateMerchant,
  onCreateMechanic,
  onUpdateMechanicVerification,
  onAddAdCampaign,
  onUpdateAdPlacement,
  onUpdateMonetization,
  onUpdateVerification,
  onToggleProTier,
  onLockAdmin,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | VerificationStatus>('all');
  const [inspectedMerchantId, setInspectedMerchantId] = useState<string | null>(null);
  const [showAddMerchant, setShowAddMerchant] = useState(false);

  // Mechanics admin state
  const [mechSearchQuery, setMechSearchQuery] = useState('');
  const [mechStatusFilter, setMechStatusFilter] = useState<'all' | VerificationStatus>('all');
  const [showAddMechanic, setShowAddMechanic] = useState(false);
  const [wNameAr, setWNameAr] = useState('');
  const [wNameFr, setWNameFr] = useState('');
  const [wGovId, setWGovId] = useState('tunis');
  const [wDistrict, setWDistrict] = useState('');
  const [wPhone, setWPhone] = useState('');
  const [wFiscal, setWFiscal] = useState('');
  const [wHasDiag, setWHasDiag] = useState(true);
  const [wHasSos, setWHasSos] = useState(false);
  const [wServices, setWServices] = useState<MechanicServiceType[]>([
    'general_mechanics',
    'diagnostics_scanner',
  ]);

  const [mNameAr, setMNameAr] = useState('');
  const [mNameFr, setMNameFr] = useState('');
  const [mType, setMType] = useState<'dealer' | 'ferraille' | 'hybrid'>('dealer');
  const [mGovId, setMGovId] = useState('tunis');
  const [mDistrict, setMDistrict] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mFiscal, setMFiscal] = useState('');
  const [mTier, setMTier] = useState<'standard' | 'pro'>('standard');
  const [mSpecialties, setMSpecialties] = useState<string[]>(['peugeot', 'renault', 'volkswagen']);

  const verifiedMerchants = useMemo(
    () => merchants.filter((m) => m.verificationStatus === 'verified'),
    [merchants]
  );

  const avgResponseMinutes = useMemo(() => {
    const pool = verifiedMerchants.length > 0 ? verifiedMerchants : merchants;
    if (pool.length === 0) return 0;
    const sum = pool.reduce((acc, m) => acc + m.avgResponseMinutes, 0);
    return Math.round(sum / pool.length);
  }, [verifiedMerchants, merchants]);

  const brandBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    requests.forEach((req) => {
      counts.set(req.brandId, (counts.get(req.brandId) ?? 0) + 1);
    });

    const sorted = Array.from(counts.entries())
      .map(([brandId, count]) => ({
        brandId,
        label:
          lang === 'ar'
            ? getBrandById(brandId)?.arName ?? brandId
            : getBrandById(brandId)?.name ?? brandId,
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const max = sorted[0]?.count ?? 1;
    const total = sorted.reduce((acc, item) => acc + item.count, 0) || 1;
    return sorted.map((item) => ({
      ...item,
      share: Math.round((item.count / total) * 100),
      widthPct: Math.round((item.count / max) * 100),
    }));
  }, [requests, lang]);

  const govBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    requests.forEach((req) => {
      counts.set(req.governorateId, (counts.get(req.governorateId) ?? 0) + 1);
    });

    const sorted = Array.from(counts.entries())
      .map(([govId, count]) => ({
        govId,
        label: getGovernorateLabel(govId, lang),
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const max = sorted[0]?.count ?? 1;
    const total = sorted.reduce((acc, item) => acc + item.count, 0) || 1;
    return sorted.map((item) => ({
      ...item,
      share: Math.round((item.count / total) * 100),
      widthPct: Math.round((item.count / max) * 100),
    }));
  }, [requests, lang]);

  const filteredMerchants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return merchants.filter((m) => {
      if (statusFilter !== 'all' && m.verificationStatus !== statusFilter) return false;
      if (q) {
        const hay = `${m.nameAr} ${m.nameFr} ${m.matriculeFiscal} ${getGovernorateLabel(m.governorateId, 'ar')} ${getGovernorateLabel(m.governorateId, 'fr')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [merchants, statusFilter, searchQuery]);

  const inspectedMerchant = useMemo(
    () => merchants.find((m) => m.id === inspectedMerchantId) ?? null,
    [merchants, inspectedMerchantId]
  );

  const totalRequestsExecutiveCount = requests.length;

  const filteredMechanics = useMemo(() => {
    const q = mechSearchQuery.trim().toLowerCase();
    return mechanics.filter((w) => {
      if (mechStatusFilter !== 'all' && w.verificationStatus !== mechStatusFilter) return false;
      if (q) {
        const hay = `${w.workshopNameAr} ${w.workshopNameFr} ${w.districtAr} ${w.districtFr} ${getGovernorateLabel(w.governorateId, 'ar')} ${getGovernorateLabel(w.governorateId, 'fr')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mechanics, mechStatusFilter, mechSearchQuery]);

  const handleToggleSpecialty = (brandId: string) => {
    setMSpecialties((prev) =>
      prev.includes(brandId) ? prev.filter((id) => id !== brandId) : [...prev, brandId]
    );
  };

  const handleSubmitNewMerchant = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = mPhone.replace(/\D/g, '');
    if (mNameAr.trim().length < 2 || digits.length < 8) return;
    onCreateMerchant({
      nameAr: mNameAr.trim(),
      nameFr: mNameFr.trim() || mNameAr.trim(),
      type: mType,
      governorateId: mGovId,
      districtAr: mDistrict.trim() || getGovernorateLabel(mGovId, 'ar'),
      districtFr: mDistrict.trim() || getGovernorateLabel(mGovId, 'fr'),
      specialties: mSpecialties.length > 0 ? mSpecialties : ['peugeot', 'renault'],
      phone: mPhone.trim(),
      whatsapp: digits.startsWith('216') ? digits : `216${digits}`,
      matriculeFiscal: mFiscal.trim() || 'EN_COURS',
      verificationStatus: 'verified',
      tier: mTier,
    });
    setMNameAr('');
    setMNameFr('');
    setMDistrict('');
    setMPhone('');
    setMFiscal('');
    setShowAddMerchant(false);
  };

  const handleSubmitNewMechanic = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = wPhone.replace(/\D/g, '');
    if (wNameAr.trim().length < 2 || digits.length < 8) return;
    onCreateMechanic({
      workshopNameAr: wNameAr.trim(),
      workshopNameFr: wNameFr.trim() || wNameAr.trim(),
      governorateId: wGovId,
      districtAr: wDistrict.trim() || getGovernorateLabel(wGovId, 'ar'),
      districtFr: wDistrict.trim() || getGovernorateLabel(wGovId, 'fr'),
      specialtyBrands: ['peugeot', 'renault', 'volkswagen', 'citroen'],
      services: wServices.length > 0 ? wServices : ['general_mechanics'],
      phone: wPhone.trim(),
      whatsapp: digits.startsWith('216') ? digits : `216${digits}`,
      matriculeFiscal: wFiscal.trim() || 'EN_COURS',
      hasDiagnosticTool: wHasDiag,
      emergencyRoadside: wHasSos,
      verificationStatus: 'verified',
    });
    setWNameAr('');
    setWNameFr('');
    setWDistrict('');
    setWPhone('');
    setWFiscal('');
    setShowAddMechanic(false);
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Header with Admin Security Bar & Lock Action */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {t.admin.title}
          </h1>
          <p className="mt-1 text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">{t.admin.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="h-10 px-3.5 rounded-lg border border-[#E2E8F0] dark:border-white/[0.1] bg-white/75 dark:bg-white/[0.04] inline-flex items-center gap-2 text-xs">
            <Database
              className={`w-3.5 h-3.5 ${
                isFirebaseConfigured
                  ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                  : 'text-[#B45309] dark:text-[#FBBF24]'
              }`}
            />
            <span className="font-semibold">
              {isFirebaseConfigured
                ? lang === 'ar'
                  ? 'قاعدة البيانات السحابية متصلة'
                  : 'Cloud Firestore Connecté'
                : lang === 'ar'
                  ? 'حفظ محلي'
                  : 'Stockage local'}
            </span>
            {adminEmail && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3]" dir="ltr">
                  {adminEmail}
                </span>
              </>
            )}
          </div>

          {!isFirebaseAdmin ? (
            <button
              type="button"
              onClick={onConnectGoogleAdmin}
              className="h-10 px-3.5 inline-flex items-center gap-2 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] text-white dark:text-[#0B192C] transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar'
                  ? 'تأكيد Google لحفظ التعديلات سحابيًا'
                  : 'Connecter Google Admin'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isPurgingCloud}
              onClick={onPurgeCloudSeedData}
              className="h-10 px-3.5 inline-flex items-center gap-2 rounded-lg text-xs font-semibold border border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171] hover:bg-[#DC2626]/10 transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {isPurgingCloud
                  ? '...'
                  : cloudPurgeDone
                    ? lang === 'ar'
                      ? 'تم تنظيف السحابة من الوهمي'
                      : 'Données démo supprimées'
                    : lang === 'ar'
                      ? 'حذف أي عروض تجريبية من السحابة'
                      : 'Purger données démo Cloud'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onLockAdmin}
            className="h-10 px-4 inline-flex items-center gap-2 rounded-lg text-xs font-semibold bg-[#1B1B1B] hover:bg-[#333333] dark:bg-white dark:hover:bg-[#E5E5E5] text-white dark:text-[#1B1B1B] transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'قفل وإخفاء الإدارة' : 'Verrouiller Admin'}</span>
          </button>
        </div>
      </div>

      {/* Executive KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="fluent-card fluent-reveal rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-[#5C5C5C] dark:text-[#A3A3A3]">
            {t.admin.kpiTotalRequests}
          </div>
          <div className="text-3xl font-bold font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
            {totalRequestsExecutiveCount}
          </div>
          <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            {t.admin.kpiRequestsNote} ({requests.length}{' '}
            {lang === 'ar' ? 'نشط الآن' : 'actives'})
          </div>
        </div>

        <div className="fluent-card fluent-reveal rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-[#5C5C5C] dark:text-[#A3A3A3]">
            {t.admin.kpiAvgResponse}
          </div>
          <div className="text-3xl font-bold font-mono-tabular text-[#0067C0] dark:text-[#4CC2FF]">
            {avgResponseMinutes}{' '}
            <span className="text-base font-semibold">{t.quotes.minutesShort}</span>
          </div>
          <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            {t.admin.kpiResponseNote}
          </div>
        </div>

        <div className="fluent-card fluent-reveal rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-[#5C5C5C] dark:text-[#A3A3A3]">
            {t.admin.kpiVerifiedMerchants}
          </div>
          <div className="text-3xl font-bold font-mono-tabular text-[#0F7B0F] dark:text-[#6CCB5F]">
            {verifiedMerchants.length}{' '}
            <span className="text-lg text-[#6B7280] dark:text-[#9CA3AF]">/ {merchants.length}</span>
          </div>
          <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            {t.admin.kpiVerifiedNote}
          </div>
        </div>

        <div className="fluent-card fluent-reveal rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-[#5C5C5C] dark:text-[#A3A3A3]">
            {t.admin.kpiTopBrand}
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5] truncate">
            {brandBreakdown[0]?.label ?? '—'}
          </div>
          <div className="text-xs font-mono-tabular text-[#6B7280] dark:text-[#9CA3AF]">
            {brandBreakdown[0]?.share ?? 0}% · {t.admin.kpiTopBrandNote}
          </div>
        </div>
      </section>

      {/* Brand & Governorate Analytics Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="fluent-card rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {t.admin.brandsChartTitle}
          </h2>
          {brandBreakdown.length === 0 ? (
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] py-4">
              {lang === 'ar'
                ? 'لا توجد طلبات حقيقية بعد — ستظهر الإحصائيات فور وصول أول طلب.'
                : 'Aucune demande réelle pour le moment.'}
            </p>
          ) : (
            <div className="space-y-3">
              {brandBreakdown.map((item) => (
                <div key={item.brandId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                      {item.label}
                    </span>
                    <span className="font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3]">
                      {item.count} ({item.share}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0067C0] dark:bg-[#4CC2FF] transition-all duration-300"
                      style={{ width: `${item.widthPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="fluent-card rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {t.admin.govChartTitle}
          </h2>
          {govBreakdown.length === 0 ? (
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] py-4">
              {lang === 'ar'
                ? 'لا توجد طلبات حقيقية بعد — ستظهر الولايات تلقائيًا مع الطلبات.'
                : 'Aucune demande réelle pour le moment.'}
            </p>
          ) : (
            <div className="space-y-3">
              {govBreakdown.map((item) => (
                <div key={item.govId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                      {item.label}
                    </span>
                    <span className="font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3]">
                      {item.count} ({item.share}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0F7B0F] dark:bg-[#6CCB5F] transition-all duration-300"
                      style={{ width: `${item.widthPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Merchant Verification Management Table */}
      <section className="fluent-card rounded-xl overflow-hidden">
        <div className="p-5 border-b border-[#E2E8F0] dark:border-white/[0.08] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {t.admin.tableTitle}
            </h2>
            <button
              type="button"
              onClick={() => setShowAddMerchant((prev) => !prev)}
              className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] text-white dark:text-[#0B192C] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'إضافة محل حقيقي' : 'Ajouter un magasin réel'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#71717A] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.admin.tableSearch}
                className="w-full h-9 ps-9 pe-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
              />
            </div>

            <div className="inline-flex p-1 rounded-lg bg-black/[0.045] dark:bg-white/[0.06]">
              {(
                [
                  { id: 'all', label: t.admin.filterAll },
                  { id: 'verified', label: t.admin.filterVerified },
                  { id: 'pending', label: t.admin.filterPending },
                  { id: 'revoked', label: t.admin.filterRevoked },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStatusFilter(item.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    statusFilter === item.id
                      ? 'bg-white dark:bg-[#333333] text-[#1B1B1B] dark:text-white shadow-xs font-semibold'
                      : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {showAddMerchant && (
          <form
            onSubmit={handleSubmitNewMerchant}
            className="p-5 border-b border-[#E2E8F0] dark:border-white/[0.08] bg-[#0067C0]/[0.03] dark:bg-[#4CC2FF]/[0.04] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar'
                  ? 'تسجيل محل قطع غيار / فيراي حقيقي'
                  : 'Enregistrer un magasin / ferraille réel'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddMerchant(false)}
                className="text-xs text-[#5C5C5C] hover:underline"
              >
                {t.merchant.cancel}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={mNameAr}
                onChange={(e) => setMNameAr(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم المحل (عربي) *' : 'Nom du magasin (AR) *'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="text"
                value={mNameFr}
                onChange={(e) => setMNameFr(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم المحل (فرنسي - اختياري)' : 'Nom du magasin (FR)'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="tel"
                dir="ltr"
                required
                value={mPhone}
                onChange={(e) => setMPhone(e.target.value)}
                placeholder="+216 71 000 000 *"
                className="h-9 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <select
                value={mGovId}
                onChange={(e) => setMGovId(e.target.value)}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              >
                {TUNISIA_GOVERNORATES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g[lang]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={mDistrict}
                onChange={(e) => setMDistrict(e.target.value)}
                placeholder={lang === 'ar' ? 'الحي أو الشارع (مثل: شارع قرطاج)' : 'Adresse / Quartier'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="text"
                dir="ltr"
                value={mFiscal}
                onChange={(e) => setMFiscal(e.target.value)}
                placeholder={lang === 'ar' ? 'المعرف الجبائي (اختياري)' : 'Matricule Fiscal'}
                className="h-9 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <select
                value={mType}
                onChange={(e) => setMType(e.target.value as 'dealer' | 'ferraille' | 'hybrid')}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              >
                <option value="dealer">{t.quotes.merchantTypes.dealer}</option>
                <option value="ferraille">{t.quotes.merchantTypes.ferraille}</option>
                <option value="hybrid">{t.quotes.merchantTypes.hybrid}</option>
              </select>
              <select
                value={mTier}
                onChange={(e) => setMTier(e.target.value as 'standard' | 'pro')}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              >
                <option value="standard">Standard (0 د.ت)</option>
                <option value="pro">{t.quotes.proBadge}</option>
              </select>
              <button
                type="submit"
                className="h-9 px-4 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors"
              >
                {lang === 'ar' ? 'حفظ وتفعيل المحل الآن' : 'Enregistrer & Activer'}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 items-center">
              <span className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar' ? 'التخصصات:' : 'Spécialités:'}
              </span>
              {CAR_BRANDS.slice(0, 12).map((b) => {
                const selected = mSpecialties.includes(b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => handleToggleSpecialty(b.id)}
                    className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                      selected
                        ? 'bg-[#0067C0] border-[#0067C0] text-white'
                        : 'bg-white dark:bg-[#1E1E1E] border-[#D4DBE4] dark:border-white/[0.12]'
                    }`}
                  >
                    {b.name}
                  </button>
                );
              })}
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-white/[0.08] text-xs text-[#5C5C5C] dark:text-[#A3A3A3] bg-black/[0.02] dark:bg-white/[0.02]">
                <th className="text-start font-semibold py-3.5 px-5">{t.admin.colMerchant}</th>
                <th className="text-start font-semibold py-3.5 px-3">{t.admin.colGov}</th>
                <th className="text-start font-semibold py-3.5 px-3">{t.admin.colFiscal}</th>
                <th className="text-end font-semibold py-3.5 px-3">{t.admin.colTrust}</th>
                <th className="text-start font-semibold py-3.5 px-3">{t.admin.colTier}</th>
                <th className="text-start font-semibold py-3.5 px-3">{t.admin.colStatus}</th>
                <th className="text-end font-semibold py-3.5 px-5">{t.admin.colActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-white/[0.08]">
              {filteredMerchants.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 px-5 text-center text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]"
                  >
                    {lang === 'ar'
                      ? 'لا توجد محلات مسجلة بعد — اضغط «إضافة محل حقيقي» لإضافة أول تاجر.'
                      : 'Aucun magasin enregistré pour le moment — cliquez sur « Ajouter un magasin réel ».'}
                  </td>
                </tr>
              ) : (
                filteredMerchants.map((m) => {
                  const isVerified = m.verificationStatus === 'verified';
                  return (
                    <tr
                      key={m.id}
                      className="hover:bg-black/[0.015] dark:hover:bg-white/[0.025] transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                          {lang === 'ar' ? m.nameAr : m.nameFr}
                        </div>
                        <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
                          {t.quotes.merchantTypes[m.type]} ·{' '}
                          {m.specialties
                            .slice(0, 3)
                            .map((s) => getBrandById(s)?.name)
                            .filter(Boolean)
                            .join(', ')}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-[#3F3F46] dark:text-[#D4D4D8] whitespace-nowrap">
                        {getGovernorateLabel(m.governorateId, lang)}
                      </td>
                      <td className="py-3.5 px-3 font-mono-tabular text-xs text-[#525252] dark:text-[#B3B3B3] whitespace-nowrap">
                        {m.matriculeFiscal}
                      </td>
                      <td className="py-3.5 px-3 text-end font-mono-tabular text-xs whitespace-nowrap">
                        <div className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5] inline-flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-[#C59B27] text-[#C59B27]" />
                          {m.trustScore.toFixed(1)}
                        </div>
                        <div className="text-[#6B7280] dark:text-[#9CA3AF]">
                          {m.avgResponseMinutes} {t.quotes.minutesShort}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onToggleProTier(m.id)}
                          title={t.admin.toggleProBtn}
                          className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${
                            m.tier === 'pro'
                              ? 'text-[#A17C12] dark:text-[#E5BD4B]'
                              : 'text-[#6B7280] dark:text-[#9CA3AF]'
                          }`}
                        >
                          {m.tier === 'pro' && <Award className="w-3.5 h-3.5" />}
                          <span>{m.tier === 'pro' ? t.quotes.proBadge : 'Standard'}</span>
                        </button>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {m.verificationStatus === 'verified' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
                            <ShieldCheck className="w-4 h-4" />
                            {t.admin.statusVerified}
                          </span>
                        )}
                        {m.verificationStatus === 'pending' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] dark:text-[#FBBF24]">
                            <ShieldAlert className="w-4 h-4" />
                            {t.admin.statusPending}
                          </span>
                        )}
                        {m.verificationStatus === 'revoked' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]">
                            <ShieldOff className="w-4 h-4" />
                            {t.admin.statusRevoked}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {isVerified ? (
                            <button
                              type="button"
                              onClick={() => onUpdateVerification(m.id, 'revoked')}
                              className="h-8 px-3 rounded-lg text-xs font-semibold border border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171] hover:bg-[#DC2626]/10 transition-colors"
                            >
                              {t.admin.revokeBtn}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onUpdateVerification(m.id, 'verified')}
                              className="h-8 px-3 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors"
                            >
                              {t.admin.approveBtn}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setInspectedMerchantId(m.id)}
                            className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg text-xs font-medium border border-[#D4DBE4] dark:border-white/[0.12] text-[#1B1B1B] dark:text-[#F5F5F5] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{t.admin.inspectBtn}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Mechanics & Garages Verification Table */}
      <section className="fluent-card rounded-xl overflow-hidden">
        <div className="p-5 border-b border-[#E2E8F0] dark:border-white/[0.08] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar'
                ? 'إدارة توثيق الورشات والميكانيكيين'
                : 'Gestion des Mécaniciens & Garages'}
            </h2>
            <button
              type="button"
              onClick={() => setShowAddMechanic((prev) => !prev)}
              className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] text-white dark:text-[#0B192C] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar' ? 'إضافة ميكانيكي / ورشة حقيقية' : 'Ajouter un garage réel'}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#71717A] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={mechSearchQuery}
                onChange={(e) => setMechSearchQuery(e.target.value)}
                placeholder={lang === 'ar' ? 'ابحث باسم الورشة أو الولاية...' : 'Rechercher un garage...'}
                className="w-full h-9 ps-9 pe-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424] text-[#1B1B1B] dark:text-[#F5F5F5]"
              />
            </div>

            <div className="inline-flex p-1 rounded-lg bg-black/[0.045] dark:bg-white/[0.06]">
              {(
                [
                  { id: 'all', label: t.admin.filterAll },
                  { id: 'verified', label: t.admin.filterVerified },
                  { id: 'pending', label: t.admin.filterPending },
                  { id: 'revoked', label: t.admin.filterRevoked },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMechStatusFilter(item.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    mechStatusFilter === item.id
                      ? 'bg-white dark:bg-[#333333] text-[#1B1B1B] dark:text-white shadow-xs font-semibold'
                      : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {showAddMechanic && (
          <form
            onSubmit={handleSubmitNewMechanic}
            className="p-5 border-b border-[#E2E8F0] dark:border-white/[0.08] bg-[#0067C0]/[0.03] dark:bg-[#4CC2FF]/[0.04] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar'
                  ? 'إضافة وتفعيل ورشة ميكانيك حقيقية'
                  : 'Enregistrer & activer un garage réel'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddMechanic(false)}
                className="text-xs text-[#5C5C5C] hover:underline"
              >
                {t.merchant.cancel}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={wNameAr}
                onChange={(e) => setWNameAr(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم الورشة (عربي) *' : 'Nom du garage (AR) *'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="text"
                value={wNameFr}
                onChange={(e) => setWNameFr(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم الورشة (فرنسي - اختياري)' : 'Nom du garage (FR)'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="tel"
                dir="ltr"
                required
                value={wPhone}
                onChange={(e) => setWPhone(e.target.value)}
                placeholder="+216 71 000 000 *"
                className="h-9 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <select
                value={wGovId}
                onChange={(e) => setWGovId(e.target.value)}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              >
                {TUNISIA_GOVERNORATES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g[lang]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={wDistrict}
                onChange={(e) => setWDistrict(e.target.value)}
                placeholder={lang === 'ar' ? 'العنوان أو المنطقة الصناعية' : 'Adresse / Z.I.'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <input
                type="text"
                dir="ltr"
                value={wFiscal}
                onChange={(e) => setWFiscal(e.target.value)}
                placeholder={lang === 'ar' ? 'المعرف الجبائي (اختياري)' : 'Matricule Fiscal'}
                className="h-9 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wHasDiag}
                    onChange={(e) => setWHasDiag(e.target.checked)}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                  <span>{t.mechanics.diagnosticLabel}</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wHasSos}
                    onChange={(e) => setWHasSos(e.target.checked)}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                  <span>{t.mechanics.roadsideLabel}</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wServices.includes('auto_electric')}
                    onChange={(e) =>
                      setWServices((prev) =>
                        e.target.checked
                          ? [...prev, 'auto_electric']
                          : prev.filter((s) => s !== 'auto_electric')
                      )
                    }
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                  <span>{t.mechanics.services.auto_electric}</span>
                </label>
              </div>

              <button
                type="submit"
                className="h-9 px-4 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors"
              >
                {lang === 'ar' ? 'حفظ وتفعيل الورشة الآن' : 'Enregistrer & Activer'}
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-white/[0.08] text-xs text-[#5C5C5C] dark:text-[#A3A3A3] bg-black/[0.02] dark:bg-white/[0.02]">
                <th className="text-start font-semibold py-3.5 px-5">
                  {lang === 'ar' ? 'الورشة / الميكانيكي' : 'Garage / Atelier'}
                </th>
                <th className="text-start font-semibold py-3.5 px-3">{t.admin.colGov}</th>
                <th className="text-start font-semibold py-3.5 px-3">
                  {lang === 'ar' ? 'الهاتف' : 'Téléphone'}
                </th>
                <th className="text-start font-semibold py-3.5 px-3">{t.admin.colStatus}</th>
                <th className="text-end font-semibold py-3.5 px-5">{t.admin.colActions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-white/[0.08]">
              {filteredMechanics.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 px-5 text-center text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]"
                  >
                    {lang === 'ar'
                      ? 'لا توجد ورشات مسجلة بعد — ستظهر هنا طلبات التسجيل الذاتية أو الورشات التي تضيفها.'
                      : 'Aucun garage enregistré pour le moment.'}
                  </td>
                </tr>
              ) : (
                filteredMechanics.map((w) => {
                  const isVerified = w.verificationStatus === 'verified';
                  return (
                    <tr
                      key={w.id}
                      className="hover:bg-black/[0.015] dark:hover:bg-white/[0.025] transition-colors"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                          {lang === 'ar' ? w.workshopNameAr : w.workshopNameFr}
                        </div>
                        <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF] mt-0.5">
                          {lang === 'ar' ? w.districtAr : w.districtFr} ·{' '}
                          {w.services.map((s) => t.mechanics.services[s]).slice(0, 2).join(' · ')}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs whitespace-nowrap">
                        {getGovernorateLabel(w.governorateId, lang)}
                      </td>
                      <td className="py-3.5 px-3 font-mono-tabular text-xs whitespace-nowrap" dir="ltr">
                        {w.phone}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {w.verificationStatus === 'verified' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
                            <ShieldCheck className="w-4 h-4" />
                            {t.mechanics.verifiedBadge}
                          </span>
                        )}
                        {w.verificationStatus === 'pending' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] dark:text-[#FBBF24]">
                            <ShieldAlert className="w-4 h-4" />
                            {t.admin.statusPending}
                          </span>
                        )}
                        {w.verificationStatus === 'revoked' && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]">
                            <ShieldOff className="w-4 h-4" />
                            {t.admin.statusRevoked}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-end whitespace-nowrap">
                        {isVerified ? (
                          <button
                            type="button"
                            onClick={() => onUpdateMechanicVerification(w.id, 'revoked')}
                            className="h-8 px-3 rounded-lg text-xs font-semibold border border-[#DC2626]/30 text-[#B91C1C] dark:text-[#F87171] hover:bg-[#DC2626]/10 transition-colors"
                          >
                            {t.admin.revokeBtn}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onUpdateMechanicVerification(w.id, 'verified')}
                            className="h-8 px-3 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors"
                          >
                            {t.admin.approveBtn}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Admin-Only Monetization & 2-Month Launch Strategy Console */}
      <section className="fluent-card rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#A17C12] dark:text-[#E5BD4B]">
              <Lock className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'قسم سري خاص بالإدارة' : 'Section privée Admin'}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {t.admin.monetization.sectionTitle}
            </h2>
            <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3] max-w-3xl">
              {t.admin.monetization.sectionSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="text-end">
              <div
                className={`text-xs font-bold ${
                  monetization.isCommercialActive
                    ? 'text-[#0067C0] dark:text-[#4CC2FF]'
                    : 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                }`}
              >
                {monetization.isCommercialActive
                  ? t.admin.monetization.phaseCommercialLabel
                  : t.admin.monetization.phaseFreeLabel}
              </div>
              <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                {monetization.isCommercialActive
                  ? t.admin.monetization.phaseCommercialDesc
                  : t.admin.monetization.phaseFreeDesc}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateMonetization({ isCommercialActive: !monetization.isCommercialActive })
              }
              className={`h-10 px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                monetization.isCommercialActive
                  ? 'border border-[#0F7B0F]/40 text-[#0F7B0F] dark:text-[#6CCB5F] hover:bg-[#0F7B0F]/10'
                  : 'bg-[#1B1B1B] dark:bg-white text-white dark:text-[#1B1B1B]'
              }`}
            >
              {monetization.isCommercialActive
                ? t.admin.monetization.toggleToFree
                : t.admin.monetization.toggleToCommercial}
            </button>
          </div>
        </div>

        {/* 4 Revenue Levers Grid */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#C59B27]" />
            <span>{t.admin.monetization.streamsTitle}</span>
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Stream 1: Pro Subscription */}
            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.03] space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {t.admin.monetization.streamProTitle}
                  </h4>
                  <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-1">
                    {t.admin.monetization.streamProDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateMonetization({
                      proSubscriptionEnabled: !monetization.proSubscriptionEnabled,
                    })
                  }
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 ${
                    monetization.proSubscriptionEnabled
                      ? 'bg-[#0F7B0F]/12 dark:bg-[#6CCB5F]/15 text-[#0F7B0F] dark:text-[#6CCB5F]'
                      : 'bg-black/[0.05] dark:bg-white/[0.06] text-[#6B7280]'
                  }`}
                >
                  {monetization.proSubscriptionEnabled
                    ? t.admin.monetization.enabledLabel
                    : t.admin.monetization.disabledLabel}
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08]">
                <span className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {t.admin.monetization.perMonth}
                </span>
                <input
                  type="number"
                  min={10}
                  value={monetization.proMonthlyTnd}
                  onChange={(e) =>
                    onUpdateMonetization({ proMonthlyTnd: Math.max(0, Number(e.target.value)) })
                  }
                  className="w-24 h-9 px-2.5 text-sm text-end font-mono-tabular font-bold rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                />
              </div>
            </div>

            {/* Stream 2: Lead Credits */}
            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.03] space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {t.admin.monetization.streamLeadTitle}
                  </h4>
                  <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-1">
                    {t.admin.monetization.streamLeadDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateMonetization({
                      leadCreditEnabled: !monetization.leadCreditEnabled,
                    })
                  }
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 ${
                    monetization.leadCreditEnabled
                      ? 'bg-[#0F7B0F]/12 dark:bg-[#6CCB5F]/15 text-[#0F7B0F] dark:text-[#6CCB5F]'
                      : 'bg-black/[0.05] dark:bg-white/[0.06] text-[#6B7280]'
                  }`}
                >
                  {monetization.leadCreditEnabled
                    ? t.admin.monetization.enabledLabel
                    : t.admin.monetization.disabledLabel}
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08]">
                <span className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'د.ت / عرض إضافي' : 'TND / devis sup.'}
                </span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={monetization.leadFeeTnd}
                  onChange={(e) =>
                    onUpdateMonetization({ leadFeeTnd: Math.max(0, Number(e.target.value)) })
                  }
                  className="w-24 h-9 px-2.5 text-sm text-end font-mono-tabular font-bold rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                />
              </div>
            </div>

            {/* Stream 3: Escrow / COD Delivery Commission */}
            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.03] space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {t.admin.monetization.streamEscrowTitle}
                  </h4>
                  <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-1">
                    {t.admin.monetization.streamEscrowDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateMonetization({
                      escrowDeliveryEnabled: !monetization.escrowDeliveryEnabled,
                    })
                  }
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 ${
                    monetization.escrowDeliveryEnabled
                      ? 'bg-[#0F7B0F]/12 dark:bg-[#6CCB5F]/15 text-[#0F7B0F] dark:text-[#6CCB5F]'
                      : 'bg-black/[0.05] dark:bg-white/[0.06] text-[#6B7280]'
                  }`}
                >
                  {monetization.escrowDeliveryEnabled
                    ? t.admin.monetization.enabledLabel
                    : t.admin.monetization.disabledLabel}
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08]">
                <span className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'د.ت / طلب شحن' : 'TND / expédition'}
                </span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={monetization.escrowFeeTnd}
                  onChange={(e) =>
                    onUpdateMonetization({ escrowFeeTnd: Math.max(0, Number(e.target.value)) })
                  }
                  className="w-24 h-9 px-2.5 text-sm text-end font-mono-tabular font-bold rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                />
              </div>
            </div>

            {/* Stream 4: Featured Ferraille Spotlight */}
            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white/70 dark:bg-white/[0.03] space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {t.admin.monetization.streamFeaturedTitle}
                  </h4>
                  <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-1">
                    {t.admin.monetization.streamFeaturedDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateMonetization({
                      featuredSpotEnabled: !monetization.featuredSpotEnabled,
                    })
                  }
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 ${
                    monetization.featuredSpotEnabled
                      ? 'bg-[#0F7B0F]/12 dark:bg-[#6CCB5F]/15 text-[#0F7B0F] dark:text-[#6CCB5F]'
                      : 'bg-black/[0.05] dark:bg-white/[0.06] text-[#6B7280]'
                  }`}
                >
                  {monetization.featuredSpotEnabled
                    ? t.admin.monetization.enabledLabel
                    : t.admin.monetization.disabledLabel}
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08]">
                <span className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'د.ت / أسبوع' : 'TND / semaine'}
                </span>
                <input
                  type="number"
                  min={0}
                  value={monetization.featuredWeeklyTnd}
                  onChange={(e) =>
                    onUpdateMonetization({
                      featuredWeeklyTnd: Math.max(0, Number(e.target.value)),
                    })
                  }
                  className="w-24 h-9 px-2.5 text-sm text-end font-mono-tabular font-bold rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* MRR Simulator + 2-Month Launch Roadmap */}
        {(() => {
          const proRev = monetization.proSubscriptionEnabled
            ? monetization.projectedPayingMerchants * monetization.proMonthlyTnd
            : 0;
          const leadRev = monetization.leadCreditEnabled
            ? Math.round(monetization.projectedMonthlyOrders * 1.4 * monetization.leadFeeTnd)
            : 0;
          const escrowRev = monetization.escrowDeliveryEnabled
            ? Math.round(monetization.projectedMonthlyOrders * monetization.escrowFeeTnd)
            : 0;
          const featuredRev = monetization.featuredSpotEnabled
            ? Math.round((monetization.projectedPayingMerchants * 0.25) * monetization.featuredWeeklyTnd * 4)
            : 0;
          const totalMonthly = proRev + leadRev + escrowRev + featuredRev;
          const totalAnnual = totalMonthly * 12;

          return (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2">
              <div className="lg:col-span-6 p-5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.025] space-y-4">
                <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <span>{t.admin.monetization.simulatorTitle}</span>
                </h3>

                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                        {t.admin.monetization.merchantsSlider}
                      </span>
                      <span className="font-mono-tabular font-bold">
                        {monetization.projectedPayingMerchants}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={250}
                      step={5}
                      value={monetization.projectedPayingMerchants}
                      onChange={(e) =>
                        onUpdateMonetization({
                          projectedPayingMerchants: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                        {t.admin.monetization.ordersSlider}
                      </span>
                      <span className="font-mono-tabular font-bold">
                        {monetization.projectedMonthlyOrders}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={1500}
                      step={25}
                      value={monetization.projectedMonthlyOrders}
                      onChange={(e) =>
                        onUpdateMonetization({
                          projectedMonthlyOrders: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#0067C0] dark:accent-[#4CC2FF]"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-[#E2E8F0] dark:border-white/[0.08] grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                      {t.admin.monetization.projectedMonthly}
                    </div>
                    <div className="text-xl sm:text-2xl font-bold font-mono-tabular text-[#0067C0] dark:text-[#4CC2FF]">
                      {new Intl.NumberFormat('fr-TN').format(totalMonthly)}{' '}
                      <span className="text-xs font-semibold">{t.quotes.currency}</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                      {t.admin.monetization.projectedAnnual}
                    </div>
                    <div className="text-xl sm:text-2xl font-bold font-mono-tabular text-[#0F7B0F] dark:text-[#6CCB5F]">
                      {new Intl.NumberFormat('fr-TN').format(totalAnnual)}{' '}
                      <span className="text-xs font-semibold">{t.quotes.currency}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 p-5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.025] space-y-3">
                <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F]" />
                  <span>{t.admin.monetization.roadmapTitle}</span>
                </h3>
                <ul className="space-y-2.5 text-xs sm:text-sm text-[#3F3F46] dark:text-[#D4D4D8] leading-relaxed">
                  <li>{t.admin.monetization.month1}</li>
                  <li>{t.admin.monetization.month2}</li>
                  <li>{t.admin.monetization.month3}</li>
                </ul>
              </div>
            </div>
          );
        })()}
      </section>

      {/* Official 3D Platform Icon Selector Studio */}
      <AdminIconStudio
        lang={lang}
        activeIconId={activeIconId}
        isFirebaseAdmin={isFirebaseAdmin}
        onSelectIcon={onSelectPlatformIcon}
      />

      {/* Promotional Links, Ad Banners & Copy Studio */}
      <AdminCampaignsStudio
        lang={lang}
        adCampaigns={adCampaigns}
        onAddCampaign={onAddAdCampaign}
        onUpdatePlacement={onUpdateAdPlacement}
      />

      {/* Ntfy Push Notifications & QR Studio */}
      <AdminNtfyStudio lang={lang} t={t} />

      {/* Merchant Compliance Dossier Drawer */}
      {inspectedMerchant && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex justify-end"
          onClick={() => setInspectedMerchantId(null)}
        >
          <div
            className="w-full max-w-md h-full bg-[#F8F9FB] dark:bg-[#242424] border-s border-[#E2E8F0] dark:border-white/[0.1] shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-[#E2E8F0] dark:border-white/[0.08] flex items-center justify-between bg-white/80 dark:bg-[#2C2C2C]/80">
              <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {t.admin.drawerTitle}
              </h3>
              <button
                type="button"
                onClick={() => setInspectedMerchantId(null)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div>
                <h4 className="text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar' ? inspectedMerchant.nameAr : inspectedMerchant.nameFr}
                </h4>
                <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-1">
                  {t.quotes.merchantTypes[inspectedMerchant.type]}
                </p>
              </div>

              <dl className="space-y-3 text-sm border-t border-[#E2E8F0] dark:border-white/[0.08] pt-4">
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">{t.admin.colFiscal}</dt>
                  <dd className="font-mono-tabular font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {inspectedMerchant.matriculeFiscal}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">{t.admin.addressLabel}</dt>
                  <dd className="text-end text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {lang === 'ar' ? inspectedMerchant.districtAr : inspectedMerchant.districtFr} (
                    {getGovernorateLabel(inspectedMerchant.governorateId, lang)})
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">{t.admin.contactLabel}</dt>
                  <dd className="font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]" dir="ltr">
                    {inspectedMerchant.phone}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">{t.admin.joinedLabel}</dt>
                  <dd className="font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {inspectedMerchant.joinedDate}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                    {t.admin.quotesSubmittedLabel}
                  </dt>
                  <dd className="font-mono-tabular font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
                    {quotes.filter((q) => q.merchantId === inspectedMerchant.id).length}
                  </dd>
                </div>
              </dl>

              <div className="border-t border-[#E2E8F0] dark:border-white/[0.08] pt-4 space-y-2">
                <div className="text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {t.admin.specialtiesLabel}
                </div>
                <div className="text-sm text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {inspectedMerchant.specialties
                    .map((id) =>
                      lang === 'ar' ? getBrandById(id)?.arName : getBrandById(id)?.name
                    )
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
            </div>

            <div className="p-5 border-t border-[#E2E8F0] dark:border-white/[0.08] flex items-center gap-2.5 bg-white/80 dark:bg-[#2C2C2C]/80">
              {inspectedMerchant.verificationStatus === 'verified' ? (
                <button
                  type="button"
                  onClick={() => onUpdateVerification(inspectedMerchant.id, 'revoked')}
                  className="flex-1 h-10 rounded-lg text-xs font-semibold border border-[#DC2626]/35 text-[#B91C1C] dark:text-[#F87171] hover:bg-[#DC2626]/10"
                >
                  {t.admin.revokeBtn}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onUpdateVerification(inspectedMerchant.id, 'verified')}
                  className="flex-1 h-10 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t.admin.approveBtn}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onToggleProTier(inspectedMerchant.id)}
                className="h-10 px-4 rounded-lg text-xs font-semibold border border-[#C59B27]/40 text-[#A17C12] dark:text-[#E5BD4B] hover:bg-[#C59B27]/10"
              >
                {t.admin.toggleProBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
