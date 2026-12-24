import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Camera,
  CheckCircle2,
  Coins,
  ExternalLink,
  FileAudio,
  KeyRound,
  Loader2,
  Mic,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  DIAGNOSTIC_PASS_PACKS,
  TELEGRAM_DIAG_BOT_URL,
  TELEGRAM_GROUP_URL,
  TELEGRAM_HANDLE,
  TELEGRAM_URL,
} from '../config/appConfig';
import { getSafeTelegramGroupUrl, useAppSettings } from '../context/SettingsContext';
import { CAR_BRANDS, TUNISIA_GOVERNORATES, getGovernorateLabel } from '../data/tunisiaCatalog';
import { DiagnosticPolicy, submitD17Payment } from '../services/billingService';
import { Language, MechanicWorkshop, Merchant } from '../types/marketplace';
import { FOUNDER_QUOTA_PER_GOV, FounderCardModal, FounderRole } from './FounderCardModal';

export interface DiagnosticResult {
  diagnosisTitle: string;
  explanation: string;
  suggestedPartAr: string;
  suggestedPartFr: string;
  urgency: 'urgent' | 'soon' | 'normal';
  mechanicChecks: string[];
  safetyNote: string;
}

interface StoredDiagnosisItem {
  id: string;
  createdAt: string;
  diagnosis: DiagnosticResult;
}

interface AutoExpertChallengeSectionProps {
  lang: Language;
  merchants: Merchant[];
  mechanics: MechanicWorkshop[];
  activeGovernorateId: string;
  onPrefillPartRequest: (partName: string, governorateId: string, photoDataUrl?: string) => void;
  onOpenMechanicsSpace?: () => void;
}

const DIAG_HISTORY_KEY = 'texiar_diag_history_v1';
const DIAG_PASS_CODE_KEY = 'texiar_diag_pass_v1';

interface PassStatusInfo {
  code: string;
  remainingCredits: number;
  totalCredits: number;
  status: 'active' | 'exhausted' | 'revoked';
}

const QUICK_SYMPTOMS: Array<{ ar: string; fr: string }> = [
  {
    ar: 'طقطقة في العجلة الأمامية وقت ندور الفولون',
    fr: 'Claquement à l’avant en braquant le volant',
  },
  {
    ar: 'رجة في الفولون وقت نضغط على الفرامل',
    fr: 'Vibration au volant lors du freinage',
  },
  {
    ar: 'صفير حاد أو دخان أزرق وفقدان عزم',
    fr: 'Sifflement aigu, fumée et perte de puissance',
  },
  {
    ar: 'لمبة Check Engine شاعلة والمحرك يرتعش',
    fr: 'Voyant moteur allumé avec ralenti instable',
  },
];

async function compressImageToJpegBase64(
  file: File
): Promise<{ dataUrl: string; base64: string; mimeType: 'image/jpeg' }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const imageEl = new Image();
      imageEl.onload = () => resolve(imageEl);
      imageEl.onerror = () => reject(new Error('IMAGE_LOAD_FAILED'));
      imageEl.src = objectUrl;
    });

    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('CANVAS_UNAVAILABLE');
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    const base64 = dataUrl.split(',')[1] || '';
    return { dataUrl, base64, mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function readBlobAsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (!base64) {
        reject(new Error('AUDIO_READ_FAILED'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('AUDIO_READ_FAILED'));
    reader.readAsDataURL(blob);
  });
}

