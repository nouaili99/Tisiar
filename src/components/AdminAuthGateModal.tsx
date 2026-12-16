import React, { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import { auth, googleProvider, isFirebaseConfigured } from '../lib/firebase';
import { Language } from '../types/marketplace';

interface AdminAuthStatus {
  pinConfigured: boolean;
  setupRequired: boolean;
  firebaseConfigured: boolean;
  adminEmailHint: string | null;
}

interface AdminAuthGateModalProps {
  lang: Language;
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, email: string, method: 'pin' | 'email') => void;
}

export const AdminAuthGateModal: React.FC<AdminAuthGateModalProps> = ({
  lang,
  isOpen,
  onClose,
  onAuthenticated,
}) => {
  const [authMethod, setAuthMethod] = useState<'pin' | 'email'>('pin');
  const [status, setStatus] = useState<AdminAuthStatus | null>(null);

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

    fetch('/api/admin/status')
      .then((res) => res.json())
      .then((data: AdminAuthStatus) => setStatus(data))
      .catch(() => {
        setStatus({
          pinConfigured: false,
          setupRequired: true,
          firebaseConfigured: isFirebaseConfigured,
          adminEmailHint: null,
        });
      });
  }, [isOpen]);

  if (!isOpen) return null;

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
                  ? 'مخصصة لمالك المنصة فقط'
                  : 'Réservé exclusivement au propriétaire'}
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

        {/* Auth Method Tabs: Option 1 (PIN) / Option 2 (Google Email) */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/[0.05] dark:bg-white/[0.06]">
          <button
            type="button"
            onClick={() => {
              setAuthMethod('pin');
              setErrorMsg(null);
            }}
            className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
              authMethod === 'pin'
                ? 'bg-white dark:bg-[#343434] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'أرقام سرية (PIN)' : 'Code Secret (PIN)'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAuthMethod('email');
              setErrorMsg(null);
            }}
            className={`h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
              authMethod === 'email'
                ? 'bg-white dark:bg-[#343434] text-[#0067C0] dark:text-[#4CC2FF] shadow-xs'
                : 'text-[#5C5C5C] dark:text-[#A3A3A3]'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'الإيمايل / Google (خيار 2)' : 'E-mail / Google'}</span>
          </button>
        </div>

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
                className="w-full h-11 rounded-lg text-sm font-semibold bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] text-white dark:text-[#0B192C] disabled:opacity-60"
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
                className="w-full h-11 rounded-lg text-sm font-semibold bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] text-white dark:text-[#0B192C] disabled:opacity-60"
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
                  ? 'بضغطة واحدة عبر حساب Google الخاص بك، يتم فتح الإدارة وتفعيل صلاحيات المزامنة السحابية الكاملة.'
                  : 'Connectez-vous en un clic avec votre compte Google administrateur pour débloquer la console et la synchronisation cloud.'}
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
              className="w-full h-11 rounded-lg text-sm font-semibold bg-[#0067C0] hover:bg-[#005A9E] dark:bg-[#4CC2FF] text-white dark:text-[#0B192C] inline-flex items-center justify-center gap-2 disabled:opacity-60"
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
