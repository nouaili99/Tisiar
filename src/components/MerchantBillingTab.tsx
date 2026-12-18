import React, { useEffect, useState } from 'react';
import {
  Award,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  BILLING_PLANS,
  BillingPlanSpec,
  getBillingPlanById,
} from '../config/paymentConfig';
import {
  BillingSnapshot,
  getBillingSnapshot,
  getMerchantSubscription,
  subscribeBilling,
  updateEscrowStatus,
} from '../services/billingService';
import { formatTnd } from '../services/marketplaceRepository';
import { Language, Merchant } from '../types/marketplace';
import { D17PaymentModal } from './D17PaymentModal';
import { EscrowStatusTracker } from './EscrowStatusTracker';

interface MerchantBillingTabProps {
  lang: Language;
  merchant: Merchant;
}

export const MerchantBillingTab: React.FC<MerchantBillingTabProps> = ({
  lang,
  merchant,
}) => {
  const [billing, setBilling] = useState<BillingSnapshot>(() => getBillingSnapshot());
  const [selectedPlan, setSelectedPlan] = useState<BillingPlanSpec | null>(null);

  useEffect(() => {
    return subscribeBilling(setBilling);
  }, []);

  const sub = getMerchantSubscription(merchant.id);
  const myPayments = billing.payments.filter((p) => p.merchant_id === merchant.id);
  const myEscrowOrders = billing.escrowOrders.filter((o) => o.merchant_id === merchant.id);

  const tierLabel =
    sub.tier === 'pro'
      ? lang === 'ar'
        ? 'موثّق Pro'
        : 'Vérifié Pro'
      : sub.tier === 'standard'
        ? lang === 'ar'
          ? 'قياسي'
          : 'Standard'
        : lang === 'ar'
          ? 'مجاني (تجريبي)'
          : 'Gratuit (Essai)';

  const statusLabel =
    sub.status === 'active'
      ? lang === 'ar'
        ? 'نشط'
        : 'Actif'
      : sub.status === 'expired'
        ? lang === 'ar'
          ? 'منتهي الصلاحية'
          : 'Expiré'
        : lang === 'ar'
          ? 'موقوف'
          : 'Suspendu';

  const expiryFormatted = new Date(sub.expires_at).toLocaleDateString(
    lang === 'ar' ? 'ar-TN' : 'fr-FR',
    { year: 'numeric', month: 'short', day: 'numeric' }
  );

  return (
    <div className="space-y-6">
      {/* Current Subscription Status Card */}
      <section className="fluent-card rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar'
                ? 'حالة اشتراكك ورصيد النقاط (D17 فقط)'
                : 'Statut d’abonnement & crédits (D17 uniquement)'}
            </h2>
            <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'يتم تفعيل الاشتراكات وشحن النقاط يدويًا عبر الإدارة بعد التحقق من وصل تحويل D17.'
                : 'Les abonnements et crédits sont activés par l’Admin après vérification du reçu D17.'}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-bold shrink-0 ${
              sub.status === 'active'
                ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                : sub.status === 'expired'
                  ? 'text-[#B45309] dark:text-[#FBBF24]'
                  : 'text-[#DC2626] dark:text-[#F87171]'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{statusLabel}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[#E2E8F0] dark:border-white/[0.08]">
          <div className="space-y-1">
            <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {lang === 'ar' ? 'الباقة الحالية' : 'Formule actuelle'}
            </div>
            <div className="text-xl font-bold flex items-center gap-2 text-[#1B1B1B] dark:text-[#F5F5F5]">
              {sub.tier === 'pro' && <Award className="w-5 h-5 text-[#C59B27]" />}
              <span>{tierLabel}</span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {lang === 'ar' ? 'تاريخ انتهاء الصلاحية' : 'Date d’expiration'}
            </div>
            <div className="text-xl font-bold font-mono-tabular flex items-center gap-2 text-[#0369A1] dark:text-[#7DD3FC]">
              <CalendarClock className="w-5 h-5 shrink-0" />
              <span>{expiryFormatted}</span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              {lang === 'ar' ? 'رصيد نقاط كشف الأرقام' : 'Crédits restants'}
            </div>
            <div className="text-xl font-bold font-mono-tabular flex items-center gap-2 text-[#0F7B0F] dark:text-[#6CCB5F]">
              <Coins className="w-5 h-5 shrink-0" />
              <span>
                {sub.credits_balance} {lang === 'ar' ? 'نقطة' : 'crédits'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Plans Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        {BILLING_PLANS.map((plan) => {
          const isPro = plan.id === 'pro_30d';
          const isCurrentTier =
            plan.tierGranted !== undefined &&
            plan.tierGranted === sub.tier &&
            sub.status === 'active';

          return (
            <article
              key={plan.id}
              className={`fluent-card rounded-xl p-5 flex flex-col justify-between gap-4 ${
                isPro ? 'border-[#C59B27]/50 dark:border-[#E5BD4B]/45' : ''
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {lang === 'ar' ? plan.labelAr : plan.labelFr}
                  </h3>
                  {isPro && <Award className="w-4 h-4 text-[#C59B27] dark:text-[#E5BD4B] shrink-0 mt-0.5" />}
                </div>

                <div className="font-mono-tabular">
                  {plan.amountTnd === 0 ? (
                    <span className="text-2xl font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
                      {lang === 'ar' ? 'مجاني' : 'Gratuit'}
                    </span>
                  ) : (
                    <>
                      <span className="text-2xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {plan.amountTnd}
                      </span>{' '}
                      <span className="text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                        {plan.id === 'credits_20'
                          ? lang === 'ar'
                            ? 'د.ت / 20 نقطة'
                            : 'TND / 20 crédits'
                          : lang === 'ar'
                            ? 'د.ت / شهر'
                            : 'TND / mois'}
                      </span>
                    </>
                  )}
                </div>

                <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] leading-relaxed">
                  {lang === 'ar' ? plan.summaryAr : plan.summaryFr}
                </p>

                <ul className="space-y-1.5 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08] text-xs text-[#3F3F46] dark:text-[#D4D4D8]">
                  {(lang === 'ar' ? plan.featuresAr : plan.featuresFr).map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {plan.amountTnd === 0 ? (
                <div className="h-10 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-black/[0.02] dark:bg-white/[0.03] flex items-center justify-center text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {isCurrentTier
                    ? lang === 'ar'
                      ? 'مفعّلة حاليًا'
                      : 'Active'
                    : lang === 'ar'
                      ? 'بالتفعيل اليدوي'
                      : 'Par défaut / Admin'}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setSelectedPlan(plan)}
                  className={
                    isPro
                      ? 'btn-primary w-full h-10 text-xs'
                      : 'btn-secondary w-full h-10 text-xs'
                  }
                >
                  <CreditCard className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {plan.id === 'credits_20'
                      ? lang === 'ar'
                        ? 'شحن 20 نقطة عبر D17'
                        : 'Recharger via D17'
                      : lang === 'ar'
                        ? 'تفعيل / تجديد عبر D17'
                        : 'Payer via D17'}
                  </span>
                </button>
              )}
            </article>
          );
        })}
      </section>

      {/* Incoming Escrow Orders for this Merchant */}
      {myEscrowOrders.length > 0 && (
        <section className="fluent-card rounded-xl p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {lang === 'ar'
              ? 'طلبات البيع المضمون (Escrow D17)'
              : 'Commandes sécurisées Escrow D17'}
          </h3>
          <div className="space-y-4">
            {myEscrowOrders.map((order) => (
              <div
                key={order.id}
                className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.015] dark:bg-white/[0.025] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                  <div className="font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    {order.part_name || order.reference_code || order.id}
                  </div>
                  <div className="font-mono-tabular font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
                    {formatTnd(order.part_price_tnd, lang)}
                  </div>
                </div>
                <EscrowStatusTracker lang={lang} status={order.status} />
                {order.status === 'funds_held' && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => updateEscrowStatus(order.id, 'shipped')}
                      className="btn-primary h-9 min-h-[36px] px-4 text-xs"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'ar' ? 'تأكيد شحن القطعة' : 'Marquer comme expédié'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Merchant D17 Payments History */}
      <section className="fluent-card rounded-xl p-5 sm:p-6 space-y-4">
        <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
          {lang === 'ar' ? 'سجل تحويلات D17 الخاصة بك' : 'Historique de vos paiements D17'}
        </h3>
        {myPayments.length === 0 ? (
          <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
            {lang === 'ar'
              ? 'لم يتم تسجيل أي تحويلات D17 بعد.'
              : 'Aucun paiement D17 soumis pour le moment.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-white/[0.08] text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                  <th className="py-2.5 px-3 text-start font-semibold">
                    {lang === 'ar' ? 'الباقة' : 'Formule'}
                  </th>
                  <th className="py-2.5 px-3 text-start font-semibold">
                    {lang === 'ar' ? 'المرجع' : 'Référence'}
                  </th>
                  <th className="py-2.5 px-3 text-end font-semibold">
                    {lang === 'ar' ? 'المبلغ' : 'Montant'}
                  </th>
                  <th className="py-2.5 px-3 text-end font-semibold">
                    {lang === 'ar' ? 'الحالة' : 'Statut'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-white/[0.06]">
                {myPayments.map((pay) => {
                  const spec = getBillingPlanById(pay.plan_or_pack);
                  return (
                    <tr key={pay.id}>
                      <td className="py-3 px-3 font-medium text-[#1B1B1B] dark:text-[#F5F5F5]">
                        {spec ? (lang === 'ar' ? spec.labelAr : spec.labelFr) : pay.plan_or_pack}
                      </td>
                      <td dir="ltr" className="py-3 px-3 font-mono-tabular text-[#5C5C5C] dark:text-[#A3A3A3]">
                        {pay.reference_number}
                      </td>
                      <td className="py-3 px-3 text-end font-mono-tabular font-semibold">
                        {formatTnd(pay.amount_tnd, lang)}
                      </td>
                      <td className="py-3 px-3 text-end">
                        {pay.status === 'approved' ? (
                          <span className="inline-flex items-center gap-1 text-[#0F7B0F] dark:text-[#6CCB5F] font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {lang === 'ar' ? 'مؤكد' : 'Validé'}
                          </span>
                        ) : pay.status === 'rejected' ? (
                          <span className="inline-flex items-center gap-1 text-[#DC2626] dark:text-[#F87171] font-semibold">
                            <XCircle className="w-3.5 h-3.5" />
                            {lang === 'ar' ? 'مرفوض' : 'Refusé'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#B45309] dark:text-[#FBBF24] font-semibold">
                            <Clock className="w-3.5 h-3.5" />
                            {lang === 'ar' ? 'قيد المراجعة' : 'En attente'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <D17PaymentModal
        lang={lang}
        plan={selectedPlan}
        merchantId={merchant.id}
        merchantName={lang === 'ar' ? merchant.nameAr : merchant.nameFr}
        onClose={() => setSelectedPlan(null)}
      />
    </div>
  );
};