export const AutoExpertChallengeSection: React.FC<AutoExpertChallengeSectionProps> = ({
  lang,
  merchants,
  mechanics,
  activeGovernorateId,
  onPrefillPartRequest,
  onOpenMechanicsSpace,
}) => {
  const { settings } = useAppSettings();

  const [govId, setGovId] = useState(activeGovernorateId || 'tunis');
  const [vehicleText, setVehicleText] = useState('');
  const [description, setDescription] = useState('');

  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [imagePayload, setImagePayload] = useState<{ mimeType: string; base64: string } | null>(
    null
  );

  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [audioPayload, setAudioPayload] = useState<{ mimeType: string; base64: string } | null>(
    null
  );
  const [audioLabel, setAudioLabel] = useState<string>('');

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [result, setResult] = useState<DiagnosticResult | null>(null);

  const [history, setHistory] = useState<StoredDiagnosisItem[]>(() => {
    try {
      const raw = localStorage.getItem(DIAG_HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.slice(0, 3);
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });

  const [founderOpen, setFounderOpen] = useState(false);
  const [founderRole, setFounderRole] = useState<FounderRole>('mechanic');

  // 1-TND / Free Launch Diagnostic Billing State
  const [diagPolicy, setDiagPolicy] = useState<DiagnosticPolicy>({
    paidModeEnabled: false,
    pricePerDiagnosisTnd: 1,
    freeLaunchDays: 60,
    freeWelcomeQuota: 1,
  });
  const [welcomeRemaining, setWelcomeRemaining] = useState<number>(1);
  const [savedPassCode, setSavedPassCode] = useState<string>(() => {
    try {
      return localStorage.getItem(DIAG_PASS_CODE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [passInfo, setPassInfo] = useState<PassStatusInfo | null>(null);

  const [passModalOpen, setPassModalOpen] = useState(false);
  const [passInput, setPassInput] = useState('');
  const [passVerifyState, setPassVerifyState] = useState<{
    loading: boolean;
    msg: string | null;
    ok?: boolean;
  }>({ loading: false, msg: null });
  const [selectedPackId, setSelectedPackId] = useState<'diag_1' | 'diag_5' | 'diag_10'>('diag_1');
  const [d17BuyerName, setD17BuyerName] = useState('');
  const [d17BuyerPhone, setD17BuyerPhone] = useState('');
  const [d17RefNumber, setD17RefNumber] = useState('');
  const [d17Submitting, setD17Submitting] = useState(false);
  const [d17SubmittedMsg, setD17SubmittedMsg] = useState<string | null>(null);
  const [d17FormError, setD17FormError] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (activeGovernorateId) setGovId(activeGovernorateId);
  }, [activeGovernorateId]);

  const refreshDiagnosticBillingStatus = async (codeOverride?: string) => {
    const targetCode = (codeOverride ?? savedPassCode).trim();
    try {
      const qs = targetCode ? `?code=${encodeURIComponent(targetCode)}` : '';
      const res = await fetch(`/api/diagnostic/status${qs}`);
      const data = await res.json();
      if (res.ok && data?.ok) {
        if (data.policy) setDiagPolicy(data.policy as DiagnosticPolicy);
        if (typeof data.welcomeRemaining === 'number') {
          setWelcomeRemaining(data.welcomeRemaining);
        }
        if (data.passStatus) {
          setPassInfo(data.passStatus as PassStatusInfo);
        } else if (!targetCode) {
          setPassInfo(null);
        }
      }
    } catch {
      // Keep defaults safely
    }
  };

  useEffect(() => {
    void refreshDiagnosticBillingStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    };
  }, [audioPreviewUrl]);

  const clubUrl = useMemo(
    () => getSafeTelegramGroupUrl(settings.telegram_group_url) || TELEGRAM_GROUP_URL,
    [settings.telegram_group_url]
  );

  const govSlots = useMemo(() => {
    const occupied =
      merchants.filter((m) => m.governorateId === govId && m.verificationStatus !== 'revoked')
        .length +
      mechanics.filter((w) => w.governorateId === govId && w.verificationStatus !== 'revoked')
        .length;
    return {
      occupied,
      remaining: Math.max(0, FOUNDER_QUOTA_PER_GOV - occupied),
    };
  }, [merchants, mechanics, govId]);

  const govLabel = getGovernorateLabel(govId, lang);

  const handlePhotoSelected = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setDiagError(
        lang === 'ar'
          ? 'يرجى اختيار ملف صورة صالح (JPG, PNG, WebP).'
          : 'Veuillez sélectionner une image valide (JPG, PNG, WebP).'
      );
      return;
    }
    setDiagError(null);
    try {
      const compressed = await compressImageToJpegBase64(file);
      setImagePreviewUrl(compressed.dataUrl);
      setImagePayload({ mimeType: compressed.mimeType, base64: compressed.base64 });
    } catch {
      setDiagError(
        lang === 'ar'
          ? 'تعذّر قراءة الصورة المختارة. جرّب صورة أخرى.'
          : 'Impossible de charger cette image.'
      );
    }
  };

  const handleAudioFileSelected = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      setDiagError(
        lang === 'ar'
          ? 'يرجى اختيار ملف صوتي صالح (MP3, WAV, OGG, M4A).'
          : 'Veuillez sélectionner un fichier audio valide (MP3, WAV, OGG, M4A).'
      );
      return;
    }
    if (file.size > 3_800_000) {
      setDiagError(
        lang === 'ar'
          ? 'حجم الملف الصوتي كبير (الحد الأقصى 3.5 ميجابايت).'
          : 'Fichier audio trop volumineux (max 3,5 Mo).'
      );
      return;
    }
    setDiagError(null);
    try {
      const base64 = await readBlobAsBase64(file);
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
      setAudioPreviewUrl(URL.createObjectURL(file));
      setAudioPayload({ mimeType: file.type, base64 });
      setAudioLabel(file.name);
    } catch {
      setDiagError(
        lang === 'ar'
          ? 'تعذّر قراءة التسجيل الصوتي.'
          : 'Impossible de lire ce fichier audio.'
      );
    }
  };

  const stopRecording = () => {
    if (recTimerRef.current) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setDiagError(
        lang === 'ar'
          ? 'المتصفح الحالي لا يدعم التسجيل المباشر — يمكنك إرفاق ملف صوتي أو كتابة الوصف.'
          : 'Micro indisponible sur ce navigateur — importez un audio ou décrivez la panne.'
      );
      return;
    }
    setDiagError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredTypes = ['audio/webm', 'audio/ogg', 'audio/mp4'];
      const chosenType =
        typeof MediaRecorder !== 'undefined'
          ? preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || ''
          : '';
      const recorder = chosenType
        ? new MediaRecorder(stream, { mimeType: chosenType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        const mimeType = (recorder.mimeType || 'audio/webm').split(';')[0];
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size > 0 && blob.size <= 3_800_000) {
          try {
            const base64 = await readBlobAsBase64(blob);
            if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
            setAudioPreviewUrl(URL.createObjectURL(blob));
            setAudioPayload({ mimeType, base64 });
            setAudioLabel(
              lang === 'ar'
                ? `تسجيل مباشر (${Math.max(1, recordingSeconds)} ث)`
                : `Enregistrement (${Math.max(1, recordingSeconds)}s)`
            );
          } catch {
            setDiagError(
              lang === 'ar' ? 'تعذّر حفظ التسجيل الصوتي.' : 'Échec de lecture de l’audio.'
            );
          }
        }
      };

      mediaRecorderRef.current = recorder;
      setRecordingSeconds(0);
      setIsRecording(true);
      recorder.start();

      recTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 14) {
            stopRecording();
            return 15;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setDiagError(
        lang === 'ar'
          ? 'لم يتم السماح بالوصول للميكروفون — يمكنك رفع ملف صوتي أو كتابة وصف العطل.'
          : 'Accès micro refusé — importez un fichier audio ou décrivez les symptômes.'
      );
    }
  };

  const handleVerifyPassCode = async () => {
    const clean = passInput.trim().toUpperCase();
    if (!clean) {
      setPassVerifyState({
        loading: false,
        ok: false,
        msg: lang === 'ar' ? 'أدخل كود التشخيص (TXR-...)' : 'Entrez le code (TXR-...)',
      });
      return;
    }
    setPassVerifyState({ loading: true, msg: null });
    try {
      const resp = await fetch('/api/diagnostic/verify-pass', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: clean }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.ok || !data?.pass) {
        setPassVerifyState({
          loading: false,
          ok: false,
          msg:
            lang === 'ar'
              ? 'الكود غير موجود أو غير صالح — تحقق من الحروف.'
              : 'Code introuvable ou invalide.',
        });
        return;
      }
      const p = data.pass as PassStatusInfo;
      if (p.status !== 'active' || p.remainingCredits <= 0) {
        setPassVerifyState({
          loading: false,
          ok: false,
          msg:
            p.status === 'revoked'
              ? lang === 'ar'
                ? 'تم إلغاء هذا الكود من الإدارة.'
                : 'Ce code a été révoqué.'
              : lang === 'ar'
                ? 'انتهى رصيد هذا الكود (0 تشخيص متبقي).'
                : 'Crédits épuisés pour ce code (0 restant).',
        });
        return;
      }
      setSavedPassCode(p.code);
      setPassInfo(p);
      try {
        localStorage.setItem(DIAG_PASS_CODE_KEY, p.code);
      } catch {
        // Ignore storage errors
      }
      setPassVerifyState({
        loading: false,
        ok: true,
        msg:
          lang === 'ar'
            ? `تم ربط الكود بنجاح! الرصيد المتبقي: ${p.remainingCredits} تشخيص.`
            : `Code activé ! Crédits restants : ${p.remainingCredits}.`,
      });
      setDiagError(null);
    } catch {
      setPassVerifyState({
        loading: false,
        ok: false,
        msg: lang === 'ar' ? 'تعذر التحقق من الكود حالياً.' : 'Erreur de vérification.',
      });
    }
  };

  const handleSubmitD17DiagPack = async (e: React.FormEvent) => {
    e.preventDefault();
    setD17FormError(null);
    setD17SubmittedMsg(null);
    const name = d17BuyerName.trim();
    const phone = d17BuyerPhone.trim();
    const refNum = d17RefNumber.trim();
    if (name.length < 2 || phone.replace(/[^0-9]/g, '').length < 6 || refNum.length < 2) {
      setD17FormError(
        lang === 'ar'
          ? 'يرجى إدخال الاسم ورقم الهاتف ومرجع عملية D17.'
          : 'Veuillez saisir votre nom, téléphone et référence D17.'
      );
      return;
    }
    setD17Submitting(true);
    try {
      const cleanPhone = phone.replace(/[^0-9]/g, '') || `${Date.now()}`;
      const res = await submitD17Payment({
        merchantId: `diag-${cleanPhone}`,
        merchantName: `${name} (${phone})`,
        planOrPack: selectedPackId,
        referenceNumber: refNum,
      });
      setD17SubmittedMsg(
        lang === 'ar'
          ? `تم تسجيل تحويل D17 بنجاح (المرجع: ${res.payment.reference_number}). سيتحقق المشرف ويصلك كود TXR عبر واتساب أو تليغرام خلال دقائق.`
          : `Demande D17 enregistrée (Réf : ${res.payment.reference_number}). L’admin vérifiera et vous enverra votre code TXR par WhatsApp ou Telegram.`
      );
      setD17RefNumber('');
    } catch {
      setD17FormError(
        lang === 'ar' ? 'حدث خطأ أثناء إرسال الطلب.' : 'Erreur lors de l’envoi.'
      );
    } finally {
      setD17Submitting(false);
    }
  };

  const handleRunDiagnosis = async () => {
    const trimmedDesc = description.trim();
    if (!trimmedDesc && !imagePayload && !audioPayload) {
      setDiagError(
        lang === 'ar'
          ? 'أضف صورة القطعة أو تسجيل صوتي أو وصفاً قصيراً للعطل لتبدأ التشخيص.'
          : 'Ajoutez une photo, un audio ou une description pour lancer le diagnostic.'
      );
      return;
    }

    setIsDiagnosing(true);
    setDiagError(null);
    try {
      const resp = await fetch('/api/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lang,
          description: trimmedDesc,
          vehicleContext: vehicleText.trim(),
          image: imagePayload,
          audio: audioPayload,
          passCode: savedPassCode || undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.ok || !data?.diagnosis) {
        const errCode = String(data?.error || '');
        if (resp.status === 402 || errCode === 'DIAGNOSTIC_PAYMENT_REQUIRED') {
          setWelcomeRemaining(0);
          setPassModalOpen(true);
          setDiagError(
            lang === 'ar'
              ? `انتهت التجربة المجانية — فعّل كود التشخيص (${data?.priceTnd || diagPolicy.pricePerDiagnosisTnd} د.ت via D17) للمتابعة.`
              : `Essai gratuit utilisé — activez un code diagnostic (${data?.priceTnd || diagPolicy.pricePerDiagnosisTnd} TND via D17).`
          );
        } else if (errCode === 'RATE_LIMITED') {
          setDiagError(
            lang === 'ar'
              ? 'وصلت للحد المؤقت للتشخيص — انتظر بضع دقائق ثم أعد المحاولة.'
              : 'Limite temporaire atteinte — réessayez dans quelques minutes.'
          );
        } else if (errCode === 'GEMINI_NOT_CONFIGURED') {
          setDiagError(
            lang === 'ar'
              ? 'خدمة التشخيص الذكي غير مفعّلة على الخادم حالياً.'
              : 'Service de diagnostic IA temporairement indisponible.'
          );
        } else {
          setDiagError(
            lang === 'ar'
              ? 'تعذّر إتمام التشخيص حالياً. تأكد من وضوح الصورة/الصوت وأعد المحاولة.'
              : 'Impossible d’analyser ces éléments pour le moment. Réessayez.'
          );
        }
        return;
      }

      const diag = data.diagnosis as DiagnosticResult;
      setResult(diag);

      if (data.billing) {
        if (typeof data.billing.welcomeRemaining === 'number') {
          setWelcomeRemaining(data.billing.welcomeRemaining);
        }
        if (data.billing.passCode && typeof data.billing.remainingCredits === 'number') {
          setPassInfo((prev) =>
            prev
              ? {
                  ...prev,
                  remainingCredits: data.billing.remainingCredits,
                  status: data.billing.remainingCredits > 0 ? 'active' : 'exhausted',
                }
              : {
                  code: data.billing.passCode,
                  remainingCredits: data.billing.remainingCredits,
                  totalCredits: data.billing.remainingCredits,
                  status: data.billing.remainingCredits > 0 ? 'active' : 'exhausted',
                }
          );
        }
      }

      const nextHistory: StoredDiagnosisItem[] = [
        {
          id: `${Date.now()}`,
          createdAt: new Date().toISOString(),
          diagnosis: diag,
        },
        ...history,
      ].slice(0, 3);
      setHistory(nextHistory);
      try {
        localStorage.setItem(DIAG_HISTORY_KEY, JSON.stringify(nextHistory));
      } catch {
        // Ignore storage errors
      }
    } catch {
      setDiagError(
        lang === 'ar'
          ? 'حدث خطأ في الاتصال بالخادم. حاول مجدداً.'
          : 'Erreur de connexion au serveur.'
      );
    } finally {
      setIsDiagnosing(false);
    }
  };

  const suggestedPartLabel = result
    ? lang === 'ar'
      ? result.suggestedPartAr || result.suggestedPartFr
      : result.suggestedPartFr || result.suggestedPartAr
    : '';

  const telegramShareHref = useMemo(() => {
    if (!result) return clubUrl;
    const summaryText =
      lang === 'ar'
        ? `تشخيص Texiar: ${result.diagnosisTitle} | القطعة المرجّحة: ${result.suggestedPartAr} (${result.suggestedPartFr})`
        : `Diagnostic Texiar : ${result.diagnosisTitle} | Pièce : ${result.suggestedPartFr}`;
    return `https://t.me/share/url?url=${encodeURIComponent(clubUrl)}&text=${encodeURIComponent(summaryText)}`;
  }, [result, clubUrl, lang]);

  return (
    <section
      id="ai-diag-section"
      aria-labelledby="texiar-ai-diag-heading"
      className="scroll-mt-24 fluent-card rounded-xl p-6 sm:p-8 space-y-6 border-[#0067C0]/20 dark:border-[#4CC2FF]/20"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF]">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>
              {lang === 'ar'
                ? 'تشخيص الأعطال الذكي · مرتبط مباشرةً ببوت Texiar Club'
                : 'Diagnostic IA Multimodal · Connecté au bot Texiar Club'}
            </span>
          </div>
          <h2
            id="texiar-ai-diag-heading"
            className="text-xl sm:text-2xl font-bold text-[#1B1B1B] dark:text-[#F5F5F5]"
          >
            {diagPolicy.paidModeEnabled
              ? lang === 'ar'
                ? `تشخيص الأعطال وتحديد القطعة بالذكاء الاصطناعي (${diagPolicy.pricePerDiagnosisTnd} د.ت)`
                : `Diagnostic IA & identification pièce (${diagPolicy.pricePerDiagnosisTnd} TND)`
              : lang === 'ar'
                ? 'اربح تشخيصاً مبدئياً مجانياً بالصورة أو الصوت أو الوصف'
                : 'Diagnostic auto gratuit par photo, audio ou description'}
          </h2>
          <p className="text-sm text-[#5C5C5C] dark:text-[#A3A3A3] max-w-2xl">
            {lang === 'ar'
              ? 'ارفع صورة القطعة أو لمبة الطبلون، سجّل صوت المحرك، أو اوصف العطل لنساعد السائق والميكانيكي على معرفة القطعة الصحيحة وخطورة الحالة قبل الطلب.'
              : 'Importez la photo d’une pièce ou d’un voyant, enregistrez le bruit moteur ou décrivez la panne pour identifier la pièce exacte avant de commander.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-center">
          <a
            href={TELEGRAM_DIAG_BOT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="h-10 min-h-[42px] px-3.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-bold bg-[#0284C7] hover:bg-[#0369A1] text-white transition-colors"
          >
            <Send className="w-3.5 h-3.5 shrink-0" />
            <span>
              {lang === 'ar' ? 'جرّبه على @Diagnostictexiar_bot' : 'Ouvrir @Diagnostictexiar_bot'}
            </span>
          </a>
          <button
            type="button"
            onClick={() => setPassModalOpen(true)}
            className="btn-secondary min-h-[42px] h-10 px-3.5 text-xs font-semibold"
          >
            <KeyRound className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0" />
            <span>
              {passInfo && passInfo.status === 'active' && passInfo.remainingCredits > 0
                ? lang === 'ar'
                  ? `الرصيد: ${passInfo.remainingCredits} تشخيص`
                  : `Crédits : ${passInfo.remainingCredits}`
                : diagPolicy.paidModeEnabled
                  ? lang === 'ar'
                    ? `شراء / تفعيل كود (${diagPolicy.pricePerDiagnosisTnd} د.ت)`
                    : `Acheter / Code (${diagPolicy.pricePerDiagnosisTnd} TND)`
                  : lang === 'ar'
                    ? `مجاني الآن (${diagPolicy.freeLaunchDays} يوم)`
                    : `Gratuit (${diagPolicy.freeLaunchDays}j)`}
            </span>
          </button>

          <a
            href={clubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary min-h-[42px] h-10 px-4 text-xs sm:text-sm"
          >
            <Send className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
            <span>
              {lang === 'ar'
                ? 'جرّبه أيضاً في بوت Texiar Club'
                : 'Diagnostiquer sur le bot Texiar Club'}
            </span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>
        </div>
      </div>

      {/* Pricing & Pass Balance Bar */}
      <div className="px-4 py-2.5 rounded-xl bg-black/[0.025] dark:bg-white/[0.03] border border-[#E2E8F0] dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-[#1B1B1B] dark:text-[#F5F5F5] font-medium">
          <Coins className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0" />
          {!diagPolicy.paidModeEnabled ? (
            <span>
              {lang === 'ar'
                ? `فترة الانطلاقة المجانية (${diagPolicy.freeLaunchDays} يوماً): التشخيص الذكي مفتوح مجاناً لجميع السائقين والميكانيكيين.`
                : `Lancement gratuit (${diagPolicy.freeLaunchDays} jours) : diagnostic IA ouvert gratuitement.`}
            </span>
          ) : passInfo && passInfo.status === 'active' && passInfo.remainingCredits > 0 ? (
            <span>
              {lang === 'ar'
                ? `كود مفعّل (${passInfo.code}) · الرصيد المتبقي: ${passInfo.remainingCredits} تشخيص`
                : `Code actif (${passInfo.code}) · Restant : ${passInfo.remainingCredits} diagnostic(s)`}
            </span>
          ) : welcomeRemaining > 0 ? (
            <span>
              {lang === 'ar'
                ? `لديك ${welcomeRemaining} تجربة ترحيبية مجانية، وبعدها ${diagPolicy.pricePerDiagnosisTnd} د.ت للتشخيص عبر D17.`
                : `${welcomeRemaining} essai gratuit disponible, puis ${diagPolicy.pricePerDiagnosisTnd} TND via D17.`}
            </span>
          ) : (
            <span>
              {lang === 'ar'
                ? `التعريفة: ${diagPolicy.pricePerDiagnosisTnd} د.ت للتشخيص الواحد عبر كود D17 (صالح في الموقع وتليغرام).`
                : `Tarif : ${diagPolicy.pricePerDiagnosisTnd} TND / diagnostic via code D17 (Web + Telegram).`}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setPassModalOpen(true)}
          className="text-[#0067C0] dark:text-[#4CC2FF] font-bold hover:underline self-start sm:self-center cursor-pointer"
        >
          {lang === 'ar' ? 'أدخل كود TXR أو اطلب رصيد D17' : 'Entrer un code TXR / Acheter D17'}
        </button>
      </div>

      {/* Main Diagnostic Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Multimodal Inputs (7 cols) */}
        <div className="lg:col-span-7 space-y-4 p-4 sm:p-5 rounded-xl bg-black/[0.025] dark:bg-white/[0.03] border border-[#E2E8F0] dark:border-white/[0.08]">
          {/* Photo & Audio Capture Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* 1) Photo Input */}
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#1E1E20] border border-[#E2E8F0] dark:border-white/[0.08] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1B1B1B] dark:text-white inline-flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <span>{lang === 'ar' ? '1. صورة القطعة أو الطبلون' : '1. Photo pièce / voyant'}</span>
                </span>
                {imagePreviewUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setImagePreviewUrl(null);
                      setImagePayload(null);
                    }}
                    className="text-xs text-[#C42B1C] dark:text-[#FF99A4] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'حذف' : 'Retirer'}</span>
                  </button>
                )}
              </div>

              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handlePhotoSelected(file);
                }}
              />

              {imagePreviewUrl ? (
                <div className="relative h-28 rounded-lg overflow-hidden border border-[#E2E8F0] dark:border-white/[0.1] bg-[#0F172A]">
                  <img
                    src={imagePreviewUrl}
                    alt={lang === 'ar' ? 'صورة القطعة للتشخيص' : 'Photo pour diagnostic'}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="w-full h-24 rounded-lg border border-dashed border-[#CBD5E1] dark:border-white/[0.18] hover:border-[#0067C0] dark:hover:border-[#4CC2FF] flex flex-col items-center justify-center gap-1.5 text-xs text-[#5C5C5C] dark:text-[#A3A3A3] transition-colors cursor-pointer"
                >
                  <Camera className="w-5 h-5 text-[#0067C0] dark:text-[#4CC2FF]" />
                  <span>{lang === 'ar' ? 'اختر أو التقط صورة' : 'Importer ou photographier'}</span>
                </button>
              )}
            </div>

            {/* 2) Voice / Engine Sound Input */}
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#1E1E20] border border-[#E2E8F0] dark:border-white/[0.08] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#1B1B1B] dark:text-white inline-flex items-center gap-1.5">
                  <Mic className="w-4 h-4 text-[#0F7B0F] dark:text-[#6CCB5F]" />
                  <span>{lang === 'ar' ? '2. تسجيل صوتي / صوت المحرك' : '2. Audio / Bruit moteur'}</span>
                </span>
                {audioPayload && (
                  <button
                    type="button"
                    onClick={() => {
                      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
                      setAudioPreviewUrl(null);
                      setAudioPayload(null);
                      setAudioLabel('');
                    }}
                    className="text-xs text-[#C42B1C] dark:text-[#FF99A4] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'حذف' : 'Retirer'}</span>
                  </button>
                )}
              </div>

              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleAudioFileSelected(file);
                }}
              />

              {audioPayload && audioPreviewUrl ? (
                <div className="space-y-2 pt-1">
                  <div className="text-xs font-medium text-[#0F7B0F] dark:text-[#6CCB5F] truncate">
                    {audioLabel}
                  </div>
                  <audio controls src={audioPreviewUrl} className="w-full h-9" />
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={isRecording ? stopRecording : () => void startRecording()}
                      className={`min-h-[44px] h-11 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        isRecording
                          ? 'bg-[#C42B1C] text-white'
                          : 'bg-[#0F7B0F]/10 dark:bg-[#6CCB5F]/15 text-[#0F7B0F] dark:text-[#6CCB5F] hover:bg-[#0F7B0F]/20'
                      }`}
                    >
                      {isRecording ? (
                        <>
                          <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                          <span>
                            {lang === 'ar' ? `إيقاف (${recordingSeconds}ث)` : `Stop (${recordingSeconds}s)`}
                          </span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-3.5 h-3.5 shrink-0" />
                          <span>{lang === 'ar' ? 'سجّل صوت' : 'Enregistrer'}</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => audioInputRef.current?.click()}
                      className="min-h-[44px] h-11 px-2.5 rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5] hover:border-[#0067C0] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <FileAudio className="w-3.5 h-3.5 shrink-0 text-[#0067C0] dark:text-[#4CC2FF]" />
                      <span>{lang === 'ar' ? 'ملف صوتي' : 'Importer'}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                    {lang === 'ar'
                      ? 'سجّل صوت الضجيج أو تكلم بوصف العطل (حتى 15 ثانية).'
                      : 'Enregistrez le bruit ou décrivez à l’oral (max 15 s).'}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* 3) Vehicle & Symptom Text Description */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3] mb-1">
                  {lang === 'ar' ? 'نوع السيارة والسنة (اختياري)' : 'Véhicule & année (optionnel)'}
                </label>
                <input
                  type="text"
                  list="texiar-diag-brands"
                  value={vehicleText}
                  onChange={(e) => setVehicleText(e.target.value)}
                  placeholder={lang === 'ar' ? 'مثلاً: Peugeot 208 · 2018' : 'Ex : Renault Clio 4 · 2017'}
                  className="w-full h-10 px-3 rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] text-sm text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                />
                <datalist id="texiar-diag-brands">
                  {CAR_BRANDS.map((b) => (
                    <option key={b.id} value={b.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3] mb-1">
                  {lang === 'ar' ? 'الولاية' : 'Gouvernorat'}
                </label>
                <select
                  value={govId}
                  onChange={(e) => setGovId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] text-sm text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                >
                  {TUNISIA_GOVERNORATES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g[lang]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5C5C5C] dark:text-[#A3A3A3] mb-1">
                {lang === 'ar' ? '3. أوصف العطل أو الأعراض' : '3. Décrivez les symptômes'}
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  lang === 'ar'
                    ? 'مثلاً: نسمع طقطقة كي ندور الفولون للآخر، أو السيارة تفقد العزم في الصعود...'
                    : 'Ex : claquement en tournant le volant, perte de puissance en montée...'
                }
                className="w-full p-3 rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] text-sm text-[#1B1B1B] dark:text-[#F5F5F5] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
              />
            </div>

            {/* Quick Symptoms */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_SYMPTOMS.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setDescription(item[lang])}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-[#E2E8F0] dark:border-white/[0.1] bg-white dark:bg-[#1E1E20] text-[#5C5C5C] dark:text-[#A3A3A3] hover:border-[#0067C0] hover:text-[#0067C0] dark:hover:text-[#4CC2FF] transition-colors cursor-pointer"
                >
                  {item[lang]}
                </button>
              ))}
            </div>
          </div>

          {diagError && (
            <div className="p-3 rounded-lg bg-[#C42B1C]/10 border border-[#C42B1C]/30 text-xs font-medium text-[#C42B1C] dark:text-[#FF99A4] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{diagError}</span>
            </div>
          )}

          <button
            type="button"
            disabled={isDiagnosing}
            onClick={() => void handleRunDiagnosis()}
            className="btn-primary w-full min-h-[46px] h-11 px-5 text-sm disabled:opacity-60"
          >
            {isDiagnosing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>
                  {lang === 'ar' ? 'جاري تحليل الصورة والصوت والوصف...' : 'Analyse en cours...'}
                </span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  {!diagPolicy.paidModeEnabled || welcomeRemaining > 0
                    ? lang === 'ar'
                      ? 'تشخيص العطل وتحديد القطعة مجاناً'
                      : 'Lancer le diagnostic gratuit'
                    : passInfo && passInfo.status === 'active' && passInfo.remainingCredits > 0
                      ? lang === 'ar'
                        ? `تشخيص العطل (خصم 1 من رصيدك · متبقي ${passInfo.remainingCredits})`
                        : `Lancer le diagnostic (${passInfo.remainingCredits} restants)`
                      : lang === 'ar'
                        ? `تشخيص العطل (${diagPolicy.pricePerDiagnosisTnd} د.ت via D17)`
                        : `Lancer le diagnostic (${diagPolicy.pricePerDiagnosisTnd} TND)`}
                </span>
              </>
            )}
          </button>
        </div>

        {/* Right: Diagnostic Result Panel (5 cols) */}
        <div className="lg:col-span-5 flex flex-col justify-between p-4 sm:p-5 rounded-xl bg-white dark:bg-[#1E1E20] border border-[#E2E8F0] dark:border-white/[0.08] space-y-4">
          {result ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#0067C0] dark:text-[#4CC2FF]">
                    {lang === 'ar' ? 'نتيجة التشخيص المبدئي' : 'Pré-diagnostic IA'}
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-[#1B1B1B] dark:text-white leading-snug">
                    {result.diagnosisTitle}
                  </h3>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold shrink-0 ${
                    result.urgency === 'urgent'
                      ? 'bg-[#C42B1C]/12 text-[#C42B1C] dark:text-[#FF99A4]'
                      : result.urgency === 'soon'
                        ? 'bg-[#CA5010]/12 text-[#CA5010] dark:text-[#FCE100]'
                        : 'bg-[#0F7B0F]/12 text-[#0F7B0F] dark:text-[#6CCB5F]'
                  }`}
                >
                  {result.urgency === 'urgent'
                    ? lang === 'ar'
                      ? 'عاجل'
                      : 'Urgent'
                    : result.urgency === 'soon'
                      ? lang === 'ar'
                        ? 'فحص قريباً'
                        : 'À vérifier'
                      : lang === 'ar'
                        ? 'صيانة عادية'
                        : 'Normal'}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-[#3F3F46] dark:text-[#D4D4D8] leading-relaxed">
                {result.explanation}
              </p>

              {/* Identified Part Box */}
              <div className="p-3.5 rounded-xl bg-[#0067C0]/[0.06] dark:bg-[#4CC2FF]/[0.08] border border-[#0067C0]/25 dark:border-[#4CC2FF]/25 space-y-1">
                <div className="text-[11px] font-semibold text-[#5C5C5C] dark:text-[#A3A3A3]">
                  {lang === 'ar' ? 'القطعة المرجّحة للطلب' : 'Pièce probable'}
                </div>
                <div className="text-sm font-bold text-[#0067C0] dark:text-[#4CC2FF]">
                  {result.suggestedPartAr}
                </div>
                {result.suggestedPartFr && (
                  <div className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                    {result.suggestedPartFr}
                  </div>
                )}
              </div>

              {/* Mechanic Checkpoints */}
              {result.mechanicChecks.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-[#1B1B1B] dark:text-white">
                    {lang === 'ar' ? 'نقاط فحص سريعة:' : 'Points à vérifier :'}
                  </div>
                  <ul className="space-y-1 text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                    {result.mechanicChecks.map((check, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0 mt-0.5" />
                        <span>{check}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Action Buttons */}
              <div className="pt-1 space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    onPrefillPartRequest(suggestedPartLabel, govId, imagePreviewUrl ?? undefined)
                  }
                  className="btn-primary w-full min-h-[42px] h-10 px-4 text-xs sm:text-sm"
                >
                  <Wrench className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'اطلب القطعة هاذي الآن واستقبل العروض'
                      : 'Commander cette pièce maintenant'}
                  </span>
                </button>

                <div className={`grid grid-cols-1 ${onOpenMechanicsSpace ? 'sm:grid-cols-2' : ''} gap-2`}>
                  {onOpenMechanicsSpace && (
                    <button
                      type="button"
                      onClick={onOpenMechanicsSpace}
                      className="btn-secondary min-h-[40px] h-10 px-3 text-xs"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0" />
                      <span>
                        {lang === 'ar' ? 'ميكانيكي في ولايتك' : 'Garages certifiés'}
                      </span>
                    </button>
                  )}
                  <a
                    href={telegramShareHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary min-h-[40px] h-10 px-3 text-xs"
                  >
                    <Send className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                    <span>
                      {lang === 'ar' ? 'شارك في Texiar Club' : 'Partager sur Texiar Club'}
                    </span>
                  </a>
                </div>
              </div>

              <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed border-t border-[#E2E8F0] dark:border-white/[0.08] pt-2.5">
                {result.safetyNote}
              </p>
            </div>
          ) : (
            <div className="space-y-4 my-auto">
              <div className="w-11 h-11 rounded-xl bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center">
                <Wrench className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-[#1B1B1B] dark:text-white">
                  {lang === 'ar'
                    ? 'كيفاش يخدم مشخّص الأعطال الذكي؟'
                    : 'Comment fonctionne le diagnostic ?'}
                </h3>
                <ul className="space-y-1.5 text-xs text-[#5C5C5C] dark:text-[#A3A3A3] leading-relaxed">
                  <li>
                    •{' '}
                    {lang === 'ar'
                      ? 'تبعث صورة قطعة تالفة أو لمبة طبلون شاعلة، أو تسجيل صوت المحرك، أو توصف العطل.'
                      : 'Envoyez une photo de pièce/voyant, un enregistrement moteur ou la description.'}
                  </li>
                  <li>
                    •{' '}
                    {lang === 'ar'
                      ? 'يرجّعلك الاسم الصحيح للقطعة بالعربية والفرنسية مع خطوات الفحص للميكانيكي.'
                      : 'Obtenez le nom exact de la pièce en arabe et français + points de contrôle.'}
                  </li>
                  <li>
                    •{' '}
                    {lang === 'ar'
                      ? 'نفس الخدمة متوفرة مجاناً داخل مجموعة تليغرام Texiar Club بأمر /diag.'
                      : 'Disponible aussi dans le groupe Telegram Texiar Club via /diag.'}
                  </li>
                </ul>
              </div>

              {history.length > 0 && (
                <div className="pt-3 border-t border-[#E2E8F0] dark:border-white/[0.08] space-y-2">
                  <div className="text-[11px] font-bold text-[#5C5C5C] dark:text-[#A3A3A3]">
                    {lang === 'ar' ? 'آخر تشخيصاتك المحفوظة:' : 'Vos derniers diagnostics :'}
                  </div>
                  <div className="space-y-1.5">
                    {history.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setResult(item.diagnosis)}
                        className="w-full text-start px-3 py-2 rounded-lg border border-[#E2E8F0] dark:border-white/[0.08] hover:border-[#0067C0] text-xs font-medium text-[#1B1B1B] dark:text-[#F5F5F5] truncate transition-colors cursor-pointer"
                      >
                        {item.diagnosis.diagnosisTitle} — {item.diagnosis.suggestedPartAr}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Founding Partner Strip (keeps real live 50-slot governorate incentive & downloadable PNG+QR card) */}
      <div className="p-4 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-[#E2E8F0] dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0067C0]/12 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-[#1B1B1B] dark:text-white">
              {lang === 'ar'
                ? 'صاحب ورشة ميكانيك أو محل قطع غيار؟'
                : 'Garage ou vendeur de pièces ?'}
            </div>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
              {lang === 'ar'
                ? `ولاية ${govLabel}: مازال ${govSlots.remaining} من ${FOUNDER_QUOTA_PER_GOV} مكان للشريك المؤسس (شهرين مجاناً + بطاقة QR).`
                : `${govLabel} : encore ${govSlots.remaining}/${FOUNDER_QUOTA_PER_GOV} places Partenaire Fondateur (2 mois gratuits + carte QR).`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setFounderRole('mechanic');
            setFounderOpen(true);
          }}
          className="btn-secondary min-h-[40px] h-10 px-4 text-xs font-semibold shrink-0"
        >
          <Award className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
          <span>
            {lang === 'ar' ? 'بطاقة الشريك المؤسس (PNG)' : 'Carte Partenaire Fondateur (PNG)'}
          </span>
        </button>
      </div>

      <FounderCardModal
        open={founderOpen}
        onClose={() => setFounderOpen(false)}
        lang={lang}
        merchants={merchants}
        mechanics={mechanics}
        initialGovernorateId={govId}
        initialRole={founderRole}
        onRegisterWorkshop={onOpenMechanicsSpace}
      />

      {/* D17 1-TND Diagnostic Pass Activation & Purchase Modal */}
      {passModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPassModalOpen(false)}
        >
          <div
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#1E1E20] border border-[#E2E8F0] dark:border-white/[0.12] p-5 sm:p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0067C0] dark:text-[#4CC2FF]">
                  <KeyRound className="w-4 h-4" />
                  <span>
                    {lang === 'ar'
                      ? 'بطاقة تشخيص Texiar (1 د.ت عبر D17)'
                      : 'Pass Diagnostic Texiar (1 TND via D17)'}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-[#1B1B1B] dark:text-white">
                  {lang === 'ar'
                    ? 'فعّل كود التشخيص أو اطلب رصيداً عبر D17'
                    : 'Activer un code ou acheter du crédit D17'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPassModalOpen(false)}
                className="p-1.5 rounded-lg text-[#5C5C5C] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Section 1: Verify Existing Pass Code */}
            <div className="p-4 rounded-xl bg-black/[0.025] dark:bg-white/[0.03] border border-[#E2E8F0] dark:border-white/[0.08] space-y-2.5">
              <div className="text-xs font-bold text-[#1B1B1B] dark:text-white">
                {lang === 'ar'
                  ? '1) عندك كود تشخيص جاهز (TXR-XXXX-XXXX)؟'
                  : '1) Vous avez déjà un code (TXR-XXXX-XXXX) ?'}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={passInput}
                  onChange={(e) => setPassInput(e.target.value.toUpperCase())}
                  placeholder="TXR-XXXX-XXXX"
                  className="flex-1 h-10 px-3 text-sm font-mono-tabular uppercase rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#161618]"
                />
                <button
                  type="button"
                  disabled={passVerifyState.loading}
                  onClick={() => void handleVerifyPassCode()}
                  className="btn-primary h-10 px-4 text-xs shrink-0"
                >
                  {passVerifyState.loading ? '...' : lang === 'ar' ? 'تفعيل الكود' : 'Activer'}
                </button>
              </div>
              {passVerifyState.msg && (
                <div
                  className={`text-xs font-semibold ${
                    passVerifyState.ok
                      ? 'text-[#0F7B0F] dark:text-[#6CCB5F]'
                      : 'text-[#C42B1C] dark:text-[#FF99A4]'
                  }`}
                >
                  {passVerifyState.msg}
                </div>
              )}
              <p className="text-[11px] text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar'
                  ? 'ملاحظة: لاستعمال نفس الرصيد داخل بوت تليغرام Texiar Club، أرسل /pass متبوعاً بالكود في رسالة خاصة للبوت (وليس داخل المجموعة).'
                  : 'Astuce : pour utiliser le même solde sur le bot Texiar Club, envoyez /pass VOTRE_CODE en message privé au bot.'}
              </p>
            </div>

            {/* Section 2: Buy 1 / 5 / 10 TND via D17 */}
            <form
              onSubmit={(e) => void handleSubmitD17DiagPack(e)}
              className="space-y-3.5 border-t border-[#E2E8F0] dark:border-white/[0.08] pt-4"
            >
              <div className="text-xs font-bold text-[#1B1B1B] dark:text-white">
                {lang === 'ar'
                  ? '2) طلب باقة تشخيص جديدة عبر D17 / e-Dinar'
                  : '2) Commander un pack diagnostic via D17 / e-Dinar'}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {DIAGNOSTIC_PASS_PACKS.map((pack) => {
                  const selected = selectedPackId === pack.id;
                  return (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() =>
                        setSelectedPackId(pack.id as 'diag_1' | 'diag_5' | 'diag_10')
                      }
                      className={`p-3 rounded-xl border text-start transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#0067C0] bg-[#0067C0]/[0.07] dark:border-[#4CC2FF] dark:bg-[#4CC2FF]/[0.1]'
                          : 'border-[#E2E8F0] dark:border-white/[0.1] hover:border-[#0067C0]/50'
                      }`}
                    >
                      <div className="text-sm font-extrabold font-mono-tabular text-[#0067C0] dark:text-[#4CC2FF]">
                        {pack.amountTnd} TND
                      </div>
                      <div className="text-xs font-bold text-[#1B1B1B] dark:text-white mt-0.5">
                        {lang === 'ar'
                          ? `${pack.creditsAdded} تشخيص`
                          : `${pack.creditsAdded} diag(s)`}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="p-3 rounded-xl bg-[#0F7B0F]/[0.06] border border-[#0F7B0F]/25 text-xs space-y-1">
                <div className="font-bold text-[#0F7B0F] dark:text-[#6CCB5F]">
                  {lang === 'ar'
                    ? 'بيانات التحويل عبر تطبيق D17 أو البطاقة البنكية البريدية:'
                    : 'Coordonnées de transfert D17 / e-Dinar :'}
                </div>
                {settings.admin_d17_phone ? (
                  <div>
                    D17:{' '}
                    <strong dir="ltr" className="font-mono-tabular">
                      {settings.admin_d17_phone}
                    </strong>
                  </div>
                ) : null}
                {settings.admin_edinar_card ? (
                  <div>
                    e-Dinar:{' '}
                    <strong dir="ltr" className="font-mono-tabular">
                      {settings.admin_edinar_card}
                    </strong>
                  </div>
                ) : null}
                {!settings.admin_d17_phone && !settings.admin_edinar_card && (
                  <div>
                    {lang === 'ar'
                      ? `تواصل مع الإدارة على تليغرام (${TELEGRAM_HANDLE}) لتأكيد التحويل الفوري.`
                      : `Contactez l’Admin sur Telegram (${TELEGRAM_HANDLE}) pour recevoir le numéro D17.`}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={d17BuyerName}
                  onChange={(e) => setD17BuyerName(e.target.value)}
                  placeholder={lang === 'ar' ? 'الاسم الكامل' : 'Nom complet'}
                  className="h-9 px-3 text-xs rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#161618]"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={d17BuyerPhone}
                  onChange={(e) => setD17BuyerPhone(e.target.value)}
                  placeholder={lang === 'ar' ? 'هاتف واتساب' : 'Tél WhatsApp'}
                  className="h-9 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#161618]"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={d17RefNumber}
                  onChange={(e) => setD17RefNumber(e.target.value)}
                  placeholder={lang === 'ar' ? 'مرجع عملية D17' : 'Réf transaction D17'}
                  className="h-9 px-3 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#161618]"
                />
              </div>

              {d17FormError && (
                <div className="text-xs font-semibold text-[#C42B1C] dark:text-[#FF99A4]">
                  {d17FormError}
                </div>
              )}
              {d17SubmittedMsg && (
                <div className="p-3 rounded-lg bg-[#0F7B0F]/10 border border-[#0F7B0F]/25 text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
                  {d17SubmittedMsg}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <a
                  href={TELEGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-[#0067C0] dark:text-[#4CC2FF] hover:underline inline-flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'ar'
                      ? `أو أرسل الوصل لـ ${TELEGRAM_HANDLE}`
                      : `Ou envoyer le reçu à ${TELEGRAM_HANDLE}`}
                  </span>
                </a>
                <button
                  type="submit"
                  disabled={d17Submitting}
                  className="btn-primary h-10 px-4 text-xs"
                >
                  {d17Submitting
                    ? '...'
                    : lang === 'ar'
                      ? 'تأكيد إرسال التحويل D17'
                      : 'Confirmer paiement D17'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
