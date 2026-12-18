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
import {
  computeEscrowBreakdown,
  getTelegramUrl,
  getWhatsAppUrl,
  useAppSettings,
} from '../context/SettingsContext';
import { EscrowOrderRecord, createEscrowOrder } from '../services/billingService';
import { formatTnd } from '../services/marketplaceRepository';
import { Language, Merchant, PartQuote, PartRequest } from '../types/marketplace';
import { EscrowStatusTracker } from './EscrowStatusTracker';

interface EscrowOrderModalProps {
  lang: Language;
  request: PartRequest;
  quote: PartQuote;
  merchant: Merchant;
  onClose: () => void;
  onOrderCreated: (order: EscrowOrderRecord) => void;
}

const MAX_RECEIPT_BYTES = 3 * 1024 * 1024;

export const EscrowOrderModal: React.FC<EscrowOrderModalProps> = ({
  lang,
  request,
  quote,
  merchant,
  onClose,
  onOrderCreated,
}) => {
  const { settings } = useAppSettings();
  const d17PhoneDisplay =
    settings.admin_d17_phone || (lang === 'ar' ? 'يُضبط من إعدادات الإدارة' : 'À configurer (Admin)');
  const edinarCardDisplay =
    settings.admin_edinar_card || (lang === 'ar' ? 'يُضبط من إعدادات الإدارة' : 'À configurer (Admin)');
  const accountNameDisplay = settings.admin_account_name || "Qit'a TN - Admin";
  const breakdown = computeEscrowBreakdown(quote.priceTnd, settings.escrow_fee_percent);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [buyerPhone, setBuyerPhone] = useState(request.buyerPhone || '');
  const [receiptUrl, setReceiptUrl] = useState<string | undefined>(undefined);
  const [copiedField, setCopiedField] = useState<'phone' | 'card' | 'amount' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<EscrowOrderRecord | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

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
      if (typeof reader.result === 'string') setReceiptUrl(reader.result);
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
          ? 'يرجى إدخال رقم العملية من وصل D17.'
          : 'Veuillez saisir la référence du transfert D17.'
      );
      return;
    }
    if (buyerPhone.trim().length < 8) {
      setErrorMsg(
        lang === 'ar' ? 'يرجى تأكيد رقم هاتفك التونسي.' : 'Veuillez vérifier votre numéro.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const { order } = await createEscrowOrder({
        offerId: quote.id,
        requestId: request.id,
        partName: request.partName,
        referenceCode: request.referenceCode,
        buyerPhone: buyerPhone.trim(),
        buyerName: request.buyerName,
        merchantId: merchant.id,
        merchantName: lang === 'ar' ? merchant.nameAr : merchant.nameFr,
        partPriceTnd: quote.priceTnd,
        buyerD17Ref: trimmedRef,
        buyerReceiptUrl: receiptUrl,
      });
      setCreatedOrder(order);
      onOrderCreated(order);
    } catch {
      setErrorMsg(
        lang === 'ar' ? 'تعذر إنشاء طلب الضمان، حاول مجددًا.' : 'Erreur lors de la création.'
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
              {lang === 'ar'
                ? 'شراء مضمون عبر المنصة (Escrow D17)'
                : 'Achat sécurisé via Escrow D17'}
            </h2>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5 truncate">
              {request.partName} · {lang === 'ar' ? merchant.nameAr : merchant.nameFr}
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

        {createdOrder ? (
          <div className="space-y-4 py-2">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-[#0F7B0F]/12 text-[#0F7B0F] dark:text-[#6CCB5F] mx-auto flex items-center justify-center">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar'
                  ? 'تم تسجيل طلب الشراء المضمون وإبلاغ الإدارة'
                  : 'Commande Escrow enregistrée & Admin notifié'}
              </h3>
              <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar'
                  ? 'يبقى المبلغ مؤمّنًا لدى الإدارة حتى تستلم القطعة وتؤكد مطابقتها.'
                  : 'Vos fonds restent sécurisés jusqu’à la confirmation de réception.'}
              </p>
            </div>
            <EscrowStatusTracker lang={lang} status={createdOrder.status} />
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              {(() => {
                const msg = [
                  "طلب شراء مضمون (Escrow D17) — قطعة تونس (Qit'a TN)",
                  `المرجع: ${request.referenceCode}`,
                  `القطعة: ${request.partName}`,
                  `المتجر: ${lang === 'ar' ? merchant.nameAr : merchant.nameFr}`,
                  `المبلغ المحوّل: ${createdOrder.total_paid_tnd.toFixed(2)} د.ت`,
                  `رقم عملية D17: ${createdOrder.buyer_d17_ref ?? ''}`,
                ].join('\n');
                return (
                  <>
                    <a
                      href={getWhatsAppUrl(settings.whatsapp_number, msg)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-10 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 bg-gradient-to-b from-[#22C55E] to-[#15803D] hover:from-[#16A34A] hover:to-[#166534] text-white"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'واتساب' : 'WhatsApp'}</span>
                    </a>
                    <a
                      href={getTelegramUrl(settings.telegram_handle, msg)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-crystal-soft h-10 px-3.5 rounded-xl text-xs inline-flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span dir="ltr">{settings.telegram_handle}</span>
                    </a>
                  </>
                );
              })()}
              <button type="button" onClick={onClose} className="btn-primary h-10 px-6 text-xs">
                {lang === 'ar' ? 'متابعة' : 'Fermer'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Price Breakdown */}
            <div className="rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-black/[0.02] dark:bg-white/[0.03] p-4 space-y-2 text-xs sm:text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'سعر القطعة:' : 'Prix de la pièce :'}
                </span>
                <span className="font-mono-tabular font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {formatTnd(breakdown.partPriceTnd, lang)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar'
                    ? `عمولة التأمين والوساطة (${breakdown.feePercent}%):`
                    : `Frais de sécurisation (${breakdown.feePercent}%) :`}
                </span>
                <span className="font-mono-tabular font-semibold text-[#0369A1] dark:text-[#7DD3FC]">
                  {breakdown.platformFeeTnd.toFixed(2)} {lang === 'ar' ? 'د.ت' : 'TND'}
                </span>
              </div>
              <div className="pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08] flex items-center justify-between gap-2">
                <span className="font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar' ? 'الإجمالي للتحويل عبر D17:' : 'Total à transférer via D17 :'}
                </span>
                <span className="text-base font-mono-tabular font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
                  {breakdown.totalPaidTnd.toFixed(2)} {lang === 'ar' ? 'د.ت' : 'TND'}
                </span>
              </div>
            </div>

            {/* Admin D17 Details */}
            <div className="rounded-xl border border-[#0EA5E9]/25 dark:border-[#7DD3FC]/25 bg-[#0EA5E9]/[0.05] dark:bg-[#38BDF8]/[0.07] p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0369A1] dark:text-[#BAE6FD]">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{accountNameDisplay}</span>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs bg-white/80 dark:bg-[#1E1E20] rounded-lg px-3 py-2 border border-[#E2E8F0] dark:border-white/[0.1]">
                <span className="flex items-center gap-1.5 min-w-0">
                  <Smartphone className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  <span dir="ltr" className="font-mono-tabular font-bold truncate">
                    {d17PhoneDisplay}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={!settings.admin_d17_phone}
                  onClick={() => handleCopy('phone', settings.admin_d17_phone)}
                  className="btn-secondary !min-h-[28px] !px-2 !py-0.5 !rounded-md text-[11px] shrink-0 disabled:opacity-50"
                >
                  {copiedField === 'phone' ? <Check className="w-3 h-3 text-[#0F7B0F]" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedField === 'phone' ? (lang === 'ar' ? 'تم' : 'OK') : lang === 'ar' ? 'نسخ' : 'Copier'}</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs bg-white/80 dark:bg-[#1E1E20] rounded-lg px-3 py-2 border border-[#E2E8F0] dark:border-white/[0.1]">
                <span className="flex items-center gap-1.5 min-w-0">
                  <CreditCard className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  <span dir="ltr" className="font-mono-tabular font-bold truncate">
                    {edinarCardDisplay}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={!settings.admin_edinar_card}
                  onClick={() => handleCopy('card', settings.admin_edinar_card)}
                  className="btn-secondary !min-h-[28px] !px-2 !py-0.5 !rounded-md text-[11px] shrink-0 disabled:opacity-50"
                >
                  {copiedField === 'card' ? <Check className="w-3 h-3 text-[#0F7B0F]" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedField === 'card' ? (lang === 'ar' ? 'تم' : 'OK') : lang === 'ar' ? 'نسخ' : 'Copier'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar' ? 'هاتف المشتري *' : 'Téléphone acheteur *'}
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  required
                  value={buyerPhone}
                  onChange={(e) => setBuyerPhone(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar' ? 'رقم عملية D17 *' : 'Référence D17 *'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="D17-XXXXXX"
                  className="w-full h-10 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar' ? 'صورة وصل التحويل' : 'Capture du reçu D17'}
              </label>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
                className="hidden"
              />
              {receiptUrl ? (
                <div className="relative rounded-xl overflow-hidden border border-[#E2E8F0] dark:border-white/[0.12] bg-black/[0.03] max-h-40">
                  <img src={receiptUrl} alt="Escrow D17 Receipt" className="w-full max-h-40 object-contain" />
                  <button
                    type="button"
                    onClick={() => setReceiptUrl(undefined)}
                    className="absolute top-2 end-2 h-7 px-2 inline-flex items-center gap-1 rounded-md bg-black/75 text-white text-xs cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full rounded-xl border border-dashed border-[#94B8DA] dark:border-white/[0.2] bg-black/[0.015] dark:bg-white/[0.025] py-3.5 px-3 flex items-center justify-center gap-2 text-xs font-medium text-[#0369A1] dark:text-[#7DD3FC] cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>
                    {lang === 'ar' ? 'رفع صورة وصل التحويل عبر D17' : 'Importer le reçu D17'}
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
                    ? `تأكيد التحويل (${breakdown.totalPaidTnd.toFixed(2)} د.ت)`
                    : `Confirmer (${breakdown.totalPaidTnd.toFixed(2)} TND)`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
