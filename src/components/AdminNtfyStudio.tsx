import React, { useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  ExternalLink,
  QrCode,
  Send,
  Share2,
  Sparkles,
  Smartphone,
  Wrench,
  Zap,
} from 'lucide-react';
import { TranslationBundle } from '../i18n/translations';
import { sanitizeHttpUrl } from '../services/marketplaceRepository';
import { Language } from '../types/marketplace';
import { TexiarLogoMark } from './BrandMark';

interface AdminNtfyStudioProps {
  lang: Language;
  t: TranslationBundle;
}

export const AdminNtfyStudio: React.FC<AdminNtfyStudioProps> = ({ lang }) => {
  const [ntfyTopic, setNtfyTopic] = useState('qitatn_tunis_alerts_2026');
  const [ntfyServer, setNtfyServer] = useState('https://ntfy.sh');
  const [testTitle, setTestTitle] = useState(
    lang === 'ar' ? 'طلب قطعة جديد في سوسة (بيجو 208)' : 'Nouvelle demande Sousse (Peugeot 208)'
  );
  const [testMessage, setTestMessage] = useState(
    lang === 'ar'
      ? 'تم إرسال طلب كريمايير جديد برقم VIN #VF3CC8HR... مع توصيل 24 ساعة.'
      : 'Crémaillère demandée avec N° VIN validé. Délai express 24h.'
  );
  const [isSending, setIsSending] = useState(false);
  const [sendSuccess, setSendSuccess] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const [targetUrl, setTargetUrl] = useState(() =>
    typeof window !== 'undefined' ? window.location.origin : 'https://qitatn.tn'
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [shortenedKey, setShortenedKey] = useState<string | null>(null);

  const appOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://qitatn.tn';
  const qrCodeImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(targetUrl)}`;

  const handleTestNtfyPush = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    setSendSuccess(false);
    setSendError(null);

    const safeServer = sanitizeHttpUrl(ntfyServer)?.replace(/\/+$/, '');
    const cleanTopic = ntfyTopic.trim();
    if (!safeServer) {
      setSendError(lang === 'ar' ? 'رابط خادم ntfy غير صالح' : 'URL du serveur ntfy invalide');
      setIsSending(false);
      return;
    }
    if (!cleanTopic) {
      setSendError(lang === 'ar' ? 'يرجى إدخال اسم قناة ntfy صحيح' : 'Veuillez saisir un topic ntfy valide');
      setIsSending(false);
      return;
    }

    try {
      const res = await fetch(`${safeServer}/${encodeURIComponent(cleanTopic)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          Title: testTitle.trim(),
          Priority: '4',
          Tags: 'wrench,car,qitatn',
        },
        body: testMessage.trim(),
      });

      if (res.ok) {
        setSendSuccess(true);
      } else {
        setSendError(`HTTP ${res.status} — ${res.statusText}`);
      }
    } catch (err) {
      setSendError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSending(false);
    }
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

  const handleCopyText = (text: string, type: 'link' | 'short') => {
    navigator.clipboard?.writeText(text).catch(() => {});
    if (type === 'link') {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Ntfy Push Notifications Section */}
      <div className="fluent-card rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2E8F0] dark:border-white/[0.08] pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
              <Bell className="w-4 h-4" />
              <span>{lang === 'ar' ? 'تنبيهات فورية عبر ntfy.sh' : 'Notifications Push ntfy.sh'}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar' ? 'ربط إشعارات التجار والطلبات الفورية' : 'Centre Push Ntfy & Alertes Vendeurs'}
            </h2>
            <p className="text-xs sm:text-sm text-[#5C5C5C] dark:text-[#A3A3A3] max-w-2xl">
              {lang === 'ar'
                ? 'استقبل إشعارات فورية على هاتفك أو حاسوبك فور إرسال أي عميل طلب قطعة غيار جديد في تونس دون الحاجة لخوادم معقدة.'
                : 'Recevez des alertes instantanées sur mobile dès qu’un client publie une demande de pièce en Tunisie.'}
            </p>
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#0F7B0F]/30 bg-[#0F7B0F]/10 dark:bg-[#6CCB5F]/15 text-[#0F7B0F] dark:text-[#6CCB5F] text-xs font-semibold shrink-0">
            <Zap className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'مفعل ومباشر' : 'Prêt à l’emploi'}</span>
          </div>
        </div>

        <form onSubmit={handleTestNtfyPush} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-4">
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
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={ntfyTopic}
                  onChange={(e) => setNtfyTopic(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
                />
              </div>
            </div>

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
                rows={3}
                required
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                className="w-full p-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E1E]"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={isSending}
                className="h-10 px-5 inline-flex items-center gap-2 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] text-white dark:text-[#0B192C] transition-colors disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {isSending
                    ? lang === 'ar'
                      ? 'جارِ الإرسال...'
                      : 'Envoi...'
                    : lang === 'ar'
                      ? 'إرسال إشعار تجريبي فوري'
                      : 'Envoyer une notif test'}
                </span>
              </button>

              <a
                href={`${sanitizeHttpUrl(ntfyServer)?.replace(/\/+$/, '') || 'https://ntfy.sh'}/${encodeURIComponent(ntfyTopic)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 px-4 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium border border-[#D4DBE4] dark:border-white/[0.12] hover:bg-black/[0.04]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'فتح القناة في المتصفح' : 'Ouvrir le canal ntfy'}</span>
              </a>
            </div>

            {sendSuccess && (
              <p className="text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F] flex items-center gap-1.5">
                <Check className="w-4 h-4" />
                <span>
                  {lang === 'ar'
                    ? 'تم إرسال الإشعار بنجاح عبر ntfy.sh إلى جميع الأجهزة المشتركة!'
                    : 'Notification push envoyée avec succès via ntfy.sh !'}
                </span>
              </p>
            )}

            {sendError && (
              <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
                {lang === 'ar' ? `فشل الإرسال: ${sendError}` : `Erreur d'envoi : ${sendError}`}
              </p>
            )}
          </div>

          <div className="lg:col-span-6 p-5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.025] space-y-4">
            <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span>{lang === 'ar' ? 'كيف تستقبل التنبيهات على هاتفك؟' : 'Comment recevoir les alertes sur mobile ?'}</span>
            </h3>
            <ol className="space-y-2.5 text-xs text-[#3F3F46] dark:text-[#D4D4D8] list-decimal list-inside leading-relaxed">
              <li>
                {lang === 'ar'
                  ? 'حمّل تطبيق **ntfy** المجاني من متجر Google Play أو Apple App Store.'
                  : 'Téléchargez l’application gratuite **ntfy** sur Play Store ou App Store.'}
              </li>
              <li>
                {lang === 'ar'
                  ? 'اضغط على زر (+) في التطبيق وأدخل اسم القناة:'
                  : 'Appuyez sur (+) dans l’application et saisissez le topic :'}
                <code
                  dir="ltr"
                  className="mx-1 px-1.5 py-0.5 rounded bg-white dark:bg-[#1E1E1E] font-mono font-bold text-[#0067C0] dark:text-[#4CC2FF]"
                >
                  {ntfyTopic}
                </code>
              </li>
              <li>
                {lang === 'ar'
                  ? 'ستصلك فورًا أي تنبيهات لطلبات قطع الغيار وعروض الأسعار الجديدة!'
                  : 'Vous recevrez instantanément toutes les alertes de commandes et devis !'}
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
            <span>{lang === 'ar' ? 'رمز الاستجابة السريعة وتقصير الرابط' : 'Générateur QR Code & Raccourcisseur'}</span>
          </div>
          <h2 className="mt-1 text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
            {lang === 'ar' ? 'استوديو QR للطباعة ولافتات المحلات' : 'Studio QR Code & Liens de Partage'}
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
              <img src={qrCodeImageUrl} alt="Texiar QR Code" className="w-full h-full object-contain" />
            </div>

            <div className="space-y-1 max-w-full px-2">
              <div className="inline-flex items-center justify-center gap-2 text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                <TexiarLogoMark className="w-6 h-6 shrink-0" />
                <span>{lang === 'ar' ? 'تيكسيار (Texiar)' : 'Texiar — Pièces Auto'}</span>
              </div>
              <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] font-mono truncate max-w-[260px]" dir="ltr">
                {targetUrl}
              </div>
            </div>

            <a
              href={qrCodeImageUrl}
              download="texiar_qr_code.png"
              target="_blank"
              rel="noopener noreferrer"
              className="h-10 px-5 inline-flex items-center gap-2 rounded-lg text-xs font-semibold bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] text-white dark:text-[#0B192C] transition-colors whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'تحميل صورة QR Code' : 'Télécharger le QR Code'}</span>
            </a>
          </div>

          {/* Link Shortener & URL Customizer */}
          <div className="lg:col-span-7 space-y-5">
            <div className="space-y-2">
              <label className="block text-xs font-semibold">
                {lang === 'ar' ? 'الرابط المراد تحويله إلى QR / تقصير' : 'Lien cible'}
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
                  {lang === 'ar' ? 'خدمة تقصير الرابط (Short Link)' : 'Raccourcisseur de lien'}
                </h4>
                <button
                  type="button"
                  onClick={handleShortenLink}
                  className="h-8 px-3 rounded-lg text-xs font-semibold bg-[#0067C0] dark:bg-[#4CC2FF] text-white dark:text-[#0B192C]"
                >
                  {lang === 'ar' ? 'إنشاء رابط مختصر' : 'Générer lien court'}
                </button>
              </div>

              {shortenedKey && (
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08]">
                  <code dir="ltr" className="text-xs font-mono font-bold text-[#0F7B0F] dark:text-[#6CCB5F] truncate">
                    {shortenedKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopyText(shortenedKey, 'link')}
                    className="h-8 px-3 inline-flex items-center gap-1 rounded-lg text-xs font-medium border border-[#D4DBE4] dark:border-white/[0.12] shrink-0"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-[#0F7B0F]" /> : <Copy className="w-3.5 h-3.5" />}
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
