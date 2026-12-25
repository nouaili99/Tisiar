import React, { useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Link2,
  MessageCircle,
  Save,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Webhook,
} from 'lucide-react';
import {
  cleanWhatsAppPhone,
  getFacebookPageUrl,
  getMessengerUrl,
  getTelegramUrl,
  getWhatsAppUrl,
  useAppSettings,
} from '../context/SettingsContext';
import { sendTestD17NtfyAlert } from '../services/ntfyService';
import { Language } from '../types/marketplace';
import { AdminBiometricCard } from './AdminBiometricCard';
import { AdminTelegramBotCard } from './AdminTelegramBotCard';
import { AdminMetaKitCard } from './AdminMetaKitCard';
import { AdminAutomationCard } from './AdminAutomationCard';

interface AdminPlatformSettingsTabProps {
  lang: Language;
  adminToken?: string | null;
}

export const AdminPlatformSettingsTab: React.FC<AdminPlatformSettingsTabProps> = ({
  lang,
  adminToken = null,
}) => {
  const { settings, saving, syncedWithSupabase, saveSettings } = useAppSettings();

  const [d17Phone, setD17Phone] = useState(settings.admin_d17_phone);
  const [edinarCard, setEdinarCard] = useState(settings.admin_edinar_card);
  const [accountName, setAccountName] = useState(settings.admin_account_name);
  const [escrowFee, setEscrowFee] = useState(String(settings.escrow_fee_percent));
  const [whatsappNumber, setWhatsappNumber] = useState(settings.whatsapp_number);
  const [telegramHandle, setTelegramHandle] = useState(settings.telegram_handle);
  const [telegramGroupUrl, setTelegramGroupUrl] = useState(settings.telegram_group_url);
  const [facebookPageUrl, setFacebookPageUrl] = useState(settings.facebook_page_url);
  const [messengerUsername, setMessengerUsername] = useState(settings.messenger_username);
  const [ntfyTopic, setNtfyTopic] = useState(settings.ntfy_topic);
  const [webhookUrl, setWebhookUrl] = useState(settings.outreach_webhook_url);
  const [customPromoUrl, setCustomPromoUrl] = useState(settings.custom_promo_url);

  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [testingNtfy, setTestingNtfy] = useState(false);
  const [ntfyStatus, setNtfyStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [waHint, setWaHint] = useState<string | null>(null);

  // Sync draft fields when remote Supabase settings load
  useEffect(() => {
    setD17Phone(settings.admin_d17_phone);
    setEdinarCard(settings.admin_edinar_card);
    setAccountName(settings.admin_account_name);
    setEscrowFee(String(settings.escrow_fee_percent));
    setWhatsappNumber(settings.whatsapp_number);
    setTelegramHandle(settings.telegram_handle);
    setTelegramGroupUrl(settings.telegram_group_url);
    setFacebookPageUrl(settings.facebook_page_url);
    setMessengerUsername(settings.messenger_username);
    setNtfyTopic(settings.ntfy_topic);
    setWebhookUrl(settings.outreach_webhook_url);
    setCustomPromoUrl(settings.custom_promo_url);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedWa = cleanWhatsAppPhone(whatsappNumber);
    const parsedFee = Math.max(0, Math.min(50, Number(escrowFee) || 0));

    const res = await saveSettings({
      admin_d17_phone: d17Phone.trim(),
      admin_edinar_card: edinarCard.trim(),
      admin_account_name: accountName.trim() || "Texiar - Admin",
      escrow_fee_percent: parsedFee,
      whatsapp_number: cleanedWa,
      telegram_handle: telegramHandle.trim()
        ? telegramHandle.trim().startsWith('@')
          ? telegramHandle.trim()
          : `@${telegramHandle.trim()}`
        : '@Katounsi',
      telegram_group_url: telegramGroupUrl.trim(),
      facebook_page_url: facebookPageUrl.trim(),
      messenger_username: messengerUsername.trim(),
      ntfy_topic: ntfyTopic.trim() || 'qita-tn-d17-alerts',
      outreach_webhook_url: webhookUrl.trim(),
      custom_promo_url: customPromoUrl.trim().replace(/\/+$/, ''),
    });

    setWhatsappNumber(cleanedWa);
    setEscrowFee(String(parsedFee));
    setSaveToast(
      res.syncedRemote
        ? lang === 'ar'
          ? 'تم حفظ الإعدادات وتحديثها فورًا على المنصة وقاعدة بيانات Supabase!'
          : 'Paramètres sauvegardés et synchronisés avec Supabase !'
        : lang === 'ar'
          ? 'تم حفظ الإعدادات وتطبيقها فورًا على كامل المنصة!'
          : 'Paramètres enregistrés et appliqués instantanément !'
    );
    setTimeout(() => setSaveToast(null), 4500);
  };

  const handleMissingWhatsAppHint = () => {
    setWaHint(
      lang === 'ar'
        ? 'أدخل رقم واتساب الرسمي أولاً بصيغة 216XXXXXXXX'
        : 'Saisissez d’abord le numéro WhatsApp (216XXXXXXXX)'
    );
    setTimeout(() => setWaHint(null), 3500);
  };

  const handleTestNtfy = async () => {
    setTestingNtfy(true);
    setNtfyStatus(null);
    // Persist the current draft topic first so ntfyService reads the exact value being tested
    const activeTopic = ntfyTopic.trim() || 'qita-tn-d17-alerts';
    await saveSettings({ ntfy_topic: activeTopic });
    const res = await sendTestD17NtfyAlert(activeTopic);
    setTestingNtfy(false);
    if (res.ok) {
      setNtfyStatus({
        ok: true,
        text:
          lang === 'ar'
            ? `تم إرسال إشعار تجريبي إلى القناة: ${activeTopic}`
            : `Alerte test envoyée vers : ${activeTopic}`,
      });
    } else {
      setNtfyStatus({
        ok: false,
        text:
          lang === 'ar'
            ? `تعذر إرسال التنبيه (${res.error || 'خطأ شبكة'}).`
            : `Échec de l'envoi (${res.error || 'réseau'}).`,
      });
    }
  };

  const previewWa = cleanWhatsAppPhone(whatsappNumber);
  const previewTg = getTelegramUrl(telegramHandle);
  const previewFb = getFacebookPageUrl(facebookPageUrl);
  const previewMessenger = getMessengerUrl(messengerUsername, facebookPageUrl);

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Header Card */}
      <section className="fluent-card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
            <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar'
                ? 'إعدادات المنصة والاتصال'
                : 'Paramètres de la plateforme & contact'}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
            {lang === 'ar'
              ? 'تحكم في أرقام الدفع D17 وواتساب وتليغرام وقناة ntfy ورابط الأتمتة مباشرة دون تعديل الكود.'
              : 'Modifiez les numéros D17, WhatsApp, Telegram, ntfy et Webhook en direct sans toucher au code.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`px-2.5 py-1 rounded-lg border font-semibold ${
              syncedWithSupabase
                ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
                : 'border-[#0284C7]/25 bg-[#0284C7]/10 text-[#0369A1] dark:text-[#7DD3FC]'
            }`}
          >
            {syncedWithSupabase
              ? lang === 'ar'
                ? 'متزامن مع Supabase'
                : 'Synchronisé Supabase'
              : lang === 'ar'
                ? 'حفظ فوري محلي + جاهز لـ Supabase'
                : 'Actif (local + prêt Supabase)'}
          </span>
        </div>
      </section>

      <div id="admin-settings-telegram" className="scroll-mt-24 rounded-2xl">
        <AdminTelegramBotCard
          lang={lang}
          adminToken={adminToken}
          telegramHandle={telegramHandle || settings.telegram_handle}
        />
      </div>

      {saveToast && (
        <div
          role="status"
          className="fluent-card rounded-xl px-4 py-3 border border-[#0F7B0F]/35 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F] text-xs sm:text-sm font-semibold flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{saveToast}</span>
        </div>
      )}

      {/* Free 2-Month Launch Mode Switch */}
      <section className="fluent-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[#0F7B0F]/30 dark:border-[#6CCB5F]/30">
        <div className="space-y-1">
          <div className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {lang === 'ar'
              ? 'وضع الإطلاق المجاني (شهرين بدون معاليم أو اشتراكات)'
              : 'Mode Lancement Gratuit (2 mois sans frais ni abonnements)'}
          </div>
          <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
            {settings.free_launch_mode !== false
              ? lang === 'ar'
                ? 'مفعّل حالياً: لا تظهر أي أسعار اشتراك أو عمولات D17 أو Escrow للزوار والتجار، وكل الرسائل والإشهارات تركز على الاستخدام المجاني فقط.'
                : 'Actif : aucun tarif, D17 ou Escrow n’est affiché aux utilisateurs.'
              : lang === 'ar'
                ? 'متوقف حالياً: تم تفعيل باقات D17 والشراء المضمون (Escrow) للمستخدمين.'
                : 'Inactif : les paiements D17 et l’Escrow sont visibles.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void saveSettings({ free_launch_mode: settings.free_launch_mode === false })}
          className={`h-10 px-4 rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors ${
            settings.free_launch_mode !== false
              ? 'bg-[#0F7B0F] hover:bg-[#0C660C] text-white'
              : 'btn-secondary'
          }`}
        >
          {settings.free_launch_mode !== false
            ? lang === 'ar'
              ? 'مجاني 100% — مفعّل'
              : 'Gratuit 100% — ACTIF'
            : lang === 'ar'
              ? 'تفعيل الوضع المجاني'
              : 'Activer le mode gratuit'}
        </button>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Card 1: D17 Payment Details */}
        <section className="fluent-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-[#E2E8F0] dark:border-white/[0.08]">
            <CreditCard className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
            <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar' ? 'معلومات الدفع (D17)' : 'Informations de paiement (D17)'}
            </h3>
          </div>

          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#334155] dark:text-[#E2E8F0]">
                {lang === 'ar' ? 'رقم هاتف D17' : 'Numéro téléphone D17'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={d17Phone}
                onChange={(e) => setD17Phone(e.target.value)}
                placeholder="XX XXX XXX"
                className="w-full h-10 px-3 text-sm font-mono-tabular rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#334155] dark:text-[#E2E8F0]">
                {lang === 'ar' ? 'رقم بطاقة e-Dinar' : 'Numéro carte e-Dinar'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={edinarCard}
                onChange={(e) => setEdinarCard(e.target.value)}
                placeholder="XXXX XXXX XXXX XXXX"
                className="w-full h-10 px-3 text-sm font-mono-tabular rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#334155] dark:text-[#E2E8F0]">
                {lang === 'ar' ? 'اسم صاحب الحساب' : 'Nom du titulaire'}
              </label>
              <input
                type="text"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder="Texiar - Admin"
                className="w-full h-10 px-3 text-sm rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#334155] dark:text-[#E2E8F0] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F]" />
                <span>
                  {lang === 'ar' ? 'نسبة عمولة الضمان Escrow (%)' : 'Commission Escrow (%)'}
                </span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  dir="ltr"
                  value={escrowFee}
                  onChange={(e) => setEscrowFee(e.target.value)}
                  className="w-32 h-10 px-3 text-sm font-mono-tabular font-bold rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
                />
                <span className="text-sm font-bold text-[#5C5C5C] dark:text-[#A3A3A3]">%</span>
              </div>
            </div>
          </div>
        </section>

        {/* Card 2: Communication & Automation Channels */}
        <section className="fluent-card rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-[#E2E8F0] dark:border-white/[0.08]">
            <Smartphone className="w-4 h-4 text-[#16A34A] dark:text-[#4ADE80] shrink-0" />
            <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar'
                ? 'قنوات التواصل والأتمتة'
                : 'Canaux de communication & automatisation'}
            </h3>
          </div>

          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#334155] dark:text-[#E2E8F0] flex items-center gap-1.5">
                  <MessageCircle className="w-3.5 h-3.5 text-[#16A34A] dark:text-[#4ADE80]" />
                  <span>
                    {lang === 'ar'
                      ? 'رقم واتساب للأتمتة فقط (اختياري — تواصل المالك عبر تليغرام)'
                      : 'Numéro WhatsApp automatisation (optionnel)'}
                  </span>
                </label>
                {previewWa ? (
                  <a
                    href={getWhatsAppUrl(
                      previewWa,
                      lang === 'ar'
                        ? "اختبار قناة واتساب الرسمية لمنصة Texiar — الربط يعمل بنجاح!"
                        : "Test WhatsApp officiel Texiar — la connexion fonctionne !"
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary !min-h-[28px] h-7 !px-2.5 text-[11px] shrink-0"
                  >
                    <MessageCircle className="w-3 h-3 text-[#16A34A] dark:text-[#4ADE80]" />
                    <span>{lang === 'ar' ? 'اختبار واتساب' : 'Tester WA'}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={handleMissingWhatsAppHint}
                    className="btn-secondary !min-h-[28px] h-7 !px-2.5 text-[11px] shrink-0"
                  >
                    <MessageCircle className="w-3 h-3 text-[#16A34A] dark:text-[#4ADE80]" />
                    <span>{lang === 'ar' ? 'اختبار واتساب' : 'Tester WA'}</span>
                  </button>
                )}
              </div>
              <input
                type="tel"
                dir="ltr"
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder="216XXXXXXXX"
                className="w-full h-10 px-3 text-sm font-mono-tabular rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#16A34A]"
              />
              {waHint && (
                <p className="text-[11px] text-[#B45309] dark:text-[#FBBF24] font-medium">{waHint}</p>
              )}
              {previewWa && (
                <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate" dir="ltr">
                  https://wa.me/{previewWa}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#334155] dark:text-[#E2E8F0] flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#38BDF8]" />
                  <span>
                    {lang === 'ar'
                      ? 'معرّف تليغرام الرسمي للتواصل مع المالك'
                      : 'Telegram principal Admin'}
                  </span>
                </label>
                <a
                  href={previewTg}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-semibold text-[#0284C7] dark:text-[#7DD3FC] hover:underline inline-flex items-center gap-1"
                >
                  <span>{lang === 'ar' ? 'فتح' : 'Ouvrir'}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <input
                type="text"
                dir="ltr"
                value={telegramHandle}
                onChange={(e) => setTelegramHandle(e.target.value)}
                placeholder="@Katounsi"
                className="w-full h-10 px-3 text-sm font-mono-tabular rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#334155] dark:text-[#E2E8F0] flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#38BDF8]" />
                  <span>
                    {lang === 'ar'
                      ? 'رابط مجموعة «Texiar Club» على تليغرام (يُضاف تلقائياً لمنشورات فيسبوك)'
                      : 'Lien du groupe Telegram Club Texiar (inclus dans les posts FB)'}
                  </span>
                </label>
                {telegramGroupUrl.trim().startsWith('https://t.me/') && (
                  <a
                    href={telegramGroupUrl.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-semibold text-[#0284C7] dark:text-[#7DD3FC] hover:underline inline-flex items-center gap-1"
                  >
                    <span>{lang === 'ar' ? 'فتح' : 'Ouvrir'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <input
                type="url"
                dir="ltr"
                value={telegramGroupUrl}
                onChange={(e) => setTelegramGroupUrl(e.target.value)}
                placeholder="https://t.me/TexiarClubTN"
                className="w-full h-10 px-3 text-xs font-mono-tabular rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0284C7]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#334155] dark:text-[#E2E8F0] flex items-center gap-1.5">
                  <MessageCircle className="w-3.5 h-3.5 text-[#1877F2] dark:text-[#60A5FA]" />
                  <span>{lang === 'ar' ? 'صفحة فيسبوك (اختياري)' : 'Page Facebook (optionnel)'}</span>
                </label>
                {previewFb && (
                  <a
                    href={previewFb}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-semibold text-[#1877F2] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1"
                  >
                    <span>{lang === 'ar' ? 'فتح' : 'Ouvrir'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <input
                type="text"
                dir="ltr"
                value={facebookPageUrl}
                onChange={(e) => setFacebookPageUrl(e.target.value)}
                placeholder="https://facebook.com/yourpage"
                className="w-full h-10 px-3 text-xs font-mono-tabular rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#334155] dark:text-[#E2E8F0] flex items-center gap-1.5">
                  <MessageCircle className="w-3.5 h-3.5 text-[#0084FF] dark:text-[#60A5FA]" />
                  <span>{lang === 'ar' ? 'معرّف ميسنجر (اختياري)' : 'Identifiant Messenger (optionnel)'}</span>
                </label>
                {previewMessenger && (
                  <a
                    href={previewMessenger}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-semibold text-[#0084FF] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1"
                  >
                    <span>{lang === 'ar' ? 'فتح' : 'Ouvrir'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <input
                type="text"
                dir="ltr"
                value={messengerUsername}
                onChange={(e) => setMessengerUsername(e.target.value)}
                placeholder="yourpage (→ m.me/yourpage)"
                className="w-full h-10 px-3 text-xs font-mono-tabular rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0084FF]"
              />
              {previewMessenger && (
                <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate" dir="ltr">
                  {previewMessenger}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#334155] dark:text-[#E2E8F0] flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <span>{lang === 'ar' ? 'اسم قناة ntfy' : 'Canal ntfy'}</span>
                </label>
                <button
                  type="button"
                  disabled={testingNtfy}
                  onClick={() => void handleTestNtfy()}
                  className="btn-secondary !min-h-[28px] h-7 !px-2.5 text-[11px] shrink-0 disabled:opacity-60"
                >
                  <Bell className="w-3 h-3" />
                  <span>
                    {testingNtfy
                      ? '...'
                      : lang === 'ar'
                        ? 'اختبار ntfy'
                        : 'Tester ntfy'}
                  </span>
                </button>
              </div>
              <input
                type="text"
                dir="ltr"
                value={ntfyTopic}
                onChange={(e) => setNtfyTopic(e.target.value)}
                placeholder="qita-tn-d17-alerts"
                className="w-full h-10 px-3 text-sm font-mono-tabular rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
              />
              {ntfyStatus && (
                <p
                  className={`text-[11px] font-semibold ${
                    ntfyStatus.ok
                      ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                      : 'text-[#B91C1C] dark:text-[#FCA5A5]'
                  }`}
                >
                  {ntfyStatus.text}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#334155] dark:text-[#E2E8F0] flex items-center gap-1.5">
                <Webhook className="w-3.5 h-3.5 text-[#7C3AED] dark:text-[#C4B5FD]" />
                <span>
                  {lang === 'ar'
                    ? 'رابط Webhook للاستقطاب الآلي (Make / Zapier / n8n)'
                    : 'URL Webhook Outreach (Make / Zapier / n8n)'}
                </span>
              </label>
              <input
                type="url"
                dir="ltr"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://hook.eu2.make.com/..."
                className="w-full h-10 px-3 text-xs font-mono rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#334155] dark:text-[#E2E8F0] flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                <span>
                  {lang === 'ar'
                    ? 'نطاق مختصر مخصّص للترويج (اختياري)'
                    : 'Domaine court personnalisé (optionnel)'}
                </span>
              </label>
              <input
                type="url"
                dir="ltr"
                value={customPromoUrl}
                onChange={(e) => setCustomPromoUrl(e.target.value)}
                placeholder="https://qitatn.tn"
                className="w-full h-10 px-3 text-xs font-mono rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
              />
              <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                {lang === 'ar'
                  ? 'عند ربط دومين قصير خاص بك لاحقاً، ستستخدمه جميع روابط الترويج وبطاقات QR تلقائياً.'
                  : 'Utilisé automatiquement par tous les liens promo et cartes QR.'}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Single Unified Save Action */}
      <div className="fluent-card rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
          {lang === 'ar'
            ? 'عند الضغط على حفظ الإعدادات تتحدث فورًا جميع روابط تليغرام، وإشعارات ntfy العاجلة، وإعدادات الدفع والوساطة.'
            : 'La sauvegarde met à jour instantanément Telegram, les alertes urgentes ntfy, D17 et Escrow partout.'}
        </p>
        <button
          type="submit"
          disabled={saving}
          className="btn-primary h-11 px-6 text-sm shrink-0 disabled:opacity-60"
        >
          <Save className="w-4 h-4 shrink-0" />
          <span>
            {saving
              ? lang === 'ar'
                ? 'جارٍ الحفظ...'
                : 'Sauvegarde...'
              : lang === 'ar'
                ? 'حفظ الإعدادات'
                : 'Enregistrer les paramètres'}
          </span>
        </button>
      </div>

      <div id="admin-settings-biometric" className="scroll-mt-24 rounded-2xl">
        <AdminBiometricCard lang={lang} adminToken={adminToken} />
      </div>
      <AdminMetaKitCard lang={lang} adminToken={adminToken} />
      <AdminAutomationCard lang={lang} adminToken={adminToken} />
    </form>
  );
};
