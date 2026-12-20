import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  MessageCircle,
  Plus,
  RotateCcw,
  Save,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Webhook,
} from 'lucide-react';
import { OUTREACH_AI_SYSTEM_PROMPT } from '../config/appConfig';
import { getTelegramUrl, useAppSettings } from '../context/SettingsContext';
import { TUNISIA_GOVERNORATES } from '../data/tunisiaCatalog';
import {
  DEFAULT_FAQ_RULES,
  DEFAULT_INVITE_TEMPLATE,
  OutreachFaqRule,
  OutreachSnapshot,
  ProspectStatus,
  addProspect,
  askOutreachAiAssistant,
  buildProspectWhatsAppUrl,
  bulkImportProspects,
  deleteProspect,
  getOutreachSnapshot,
  getWhatsAppApiStatus,
  renderInviteTemplate,
  sendOutreachBatch,
  subscribeOutreach,
  updateOutreachConfig,
  updateProspectStatus,
} from '../services/outreachService';
import { Language } from '../types/marketplace';

interface AdminOutreachTabProps {
  lang: Language;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: 'gemini' | 'faq_local';
}

const STATUS_OPTIONS: ProspectStatus[] = ['new', 'invited', 'replied', 'registered', 'ignored'];

export const AdminOutreachTab: React.FC<AdminOutreachTabProps> = ({ lang }) => {
  const { settings: liveSettings } = useAppSettings();
  const [snap, setSnap] = useState<OutreachSnapshot>(() => getOutreachSnapshot());
  useEffect(() => subscribeOutreach(setSnap), []);

  // Filters & Quick Add
  const [statusFilter, setStatusFilter] = useState<'all' | ProspectStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newShop, setNewShop] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newGov, setNewGov] = useState(TUNISIA_GOVERNORATES[0]?.ar ?? 'تونس');
  const [newSpecialty, setNewSpecialty] = useState('');

  // Bulk CSV Import
  const [showImport, setShowImport] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [importNotice, setImportNotice] = useState<string | null>(null);

  // Batch Auto-Invite state
  const [templateDraft, setTemplateDraft] = useState(snap.inviteTemplate);
  const [webhookDraft, setWebhookDraft] = useState(
    liveSettings.outreach_webhook_url || snap.webhookUrl
  );
  useEffect(() => {
    if (liveSettings.outreach_webhook_url) {
      setWebhookDraft(liveSettings.outreach_webhook_url);
    }
  }, [liveSettings.outreach_webhook_url]);
  const [sendingBatch, setSendingBatch] = useState(false);
  const [batchNotice, setBatchNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [waApiConfigured, setWaApiConfigured] = useState(false);
  const [useWaTemplate, setUseWaTemplate] = useState(false);
  const [waTemplateName, setWaTemplateName] = useState('');
  const [waTemplateLang, setWaTemplateLang] = useState<'ar' | 'fr'>('ar');

  useEffect(() => {
    void getWhatsAppApiStatus().then((status) => {
      setWaApiConfigured(status.configured);
      if (status.templateName) {
        setWaTemplateName(status.templateName);
        setUseWaTemplate(true);
      }
      if (status.templateLang === 'fr' || status.templateLang === 'ar') {
        setWaTemplateLang(status.templateLang);
      }
    });
  }, []);

  // AI FAQ Assistant state
  const [systemPromptDraft, setSystemPromptDraft] = useState(snap.systemPrompt);
  const [faqRulesDraft, setFaqRulesDraft] = useState<OutreachFaqRule[]>(snap.faqRules);
  const [showFaqEditor, setShowFaqEditor] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  // Test Chat Box
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text:
        lang === 'ar'
          ? liveSettings.free_launch_mode !== false
            ? `عسلامة! أنا المساعد الذكي الرسمي لمنصة قطعة تونس (Qit'a TN). جرّب تسألني أي سؤال يطرحه تاجر أو ميكانيكي (المنصة مجانية 100% خلال فترة الإطلاق بدون أي معاليم).`
            : `عسلامة! أنا المساعد الذكي الرسمي لمنصة قطعة تونس (Qit'a TN). جرّب تسألني أي سؤال يطرحه تاجر فيراي أو قطع غيار (مثلاً: كيفاش التجربة المجانية؟ كيفاش نخلص بـ D17؟ شنو هو الـ Escrow؟)`
          : liveSettings.free_launch_mode !== false
            ? `Bienvenue ! Je suis l'assistant IA officiel de Qit'a TN. La plateforme est 100% gratuite pendant la phase de lancement (aucuns frais de service).`
            : `Bienvenue ! Je suis l'assistant IA officiel de Qit'a TN. Testez une question de marchand (ex : essai gratuit, paiement D17, Escrow ${liveSettings.escrow_fee_percent}%, badge Pro).`,
      source: 'faq_local',
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, chatLoading]);

  const statusLabel = (s: ProspectStatus): string => {
    if (lang === 'ar') {
      switch (s) {
        case 'new':
          return 'جديد';
        case 'invited':
          return 'تمت دعوته';
        case 'replied':
          return 'ردّ علينا';
        case 'registered':
          return 'مسجّل بالمنصة';
        case 'ignored':
          return 'مؤجل / تجاهل';
      }
    }
    switch (s) {
      case 'new':
        return 'Nouveau';
      case 'invited':
        return 'Invité';
      case 'replied':
        return 'A répondu';
      case 'registered':
        return 'Inscrit';
      case 'ignored':
        return 'Ignoré';
    }
  };

  const statusColorClass = (s: ProspectStatus): string => {
    switch (s) {
      case 'new':
        return 'border-[#0284C7]/30 bg-[#0284C7]/10 text-[#0369A1] dark:text-[#7DD3FC]';
      case 'invited':
        return 'border-[#B45309]/30 bg-[#B45309]/10 text-[#92400E] dark:text-[#FBBF24]';
      case 'replied':
        return 'border-[#7C3AED]/30 bg-[#7C3AED]/10 text-[#6D28D9] dark:text-[#C4B5FD]';
      case 'registered':
        return 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]';
      case 'ignored':
        return 'border-[#94A3B8]/35 bg-black/[0.04] dark:bg-white/[0.06] text-[#64748B] dark:text-[#94A3B8]';
    }
  };

  const counts = useMemo(() => {
    const map = { total: snap.prospects.length, new: 0, invited: 0, replied: 0, registered: 0, ignored: 0 };
    snap.prospects.forEach((p) => {
      map[p.status] += 1;
    });
    return map;
  }, [snap.prospects]);

  const filteredProspects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return snap.prospects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (q) {
        const hay = `${p.name} ${p.shopName} ${p.phone} ${p.governorate} ${p.specialtyBrands}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [snap.prospects, statusFilter, searchQuery]);

  const sampleProspect = filteredProspects[0] ?? snap.prospects[0] ?? {
    name: 'كريم بن سالم',
    shopName: 'فيراي بن سالم',
    governorate: 'بن عروس',
    specialtyBrands: 'Peugeot, Renault',
  };

  const handleAddProspect = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = newPhone.replace(/\D/g, '');
    if (newName.trim().length < 2 || digits.length < 8) return;
    addProspect({
      name: newName,
      shopName: newShop || newName,
      phone: newPhone,
      governorate: newGov,
      specialtyBrands: newSpecialty || 'Toutes marques',
    });
    setNewName('');
    setNewShop('');
    setNewPhone('');
    setNewSpecialty('');
    setShowAddForm(false);
  };

  const handleBulkImport = () => {
    if (!csvText.trim()) return;
    const res = bulkImportProspects(csvText);
    setImportNotice(
      lang === 'ar'
        ? `تم استيراد ${res.added} تاجر جديد (وتم تجاهل ${res.skipped} سطر مكرر أو غير مكتمل).`
        : `${res.added} prospect(s) importé(s), ${res.skipped} ignoré(s).`
    );
    if (res.added > 0) setCsvText('');
    setTimeout(() => setImportNotice(null), 5000);
  };

  const handleSaveBatchConfig = () => {
    updateOutreachConfig({
      inviteTemplate: templateDraft,
      webhookUrl: webhookDraft.trim(),
    });
    setBatchNotice({
      ok: true,
      text: lang === 'ar' ? 'تم حفظ قالب الدعوة ورابط الـ Webhook.' : 'Modèle et Webhook enregistrés.',
    });
    setTimeout(() => setBatchNotice(null), 3500);
  };

  const handleSendBatch = async () => {
    setSendingBatch(true);
    setBatchNotice(null);
    const res = await sendOutreachBatch({
      template: templateDraft,
      webhookUrl: webhookDraft.trim(),
      preferBuiltinWhatsApp: waApiConfigured,
      useWhatsAppTemplate: useWaTemplate,
      whatsAppTemplateName: waTemplateName,
      whatsAppTemplateLang: waTemplateLang,
    });
    setSendingBatch(false);
    if (res.ok) {
      setBatchNotice({
        ok: true,
        text:
          res.mode === 'whatsapp_api'
            ? lang === 'ar'
              ? `تم الإرسال المباشر عبر Meta WhatsApp API إلى ${res.sentCount} تاجر بنجاح.`
              : `Envoyé via Meta WhatsApp API à ${res.sentCount} prospect(s).`
            : res.mode === 'webhook'
              ? lang === 'ar'
                ? `تم إرسال دفعة الدعوات لـ ${res.sentCount} تاجر عبر الـ Webhook وتحديث حالتهم إلى «تمت دعوته».`
                : `Lot envoyé à ${res.sentCount} prospect(s) via Webhook.`
              : lang === 'ar'
                ? `تم تجهيز دفعة ${res.sentCount} تاجر وتحديث حالتهم محليًا (يمكنك إضافة مفاتيح WhatsApp API أو رابط Webhook للإرسال التلقائي المباشر).`
                : `Lot de ${res.sentCount} prospect(s) mis en file (ajoutez WhatsApp API ou Webhook pour l'envoi auto).`,
      });
    } else if (res.error === 'NO_TARGETS') {
      setBatchNotice({
        ok: false,
        text:
          lang === 'ar'
            ? 'لا يوجد تجار بحالة «جديد» لإرسال الدعوات لهم حاليًا.'
            : 'Aucun prospect avec le statut « Nouveau » à inviter.',
      });
    } else {
      setBatchNotice({
        ok: false,
        text:
          lang === 'ar'
            ? `تعذر الإرسال التلقائي (${res.error || 'خطأ شبكة'}).`
            : `Échec de l'envoi automatique (${res.error || 'erreur réseau'}).`,
      });
    }
  };

  const handleSaveAiConfig = () => {
    updateOutreachConfig({
      systemPrompt: systemPromptDraft.trim() || OUTREACH_AI_SYSTEM_PROMPT,
      faqRules: faqRulesDraft,
    });
    setSettingsSavedMsg(
      lang === 'ar' ? 'تم حفظ إعدادات البوت وقواعد الأسئلة الشائعة.' : 'Persona et règles FAQ sauvegardées.'
    );
    setTimeout(() => setSettingsSavedMsg(null), 3500);
  };

  const handleUpdateFaqRule = (id: string, patch: Partial<OutreachFaqRule>) => {
    setFaqRulesDraft((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleResetTemplates = () => {
    setTemplateDraft(DEFAULT_INVITE_TEMPLATE);
    setSystemPromptDraft(OUTREACH_AI_SYSTEM_PROMPT);
    setFaqRulesDraft(DEFAULT_FAQ_RULES);
    updateOutreachConfig({
      inviteTemplate: DEFAULT_INVITE_TEMPLATE,
      systemPrompt: OUTREACH_AI_SYSTEM_PROMPT,
      faqRules: DEFAULT_FAQ_RULES,
    });
    setSettingsSavedMsg(
      lang === 'ar' ? 'تمت استعادة الإعدادات الافتراضية.' : 'Paramètres par défaut restaurés.'
    );
    setTimeout(() => setSettingsSavedMsg(null), 3000);
  };

  const handleSendChat = async (e?: React.FormEvent, presetQuestion?: string) => {
    e?.preventDefault();
    const q = (presetQuestion ?? chatInput).trim();
    if (!q || chatLoading) return;
    setChatInput('');
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: q,
    };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatLoading(true);
    const res = await askOutreachAiAssistant({
      question: q,
      systemPrompt: systemPromptDraft,
      faqRules: faqRulesDraft,
      lang,
    });
    setChatLoading(false);
    setChatMessages((prev) => [
      ...prev,
      {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: res.reply,
        source: res.source,
      },
    ]);
  };

  return (
    <div className="space-y-6">
      {/* KPI Overview Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: lang === 'ar' ? 'إجمالي التجار' : 'Total', val: counts.total, color: 'text-[#1B1B1B] dark:text-white' },
          { label: lang === 'ar' ? 'جدد' : 'Nouveaux', val: counts.new, color: 'text-[#0284C7] dark:text-[#38BDF8]' },
          { label: lang === 'ar' ? 'تمت دعوتهم' : 'Invités', val: counts.invited, color: 'text-[#B45309] dark:text-[#FBBF24]' },
          { label: lang === 'ar' ? 'ردّوا' : 'Répondus', val: counts.replied, color: 'text-[#7C3AED] dark:text-[#C4B5FD]' },
          { label: lang === 'ar' ? 'مسجّلون' : 'Inscrits', val: counts.registered, color: 'text-[#0F7B0F] dark:text-[#6CCB5F]' },
        ].map((item) => (
          <div key={item.label} className="fluent-card rounded-xl p-4 space-y-1 min-w-0">
            <div className="text-[11px] font-medium text-[#5C5C5C] dark:text-[#A3A3A3] truncate">
              {item.label}
            </div>
            <div className={`text-2xl font-bold font-mono-tabular ${item.color}`}>{item.val}</div>
          </div>
        ))}
      </section>

      {/* Section 1: Prospects Table + Bulk Import */}
      <section className="fluent-card rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-[#E2E8F0] dark:border-white/[0.08] space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <Users className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
              <h2 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar'
                  ? 'قائمة الاستقطاب (تجار قطع الغيار والفيراي)'
                  : 'Pipeline de prospection (Pièces & Ferraille)'}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm((p) => !p)}
                className="btn-primary !min-h-[34px] h-9 !px-3.5 text-xs"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ar' ? 'إضافة تاجر' : 'Ajouter'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowImport((p) => !p)}
                className="btn-secondary !min-h-[34px] h-9 !px-3.5 text-xs"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ar' ? 'استيراد CSV / قائمة' : 'Import CSV'}</span>
              </button>
              <a
                href={getTelegramUrl(liveSettings.telegram_handle)}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-crystal-soft !min-h-[34px] h-9 !px-3.5 text-xs inline-flex items-center gap-1.5 rounded-xl"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span dir="ltr">{liveSettings.telegram_handle}</span>
              </a>
            </div>
          </div>

          {showAddForm && (
            <form
              onSubmit={handleAddProspect}
              className="p-4 rounded-xl border border-[#0067C0]/20 dark:border-[#4CC2FF]/20 bg-[#0067C0]/[0.03] dark:bg-[#4CC2FF]/[0.05] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
            >
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم صاحب المحل *' : 'Nom du responsable *'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              />
              <input
                type="text"
                value={newShop}
                onChange={(e) => setNewShop(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم المحل / الفيراي' : 'Nom du magasin'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              />
              <input
                type="tel"
                dir="ltr"
                required
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="+216 XX XXX XXX *"
                className="h-9 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              />
              <select
                value={newGov}
                onChange={(e) => setNewGov(e.target.value)}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              >
                {TUNISIA_GOVERNORATES.map((g) => (
                  <option key={g.id} value={g[lang]}>
                    {g[lang]}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newSpecialty}
                onChange={(e) => setNewSpecialty(e.target.value)}
                placeholder={lang === 'ar' ? 'التخصص (Peugeot, VW...)' : 'Spécialités (Peugeot, VW...)'}
                className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              />
              <button type="submit" className="btn-primary h-9 text-xs">
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'حفظ في القائمة' : 'Ajouter à la file'}</span>
              </button>
            </form>
          )}

          {showImport && (
            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-black/[0.02] dark:bg-white/[0.03] space-y-3">
              <div className="text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar'
                  ? 'الصق قائمة التجار (سطر لكل تاجر: الاسم, المحل, الهاتف, الولاية, التخصص)'
                  : 'Collez votre liste CSV (une ligne : Nom, Magasin, Tél, Gouvernorat, Spécialité)'}
              </div>
              <textarea
                rows={4}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={
                  'أحمد الساحلي, فيراي النصر, 98112233, سوسة, Peugeot / Renault\nAli Ben Ali, Auto Pièces Nord, 55443322, Bizerte, VW / Audi'
                }
                className="w-full p-3 text-xs font-mono rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleBulkImport}
                  className="btn-primary !min-h-[34px] h-9 !px-4 text-xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'استيراد الكل الآن' : 'Importer en lot'}</span>
                </button>
                {importNotice && (
                  <span className="text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
                    {importNotice}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Filter & Search Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', ...STATUS_OPTIONS] as const).map((st) => {
                const active = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'btn-crystal-active'
                        : 'btn-crystal-soft text-[#475569] dark:text-[#CBD5E1]'
                    }`}
                  >
                    {st === 'all' ? (lang === 'ar' ? 'الكل' : 'Tous') : statusLabel(st)}
                  </button>
                );
              })}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#71717A] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={lang === 'ar' ? 'بحث بالاسم أو الولاية...' : 'Rechercher...'}
                className="w-full h-8 ps-8 pe-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.02] text-[#5C5C5C] dark:text-[#A3A3A3]">
                <th className="text-start font-semibold py-3 px-4">{lang === 'ar' ? 'التاجر / المحل' : 'Marchand'}</th>
                <th className="text-start font-semibold py-3 px-3">{lang === 'ar' ? 'الهاتف' : 'Tél'}</th>
                <th className="text-start font-semibold py-3 px-3">{lang === 'ar' ? 'الولاية' : 'Gouvernorat'}</th>
                <th className="text-start font-semibold py-3 px-3">{lang === 'ar' ? 'التخصص' : 'Spécialité'}</th>
                <th className="text-start font-semibold py-3 px-3">{lang === 'ar' ? 'الحالة' : 'Statut'}</th>
                <th className="text-end font-semibold py-3 px-4">{lang === 'ar' ? 'تواصل مباشر' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-white/[0.08]">
              {filteredProspects.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-[#6B7280] dark:text-[#9CA3AF]">
                    {lang === 'ar' ? 'لا يوجد تجار مطابقون.' : 'Aucun prospect trouvé.'}
                  </td>
                </tr>
              ) : (
                filteredProspects.map((p) => {
                  const waHref = buildProspectWhatsAppUrl(p, templateDraft);
                  const tgHref = getTelegramUrl(
                    liveSettings.telegram_handle,
                    renderInviteTemplate(templateDraft, p)
                  );
                  return (
                    <tr key={p.id} className="hover:bg-black/[0.015] dark:hover:bg-white/[0.02]">
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">{p.name}</div>
                        <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">{p.shopName}</div>
                      </td>
                      <td className="py-3 px-3 font-mono-tabular whitespace-nowrap" dir="ltr">
                        {p.phone}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">{p.governorate}</td>
                      <td className="py-3 px-3 text-[#5C5C5C] dark:text-[#A3A3A3]">{p.specialtyBrands}</td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <select
                          value={p.status}
                          onChange={(e) => updateProspectStatus(p.id, e.target.value as ProspectStatus)}
                          className={`h-7 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${statusColorClass(p.status)}`}
                        >
                          {STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st} className="text-[#1B1B1B] bg-white dark:bg-[#242424] dark:text-white">
                              {statusLabel(st)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => p.status === 'new' && updateProspectStatus(p.id, 'invited')}
                            title={lang === 'ar' ? 'إرسال دعوة عبر واتساب (القناة الرئيسية)' : 'Inviter via WhatsApp (principal)'}
                            className="h-7 px-2.5 inline-flex items-center gap-1 rounded-lg text-[11px] font-bold bg-[#16A34A] hover:bg-[#15803D] text-white shadow-xs"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>WhatsApp</span>
                          </a>
                          <a
                            href={tgHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => p.status === 'new' && updateProspectStatus(p.id, 'invited')}
                            title={lang === 'ar' ? `مشاركة عبر تليغرام ${liveSettings.telegram_handle}` : `Telegram ${liveSettings.telegram_handle}`}
                            className="h-7 px-2.5 inline-flex items-center gap-1 rounded-lg text-[11px] font-semibold bg-[#0284C7] hover:bg-[#0369A1] text-white"
                          >
                            <Send className="w-3 h-3" />
                            <span>TG</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => deleteProspect(p.id)}
                            aria-label={lang === 'ar' ? 'حذف' : 'Supprimer'}
                            className="h-7 w-7 inline-flex items-center justify-center rounded-lg text-[#B91C1C] dark:text-[#F87171] hover:bg-[#DC2626]/10 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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

      {/* Section 2: Auto-Invite Batch Template & Webhook Sender */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 fluent-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
              <Webhook className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span>
                {lang === 'ar'
                  ? 'قالب الدعوة التلقائية ودفعات الإرسال (Auto-Invite Batch)'
                  : 'Modèle d’invitation automatique & envoi en lot'}
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className="btn-secondary !min-h-[30px] h-7 !px-2.5 text-[11px]"
            >
              <span>{showPreview ? (lang === 'ar' ? 'إخفاء المعاينة' : 'Masquer') : lang === 'ar' ? 'معاينة رسالة' : 'Aperçu'}</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'المتغيرات المدعومة: {{name}} · {{governorate}} · {{specialty}} · '
                : 'Variables : {{name}} · {{governorate}} · {{specialty}} · '}
              <span dir="ltr" className="font-mono text-[#0067C0] dark:text-[#4CC2FF]">
                {getTelegramUrl(liveSettings.telegram_handle)}
              </span>
            </label>
            <textarea
              rows={6}
              value={templateDraft}
              onChange={(e) => setTemplateDraft(e.target.value)}
              className="w-full p-3 text-xs leading-relaxed rounded-xl border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
            />
          </div>

          {showPreview && (
            <div className="p-3.5 rounded-xl border border-[#0284C7]/25 bg-[#0284C7]/[0.05] text-xs whitespace-pre-wrap leading-relaxed text-[#1B1B1B] dark:text-[#E5E7EB]">
              {renderInviteTemplate(templateDraft, sampleProspect)}
            </div>
          )}

          {/* Built-in Meta WhatsApp Cloud API Status & Approved Template Option */}
          <div className="p-3.5 rounded-xl border border-[#16A34A]/25 bg-[#16A34A]/[0.05] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-[#15803D] dark:text-[#4ADE80] inline-flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {waApiConfigured
                    ? lang === 'ar'
                      ? 'WhatsApp Cloud API متصل وجاهز للإرسال المباشر من السيرفر'
                      : 'WhatsApp Cloud API connecté sur le serveur'
                    : lang === 'ar'
                      ? 'WhatsApp Cloud API المدمج بانتظار المفاتيح (WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID)'
                      : 'WhatsApp Cloud API intégré en attente des clés serveur'}
                </span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-[11px] font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={useWaTemplate}
                  onChange={(e) => setUseWaTemplate(e.target.checked)}
                  className="w-3.5 h-3.5 accent-[#16A34A]"
                />
                <span>
                  {lang === 'ar'
                    ? 'استخدام قالب Meta معتمد (Template)'
                    : 'Utiliser un modèle Meta (Template)'}
                </span>
              </label>

              {useWaTemplate && (
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                  <input
                    type="text"
                    dir="ltr"
                    value={waTemplateName}
                    onChange={(e) => setWaTemplateName(e.target.value)}
                    placeholder="qita_merchant_invite"
                    className="flex-1 min-w-[140px] h-8 px-2.5 text-xs font-mono rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
                  />
                  <select
                    value={waTemplateLang}
                    onChange={(e) => setWaTemplateLang(e.target.value === 'fr' ? 'fr' : 'ar')}
                    className="h-8 px-2 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
                  >
                    <option value="ar">AR</option>
                    <option value="fr">FR</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? 'رابط Webhook اختياري (Make / Zapier / n8n / WhatsApp API)'
                : 'URL Webhook optionnelle (Make / Zapier / n8n / WhatsApp API)'}
            </label>
            <input
              type="url"
              dir="ltr"
              value={webhookDraft}
              onChange={(e) => setWebhookDraft(e.target.value)}
              placeholder="https://hook.eu2.make.com/..."
              className="w-full h-9 px-3 text-xs font-mono rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={sendingBatch}
              onClick={handleSendBatch}
              className="btn-primary h-10 px-4 text-xs disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span>
                {sendingBatch
                  ? lang === 'ar'
                    ? 'جارٍ الإرسال...'
                    : 'Envoi...'
                  : lang === 'ar'
                    ? `Send Batch Now (${counts.new})`
                    : `Send Batch Now (${counts.new})`}
              </span>
            </button>
            <button
              type="button"
              onClick={handleSaveBatchConfig}
              className="btn-secondary h-10 px-4 text-xs"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'ar' ? 'حفظ القالب' : 'Enregistrer'}</span>
            </button>
          </div>

          {batchNotice && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
                batchNotice.ok
                  ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
                  : 'border-[#DC2626]/30 bg-[#DC2626]/10 text-[#B91C1C] dark:text-[#FCA5A5]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{batchNotice.text}</span>
            </div>
          )}

          {snap.logs.length > 0 && (
            <div className="pt-3 border-t border-[#E2E8F0] dark:border-white/[0.08] space-y-2">
              <div className="text-[11px] font-bold text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar' ? 'سجل آخر الدفعات المرسلة' : 'Historique des lots'}
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {snap.logs.slice(0, 6).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-2 text-[11px] px-3 py-1.5 rounded-lg bg-black/[0.025] dark:bg-white/[0.04]"
                  >
                    <span className="font-mono-tabular">
                      {new Date(log.createdAt).toLocaleString(lang === 'ar' ? 'ar-TN' : 'fr-TN', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <span className="font-semibold">
                      {log.recipientsCount} {lang === 'ar' ? 'مستلم' : 'dest.'} · {log.channel}
                    </span>
                    <span
                      className={
                        log.deliveryStatus === 'sent'
                          ? 'text-[#0F7B0F] dark:text-[#6CCB5F] font-bold'
                          : log.deliveryStatus === 'failed'
                            ? 'text-[#B91C1C] dark:text-[#F87171] font-bold'
                            : 'text-[#B45309] dark:text-[#FBBF24] font-bold'
                      }
                    >
                      {log.deliveryStatus}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Section 3: Built-in AI FAQ Assistant & System Prompt */}
        <div className="lg:col-span-5 fluent-card rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
              <span>
                {lang === 'ar'
                  ? 'المساعد الذكي وقواعد الردود (AI FAQ Bot)'
                  : 'Assistant IA & Règles FAQ'}
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setShowFaqEditor((p) => !p)}
              className="btn-secondary !min-h-[30px] h-7 !px-2.5 text-[11px]"
            >
              <Edit3 className="w-3 h-3" />
              <span>{lang === 'ar' ? 'تحرير القواعد' : 'Règles'}</span>
              {showFaqEditor ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          </div>

          {/* Interactive Test Chat Box */}
          <div className="rounded-xl border border-[#E2E8F0] dark:border-white/[0.1] bg-[#F8FAFC]/80 dark:bg-[#18181B]/70 flex flex-col h-72 overflow-hidden">
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              {chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[#0067C0] text-white dark:bg-[#4CC2FF] dark:text-[#0B192C]'
                        : 'bg-white dark:bg-[#27272A] border border-[#E2E8F0] dark:border-white/[0.08] text-[#1B1B1B] dark:text-[#F4F4F5]'
                    }`}
                  >
                    {msg.text}
                  </div>
                  {msg.role === 'assistant' && msg.source && (
                    <span className="mt-1 px-1.5 text-[10px] text-[#64748B] dark:text-[#94A3B8] inline-flex items-center gap-1">
                      <Sparkles className="w-2.5 h-2.5" />
                      {msg.source === 'gemini' ? 'Gemini AI' : lang === 'ar' ? 'رد ذكي (قواعد المنصة)' : 'FAQ locale'}
                    </span>
                  )}
                </div>
              ))}
              {chatLoading && (
                <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] px-2">
                  {lang === 'ar' ? 'جارٍ إعداد الرد...' : 'Rédaction...'}
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <div className="px-2.5 pt-2 flex flex-wrap gap-1 border-t border-[#E2E8F0] dark:border-white/[0.08]">
              {(lang === 'ar'
                ? ['قداش الاشتراك D17؟', 'كيفاش يخدم الـ Escrow؟', 'التجربة المجانية شهرين؟']
                : ['Tarif D17 ?', 'Comment marche Escrow ?', 'Essai 2 mois gratuit ?']
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => void handleSendChat(undefined, preset)}
                  className="text-[10px] px-2 py-1 rounded-md bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#0067C0]/10 text-[#334155] dark:text-[#CBD5E1] cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>

            <form onSubmit={(e) => void handleSendChat(e)} className="p-2 flex items-center gap-1.5">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={lang === 'ar' ? 'جرّب سؤال تاجر بالدارجة أو الفرنسية...' : 'Testez une question...'}
                className="flex-1 min-w-0 h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#242424]"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="btn-primary !min-h-[36px] h-9 !px-3 text-xs shrink-0 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>

          {/* Collapsible System Prompt + Editable FAQ Rules */}
          {showFaqEditor && (
            <div className="space-y-3 pt-2 border-t border-[#E2E8F0] dark:border-white/[0.08]">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                  System Prompt (Persona)
                </label>
                <textarea
                  rows={4}
                  dir="ltr"
                  value={systemPromptDraft}
                  onChange={(e) => setSystemPromptDraft(e.target.value)}
                  className="w-full p-2.5 text-[11px] font-mono rounded-lg border border-[#D4DBE4] dark:border-white/[0.12] bg-white dark:bg-[#1E1E20]"
                />
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pe-1">
                {faqRulesDraft.map((rule) => (
                  <div
                    key={rule.id}
                    className="p-2.5 rounded-lg border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.015] dark:bg-white/[0.025] space-y-1.5"
                  >
                    <div className="text-[11px] font-bold text-[#0067C0] dark:text-[#4CC2FF]">
                      {rule.topic}
                    </div>
                    <textarea
                      rows={2}
                      value={rule.answerAr}
                      onChange={(e) => handleUpdateFaqRule(rule.id, { answerAr: e.target.value })}
                      className="w-full p-2 text-[11px] rounded border border-[#D4DBE4] dark:border-white/[0.1] bg-white dark:bg-[#1E1E20]"
                    />
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={rule.answerFr}
                      onChange={(e) => handleUpdateFaqRule(rule.id, { answerFr: e.target.value })}
                      className="w-full p-2 text-[11px] rounded border border-[#D4DBE4] dark:border-white/[0.1] bg-white dark:bg-[#1E1E20]"
                    />
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveAiConfig}
                  className="btn-primary !min-h-[34px] h-9 !px-3.5 text-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'حفظ قواعد البوت' : 'Sauvegarder'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetTemplates}
                  className="btn-secondary !min-h-[34px] h-9 !px-3 text-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'استعادة الافتراضي' : 'Réinitialiser'}</span>
                </button>
              </div>
              {settingsSavedMsg && (
                <div className="text-[11px] font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
                  {settingsSavedMsg}
                </div>
              )}
            </div>
          )}

          <a
            href={getTelegramUrl(liveSettings.telegram_handle)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-semibold text-[#0284C7] dark:text-[#7DD3FC] hover:underline inline-flex items-center gap-1"
          >
            <ExternalLink className="w-3 h-3" />
            <span>
              {lang === 'ar'
                ? `فتح قناة الدعم المباشر على تليغرام ${liveSettings.telegram_handle}`
                : `Ouvrir le support direct Telegram ${liveSettings.telegram_handle}`}
            </span>
          </a>
        </div>
      </section>
    </div>
  );
};
