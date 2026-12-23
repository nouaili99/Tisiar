import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Coins,
  Copy,
  Eye,
  KeyRound,
  Lock,
  MessageCircle,
  Plus,
  Search,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { DIAGNOSTIC_PASS_PACKS, getBillingPlanById } from '../config/paymentConfig';
import { useAppSettings } from '../context/SettingsContext';
import {
  BillingSnapshot,
  DiagnosticPass,
  DiagnosticPolicy,
  EscrowOrderRecord,
  SubscriptionTier,
  adminUpdateSubscription,
  approveD17Payment,
  getBillingSnapshot,
  getMerchantSubscription,
  issueDiagnosticPass,
  loadAndSyncDiagnosticPasses,
  rejectD17Payment,
  revokeDiagnosticPass,
  saveDiagnosticPolicy,
  subscribeBilling,
  updateEscrowStatus,
} from '../services/billingService';
import { sendTestD17NtfyAlert } from '../services/ntfyService';
import { formatTnd } from '../services/marketplaceRepository';
import { Language, Merchant } from '../types/marketplace';
import { EscrowStatusTracker } from './EscrowStatusTracker';

interface AdminSubscriptionsTabProps {
  lang: Language;
  merchants: Merchant[];
  adminEmail: string | null;
  adminToken?: string | null;
}

