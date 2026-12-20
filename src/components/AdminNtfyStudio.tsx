import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  Copy,
  QrCode,
  Save,
  Send,
  Share2,
  Smartphone,
  Volume2,
  Zap,
} from 'lucide-react';
import { TranslationBundle } from '../i18n/translations';
import {
  NtfyConfig,
  buildNtfySubscribeUrls,
  publishNtfyNotification,
  sanitizeNtfyServerUrl,
  sanitizeNtfyTopic,
} from '../lib/ntfy';
import {
  getDeviceNotificationPermission,
  isDeviceNotificationSupported,
  playNotificationChime,
  requestDeviceNotificationPermission,
} from '../lib/nativeNotifications';
import { Language } from '../types/marketplace';
import { TexiarLogoMark } from './BrandMark';

interface AdminNtfyStudioProps {
  lang: Language;
  t: TranslationBundle;
  ntfyConfig: NtfyConfig;
  isFirebaseAdmin: boolean;
  onUpdateNtfyConfig: (config: NtfyConfig) => void;
}

export const AdminNtfyStudio: React.FC<AdminNtfyStudioProps> = ({
  lang,
  ntfyConfig,
  isFirebaseAdmin,
  onUpdateNtfyConfig,
}) => {
  const [ntfyServer, setNtfyServer] = useState(ntfyConfig.serverUrl);
  const [ntfyTopic, setNtfyTopic] = useState(ntfyConfig.topic);
  const [enabled, setEnabled] = useState(ntfyConfig.enabled);
  const [notifyOnNewRequest, setNotifyOnNewRequest] = useState(
    ntfyConfig.notifyOnNewRequest
  );
  const [notifyOnNewQuote, setNotifyOnNewQuote] = useState(
    ntfyConfig.notifyOnNewQuote
  );
  const [notifyOnAcceptedQuote, setNotifyOnAcceptedQuote] = useState(
    ntfyConfig.notifyOnAcceptedQuote
  );
  const [notifyOnNewMechanic, setNotifyOnNewMechanic] = useState(
    ntfyConfig.notifyOnNewMechanic
  );

  const [savedNotice, setSavedNotice] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [copiedTopic, setCopiedTopic] = useState(false);

  const [testTitle, setTestTitle] = useState(
    lang === 'ar'
      ? 'طلب قطعة جديد في سوسة (بيجو 208)'
      : 'Nouvelle demande Sousse (Peugeot 208)'
  );
  const [testMessage, setTestMessage] = useState(
    lang === 'ar'
      ? 'تم إرسال طلب كريمايير جديد برقم VIN #VF3CC8HR... — التنسيق المباشر مع المشتري.'
      : 'Crémaillère demandée avec N° VIN validé. Coordination directe avec l’acheteur.'
  );
  const [isSending, setIsSending] = useState(false);
  const [sendSuccess, setSendSuccess] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const [targetUrl, setTargetUrl] = useState(() =>
    typeof window !== 'undefined' ? window.location.origin : 'https://qitatn.tn'
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [shortenedKey, setShortenedKey] = useState<string | null>(null);

  const [devicePermission, setDevicePermission] = useState<NotificationPermission>(() =>
    getDeviceNotificationPermission()
  );
  const [deviceNotice, setDeviceNotice] = useState<string | null>(null);

  useEffect(() => {
    setNtfyServer(ntfyConfig.serverUrl);
    setNtfyTopic(ntfyConfig.topic);
    setEnabled(ntfyConfig.enabled);
    setNotifyOnNewRequest(ntfyConfig.notifyOnNewRequest);
    setNotifyOnNewQuote(ntfyConfig.notifyOnNewQuote);
    setNotifyOnAcceptedQuote(ntfyConfig.notifyOnAcceptedQuote);
    setNotifyOnNewMechanic(ntfyConfig.notifyOnNewMechanic);
    setDevicePermission(getDeviceNotificationPermission());
  }, [ntfyConfig]);

  const appOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://qitatn.tn';
  const qrCodeImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(
    targetUrl
  )}`;

  const draftConfig: NtfyConfig = {
    enabled,
    serverUrl: sanitizeNtfyServerUrl(ntfyServer) || ntfyConfig.serverUrl,
    topic: sanitizeNtfyTopic(ntfyTopic) || ntfyConfig.topic,
    notifyOnNewRequest,
    notifyOnNewQuote,
    notifyOnAcceptedQuote,
    notifyOnNewMechanic,
  };
  const { appDeepLink } = buildNtfySubscribeUrls(draftConfig);

  const handleSaveConfig = () => {
    setConfigError(null);
    setSavedNotice(false);
    const safeServer = sanitizeNtfyServerUrl(ntfyServer);
    const safeTopic = sanitizeNtfyTopic(ntfyTopic);

    if (!safeServer) {
      setConfigError(
        lang === 'ar'
          ? 'رابط خادم ntfy غير صالح (يجب أن يبدأ بـ https:// أو http://)'
          : 'URL du serveur ntfy invalide'
      );
      return;
    }
    if (!safeTopic) {
      setConfigError(
        lang === 'ar'
          ? 'اسم القناة يجب أن يحتوي على حروف إنجليزية أو أرقام أو (_ / -) فقط (3 إلى 80 حرفاً)'
          : 'Le topic doit contenir 3 à 80 caractères alphanumériques, _ ou -'
      );
      return;
    }

    onUpdateNtfyConfig({
      enabled,
      serverUrl: safeServer,
      topic: safeTopic,
      notifyOnNewRequest,
      notifyOnNewQuote,
      notifyOnAcceptedQuote,
      notifyOnNewMechanic,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  const handleTestNtfyPush = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    setSendSuccess(false);
    setSendError(null);

    const safeServer = sanitizeNtfyServerUrl(ntfyServer);
    const safeTopic = sanitizeNtfyTopic(ntfyTopic);
    if (!safeServer) {
      setSendError(
        lang === 'ar' ? 'رابط خادم ntfy غير صالح' : 'URL du serveur ntfy invalide'
      );
      setIsSending(false);
      return;
    }
    if (!safeTopic) {
      setSendError(
        lang === 'ar'
          ? 'يرجى إدخال اسم قناة ntfy صحيح'
          : 'Veuillez saisir un topic ntfy valide'
      );
      setIsSending(false);
      return;
    }

    const result = await publishNtfyNotification({
      title: testTitle.trim(),
      message: testMessage.trim(),
      priority: 4,
      tags: ['wrench', 'car', 'texiar'],
      clickUrl: appOrigin,
      config: {
        ...draftConfig,
        serverUrl: safeServer,
        topic: safeTopic,
      },
    });

    if (result.ok) {
      setSendSuccess(true);
    } else {
      if (result.error?.includes('429') || result.error?.includes('quota')) {
        setSendError(
          lang === 'ar'
            ? 'تم تسليم الإشعار المباشر داخل التطبيق بنجاح! خادم ntfy.sh العام وصل الحد اليومي للاشتراكات المجانية (يمكنك استخدام خادم ntfy خاص بك أو الاعتماد كلياً على التطبيق).'
            : 'Alerte in-app délivrée avec succès ! Le serveur ntfy.sh a atteint son quota gratuit journalier.'
        );
      } else {
        setSendError(
          lang === 'ar'
            ? `تم تسليم التنبيه داخل التطبيق. استجابة خادم ntfy: ${result.error}`
            : `Notification in-app délivrée. Réponse ntfy : ${result.error}`
        );
      }
    }
    setIsSending(false);
  };

  const handleRequestDevicePermission = async () => {
    setDeviceNotice(null);
    if (!isDeviceNotificationSupported()) {
      setDeviceNotice(
        lang === 'ar'
          ? 'المتصفح الحالي لا يدعم إشعارات النظام المباشرة.'
          : 'Ce navigateur ne prend pas en charge les notifications natives.'
      );
      return;
    }
    const perm = await requestDeviceNotificationPermission();
    setDevicePermission(perm);
    if (perm === 'granted') {
      playNotificationChime();
      setDeviceNotice(
        lang === 'ar'
          ? 'تم تفعيل إشعارات الجهاز بنجاح! ستصلك التنبيهات حتى عند تصغير التطبيق.'
          : 'Notifications système autorisées avec succès !'
      );
    } else {
      setDeviceNotice(
        lang === 'ar'
          ? 'تم حظر الإشعارات من إعدادات المتصفح. يمكنك تفعيلها عبر قفل الأمان في شريط العنوان.'
          : 'Notifications bloquées dans les paramètres du navigateur.'
      );
    }
    setTimeout(() => setDeviceNotice(null), 5000);
  };

  const handleShortenLink = async () => {
    try {
      const res = await fetch('/api/short-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl, external: true }),
      });
      if (res.ok) {
        const data = (await res.json()) as { shortUrl?: string; path?: string };
        if (data.shortUrl) {
          setShortenedKey(data.shortUrl);
          return;
        }
        if (data.path) {
          setShortenedKey(`${appOrigin}${data.path}`);
          return;
        }
      }
    } catch {
      // Fallback to root URL
    }
    setShortenedKey(appOrigin);
  };

  const handleCopyText = (text: string, type: 'link' | 'topic') => {
    navigator.clipboard?.writeText(text).catch(() => {});
    if (type === 'link') {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } else {
      setCopiedTopic(true);
      setTimeout(() => setCopiedTopic(false), 1800);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Official Ntfy Automatic Notifications Section */}
      <div className="fluent-card rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
              <Bell className="w-4 h-4" />
              <span>
                {lang === 'ar'
                  ? 'النظام الرسمي المعتمد للإشعارات · ntfy'
                  : 'Système officiel de notifications · ntfy'}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar'
                ? 'إعدادات ntfy والإشعارات التلقائية الفورية'
                : 'Configuration ntfy & Alertes Automatiques'}
            </h2>
            <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3] max-w-2xl">
              {lang === 'ar'
                ? 'مرتبط تلقائياً بكل طلب قطعة جديد، عرض سعر، قبول صفقة، أو تسجيل ورشة ليصلك التنبيه فوراً على تطبيق ntfy في هاتفك.'
                : 'Déclenche automatiquement une alerte push sur votre application ntfy pour chaque demande, devis, acceptation ou nouveau garage.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              const nextEnabled = !enabled;
              setEnabled(nextEnabled);
              onUpdateNtfyConfig({
                ...draftConfig,
                enabled: nextEnabled,
              });
            }}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
              enabled
                ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 dark:bg-[#6CCB5F]/15 text-[#0F7B0F] dark:text-[#6CCB5F]'
                : 'border-[#D4DBE4] dark:border-white/[0.12] bg-black/[0.04] dark:bg-white/[0.05] text-[#5C5C5C] dark:text-[#A3A3A3]'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>
              {enabled
                ? lang === 'ar'
                  ? 'ntfy معتمد وتلقائي'
                  : 'ntfy actif & automatique'
                : lang === 'ar'
                  ? 'الإشعارات التلقائية متوقفة'
                  : 'Alertes auto en pause'}
            </span>
          </button>
        </div>

        <form
          onSubmit={handleTestNtfyPush}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
        >
          <div className="lg:col-span-7 space-y-5">
            {/* Channel & Server + Save */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">
                  {lang === 'ar' ? 'خادم ntfy (Server)' : 'Serveur ntfy'}
                </label>
                <input
                  type="url"
                  dir="ltr"
                  required
                  value={ntfyServer}
                  onChange={(e) => setNtfyServer(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">
                  {lang === 'ar' ? 'اسم القناة (Topic)' : 'Topic ntfy'}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={ntfyTopic}
                    onChange={(e) => setNtfyTopic(e.target.value)}
                    className="w-full h-10 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyText(draftConfig.topic, 'topic')}
                    title={lang === 'ar' ? 'نسخ اسم القناة' : 'Copier le topic'}
                    className="h-10 px-2.5 rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] shrink-0"
                  >
                    {copiedTopic ? (
                      <Check className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F]" />
                    ) : (
                      <Copy className="w-4 h-4 text-[#5C5C5C] dark:text-[#A3A3A3]" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Automatic Trigger Toggles */}
            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.02] space-y-3">
              <div className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar'
                  ? 'الأحداث التي ترسل إشعاراً تلقائياً إلى ntfy:'
                  : 'Événements déclenchant une alerte ntfy automatique :'}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyOnNewRequest}
                    onChange={(e) => setNotifyOnNewRequest(e.target.checked)}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                  <span>
                    {lang === 'ar' ? 'طلب قطعة غيار جديد' : 'Nouvelle demande de pièce'}
                  </span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyOnNewQuote}
                    onChange={(e) => setNotifyOnNewQuote(e.target.checked)}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                  <span>
                    {lang === 'ar' ? 'وصول عرض سعر من تاجر' : 'Nouveau devis vendeur'}
                  </span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyOnAcceptedQuote}
                    onChange={(e) => setNotifyOnAcceptedQuote(e.target.checked)}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                  <span>
                    {lang === 'ar' ? 'قبول عرض وإتمام صفقة' : 'Acceptation d’un devis'}
                  </span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyOnNewMechanic}
                    onChange={(e) => setNotifyOnNewMechanic(e.target.checked)}
                    className="w-4 h-4 accent-[#0067C0]"
                  />
                  <span>
                    {lang === 'ar' ? 'تسجيل ورشة ميكانيك جديدة' : 'Nouveau garage inscrit'}
                  </span>
                </label>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleSaveConfig}
                  className="h-9 px-4 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0F7B0F] hover:bg-[#0C660C] text-white transition-colors cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'ar'
                      ? 'اعتماد وحفظ الإعدادات'
                      : 'Enregistrer la config ntfy'}
                  </span>
                </button>

                {savedNotice && (
                  <span className="text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F] flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    {isFirebaseAdmin
                      ? lang === 'ar'
                        ? 'تم الحفظ والمزامنة سحابياً لجميع الأجهزة'
                        : 'Enregistré et synchronisé sur Cloud'
                      : lang === 'ar'
                        ? 'تم الحفظ محلياً (وصّل Google Admin للمزامنة السحابية)'
                        : 'Enregistré localement'}
                  </span>
                )}
              </div>

              {configError && (
                <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
                  {configError}
                </p>
              )}
            </div>

            {/* Test Push Box */}
            <div className="space-y-3 pt-1">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">
                  {lang === 'ar' ? 'عنوان الإشعار التجريبي' : 'Titre du test'}
                </label>
                <input
                  type="text"
                  required
                  value={testTitle}
                  onChange={(e) => setTestTitle(e.target.value)}
                  className="w-full h-10 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">
                  {lang === 'ar' ? 'محتوى الرسالة' : 'Message push'}
                </label>
                <textarea
                  rows={2}
                  required
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  className="w-full p-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  disabled={isSending}
                  className="btn-primary h-10 px-5 text-xs disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {isSending
                      ? lang === 'ar'
                        ? 'جارِ الإرسال...'
                        : 'Envoi...'
                      : lang === 'ar'
                        ? 'إرسال إشعار تجريبي الآن'
                        : 'Envoyer une notif test'}
                  </span>
                </button>

                <a
                  href={appDeepLink}
                  className="h-10 px-4 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold border border-[#0067C0]/35 text-[#0067C0] dark:border-[#4CC2FF]/35 dark:text-[#4CC2FF] hover:bg-[#0067C0]/10 transition-colors"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'ar'
                      ? 'فتح في تطبيق ntfy'
                      : 'Ouvrir dans l’app ntfy'}
                  </span>
                </a>

                {devicePermission === 'granted' ? (
                  <div className="h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F] border border-[#0F7B0F]/30">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {lang === 'ar' ? 'إشعارات الجهاز مفعّلة' : 'Alertes système actives'}
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleRequestDevicePermission}
                    className="h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold border border-[#E2E8F0] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#1B1B1B] dark:text-[#F5F5F5] transition-colors cursor-pointer"
                  >
                    <Bell className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                    <span>
                      {lang === 'ar' ? 'تفعيل إشعارات الجهاز' : 'Activer alertes appareil'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => playNotificationChime()}
                  title={lang === 'ar' ? 'تجربة نغمة الإشعار' : 'Tester le son'}
                  className="h-10 px-3 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium border border-[#D4DBE4] dark:border-white/[0.12] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-[#5C5C5C] dark:text-[#A3A3A3] cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'نغمة التنبيه' : 'Son'}</span>
                </button>
              </div>

              {deviceNotice && (
                <p className="text-xs font-medium p-2.5 rounded-lg bg-[#0067C0]/10 text-[#0067C0] dark:text-[#4CC2FF] border border-[#0067C0]/20">
                  {deviceNotice}
                </p>
              )}

              {sendSuccess && (
                <p className="text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F] flex items-center gap-1.5 p-2.5 rounded-lg bg-[#0F7B0F]/10 border border-[#0F7B0F]/20">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'تم إرسال الإشعار بنجاح! تم تسليمه فوراً داخل التطبيق وعلى أجهزة ntfy المتصلة.'
                      : 'Notification envoyée avec succès sur l’app et les appareils ntfy !'}
                  </span>
                </p>
              )}

              {sendError && (
                <div className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5] p-2.5 rounded-lg bg-[#B91C1C]/10 border border-[#B91C1C]/20 leading-relaxed">
                  {sendError}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 p-5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.025] space-y-4">
            <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span>
                {lang === 'ar'
                  ? 'ربط هاتفك بتطبيق ntfy في 3 ثوانٍ'
                  : 'Connecter votre application ntfy'}
              </span>
            </h3>
            <ol className="space-y-2.5 text-xs text-[#3F3F46] dark:text-[#D4D4D8] list-decimal list-inside leading-relaxed">
              <li>
                {lang === 'ar'
                  ? 'افتح تطبيق ntfy الذي ثبتّه على هاتفك ثم اضغط زر (+) للاشتراك.'
                  : 'Ouvrez l’application ntfy sur votre téléphone puis appuyez sur (+).'}
              </li>
              <li>
                {lang === 'ar'
                  ? 'أدخل اسم القناة التالي (أو اضغط «فتح في تطبيق ntfy»):'
                  : 'Saisissez ce nom de canal (topic) :'}
                <code
                  dir="ltr"
                  className="mx-1 px-1.5 py-0.5 rounded bg-white dark:bg-[#1E1E1E] font-mono font-bold text-[#0067C0] dark:text-[#4CC2FF]"
                >
                  {draftConfig.topic}
                </code>
              </li>
              <li>
                {lang === 'ar'
                  ? 'من الآن فصاعداً، أي طلب قطعة أو عرض سعر أو ورشة جديدة على المنصة سيصلك كإشعار فوري على هاتفك.'
                  : 'Vous recevrez instantanément chaque demande, devis ou nouveau garage sur votre téléphone.'}
              </li>
            </ol>
          </div>
        </form>
      </div>

      {/* 2. QR Code & Link Shortener Studio */}
      <div className="fluent-card rounded-xl p-6 sm:p-8 space-y-6">
        <div className="border-b border-[#E2E8F0] dark:border-white/[0.08] pb-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
            <QrCode className="w-4 h-4" />
            <span>
              {lang === 'ar'
                ? 'رمز الاستجابة السريعة وتقصير الرابط'
                : 'Générateur QR Code & Raccourcisseur'}
            </span>
          </div>
          <h2 className="mt-1 text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {lang === 'ar'
              ? 'استوديو QR للطباعة ولافتات المحلات'
              : 'Studio QR Code & Liens de Partage'}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3]">
            {lang === 'ar'
              ? 'أنشئ رمز QR عالي الدقة لتعليقه في الورشات والمحلات ولحملات السوشيال ميديا، مع رابط مختصر للمنصة.'
              : 'Générez un QR code haute résolution pour vos affiches ateliers et créez un lien court pour vos partages.'}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* QR Card Preview */}
          <div className="lg:col-span-5 p-6 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E2E8F0] dark:border-white/[0.1] flex flex-col items-center text-center space-y-4 shadow-md">
            <div className="w-44 h-44 rounded-xl bg-white p-2.5 border border-[#E2E8F0] flex items-center justify-center shadow-xs">
              <img
                src={qrCodeImageUrl}
                alt="Texiar QR Code"
                className="w-full h-full object-contain"
              />
            </div>

            <div className="space-y-1 max-w-full px-2">
              <div className="inline-flex items-center justify-center gap-2 text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                <TexiarLogoMark className="w-6 h-6 shrink-0" />
                <span>{lang === 'ar' ? 'تيكسيار (Texiar)' : 'Texiar — Pièces Auto'}</span>
              </div>
              <div
                className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] font-mono truncate max-w-[260px]"
                dir="ltr"
              >
                {targetUrl}
              </div>
            </div>

            <a
              href={qrCodeImageUrl}
              download="texiar_qr_code.png"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary h-10 px-5 text-xs"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar' ? 'تحميل صورة QR Code' : 'Télécharger le QR Code'}
              </span>
            </a>
          </div>

          {/* Link Shortener & URL Customizer */}
          <div className="lg:col-span-7 space-y-5">
            <div className="space-y-2">
              <label className="block text-xs font-semibold">
                {lang === 'ar'
                  ? 'الرابط المراد تحويله إلى QR / تقصير'
                  : 'Lien cible'}
              </label>
              <input
                type="url"
                dir="ltr"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                className="w-full h-11 px-3.5 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setTargetUrl(appOrigin)}
                  className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#0067C0]/10 hover:text-[#0067C0]"
                >
                  {lang === 'ar' ? 'الصفحة الرئيسية' : 'Accueil'}
                </button>
                <button
                  type="button"
                  onClick={() => setTargetUrl(`${appOrigin}/?gate=admin`)}
                  className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#0067C0]/10 hover:text-[#0067C0]"
                >
                  {lang === 'ar' ? 'رابط الإدارة' : 'Lien Admin'}
                </button>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.025] space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar'
                    ? 'خدمة تقصير الرابط (Short Link)'
                    : 'Raccourcisseur de lien'}
                </h4>
                <button
                  type="button"
                  onClick={handleShortenLink}
                  className="btn-primary !min-h-[32px] h-8 !px-3 !rounded-lg text-xs"
                >
                  {lang === 'ar' ? 'إنشاء رابط مختصر' : 'Générer lien court'}
                </button>
              </div>

              {shortenedKey && (
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08]">
                  <code
                    dir="ltr"
                    className="text-xs font-mono font-bold text-[#0F7B0F] dark:text-[#6CCB5F] truncate"
                  >
                    {shortenedKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopyText(shortenedKey, 'link')}
                    className="h-8 px-3 inline-flex items-center gap-1 rounded-lg text-xs font-medium border border-[#D4DBE4] dark:border-white/[0.12] shrink-0"
                  >
                    {copiedLink ? (
                      <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedLink
                        ? lang === 'ar'
                          ? 'تم النسخ'
                          : 'Copié'
                        : lang === 'ar'
                          ? 'نسخ الرابط'
                          : 'Copier'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
