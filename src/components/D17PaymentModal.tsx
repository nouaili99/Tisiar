import React, { useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  MessageCircle,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { BillingPlanSpec } from '../config/appConfig';
import { getTelegramUrl, getWhatsAppUrl, useAppSettings } from '../context/SettingsContext';
import { submitD17Payment } from '../services/billingService';
import { Language } from '../types/marketplace';

interface D17PaymentModalProps {
  lang: Language;
  plan: BillingPlanSpec | null;
  merchantId: string;
  merchantName: string;
  onClose: () => void;
  onSubmitted?: (alertSent: boolean) => void;
}

const MAX_RECEIPT_BYTES = 3 * 1024 * 1024;

export const D17PaymentModal: React.FC<D17PaymentModalProps> = ({
  lang,
  plan,
  merchantId,
  merchantName,
  onClose,
  onSubmitted,
}) => {
  const { settings } = useAppSettings();
  const d17PhoneDisplay =
    settings.admin_d17_phone || (lang === 'ar' ? 'يُضبط من إعدادات الإدارة' : 'À configurer (Admin)');
  const edinarCardDisplay =
    settings.admin_edinar_card || (lang === 'ar' ? 'يُضبط من إعدادات الإدارة' : 'À configurer (Admin)');
  const accountNameDisplay = settings.admin_account_name || "Qit'a TN - Admin";

  const [referenceNumber, setReferenceNumber] = useState('');
  const [receiptUrl, setReceiptUrl] = useState<string | undefined>(undefined);
  const [copiedField, setCopiedField] = useState<'phone' | 'card' | 'amount' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedState, setSubmittedState] = useState<{ alertSent: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!plan || plan.amountTnd <= 0) return null;

  const handleCopy = (field: 'phone' | 'card' | 'amount', value: string) => {
    try {
      void navigator.clipboard?.writeText(value);
    } catch {
      // Ignore clipboard failures
    }
    setCopiedField(field);
    setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 1800);
  };

  const handleFileChange = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg(
        lang === 'ar' ? 'يرجى اختيار صورة صالحة للوصل.' : 'Veuillez choisir une image valide.'
      );
      return;
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      setErrorMsg(
        lang === 'ar' ? 'حجم الصورة يجب ألا يتجاوز 3 ميجابايت.' : 'Image maximale : 3 Mo.'
      );
      return;
    }
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReceiptUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedRef = referenceNumber.trim();
    if (trimmedRef.length < 4) {
      setErrorMsg(
        lang === 'ar'
          ? 'يرجى إدخال رقم العملية (Reference) من وصل D17.'
          : 'Veuillez saisir le numéro de référence D17.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const planKey = plan.id as 'standard_30d' | 'pro_30d' | 'credits_20';
      const result = await submitD17Payment({
        merchantId,
        merchantName,
        planOrPack: planKey,
        referenceNumber: trimmedRef,
        receiptUrl,
      });
      setSubmittedState({ alertSent: result.alertSent });
      onSubmitted?.(result.alertSent);
    } catch {
      setErrorMsg(
        lang === 'ar'
          ? 'حدث خطأ أثناء حفظ الطلب، حاول مجددًا.'
          : 'Erreur lors de l’enregistrement.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg my-auto fluent-card rounded-2xl bg-white dark:bg-[#242424] p-5 sm:p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-4">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar' ? 'الدفع عبر D17 فقط' : 'Paiement D17 uniquement'}
            </h2>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5">
              {lang === 'ar' ? plan.labelAr : plan.labelFr} · {plan.amountTnd} TND
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
            className="btn-icon-ghost !min-w-8 !min-h-8 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {submittedState ? (
          <div className="py-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#0F7B0F]/12 text-[#0F7B0F] dark:text-[#6CCB5F] mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar'
                  ? 'تم إرسال وصل الدفع (قيد المراجعة)'
                  : 'Reçu transmis (En attente de validation)'}
              </h3>
              <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] leading-relaxed">
                {lang === 'ar'
                  ? 'تم حفظ طلبك وإرسال إشعار فوري إلى الإدارة للتحقق من التحويل وتفعيل الباقة.'
                  : 'Votre paiement a été enregistré et une alerte instantanée a été envoyée à l’Admin.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {(() => {
                const msg = [
                  "إشعار تحويل D17 جديد — قطعة تونس (Qit'a TN)",
                  `التاجر: ${merchantName}`,
                  `الباقة: ${plan.labelAr}`,
                  `المبلغ: ${plan.amountTnd} د.ت`,
                  `رقم العملية (Ref): ${referenceNumber.trim()}`,
                ].join('\n');
                return (
                  <>
                    <a
                      href={getWhatsAppUrl(settings.whatsapp_number, msg)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-10 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 bg-gradient-to-b from-[#22C55E] to-[#15803D] hover:from-[#16A34A] hover:to-[#166534] text-white"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {lang === 'ar' ? 'أرسل التأكيد عبر واتساب' : 'Confirmer via WhatsApp'}
                      </span>
                    </a>
                    <a
                      href={getTelegramUrl(settings.telegram_handle, msg)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-crystal-soft h-10 px-4 rounded-xl text-xs inline-flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {lang === 'ar'
                          ? `تليغرام ${settings.telegram_handle}`
                          : `Telegram ${settings.telegram_handle}`}
                      </span>
                    </a>
                  </>
                );
              })()}
              <button type="button" onClick={onClose} className="btn-primary h-10 px-6 text-xs">
                {lang === 'ar' ? 'حسنًا' : 'Fermer'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* D17 Receiver Details with one-click copy */}
            <div className="rounded-xl border border-[#0EA5E9]/25 dark:border-[#7DD3FC]/25 bg-[#0EA5E9]/[0.05] dark:bg-[#38BDF8]/[0.07] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0369A1] dark:text-[#BAE6FD]">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'ar'
                    ? `حساب الاستقبال الرسمي: ${accountNameDisplay}`
                    : `Compte officiel : ${accountNameDisplay}`}
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 rounded-lg bg-white/80 dark:bg-[#1E1E20] border border-[#E2E8F0] dark:border-white/[0.1] px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Smartphone className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                        {lang === 'ar' ? 'رقم هاتف D17' : 'Téléphone D17'}
                      </div>
                      <div dir="ltr" className="text-xs sm:text-sm font-mono-tabular font-bold text-[#1B1B1B] dark:text-[#F5F5F5] truncate">
                        {d17PhoneDisplay}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!settings.admin_d17_phone}
                    onClick={() => handleCopy('phone', settings.admin_d17_phone)}
                    className="btn-secondary !min-h-[30px] !px-2.5 !py-1 !rounded-lg text-[11px] shrink-0 disabled:opacity-50"
                  >
                    {copiedField === 'phone' ? <Check className="w-3.5 h-3.5 text-[#0F7B0F]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedField === 'phone' ? (lang === 'ar' ? 'تم' : 'OK') : lang === 'ar' ? 'نسخ' : 'Copier'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg bg-white/80 dark:bg-[#1E1E20] border border-[#E2E8F0] dark:border-white/[0.1] px-3 py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CreditCard className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                        {lang === 'ar' ? 'رقم بطاقة e-Dinar' : 'Carte e-Dinar'}
                      </div>
                      <div dir="ltr" className="text-xs sm:text-sm font-mono-tabular font-bold text-[#1B1B1B] dark:text-[#F5F5F5] truncate">
                        {edinarCardDisplay}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!settings.admin_edinar_card}
                    onClick={() => handleCopy('card', settings.admin_edinar_card)}
                    className="btn-secondary !min-h-[30px] !px-2.5 !py-1 !rounded-lg text-[11px] shrink-0 disabled:opacity-50"
                  >
                    {copiedField === 'card' ? <Check className="w-3.5 h-3.5 text-[#0F7B0F]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedField === 'card' ? (lang === 'ar' ? 'تم' : 'OK') : lang === 'ar' ? 'نسخ' : 'Copier'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg bg-white/80 dark:bg-[#1E1E20] border border-[#E2E8F0] dark:border-white/[0.1] px-3 py-2">
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                      {lang === 'ar' ? 'المبلغ المطلوب تحويله' : 'Montant exact à transférer'}
                    </div>
                    <div className="text-sm font-mono-tabular font-bold text-[#0369A1] dark:text-[#7DD3FC]">
                      {plan.amountTnd.toFixed(2)} TND
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('amount', plan.amountTnd.toFixed(2))}
                    className="btn-secondary !min-h-[30px] !px-2.5 !py-1 !rounded-lg text-[11px] shrink-0"
                  >
                    {copiedField === 'amount' ? <Check className="w-3.5 h-3.5 text-[#0F7B0F]" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedField === 'amount' ? (lang === 'ar' ? 'تم' : 'OK') : lang === 'ar' ? 'نسخ' : 'Copier'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Transaction Reference */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar' ? 'رقم العملية (Transaction Reference) *' : 'Numéro de référence D17 *'}
              </label>
              <input
                type="text"
                dir="ltr"
                required
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder={lang === 'ar' ? 'مثال: D17-98451230' : 'Ex : D17-98451230'}
                className="w-full h-11 px-3.5 text-sm font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E] text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0EA5E9]"
              />
            </div>

            {/* Receipt Upload & Preview */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar' ? 'صورة الوصل (لقطة شاشة D17)' : 'Capture d’écran du reçu D17'}
              </label>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
                className="hidden"
              />
              {receiptUrl ? (
                <div className="relative rounded-xl overflow-hidden border border-[#E2E8F0] dark:border-white/[0.12] bg-black/[0.03] max-h-48">
                  <img
                    src={receiptUrl}
                    alt="D17 Receipt Preview"
                    className="w-full max-h-48 object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setReceiptUrl(undefined)}
                    className="absolute top-2 end-2 h-7 px-2.5 inline-flex items-center gap-1 rounded-md bg-black/75 text-white text-xs font-medium cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{lang === 'ar' ? 'حذف' : 'Retirer'}</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full rounded-xl border border-dashed border-[#94B8DA] dark:border-white/[0.2] bg-black/[0.015] dark:bg-white/[0.025] py-4 px-3 flex flex-col items-center justify-center gap-1.5 text-xs font-medium text-[#0369A1] dark:text-[#7DD3FC] hover:bg-[#0EA5E9]/[0.05] transition-colors cursor-pointer"
                >
                  <Camera className="w-5 h-5" />
                  <span>
                    {lang === 'ar' ? 'اضغط لرفع صورة وصل D17' : 'Importer la capture du reçu D17'}
                  </span>
                </button>
              )}
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">
                {errorMsg}
              </p>
            )}

            <div className="pt-3 border-t border-[#E2E8F0] dark:border-white/[0.08] flex flex-wrap items-center justify-end gap-2.5">
              <button type="button" onClick={onClose} className="btn-secondary h-10 px-4 text-xs">
                {lang === 'ar' ? 'إلغاء' : 'Annuler'}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary h-10 px-5 text-xs disabled:opacity-60"
              >
                {submitting
                  ? '...'
                  : lang === 'ar'
                    ? 'إرسال وصل الدفع للمراجعة'
                    : 'Envoyer pour validation'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
