import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Lightbulb,
  RefreshCw,
  Rocket,
  RotateCcw,
  ShieldCheck,
  Webhook,
  X,
} from 'lucide-react';
import { useAppSettings } from '../context/SettingsContext';
import { getPlatformShortUrl, getPromoBaseOrigin } from '../services/shortLinkService';
import { Language } from '../types/marketplace';

export type PlaybookTabId = 'webhook' | 'roadmap' | 'tips';

interface ChecklistItem {
  id: string;
  phase: 'webhook' | 'week1' | 'week3' | 'month2';
  titleAr: string;
  titleFr: string;
  descAr: string;
  descFr: string;
  copyText?: string;
  copyLabelAr?: string;
  copyLabelFr?: string;
}

const STORAGE_KEY = 'qita_tn_launch_playbook_checks_v1';

export function getLaunchPlaybookDoneCount(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return Object.values(parsed).filter(Boolean).length;
  } catch {
    return 0;
  }
}

export const TOTAL_PLAYBOOK_STEPS = 11;

interface AdminLaunchPlaybookModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  onJumpToTab?: (tab: 'owner_hub' | 'outreach_ai' | 'platform_settings' | 'mechanics' | 'ferraille') => void;
  onProgressChange?: (doneCount: number) => void;
}

export const AdminLaunchPlaybookModal: React.FC<AdminLaunchPlaybookModalProps> = ({
  open,
  onClose,
  lang,
  onJumpToTab,
  onProgressChange,
}) => {
  const { settings } = useAppSettings();
  const origin = getPromoBaseOrigin(settings.custom_promo_url);
  const webhookUrl = `${origin}/api/whatsapp/webhook`;
  const shortUrl = getPlatformShortUrl(settings.custom_promo_url);

  const [activeTab, setActiveTab] = useState<PlaybookTabId>('webhook');
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [checkingWa, setCheckingWa] = useState(false);
  const [waCheckInfo, setWaCheckInfo] = useState<{
    configured: boolean;
    verifyTokenConfigured: boolean;
    appSecretConfigured: boolean;
    autoReplyReady: boolean;
    inboxCount: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    void handleCheckServerStatus();
  }, [open]);

  const handleCheckServerStatus = async () => {
    setCheckingWa(true);
    try {
      const res = await fetch('/api/whatsapp/status', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as {
          configured?: boolean;
          verifyTokenConfigured?: boolean;
          appSecretConfigured?: boolean;
          autoReplyReady?: boolean;
          inboxCount?: number;
        };
        setWaCheckInfo({
          configured: Boolean(data.configured),
          verifyTokenConfigured: Boolean(data.verifyTokenConfigured),
          appSecretConfigured: Boolean(data.appSecretConfigured),
          autoReplyReady: Boolean(data.autoReplyReady),
          inboxCount: Number(data.inboxCount) || 0,
        });
      }
    } catch {
      // Ignore network issues silently
    } finally {
      setCheckingWa(false);
    }
  };

  const toggleItem = (id: string) => {
    setChecked((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      onProgressChange?.(Object.values(next).filter(Boolean).length);
      return next;
    });
  };

  const resetProgress = () => {
    setChecked({});
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    onProgressChange?.(0);
  };

  const handleCopy = (key: string, value: string) => {
    try {
      void navigator.clipboard?.writeText(value);
    } catch {
      // Ignore clipboard failures
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const webhookSteps: ChecklistItem[] = [
    {
      id: 'wh_url',
      phase: 'webhook',
      titleAr: '1. لصق رابط الـ Webhook الصحيح في Meta',
      titleFr: '1. Coller la bonne URL de rappel dans Meta',
      descAr: `في Meta Developers ← تطبيقك ← WhatsApp ← Configuration، ضع الرابط المنشور الفعلي (${webhookUrl}) وليس رابط ais-pre.`,
      descFr: `Dans Meta Developers → WhatsApp → Configuration, collez l'URL publiée (${webhookUrl}) et non l'URL ais-pre.`,
      copyText: webhookUrl,
      copyLabelAr: 'نسخ رابط Webhook',
      copyLabelFr: 'Copier Callback URL',
    },
    {
      id: 'wh_token',
      phase: 'webhook',
      titleAr: '2. مطابقة Verify Token والضغط على Vérifier et enregistrer',
      titleFr: '2. Vérifier le jeton puis cliquer Vérifier et enregistrer',
      descAr: 'أدخل نفس رمز التحقق المحفوظ في أسرار الخادم (WHATSAPP_VERIFY_TOKEN) ثم اضغط زر الحفظ الأزرق في Meta ليظهر علامة القبول الخضراء.',
      descFr: 'Saisissez le jeton configuré dans WHATSAPP_VERIFY_TOKEN puis cliquez sur Vérifier et enregistrer.',
    },
    {
      id: 'wh_subscribe',
      phase: 'webhook',
      titleAr: '3. تفعيل حقل الاشتراك (messages) داخل Meta',
      titleFr: '3. Activer l’abonnement au champ messages',
      descAr: 'بعد نجاح التحقق مباشرة، اضغط Gérer / Manage بجانب Champs de webhook وفعّل خيار messages — بدونه لن تصل ردود التجار للبوت.',
      descFr: 'Cliquez sur Gérer à côté des champs Webhook et activez « messages » pour recevoir les réponses entrantes.',
    },
    {
      id: 'wh_test',
      phase: 'webhook',
      titleAr: '4. اختبار الإرسال والاستقبال والرد الذكي',
      titleFr: '4. Tester l’envoi et la réponse auto IA',
      descAr: 'من تبويب «إعدادات المنصة» أرسل رسالة اختبار لرقمك، ثم أرسل كلمة (السلام عليكم) من هاتف آخر لرقم العمل وتأكد من وصول رد تلقائي يتضمن الرابط القصير.',
      descFr: 'Envoyez un message test depuis Paramètres, puis répondez depuis un autre téléphone pour vérifier la réponse IA.',
    },
  ];

  const roadmapSteps: ChecklistItem[] = [
    {
      id: 'rm_w1_mech',
      phase: 'week1',
      titleAr: 'الأسبوع 1 · استقطاب 15 ورشة ميكانيك وديانوستيك (تونس، بن عروس، صفاقس، سوسة)',
      titleFr: 'Semaine 1 · Recruter 15 garages & diagnostics (Grand Tunis, Sfax, Sousse)',
      descAr: 'الميكانيكي يطلب قطعاً كل أسبوع عكس السائق العادي. تواصل مع الورشات عبر تبويب «الاستقطاب الآلي» واعرض عليهم الإدراج المجاني في الدليل + البحث بالـ VIN.',
      descFr: 'Un mécanicien cherche des pièces chaque semaine. Invitez les garages gratuitement via Outreach.',
    },
    {
      id: 'rm_w1_ferraille',
      phase: 'week1',
      titleAr: 'الأسبوع 1–2 · تسجيل أول 25 محل فيراي وقطع غيار نشط',
      titleFr: 'Semaine 1-2 · Activer les 25 premiers vendeurs & ferrailles',
      descAr: 'ابدأ بالأكثر تفاعلاً في اليهودية، المنيهلة، مساكن، وصفاقس. ارسل 25–35 رسالة يومياً فقط مع ترك خيار STOP ليبقى رقمك آمناً.',
      descFr: 'Ciblez 25 à 35 contacts ciblés par jour avec mention STOP pour protéger le numéro.',
    },
    {
      id: 'rm_w2_fb',
      phase: 'week1',
      titleAr: 'الأسبوع 2 · حملة مجموعات فيسبوك التونسية بصور الهوية الجديدة',
      titleFr: 'Semaine 2 · Publier dans les groupes Facebook tunisiens avec nos visuels',
      descAr: `انشر بوست يومي واحد في مجموعات السيارات التونسية مرفوقاً بأحد تصاميم الحقيبة الإعلامية والرابط القصير (${shortUrl}) لتوليد طلبات حقيقية.`,
      descFr: `Publiez 1 post/jour dans les groupes auto avec nos visuels et le lien court (${shortUrl}).`,
      copyText: `تلوّج على قطعة غيار لسيارتك (جديدة ولا فيراي) بلا ما تضيع نهارك في التليفونات؟ 🚗🔧\nابعت طلبك في 30 ثانية بالـ VIN ولا صورة القطعة على قطعة تونس وتوصلك عروض التجار من 24 ولاية مجاناً:\n🔗 ${shortUrl}`,
      copyLabelAr: 'نسخ منشور فيسبوك للمشترين',
      copyLabelFr: 'Copier post Facebook acheteurs',
    },
    {
      id: 'rm_w3_radar',
      phase: 'week3',
      titleAr: 'الأسبوع 3–4 · تفعيل قاعدة «لا طلب بدون عرض خلال 30 دقيقة»',
      titleFr: 'Semaine 3-4 · Règle d’or : zéro demande sans devis sous 30 min',
      descAr: 'استخدم «القيادة والإشهار التلقائي»: كل طلب ينشره حريف، أرسله فوراً بالواتساب لـ 3 تجار في نفس الولاية. التاجر لا يقتنع إلا عندما يصله زبون فعلي.',
      descFr: 'Transférez manuellement ou via Auto-Promo chaque nouvelle demande à 3 vendeurs ciblés.',
    },
    {
      id: 'rm_m2_proof',
      phase: 'month2',
      titleAr: 'الشهر 2 · توثيق التجار الملتزمين بشارة «موثّق Pro» (مجاناً لأول الشهر)',
      titleFr: 'Mois 2 · Attribuer le badge Vérifié Pro aux vendeurs réactifs',
      descAr: 'كافئ أسرع 10 محلات في الرد بشارة التوثيق لرفع مستوى الثقة ونشر حالات نجاح حقيقية (مثال: قطعة وصلت من بن عروس إلى قابس).',
      descFr: 'Récompensez les 10 vendeurs les plus rapides pour créer de la preuve sociale.',
    },
    {
      id: 'rm_m2_ads',
      phase: 'month2',
      titleAr: 'الشهر 2 · إطلاق إعلان ممول صغير على فيسبوك (30–50 د.ت) للطلبات',
      titleFr: 'Mois 2 · Lancer une petite campagne Facebook ciblée (30-50 TND)',
      descAr: 'بعد التأكد أن التجار يردون بسرعة، وجّه إعلاناً بسيطاً بالبانر التفاعلي لزيادة الطلبات اليومية في الولايات الكبرى.',
      descFr: 'Une fois les vendeurs actifs, boostez la demande acheteur via une annonce ciblée.',
    },
    {
      id: 'rm_m2_monetize',
      phase: 'month2',
      titleAr: 'نهاية الشهر 2 · تفعيل باقات D17 والوساطة الآمنة (5% Escrow)',
      titleFr: 'Fin Mois 2 · Activer les abonnements D17 et l’Escrow 5%',
      descAr: 'عندما تصبح المنصة مصدراً يومياً للمبيعات، أدخل رقم D17 في الإعدادات وأوقف «وضع الإطلاق المجاني» لبدء العائد المالي.',
      descFr: 'Renseignez votre D17 et désactivez le mode gratuit dans Paramètres.',
    },
  ];

  const tipsList = [
    {
      num: '01',
      titleAr: 'لا تبع للتاجر «فكرة موقع» — بل أرسل له «حريفاً جاهزاً»',
      titleFr: 'Ne vendez pas un site — apportez un client prêt avec son VIN',
      bodyAr:
        'في تونس، التاجر يقتنع بالتجربة لا بالشرح الطويل. أفضل رسالة هي: "عسلامة، عندنا حريف يلوّج على قطعة [كذا] لسيارة [كذا] في ولايتك، سجّل مجاناً وبعثلو السوم توا".',
      bodyFr:
        'Le message le plus convertissant en Tunisie : « Bonjour, un client cherche cette pièce exacte dans votre gouvernorat — inscrivez-vous gratuitement et envoyez votre prix. »',
    },
    {
      num: '02',
      titleAr: 'الميكانيكي والديانوستيك هما الوقود المجاني للمنصة',
      titleFr: 'Les garages & diagnostics sont votre moteur de croissance',
      bodyAr:
        'السائق يطلب قطعة مرة كل عام، أما الورشة فتطلب 3 إلى 10 قطع أسبوعياً. كل ميكانيكي تسجله في دليل الورشات يتحول إلى مشتري دائم يجلب حركة مستمرة لتجار الفيراي.',
      bodyFr:
        'Un automobiliste commande 1 fois/an ; un garage commande plusieurs fois par semaine. Priorisez leur inscription gratuite.',
    },
    {
      num: '03',
      titleAr: 'حماية رقم واتساب الرسمي من التقييد',
      titleFr: 'Protéger votre numéro WhatsApp officiel',
      bodyAr:
        'لا ترسل مئات الرسائل دفعة واحدة لجهات لم تتواصل معك. التزم بـ 30 إلى 40 رسالة يومياً على دفعات متباعدة، وضع دائماً رابط المنصة القصير وخيار STOP، وتواصل فقط مع من يرد أو في أوقات العمل (09:00–12:30 و15:00–18:30).',
      bodyFr:
        'Limitez les envois initiaux à 30–40/jour par vagues espacées pendant les horaires d’ouverture, avec option STOP systématique.',
    },
    {
      num: '04',
      titleAr: 'سرعة الرد في الدقائق الـ 15 الأولى تصنع السمعة',
      titleFr: 'La règle des 15 premières minutes',
      bodyAr:
        'عندما ينشر زبون طلباً ولا يجد أي عرض خلال نصف ساعة لن يعود للمنصة. اجعل تنبيهات ntfy على هاتفك لمتابعة كل طلب جديد وتوجيهه فوراً عبر رادار «القيادة التلقائية».',
      bodyFr:
        'Activez les notifications ntfy sur votre mobile pour relayer immédiatement toute nouvelle demande sans réponse.',
    },
    {
      num: '05',
      titleAr: 'الانتقال التدريجي للربح بعد 60 يوماً دون خسارة التجار',
      titleFr: 'Transition douce vers le payant après 60 jours',
      bodyAr:
        'قبل إنهاء الوضع المجاني بأسبوع، أرسل للتجار الأكثر مبيعاً إحصائيات عدد الطلبات التي وصلتهم مجاناً، وامنح الأوائل خصماً أو شهراً إضافياً في باقة موثّق Pro عند الدفع عبر D17.',
      bodyFr:
        'Une semaine avant la fin des 60 jours, partagez à chaque vendeur ses statistiques de demandes reçues avant d’activer D17.',
    },
  ];

  if (!open) return null;

  const doneCount = Object.values(checked).filter(Boolean).length;
  const progressPct = Math.round((doneCount / TOTAL_PLAYBOOK_STEPS) * 100);

  const progressWidthClass = [
    'w-0',
    'w-[9%]',
    'w-[18%]',
    'w-[27%]',
    'w-[36%]',
    'w-[45%]',
    'w-[55%]',
    'w-[64%]',
    'w-[73%]',
    'w-[82%]',
    'w-[91%]',
    'w-full',
  ][Math.min(Math.max(doneCount, 0), TOTAL_PLAYBOOK_STEPS)];

  const renderChecklistRow = (item: ChecklistItem) => {
    const isDone = Boolean(checked[item.id]);
    return (
      <div
        key={item.id}
        className={`p-4 rounded-xl border transition-colors ${
          isDone
            ? 'border-[#0F7B0F]/35 bg-[#0F7B0F]/[0.04] dark:border-[#6CCB5F]/35 dark:bg-[#6CCB5F]/[0.06]'
            : 'border-[#E2E8F0] dark:border-white/[0.08] bg-white dark:bg-[#222225]'
        }`}
      >
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => toggleItem(item.id)}
            aria-pressed={isDone}
            className={`mt-0.5 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isDone
                ? 'bg-[#0F7B0F] border-[#0F7B0F] text-white dark:bg-[#6CCB5F] dark:border-[#6CCB5F] dark:text-[#0B192C]'
                : 'border-[#CBD5E1] dark:border-white/[0.25] bg-white dark:bg-[#1B1B1B] hover:border-[#0067C0]'
            }`}
          >
            {isDone && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
          </button>

          <div className="flex-1 min-w-0 space-y-1.5">
            <button
              type="button"
              onClick={() => toggleItem(item.id)}
              className={`text-start font-bold text-sm leading-snug cursor-pointer ${
                isDone
                  ? 'text-[#0F7B0F] dark:text-[#6CCB5F] line-through decoration-[#0F7B0F]/50'
                  : 'text-[#1B1B1B] dark:text-[#F5F5F5]'
              }`}
            >
              {lang === 'ar' ? item.titleAr : item.titleFr}
            </button>
            <p className="text-xs leading-relaxed text-[#5C5C5C] dark:text-[#B3B3B3]">
              {lang === 'ar' ? item.descAr : item.descFr}
            </p>
            {item.copyText && (
              <div className="pt-1 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(item.id, item.copyText!)}
                  className="btn-secondary !min-h-[34px] h-8 !px-3 text-xs"
                >
                  {copiedKey === item.id ? (
                    <Check className="w-3.5 h-3.5 text-[#0F7B0F]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedKey === item.id
                      ? lang === 'ar'
                        ? 'تم النسخ'
                        : 'Copié'
                      : lang === 'ar'
                        ? item.copyLabelAr
                        : item.copyLabelFr}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-3 sm:p-5 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="launch-playbook-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-[#E2E8F0] dark:border-white/[0.12] bg-[#F8FAFC] dark:bg-[#19191B] shadow-2xl overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-5 py-4 sm:px-6 bg-white dark:bg-[#202023] border-b border-[#E2E8F0] dark:border-white/[0.08] flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'غرفة قيادة الإطلاق · قطعة تونس'
                  : 'Guide de lancement · Qit’a TN'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {doneCount}/{TOTAL_PLAYBOOK_STEPS}{' '}
                {lang === 'ar' ? 'منجز' : 'fait(s)'} ({progressPct}%)
              </span>
            </div>
            <h2
              id="launch-playbook-title"
              className="text-lg sm:text-xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]"
            >
              {lang === 'ar'
                ? 'تشغيل الـ Webhook وخطة العمل العملية لـ 60 يوماً'
                : 'Activation Webhook & Plan d’action 60 jours'}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {doneCount > 0 && (
              <button
                type="button"
                onClick={resetProgress}
                title={lang === 'ar' ? 'إعادة ضبط التقدم' : 'Réinitialiser'}
                className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] dark:border-white/[0.12] text-xs font-semibold text-[#5C5C5C] dark:text-[#B3B3B3] hover:text-[#1B1B1B] dark:hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {lang === 'ar' ? 'تصفير' : 'Reset'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
              className="w-9 h-9 rounded-lg border border-[#E2E8F0] dark:border-white/[0.12] flex items-center justify-center text-[#5C5C5C] dark:text-[#B3B3B3] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Progress Bar + Segmented Navigation */}
        <div className="px-5 pt-3 pb-3 sm:px-6 bg-white/80 dark:bg-[#202023]/80 border-b border-[#E2E8F0] dark:border-white/[0.08] space-y-3">
          <div className="w-full h-1.5 rounded-full bg-black/[0.07] dark:bg-white/[0.08] overflow-hidden">
            <div
              className={`h-full bg-[#0067C0] dark:bg-[#4CC2FF] transition-all duration-200 ${progressWidthClass}`}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.05]">
              {[
                {
                  id: 'webhook' as const,
                  labelAr: '1. إطلاق الـ Webhook الآن',
                  labelFr: '1. Activer le Webhook',
                  icon: Webhook,
                },
                {
                  id: 'roadmap' as const,
                  labelAr: '2. خطة العمل (60 يوم)',
                  labelFr: '2. Plan 60 jours',
                  icon: Rocket,
                },
                {
                  id: 'tips' as const,
                  labelAr: '3. نصائح ذهبية للسوق التونسي',
                  labelFr: '3. Conseils marché tunisien',
                  icon: Lightbulb,
                },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#2B2B2E] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                        : 'text-[#5C5C5C] dark:text-[#A3A3A3] hover:text-[#1B1B1B] dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{lang === 'ar' ? tab.labelAr : tab.labelFr}</span>
                  </button>
                );
              })}
            </div>

            {onJumpToTab && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onJumpToTab('platform_settings');
                    onClose();
                  }}
                  className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] dark:border-white/[0.12] bg-white dark:bg-[#252528] text-[11px] font-semibold text-[#1B1B1B] dark:text-[#F5F5F5] hover:border-[#0067C0] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <span>{lang === 'ar' ? 'فتح إعدادات Meta' : 'Ouvrir Paramètres Meta'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onJumpToTab('outreach_ai');
                    onClose();
                  }}
                  className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] dark:border-white/[0.12] bg-white dark:bg-[#252528] text-[11px] font-semibold text-[#1B1B1B] dark:text-[#F5F5F5] hover:border-[#0067C0] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3 text-[#0F7B0F] dark:text-[#6CCB5F]" />
                  <span>{lang === 'ar' ? 'فتح الاستقطاب الآلي' : 'Ouvrir Outreach'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Scrollable Workspace Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {activeTab === 'webhook' && (
            <div className="space-y-4">
              {/* Live Server Readiness Snapshot */}
              <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white dark:bg-[#222225] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                    <ShieldCheck className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0" />
                    <span>
                      {lang === 'ar'
                        ? 'حالة الخادم والـ Webhook المباشرة'
                        : 'État en direct du serveur Webhook'}
                    </span>
                  </div>
                  <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                    {waCheckInfo
                      ? waCheckInfo.configured &&
                        waCheckInfo.verifyTokenConfigured &&
                        waCheckInfo.appSecretConfigured
                        ? lang === 'ar'
                          ? `جميع مفاتيح Meta متصلة وجاهزة للرد التلقائي · الرسائل الواردة المسجّلة: ${waCheckInfo.inboxCount}`
                          : `Clés Meta prêtes & réponse auto active · Messages reçus : ${waCheckInfo.inboxCount}`
                        : lang === 'ar'
                          ? 'بعض المفاتيح في Settings → Secrets ما زالت بحاجة للتأكد.'
                          : 'Vérifiez vos secrets WhatsApp dans Settings → Secrets.'
                      : lang === 'ar'
                        ? 'جارٍ التحقق من حالة الخادم...'
                        : 'Vérification en cours...'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={checkingWa}
                  onClick={() => void handleCheckServerStatus()}
                  className="btn-secondary !min-h-[36px] h-9 !px-3 text-xs whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingWa ? 'animate-spin' : ''}`} />
                  <span>{lang === 'ar' ? 'فحص الحالة' : 'Actualiser'}</span>
                </button>
              </div>

              {/* Copyable Quick Values */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white dark:bg-[#222225] space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                    {lang === 'ar' ? 'Callback URL (لصق في Meta)' : 'Callback URL (Meta)'}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <code
                      dir="ltr"
                      className="text-xs font-mono text-[#0067C0] dark:text-[#4CC2FF] truncate"
                    >
                      {webhookUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy('quick_wh', webhookUrl)}
                      className="btn-secondary !min-h-[30px] h-7 !px-2 text-[11px] shrink-0"
                    >
                      {copiedKey === 'quick_wh' ? (
                        <Check className="w-3 h-3 text-[#0F7B0F]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white dark:bg-[#222225] space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                    {lang === 'ar' ? 'رابط المنصة القصير المعتمد' : 'Lien court officiel'}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <code
                      dir="ltr"
                      className="text-xs font-mono text-[#0F7B0F] dark:text-[#6CCB5F] truncate"
                    >
                      {shortUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy('quick_short', shortUrl)}
                      className="btn-secondary !min-h-[30px] h-7 !px-2 text-[11px] shrink-0"
                    >
                      {copiedKey === 'quick_short' ? (
                        <Check className="w-3 h-3 text-[#0F7B0F]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">{webhookSteps.map(renderChecklistRow)}</div>
            </div>
          )}

          {activeTab === 'roadmap' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                <ClipboardCheck className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                <span>
                  {lang === 'ar'
                    ? 'علّم على كل مرحلة عند إنجازها — يُحفظ تقدمك تلقائياً في متصفحك.'
                    : 'Cochez chaque étape terminée — votre avancement est enregistré automatiquement.'}
                </span>
              </div>
              <div className="space-y-2.5">{roadmapSteps.map(renderChecklistRow)}</div>
            </div>
          )}

          {activeTab === 'tips' && (
            <div className="space-y-3">
              {tipsList.map((tip) => (
                <article
                  key={tip.num}
                  className="p-4 sm:p-5 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-white dark:bg-[#222225] space-y-1.5"
                >
                  <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5] flex items-baseline gap-2">
                    <span className="font-mono-tabular text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
                      {tip.num}.
                    </span>
                    <span>{lang === 'ar' ? tip.titleAr : tip.titleFr}</span>
                  </h3>
                  <p className="text-xs sm:text-[13px] leading-relaxed text-[#5C5C5C] dark:text-[#B3B3B3]">
                    {lang === 'ar' ? tip.bodyAr : tip.bodyFr}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