export const AdminSubscriptionsTab: React.FC<AdminSubscriptionsTabProps> = ({
  lang,
  merchants,
  adminEmail,
  adminToken,
}) => {
  const [billing, setBilling] = useState<BillingSnapshot>(() => getBillingSnapshot());
  const [searchQuery, setSearchQuery] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [testAlertState, setTestAlertState] = useState<{
    loading: boolean;
    msg: string | null;
    ok?: boolean;
  }>({ loading: false, msg: null });
  const [editingCreditsId, setEditingCreditsId] = useState<string | null>(null);
  const [creditsDraft, setCreditsDraft] = useState('');

  // Diagnostic 1-TND Policy & Passes state
  const [diagPolicy, setDiagPolicy] = useState<DiagnosticPolicy>({
    paidModeEnabled: false,
    pricePerDiagnosisTnd: 1,
    freeLaunchDays: 60,
    freeWelcomeQuota: 1,
  });
  const [diagPasses, setDiagPasses] = useState<DiagnosticPass[]>([]);
  const [diagSaving, setDiagSaving] = useState(false);
  const [diagFeedback, setDiagFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [newPassPackId, setNewPassPackId] = useState<'diag_1' | 'diag_5' | 'diag_10'>('diag_1');
  const [newPassBuyerName, setNewPassBuyerName] = useState('');
  const [newPassBuyerPhone, setNewPassBuyerPhone] = useState('');
  const [lastIssuedPass, setLastIssuedPass] = useState<DiagnosticPass | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    return subscribeBilling(setBilling);
  }, []);

  useEffect(() => {
    let active = true;
    const loadDiag = async () => {
      try {
        const res = await fetch('/api/diagnostic/status');
        const data = await res.json();
        if (active && res.ok && data?.policy) {
          setDiagPolicy(data.policy as DiagnosticPolicy);
        }
      } catch {
        // Keep defaults
      }
      if (adminToken) {
        const adminRes = await loadAndSyncDiagnosticPasses(adminToken);
        if (active && adminRes.ok) {
          if (adminRes.policy) setDiagPolicy(adminRes.policy);
          setDiagPasses(adminRes.passes);
        }
      }
    };
    void loadDiag();
    return () => {
      active = false;
    };
  }, [adminToken]);

  const pendingPayments = useMemo(
    () => billing.payments.filter((p) => p.status === 'pending'),
    [billing.payments]
  );

  const buildWhatsappPassHref = (pass: DiagnosticPass) => {
    const cleanPhone = (pass.buyerPhone || '').replace(/[^0-9]/g, '');
    const text =
      lang === 'ar'
        ? `مرحباً ${pass.buyerName || ''}، تم تأكيد الدفع على منصة Texiar ✅\nكود التشخيص الخاص بك: ${pass.code}\nالرصيد: ${pass.remainingCredits} تشخيص\nاستعمله في الموقع أو أرسل /pass ${pass.code} في رسالة خاصة لبوت Texiar Club.`
        : `Bonjour ${pass.buyerName || ''}, paiement Texiar confirmé ✅\nVotre code diagnostic : ${pass.code}\nCrédits : ${pass.remainingCredits}\nUtilisable sur le site ou en DM au bot Texiar Club via /pass ${pass.code}.`;
    return cleanPhone
      ? `https://wa.me/${cleanPhone.startsWith('216') ? cleanPhone : `216${cleanPhone}`}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  const handleCopyPassCode = (code: string) => {
    try {
      void navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSaveDiagPolicy = async (overridePaid?: boolean) => {
    setDiagSaving(true);
    setDiagFeedback(null);
    const nextPolicy: DiagnosticPolicy = {
      ...diagPolicy,
      paidModeEnabled: overridePaid !== undefined ? overridePaid : diagPolicy.paidModeEnabled,
    };
    const res = await saveDiagnosticPolicy(nextPolicy, adminToken);
    setDiagSaving(false);
    if (res.ok && res.policy) {
      setDiagPolicy(res.policy);
      setDiagFeedback({
        ok: true,
        msg: res.policy.paidModeEnabled
          ? lang === 'ar'
            ? `تم تفعيل الدفع (${res.policy.pricePerDiagnosisTnd} د.ت/تشخيص) بنجاح!`
            : `Mode payant (${res.policy.pricePerDiagnosisTnd} TND/diag) activé !`
          : lang === 'ar'
            ? 'تم ضبط التشخيص الذكي على الوضع المجاني لفترة الانطلاقة.'
            : 'Diagnostic IA réglé en mode gratuit (lancement).',
      });
    } else {
      setDiagFeedback({
        ok: false,
        msg:
          lang === 'ar'
            ? 'يرجى ربط جلسة الإدارة (Google Admin) لحفظ إعدادات الخادم.'
            : 'Connectez votre session Admin Google pour enregistrer sur le serveur.',
      });
    }
  };

  const handleIssueManualPass = async () => {
    const spec = getBillingPlanById(newPassPackId);
    const credits = spec?.creditsAdded || 1;
    const amountTnd = spec?.amountTnd || 1;
    setDiagSaving(true);
    setDiagFeedback(null);
    const res = await issueDiagnosticPass(
      {
        credits,
        amountTnd,
        buyerName: newPassBuyerName.trim() || undefined,
        buyerPhone: newPassBuyerPhone.trim() || undefined,
      },
      adminToken
    );
    setDiagSaving(false);
    if (res.ok && res.pass) {
      setLastIssuedPass(res.pass);
      if (res.passes) setDiagPasses(res.passes);
      setNewPassBuyerName('');
      setNewPassBuyerPhone('');
      setDiagFeedback({
        ok: true,
        msg:
          lang === 'ar'
            ? `تم إصدار الكود ${res.pass.code} (${res.pass.totalCredits} تشخيص).`
            : `Code ${res.pass.code} créé (${res.pass.totalCredits} diag).`,
      });
    } else {
      setDiagFeedback({
        ok: false,
        msg:
          lang === 'ar'
            ? 'تعذّر إصدار الكود — تأكد من تسجيل الدخول كمدير.'
            : 'Impossible de créer le code — vérifiez la session Admin.',
      });
    }
  };

  const handleApproveD17 = async (pay: BillingSnapshot['payments'][number]) => {
    const isDiagPack = pay.plan_or_pack.startsWith('diag_');
    await approveD17Payment(pay.id, adminEmail || 'admin');
    if (isDiagPack) {
      const spec = getBillingPlanById(pay.plan_or_pack);
      const credits = spec?.creditsAdded || (pay.amount_tnd >= 10 ? 10 : pay.amount_tnd >= 5 ? 5 : 1);
      const buyerPhone = pay.merchant_id.startsWith('diag-')
        ? pay.merchant_id.slice(5)
        : undefined;
      const issued = await issueDiagnosticPass(
        {
          credits,
          amountTnd: pay.amount_tnd || credits,
          buyerName: pay.merchant_name,
          buyerPhone,
          sourcePaymentId: pay.id,
        },
        adminToken
      );
      if (issued.ok && issued.pass) {
        setLastIssuedPass(issued.pass);
        if (issued.passes) setDiagPasses(issued.passes);
      }
    }
  };

  const filteredMerchants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return merchants;
    return merchants.filter((m) =>
      `${m.nameAr} ${m.nameFr} ${m.phone} ${m.governorateId}`.toLowerCase().includes(q)
    );
  }, [merchants, searchQuery]);

  const handleTestNtfy = async () => {
    setTestAlertState({ loading: true, msg: null });
    const res = await sendTestD17NtfyAlert();
    setTestAlertState({
      loading: false,
      ok: res.ok,
      msg: res.ok
        ? lang === 'ar'
          ? 'تم إرسال تنبيه الاختبار بنجاح إلى هاتفك!'
          : 'Alerte de test ntfy envoyée avec succès !'
        : lang === 'ar'
          ? `تم حفظ التنبيه داخليًا (ntfy: ${res.error || 'تحقق من اسم القناة'})`
          : `Alerte locale ok (ntfy : ${res.error || 'vérifiez le topic'})`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header + Test ntfy Alert */}
      <section className="fluent-card rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {lang === 'ar'
              ? 'الاشتراكات وتأكيد تحويلات D17'
              : 'Abonnements & validations D17'}
          </h2>
          <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
            {lang === 'ar'
              ? 'تحقق من وصول المبلغ على تطبيق D17 ثم اضغط «تأكيد وتفعيل 30 يوم».'
              : 'Vérifiez la réception sur D17 puis validez pour activer 30 jours.'}
          </p>
        </div>
        <button
          type="button"
          disabled={testAlertState.loading}
          onClick={handleTestNtfy}
          className="btn-primary h-10 px-4 text-xs shrink-0 disabled:opacity-60"
        >
          <Bell className="w-3.5 h-3.5" />
          <span>
            {testAlertState.loading
              ? '...'
              : lang === 'ar'
                ? 'Test ntfy Alert'
                : 'Test ntfy Alert'}
          </span>
        </button>
      </section>

      {testAlertState.msg && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-semibold border ${
            testAlertState.ok
              ? 'bg-[#0F7B0F]/10 border-[#0F7B0F]/25 text-[#0F7B0F] dark:text-[#6CCB5F]'
              : 'bg-[#D97706]/10 border-[#D97706]/25 text-[#92400E] dark:text-[#FDE68A]'
          }`}
        >
          {testAlertState.msg}
        </div>
      )}

      {/* Pending D17 Payments Queue */}
      <section className="fluent-card rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {lang === 'ar'
              ? `طلبات دفع D17 المعلقة (${pendingPayments.length})`
              : `Paiements D17 en attente (${pendingPayments.length})`}
          </h3>
        </div>

        {pendingPayments.length === 0 ? (
          <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
            {lang === 'ar'
              ? 'لا توجد تحويلات D17 معلقة حاليًا.'
              : 'Aucun paiement D17 en attente de validation.'}
          </p>
        ) : (
          <div className="space-y-3">
            {pendingPayments.map((pay) => {
              const plan = getBillingPlanById(pay.plan_or_pack);
              const isCredits = pay.plan_or_pack === 'credits_20';
              return (
                <div
                  key={pay.id}
                  className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-black/[0.015] dark:bg-white/[0.025] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {pay.merchant_name || pay.merchant_id}
                      </span>
                      <span className="text-xs font-semibold text-[#0369A1] dark:text-[#7DD3FC]">
                        {plan ? (lang === 'ar' ? plan.labelAr : plan.labelFr) : pay.plan_or_pack}
                      </span>
                      <span className="text-xs font-mono-tabular font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
                        {formatTnd(pay.amount_tnd, lang)}
                      </span>
                    </div>
                    <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        {lang === 'ar' ? 'مرجع العملية:' : 'Réf :'}{' '}
                        <strong dir="ltr" className="font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                          {pay.reference_number}
                        </strong>
                      </span>
                      {pay.receipt_url && (
                        <button
                          type="button"
                          onClick={() => setLightboxUrl(pay.receipt_url!)}
                          className="inline-flex items-center gap-1 text-[#0369A1] dark:text-[#7DD3FC] font-semibold hover:underline cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'معاينة الوصل' : 'Voir le reçu'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleApproveD17(pay)}
                      className="btn-primary h-9 min-h-[36px] px-3.5 text-xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {pay.plan_or_pack.startsWith('diag_')
                          ? lang === 'ar'
                            ? 'تأكيد وإصدار كود التشخيص'
                            : 'Valider & générer le code'
                          : isCredits
                            ? lang === 'ar'
                              ? 'تأكيد وشحن +20 نقطة'
                              : 'Valider +20 crédits'
                            : lang === 'ar'
                              ? 'تأكيد وتفعيل 30 يوم'
                              : 'Valider & activer 30j'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => rejectD17Payment(pay.id, adminEmail || 'admin')}
                      className="btn-secondary h-9 min-h-[36px] px-3 text-xs text-[#B91C1C] dark:text-[#FCA5A5]"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'رفض' : 'Refuser'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Diagnostic Monetization & 1-TND Prepaid D17 Pass Codes */}
      <section className="fluent-card rounded-xl p-5 sm:p-6 space-y-5 border-[#0067C0]/20 dark:border-[#4CC2FF]/20">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
              <Sparkles className="w-4 h-4" />
              <span>
                {lang === 'ar'
                  ? 'تسعير مشخّص الأعطال الذكي (مجاني الآن ← 1 د.ت لاحقاً)'
                  : 'Monétisation Diagnostic IA (Gratuit lancement → 1 TND)'}
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {diagPolicy.paidModeEnabled
                ? lang === 'ar'
                  ? `الوضع المدفوع مُفعّل (${diagPolicy.pricePerDiagnosisTnd} د.ت / تشخيص)`
                  : `Mode Payant Actif (${diagPolicy.pricePerDiagnosisTnd} TND / diagnostic)`
                : lang === 'ar'
                  ? `فترة الانطلاقة المجانية (${diagPolicy.freeLaunchDays} يوماً)`
                  : `Lancement Gratuit Actif (${diagPolicy.freeLaunchDays} jours)`}
            </h3>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'ابدأ الآن مجاناً لمدة شهرين لبناء العادة، وعند الجاهزية حوّل الزر أدناه ليصبح التشخيص بـ 1 د.ت عبر أكواد D17 (تعمل على الموقع وبوت Texiar Club).'
                : 'Restez gratuit pendant 2 mois pour l’adoption, puis basculez en 1 clic vers le tarif de 1 TND par code prépayé D17.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={diagSaving}
              onClick={() => void handleSaveDiagPolicy(!diagPolicy.paidModeEnabled)}
              className={`h-10 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                diagPolicy.paidModeEnabled
                  ? 'bg-[#0F7B0F] text-white hover:bg-[#0C660C]'
                  : 'bg-[#0067C0] text-white hover:bg-[#00559E]'
              }`}
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {diagPolicy.paidModeEnabled
                  ? lang === 'ar'
                    ? 'إرجاع للوضع المجاني'
                    : 'Revenir en gratuit'
                  : lang === 'ar'
                    ? 'تفعيل التعريفة (1 د.ت) الآن'
                    : 'Activer tarif 1 TND'}
              </span>
            </button>
          </div>
        </div>

        {/* Policy numeric parameters */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-black/[0.02] dark:bg-white/[0.03] border border-[#E2E8F0] dark:border-white/[0.08]">
          <div>
            <label className="block text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3] mb-1">
              {lang === 'ar' ? 'سعر التشخيص (د.ت)' : 'Prix / diag (TND)'}
            </label>
            <input
              type="number"
              min={0.5}
              max={100}
              step={0.5}
              value={diagPolicy.pricePerDiagnosisTnd}
              onChange={(e) =>
                setDiagPolicy((p) => ({
                  ...p,
                  pricePerDiagnosisTnd: Math.max(0.5, Number(e.target.value) || 1),
                }))
              }
              className="w-full h-9 px-2.5 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3] mb-1">
              {lang === 'ar' ? 'مدة الانطلاقة المجانية (يوم)' : 'Jours gratuits lancement'}
            </label>
            <input
              type="number"
              min={0}
              max={365}
              value={diagPolicy.freeLaunchDays}
              onChange={(e) =>
                setDiagPolicy((p) => ({
                  ...p,
                  freeLaunchDays: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                }))
              }
              className="w-full h-9 px-2.5 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3] mb-1">
              {lang === 'ar' ? 'تجارب ترحيبية عند الدفع' : 'Essais offerts (mode payant)'}
            </label>
            <input
              type="number"
              min={0}
              max={10}
              value={diagPolicy.freeWelcomeQuota}
              onChange={(e) =>
                setDiagPolicy((p) => ({
                  ...p,
                  freeWelcomeQuota: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                }))
              }
              className="w-full h-9 px-2.5 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E]"
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              disabled={diagSaving}
              onClick={() => void handleSaveDiagPolicy()}
              className="btn-secondary w-full h-9 min-h-[36px] text-xs"
            >
              {lang === 'ar' ? 'حفظ الإعدادات' : 'Enregistrer'}
            </button>
          </div>
        </div>

        {diagFeedback && (
          <div
            className={`rounded-lg px-3.5 py-2.5 text-xs font-semibold border ${
              diagFeedback.ok
                ? 'bg-[#0F7B0F]/10 border-[#0F7B0F]/25 text-[#0F7B0F] dark:text-[#6CCB5F]'
                : 'bg-[#B91C1C]/10 border-[#B91C1C]/25 text-[#B91C1C] dark:text-[#FCA5A5]'
            }`}
          >
            {diagFeedback.msg}
          </div>
        )}

        {lastIssuedPass && (
          <div className="p-4 rounded-xl bg-[#0F7B0F]/10 border border-[#0F7B0F]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
                {lang === 'ar' ? 'كود تشخيص جاهز للإرسال:' : 'Code diagnostic prêt à envoyer :'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span dir="ltr" className="text-base font-mono-tabular font-extrabold text-[#1B1B1B] dark:text-white">
                  {lastIssuedPass.code}
                </span>
                <span className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                  ({lastIssuedPass.remainingCredits}/{lastIssuedPass.totalCredits}{' '}
                  {lang === 'ar' ? 'تشخيص' : 'diag'})
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopyPassCode(lastIssuedPass.code)}
                className="btn-secondary h-9 min-h-[36px] px-3 text-xs"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>
                  {copiedCode === lastIssuedPass.code
                    ? lang === 'ar'
                      ? 'تم النسخ!'
                      : 'Copié !'
                    : lang === 'ar'
                      ? 'نسخ الكود'
                      : 'Copier'}
                </span>
              </button>
              <a
                href={buildWhatsappPassHref(lastIssuedPass)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary h-9 min-h-[36px] px-3 text-xs"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'إرسال عبر واتساب' : 'Envoyer WhatsApp'}</span>
              </a>
            </div>
          </div>
        )}

        {/* Quick Pass Code Generator */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3] mb-1">
              {lang === 'ar' ? 'الباقة' : 'Pack'}
            </label>
            <select
              value={newPassPackId}
              onChange={(e) =>
                setNewPassPackId(e.target.value as 'diag_1' | 'diag_5' | 'diag_10')
              }
              className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E]"
            >
              {DIAGNOSTIC_PASS_PACKS.map((pack) => (
                <option key={pack.id} value={pack.id}>
                  {lang === 'ar' ? pack.labelAr : pack.labelFr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3] mb-1">
              {lang === 'ar' ? 'اسم الحريف (اختياري)' : 'Nom client (optionnel)'}
            </label>
            <input
              type="text"
              value={newPassBuyerName}
              onChange={(e) => setNewPassBuyerName(e.target.value)}
              placeholder={lang === 'ar' ? 'مثلاً: سامي' : 'Ex : Sami'}
              className="w-full h-9 px-2.5 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3] mb-1">
              {lang === 'ar' ? 'هاتف واتساب (اختياري)' : 'Téléphone WhatsApp'}
            </label>
            <input
              type="text"
              dir="ltr"
              value={newPassBuyerPhone}
              onChange={(e) => setNewPassBuyerPhone(e.target.value)}
              placeholder="20 000 000"
              className="w-full h-9 px-2.5 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E]"
            />
          </div>
          <button
            type="button"
            disabled={diagSaving}
            onClick={() => void handleIssueManualPass()}
            className="btn-primary h-9 min-h-[36px] px-3 text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'إصدار كود TXR' : 'Créer un code TXR'}</span>
          </button>
        </div>

        {/* Issued Passes Table */}
        {diagPasses.length > 0 && (
          <div className="overflow-x-auto border border-[#E2E8F0] dark:border-white/[0.08] rounded-xl">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-white/[0.08] text-[#5C5C5C] dark:text-[#A3A3A3] bg-black/[0.02] dark:bg-white/[0.02]">
                  <th className="py-2.5 px-3 text-start font-semibold">Code</th>
                  <th className="py-2.5 px-3 text-start font-semibold">
                    {lang === 'ar' ? 'العميل' : 'Client'}
                  </th>
                  <th className="py-2.5 px-3 text-center font-semibold">
                    {lang === 'ar' ? 'الرصيد' : 'Crédits'}
                  </th>
                  <th className="py-2.5 px-3 text-center font-semibold">
                    {lang === 'ar' ? 'الحالة' : 'Statut'}
                  </th>
                  <th className="py-2.5 px-3 text-end font-semibold">
                    {lang === 'ar' ? 'إجراءات' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-white/[0.06]">
                {diagPasses.slice(0, 25).map((p) => (
                  <tr key={p.code}>
                    <td dir="ltr" className="py-2.5 px-3 font-mono-tabular font-bold text-[#1B1B1B] dark:text-white">
                      {p.code}
                    </td>
                    <td className="py-2.5 px-3 text-[#5C5C5C] dark:text-[#A3A3A3]">
                      {p.buyerName || p.buyerPhone || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono-tabular font-bold">
                      {p.remainingCredits} / {p.totalCredits}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          p.status === 'active'
                            ? 'bg-[#0F7B0F]/12 text-[#0F7B0F] dark:text-[#6CCB5F]'
                            : p.status === 'revoked'
                              ? 'bg-[#B91C1C]/12 text-[#B91C1C] dark:text-[#FCA5A5]'
                              : 'bg-black/10 dark:bg-white/10 text-[#5C5C5C] dark:text-[#A3A3A3]'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyPassCode(p.code)}
                          className="btn-secondary !min-h-[28px] !px-2 !py-0.5 !rounded text-[11px]"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <a
                          href={buildWhatsappPassHref(p)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-secondary !min-h-[28px] !px-2 !py-0.5 !rounded text-[11px]"
                        >
                          <MessageCircle className="w-3 h-3 text-[#0F7B0F]" />
                        </a>
                        {p.status === 'active' && (
                          <button
                            type="button"
                            onClick={async () => {
                              const rev = await revokeDiagnosticPass(p.code, adminToken);
                              if (rev.ok && rev.passes) setDiagPasses(rev.passes);
                            }}
                            className="btn-secondary !min-h-[28px] !px-2 !py-0.5 !rounded text-[11px] text-[#B91C1C]"
                          >
                            {lang === 'ar' ? 'إلغاء' : 'Révoquer'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Full Merchants Manual Controls Table */}
      <section className="fluent-card rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#E2E8F0] dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {lang === 'ar'
              ? 'إدارة اشتراكات التجار يدويًا'
              : 'Gestion manuelle des abonnements vendeurs'}
          </h3>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#71717A] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === 'ar' ? 'ابحث باسم التاجر...' : 'Rechercher...'}
              className="w-full h-9 ps-9 pe-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-white/[0.08] text-xs text-[#5C5C5C] dark:text-[#A3A3A3] bg-black/[0.02] dark:bg-white/[0.02]">
                <th className="py-3 px-4 text-start font-semibold">
                  {lang === 'ar' ? 'التاجر' : 'Vendeur'}
                </th>
                <th className="py-3 px-3 text-start font-semibold">
                  {lang === 'ar' ? 'الباقة' : 'Formule'}
                </th>
                <th className="py-3 px-3 text-start font-semibold">
                  {lang === 'ar' ? 'الانتهاء' : 'Expiration'}
                </th>
                <th className="py-3 px-3 text-center font-semibold">
                  {lang === 'ar' ? 'النقاط' : 'Crédits'}
                </th>
                <th className="py-3 px-4 text-end font-semibold">
                  {lang === 'ar' ? 'إجراءات يدوية' : 'Actions'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-white/[0.06]">
              {filteredMerchants.slice(0, 60).map((m) => {
                const sub = getMerchantSubscription(m.id);
                const isEditingCredits = editingCreditsId === m.id;
                return (
                  <tr key={m.id} className="hover:bg-black/[0.015] dark:hover:bg-white/[0.02]">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {lang === 'ar' ? m.nameAr : m.nameFr}
                      </div>
                      <div className="text-[11px] font-mono-tabular text-[#6B7280] dark:text-[#9CA3AF]">
                        {sub.status === 'suspended'
                          ? lang === 'ar'
                            ? 'موقوف'
                            : 'Suspendu'
                          : sub.status === 'expired'
                            ? lang === 'ar'
                              ? 'منتهي'
                              : 'Expiré'
                            : lang === 'ar'
                              ? 'نشط'
                              : 'Actif'}
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <select
                        value={sub.tier}
                        onChange={(e) =>
                          adminUpdateSubscription(m.id, {
                            tier: e.target.value as SubscriptionTier,
                            status: 'active',
                          })
                        }
                        className="h-8 px-2 text-xs font-semibold rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E]"
                      >
                        <option value="trial">trial</option>
                        <option value="standard">standard</option>
                        <option value="pro">pro</option>
                      </select>
                    </td>

                    <td className="py-3 px-3 font-mono-tabular text-xs text-[#5C5C5C] dark:text-[#A3A3A3] whitespace-nowrap">
                      {new Date(sub.expires_at).toLocaleDateString(
                        lang === 'ar' ? 'ar-TN' : 'fr-FR'
                      )}
                    </td>

                    <td className="py-3 px-3 text-center">
                      {isEditingCredits ? (
                        <div className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            value={creditsDraft}
                            onChange={(e) => setCreditsDraft(e.target.value)}
                            className="w-14 h-7 px-1.5 text-xs font-mono-tabular text-center rounded border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              adminUpdateSubscription(m.id, {
                                creditsBalance: Number(creditsDraft) || 0,
                              });
                              setEditingCreditsId(null);
                            }}
                            className="btn-primary !min-h-[28px] !px-2 !py-0.5 !rounded text-[11px]"
                          >
                            OK
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCreditsId(m.id);
                            setCreditsDraft(String(sub.credits_balance));
                          }}
                          className="font-mono-tabular font-bold text-[#0369A1] dark:text-[#7DD3FC] hover:underline cursor-pointer"
                        >
                          {sub.credits_balance}
                        </button>
                      )}
                    </td>

                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            adminUpdateSubscription(m.id, {
                              addDays: 30,
                              status: 'active',
                            })
                          }
                          className="btn-secondary !min-h-[30px] !px-2.5 !py-1 !rounded-lg text-[11px]"
                        >
                          <Plus className="w-3 h-3" />
                          <span>{lang === 'ar' ? '+30 يوم' : '+30j'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            adminUpdateSubscription(m.id, {
                              status: sub.status === 'suspended' ? 'active' : 'suspended',
                            })
                          }
                          className="btn-secondary !min-h-[30px] !px-2.5 !py-1 !rounded-lg text-[11px]"
                        >
                          {sub.status === 'suspended' ? (
                            <>
                              <ShieldCheck className="w-3 h-3 text-[#0F7B0F]" />
                              <span>{lang === 'ar' ? 'تفعيل' : 'Activer'}</span>
                            </>
                          ) : (
                            <>
                              <ShieldOff className="w-3 h-3 text-[#B91C1C]" />
                              <span>{lang === 'ar' ? 'إيقاف' : 'Suspendre'}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="relative max-w-2xl w-full" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="absolute -top-10 end-0 text-white inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>{lang === 'ar' ? 'إغلاق' : 'Fermer'}</span>
            </button>
            <img
              src={lightboxUrl}
              alt="D17 Receipt"
              className="w-full max-h-[80vh] object-contain rounded-xl bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};

interface AdminEscrowTabProps {
  lang: Language;
}

export const AdminEscrowTab: React.FC<AdminEscrowTabProps> = ({ lang }) => {
  const [billing, setBilling] = useState<BillingSnapshot>(() => getBillingSnapshot());
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  useEffect(() => {
    return subscribeBilling(setBilling);
  }, []);

  const orders = billing.escrowOrders;

  const stats = useMemo(() => {
    let earnedCommission = 0;
    let heldVolume = 0;
    let awaitingCount = 0;

    orders.forEach((o: EscrowOrderRecord) => {
      if (o.status === 'completed_released') {
        earnedCommission += o.platform_fee_tnd;
      } else if (o.status === 'funds_held' || o.status === 'shipped') {
        heldVolume += o.total_paid_tnd;
      } else if (o.status === 'awaiting_payment') {
        awaitingCount += 1;
      }
    });

    return {
      earnedCommission: Math.round(earnedCommission * 100) / 100,
      heldVolume: Math.round(heldVolume * 100) / 100,
      awaitingCount,
    };
  }, [orders]);

  const { settings: liveSettings } = useAppSettings();
  return (
    <div className="space-y-6">
      {/* Commission Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="fluent-card rounded-xl p-5 space-y-1">
          <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            {lang === 'ar'
              ? `إجمالي العمولات المحققة (${liveSettings.escrow_fee_percent}%)`
              : `Commissions gagnées (${liveSettings.escrow_fee_percent}%)`}
          </div>
          <div className="text-2xl font-bold font-mono-tabular text-[#0F7B0F] dark:text-[#6CCB5F] flex items-center gap-2">
            <Coins className="w-5 h-5" />
            <span>{stats.earnedCommission.toFixed(2)} TND</span>
          </div>
        </div>

        <div className="fluent-card rounded-xl p-5 space-y-1">
          <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            {lang === 'ar' ? 'المبالغ المؤمّنة حاليًا' : 'Fonds actuellement sécurisés'}
          </div>
          <div className="text-2xl font-bold font-mono-tabular text-[#0369A1] dark:text-[#7DD3FC] flex items-center gap-2">
            <Lock className="w-5 h-5" />
            <span>{stats.heldVolume.toFixed(2)} TND</span>
          </div>
        </div>

        <div className="fluent-card rounded-xl p-5 space-y-1">
          <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
            {lang === 'ar' ? 'بانتظار تأكيد D17' : 'En attente de confirmation D17'}
          </div>
          <div className="text-2xl font-bold font-mono-tabular text-[#B45309] dark:text-[#FBBF24]">
            {stats.awaitingCount}
          </div>
        </div>
      </section>

      {/* Escrow Orders Queue */}
      <section className="fluent-card rounded-xl p-5 sm:p-6 space-y-4">
        <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
          {lang === 'ar'
            ? `جميع طلبات الوساطة والشراء المضمون (${orders.length})`
            : `Toutes les commandes Escrow (${orders.length})`}
        </h3>

        {orders.length === 0 ? (
          <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
            {lang === 'ar'
              ? 'لا توجد طلبات شراء مضمون (Escrow) مسجلة بعد.'
              : 'Aucune commande Escrow enregistrée pour le moment.'}
          </p>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => (
              <article
                key={order.id}
                className="p-4 sm:p-5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-black/[0.015] dark:bg-white/[0.025] space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {order.part_name || order.reference_code || order.offer_id}
                      </span>
                      <span className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                        · {order.merchant_name || order.merchant_id}
                      </span>
                    </div>
                    <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span dir="ltr" className="font-mono-tabular">
                        {order.buyer_phone}
                      </span>
                      {order.buyer_d17_ref && (
                        <span>
                          D17 Ref:{' '}
                          <strong dir="ltr" className="font-mono-tabular text-[#1B1B1B] dark:text-[#F5F5F5]">
                            {order.buyer_d17_ref}
                          </strong>
                        </span>
                      )}
                      {order.buyer_receipt_url && (
                        <button
                          type="button"
                          onClick={() => setLightboxUrl(order.buyer_receipt_url!)}
                          className="inline-flex items-center gap-1 text-[#0369A1] dark:text-[#7DD3FC] font-semibold hover:underline cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'الوصل' : 'Reçu'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="sm:text-end font-mono-tabular space-y-0.5 shrink-0">
                    <div className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                      {order.total_paid_tnd.toFixed(2)} TND
                    </div>
                    <div className="text-[11px] text-[#0F7B0F] dark:text-[#6CCB5F] font-semibold">
                      {lang === 'ar'
                        ? `عمولة: ${order.platform_fee_tnd.toFixed(2)} TND`
                        : `Frais : ${order.platform_fee_tnd.toFixed(2)} TND`}
                    </div>
                  </div>
                </div>

                <EscrowStatusTracker lang={lang} status={order.status} />

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08]">
                  {order.status === 'awaiting_payment' && (
                    <button
                      type="button"
                      onClick={() => updateEscrowStatus(order.id, 'funds_held')}
                      className="btn-primary h-9 min-h-[36px] px-3.5 text-xs"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'ar'
                          ? 'تأكيد استلام D17 (حجز المبلغ)'
                          : 'Confirmer réception D17'}
                      </span>
                    </button>
                  )}

                  {order.status === 'funds_held' && (
                    <button
                      type="button"
                      onClick={() => updateEscrowStatus(order.id, 'shipped')}
                      className="btn-primary h-9 min-h-[36px] px-3.5 text-xs"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'تحديد كـ تم الشحن' : 'Marquer expédié'}</span>
                    </button>
                  )}

                  {order.status === 'shipped' && (
                    <button
                      type="button"
                      onClick={() => updateEscrowStatus(order.id, 'completed_released')}
                      className="btn-primary h-9 min-h-[36px] px-3.5 text-xs"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'ar'
                          ? 'تأكد الاستلام — تحويل للتاجر'
                          : 'Libérer les fonds'}
                      </span>
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="relative max-w-2xl w-full" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="absolute -top-10 end-0 text-white inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>{lang === 'ar' ? 'إغلاق' : 'Fermer'}</span>
            </button>
            <img
              src={lightboxUrl}
              alt="Escrow Receipt"
              className="w-full max-h-[80vh] object-contain rounded-xl bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};
