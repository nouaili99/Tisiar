import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Coins,
  Eye,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  ShieldOff,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { getBillingPlanById } from '../config/paymentConfig';
import { useAppSettings } from '../context/SettingsContext';
import {
  BillingSnapshot,
  EscrowOrderRecord,
  SubscriptionTier,
  adminUpdateSubscription,
  approveD17Payment,
  getBillingSnapshot,
  getMerchantSubscription,
  rejectD17Payment,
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
}

export const AdminSubscriptionsTab: React.FC<AdminSubscriptionsTabProps> = ({
  lang,
  merchants,
  adminEmail,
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

  useEffect(() => {
    return subscribeBilling(setBilling);
  }, []);

  const pendingPayments = useMemo(
    () => billing.payments.filter((p) => p.status === 'pending'),
    [billing.payments]
  );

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
                      onClick={() => void approveD17Payment(pay.id, adminEmail || 'admin')}
                      className="btn-primary h-9 min-h-[36px] px-3.5 text-xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {isCredits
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
