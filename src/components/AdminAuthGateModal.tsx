import React, { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import { auth, googleProvider, isFirebaseConfigured } from '../lib/firebase';
import {
  authenticateAdminBiometric,
  describeBiometricError,
  isPhoneBiometricSupported,
} from '../lib/webauthn';
import { Language } from '../types/marketplace';

interface AdminAuthStatus {
  pinConfigured: boolean;
  setupRequired: boolean;
  firebaseConfigured: boolean;
  adminEmailHint: string | null;
  biometricConfigured?: boolean;
  biometricCount?: number;
}

interface AdminAuthGateModalProps {
  lang: Language;
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, email: string, method: 'pin' | 'email' | 'biometric') => void;
}

export const AdminAuthGateModal: React.FC<AdminAuthGateModalProps> = ({
  lang,
  isOpen,
  onClose,
  onAuthenticated,
}) => {
  const [authMethod, setAuthMethod] = useState<'biometric' | 'pin' | 'email'>('pin');
  const [status, setStatus] = useState<AdminAuthStatus | null>(null);
  const [bioSupported, setBioSupported] = useState(false);

  // PIN states
  const [pinInput, setPinInput] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setPinInput('');
    setPinConfirm('');

    let active = true;
    Promise.all([
      fetch('/api/admin/status')
        .then((res) => res.json() as Promise<AdminAuthStatus>)
        .catch(() => ({
          pinConfigured: false,
          setupRequired: true,
          firebaseConfigured: isFirebaseConfigured,
          adminEmailHint: null,
          biometricConfigured: false,
        })),
      isPhoneBiometricSupported(),
    ]).then(([data, supported]) => {
      if (!active) return;
      setStatus(data);
      setBioSupported(supported);
      if (data.biometricConfigured && supported) {
        setAuthMethod('biometric');
      } else {
        setAuthMethod('pin');
      }
    });

    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleBiometricUnlock = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const result = await authenticateAdminBiometric();
      if (result.ok) {
        onAuthenticated(result.token, result.email, 'biometric');
      } else {
        setErrorMsg(describeBiometricError(new Error(result.error), lang));
      }
    } catch (err) {
      setErrorMsg(describeBiometricError(err, lang));
    } finally {
      setLoading(false);
    }
  };

  const handleSetupPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = pinInput.trim();
    if (trimmed.length < 4) {
      setErrorMsg(
        lang === 'ar'
          ? 'يجب أن يتكون الرمز السري من 4 رموز أو أرقام على الأقل.'
          : 'Le code PIN doit contenir au moins 4 caractères.'
      );
      return;
    }
    if (trimmed !== pinConfirm.trim()) {
      setErrorMsg(
        lang === 'ar' ? 'الرقمان السريان غير متطابقين.' : 'Les deux codes PIN ne correspondent pas.'
      );
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/admin/setup-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: trimmed, email: setupEmail.trim() }),
      });
      const data = (await res.json()) as { token?: string; email?: string };
      if (!res.ok || !data.token) {
        setErrorMsg(
          lang === 'ar' ? 'تعذر حفظ الرمز السري، حاول مجددًا.' : 'Impossible de configurer le PIN.'
        );
        return;
      }
      onAuthenticated(data.token, data.email || setupEmail, 'pin');
    } catch {
      setErrorMsg(lang === 'ar' ? 'خطأ في الاتصال بالخادم.' : 'Erreur de connexion au serveur.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!pinInput.trim()) return;

    setLoading(true);
    try {
      const res = await fetch('/api/admin/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput.trim() }),
      });
      const data = (await res.json()) as { token?: string; email?: string };
      if (res.status === 429) {
        setErrorMsg(
          lang === 'ar'
            ? 'محاولات كثيرة خاطئة. يرجى الانتظار 5 دقائق.'
            : 'Trop de tentatives. Veuillez patienter 5 minutes.'
        );
        return;
      }
      if (!res.ok || !data.token) {
        setErrorMsg(
          lang === 'ar' ? 'الرقم السري غير صحيح.' : 'Code PIN incorrect.'
        );
        return;
      }
      onAuthenticated(data.token, data.email || 'admin', 'pin');
    } catch {
      setErrorMsg(lang === 'ar' ? 'خطأ في الاتصال بالخادم.' : 'Erreur de connexion.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAdminLogin = async () => {
    setErrorMsg(null);
    if (!isFirebaseConfigured) {
      setErrorMsg(
        lang === 'ar'
          ? 'خدمة تسجيل الدخول عبر Google غير مفعلة حاليًا.'
          : 'Authentification Google non configurée.'
      );
      return;
    }

    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const idToken = await cred.user.getIdToken();

      const verifyRes = await fetch('/api/admin/verify-firebase-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const verifyData = (await verifyRes.json()) as {
        token?: string;
        email?: string;
      };
      if (!verifyRes.ok || !verifyData.token) {
        setErrorMsg(
          lang === 'ar'
            ? 'هذا البريد غير مخوّل للوصول إلى لوحة الإدارة.'
            : "Cet e-mail n'est pas autorisé pour l'administration."
        );
        return;
      }
      onAuthenticated(verifyData.token, verifyData.email || cred.user.email || '', 'email');
    } catch {
      setErrorMsg(
        lang === 'ar'
          ? 'تم إلغاء تسجيل الدخول أو تعذر الاتصال بـ Google.'
          : 'Connexion Google annulée ou indisponible.'
      );
    } finally {
      setLoading(false);
    }
  };

  const isSetupMode = status?.setupRequired ?? false;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md fluent-card rounded-2xl p-6 space-y-5 bg-white dark:bg-[#262626]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0067C0]/12 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {lang === 'ar' ? 'بوابة الإدارة المحمية' : 'Accès Administration Protégé'}
              </h2>
              <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3]">
                {lang === 'ar'
                  ? 'لا تفتح إلا بأحد الأقفال — لمالك المنصة فقط'
                  : 'Déverrouillage explicite requis — propriétaire uniquement'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Auth Method Tabs: Biometric / PIN / Google */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/[0.05] dark:bg-white/[0.06]">
          <button
            type="button"
            onClick={() => {
              setAuthMethod('biometric');
              setErrorMsg(null);
            }}
            className={`h-9 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              authMethod === 'biometric'
                ? 'bg-white dark:bg-[#343434] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
            }`}
          >
            <Fingerprint className="w-3.5 h-3.5 shrink-0" />
            <span>{lang === 'ar' ? 'بصمة الهاتف' : 'Empreinte'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAuthMethod('pin');
              setErrorMsg(null);
            }}
            className={`h-9 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              authMethod === 'pin'
                ? 'bg-white dark:bg-[#343434] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5 shrink-0" />
            <span>{lang === 'ar' ? 'الرقم السري' : 'Code PIN'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAuthMethod('email');
              setErrorMsg(null);
            }}
            className={`h-9 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              authMethod === 'email'
                ? 'bg-white dark:bg-[#343434] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
            }`}
          >
            <Mail className="w-3.5 h-3.5 shrink-0" />
            <span>Google</span>
          </button>
        </div>

        {/* Method 0: Phone Fingerprint / Face ID (WebAuthn Passkey) */}
        {authMethod === 'biometric' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl mx-auto bg-[#0067C0]/12 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center">
                <Fingerprint className="w-6 h-6" />
              </div>
              <p className="text-xs font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
                {status?.biometricConfigured
                  ? lang === 'ar'
                    ? 'افتح لوحة الإدارة ببصمة هاتفك أو Face ID'
                    : 'Déverrouillez avec votre empreinte ou Face ID'
                  : lang === 'ar'
                    ? 'لم تُسجَّل بصمة هاتف بعد على هذا الرابط'
                    : 'Aucune empreinte enregistrée sur ce domaine'}
              </p>
              <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] leading-relaxed">
                {status?.biometricConfigured
                  ? lang === 'ar'
                    ? 'اضغط الزر بالأسفل وأكّد بصمتك مباشرة على هاتفك.'
                    : 'Appuyez ci-dessous pour vérifier votre empreinte.'
                  : lang === 'ar'
                    ? 'ادخل الآن مرة واحدة بالرقم السري أو Google، ثم من «إعدادات المنصة» اضغط «تفعيل بصمة هذا الهاتف».'
                    : 'Connectez-vous une fois avec PIN ou Google, puis activez votre empreinte dans les paramètres.'}
              </p>
              {!bioSupported && status?.biometricConfigured && (
                <p className="text-[11px] text-[#B45309] dark:text-[#FBBF24]">
                  {lang === 'ar'
                    ? 'افتح المنصة مباشرة من رابطها الرسمي (https://qit-a-tn.ai.studio) لاستعمال البصمة.'
                    : 'Ouvrez https://qit-a-tn.ai.studio directement sur votre téléphone.'}
                </p>
              )}
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">
                {errorMsg}
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleBiometricUnlock()}
              disabled={loading || !status?.biometricConfigured}
              className="btn-primary w-full h-11 text-sm disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Fingerprint className="w-4 h-4" />
              )}
              <span>
                {loading
                  ? '...'
                  : lang === 'ar'
                    ? 'فتح ببصمة الهاتف الآن'
                    : 'Déverrouiller par empreinte'}
              </span>
            </button>
          </div>
        )}

        {/* Method 1: Secret PIN */}
        {authMethod === 'pin' && (
          isSetupMode ? (
            <form onSubmit={handleSetupPin} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-[#0067C0]/[0.07] dark:bg-[#4CC2FF]/[0.09] text-xs text-[#1B1B1B] dark:text-[#E5E5E5] leading-relaxed">
                {lang === 'ar'
                  ? 'أول تشغيل للإدارة: أنشئ الرقم السري الخاص بك الآن لحماية لوحة التحكم (يُشفّر على السيرفر فورًا).'
                  : 'Premier accès : définissez votre code PIN secret pour verrouiller la console Admin.'}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar' ? 'الرقم السري الجديد (4 أرقام فأكثر)' : 'Nouveau code PIN (min. 4 caractères)'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  dir="ltr"
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="••••••"
                  className="w-full h-11 px-3.5 text-base font-mono-tabular tracking-[0.25em] rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar' ? 'تأكيد الرقم السري' : 'Confirmer le code PIN'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  dir="ltr"
                  required
                  value={pinConfirm}
                  onChange={(e) => setPinConfirm(e.target.value)}
                  placeholder="••••••"
                  className="w-full h-11 px-3.5 text-base font-mono-tabular tracking-[0.25em] rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar' ? 'بريد الإدارة (اختياري)' : 'E-mail Admin (optionnel)'}
                </label>
                <input
                  type="email"
                  dir="ltr"
                  value={setupEmail}
                  onChange={(e) => setSetupEmail(e.target.value)}
                  placeholder="nouailikamel99@gmail.com"
                  className="w-full h-10 px-3.5 text-xs font-mono-tabular rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E]"
                />
              </div>

              {errorMsg && (
                <p role="alert" className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="btn-primary w-full h-11 text-sm disabled:opacity-60"
              >
                {loading
                  ? '...'
                  : lang === 'ar'
                    ? 'حفظ الرقم السري والدخول'
                    : 'Enregistrer et ouvrir Admin'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyPin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#1B1B1B] dark:text-[#F5F5F5]">
                  {lang === 'ar' ? 'أدخل الأرقام السرية للإدارة' : 'Saisissez votre code PIN Admin'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  dir="ltr"
                  required
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="••••••"
                  className="w-full h-12 px-4 text-lg text-center font-mono-tabular tracking-[0.35em] rounded-lg border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E1E] focus:outline-none focus:ring-2 focus:ring-[#0067C0] dark:focus:ring-[#4CC2FF]"
                />
              </div>

              {errorMsg && (
                <p role="alert" className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="btn-primary w-full h-11 text-sm disabled:opacity-60"
              >
                {loading
                  ? '...'
                  : lang === 'ar'
                    ? 'فتح لوحة الإدارة'
                    : 'Déverrouiller Administration'}
              </button>
            </form>
          )
        )}

        {/* Method 2: Google / Email Auth via Firebase */}
        {authMethod === 'email' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.03] space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F]">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {status?.adminEmailHint
                    ? lang === 'ar'
                      ? `البريد المخوّل: ${status.adminEmailHint}`
                      : `E-mail autorisé : ${status.adminEmailHint}`
                    : lang === 'ar'
                      ? 'الدخول الفوري بحساب Google الإداري'
                      : 'Connexion directe via Google Admin'}
                </span>
              </div>
              <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] leading-relaxed">
                {lang === 'ar'
                  ? 'لا يفتح تلقائياً أبداً: اضغط الزر بالأسفل للتأكيد اليدوي بحساب Google الخاص بك وفتح الإدارة.'
                  : 'Ne s’ouvre jamais automatiquement : cliquez ci-dessous pour valider manuellement votre compte Google Admin.'}
              </p>
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-[#B91C1C] dark:text-[#FCA5A5]">
                {errorMsg}
              </p>
            )}

            <button
              type="button"
              onClick={handleGoogleAdminLogin}
              disabled={loading}
              className="btn-primary w-full h-11 text-sm disabled:opacity-60"
            >
              <Mail className="w-4 h-4" />
              <span>
                {loading
                  ? '...'
                  : lang === 'ar'
                    ? 'الدخول ببريد الإدارة (Google)'
                    : 'Se connecter avec Google Admin'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
