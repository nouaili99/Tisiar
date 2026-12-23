import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Fingerprint,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  BiometricDeviceRecord,
  describeBiometricError,
  isPhoneBiometricSupported,
  registerAdminBiometric,
} from '../lib/webauthn';
import { Language } from '../types/marketplace';

interface AdminBiometricCardProps {
  lang: Language;
  adminToken?: string | null;
}

export const AdminBiometricCard: React.FC<AdminBiometricCardProps> = ({
  lang,
  adminToken = null,
}) => {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [devices, setDevices] = useState<BiometricDeviceRecord[]>([]);
  const [currentRpId, setCurrentRpId] = useState<string>('');
  const [deviceLabel, setDeviceLabel] = useState<string>(() =>
    lang === 'ar' ? 'هاتفي الشخصي' : 'Mon téléphone'
  );
  const [loading, setLoading] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadDevices = useCallback(async () => {
    if (!adminToken) return;
    try {
      const res = await fetch('/api/admin/biometric/list', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          rpId?: string;
          devices?: BiometricDeviceRecord[];
        };
        setCurrentRpId(data.rpId || '');
        setDevices(Array.isArray(data.devices) ? data.devices : []);
      }
    } catch {
      // Ignore transient errors
    }
  }, [adminToken]);

  useEffect(() => {
    void isPhoneBiometricSupported().then(setSupported);
    void loadDevices();
  }, [loadDevices]);

  const handleEnroll = async () => {
    if (!adminToken) return;
    setFeedback(null);
    setLoading(true);
    try {
      const result = await registerAdminBiometric(adminToken, deviceLabel);
      if (result.ok) {
        setFeedback({
          ok: true,
          text:
            lang === 'ar'
              ? 'تم تفعيل بصمة هذا الهاتف بنجاح! في كل مرة تفتح فيها الإدارة ستُطلب البصمة أو الرقم السري أو حساب Google.'
              : 'Empreinte activée avec succès ! La console Admin demandera désormais un déverrouillage explicite.',
        });
        await loadDevices();
      } else {
        setFeedback({
          ok: false,
          text: describeBiometricError(new Error(result.error), lang),
        });
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: describeBiometricError(err, lang),
      });
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = async (id: string) => {
    if (!adminToken) return;
    setRemovingId(id);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/biometric/remove', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        await loadDevices();
        setFeedback({
          ok: true,
          text:
            lang === 'ar'
              ? 'تم حذف بصمة هذا الجهاز بنجاح.'
              : 'Appareil biométrique supprimé.',
        });
      }
    } finally {
      setRemovingId(null);
    }
  };

  const currentDomainDevices = devices.filter((d) => d.currentDomain !== false);

  return (
    <section className="fluent-card rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0] dark:border-white/[0.08]">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#0067C0]/12 dark:bg-[#4CC2FF]/15 text-[#0067C0] dark:text-[#4CC2FF] flex items-center justify-center shrink-0">
            <Fingerprint className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#1B1B1B] dark:text-[#F5F5F5]">
              {lang === 'ar'
                ? 'بصمة الهاتف وأقفال حماية الإدارة'
                : 'Empreinte biométrique & Verrous Admin'}
            </h3>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] mt-0.5">
              {lang === 'ar'
                ? 'الإدارة مقفلة دائماً ولا تفتح وحدها أبداً — تفتح فقط ببصمة الهاتف، الرقم السري، أو الدخول اليدوي بـ Google، وتُقفل تلقائياً بعد 5 دقائق من الخروج.'
                : 'La console Admin ne s’ouvre jamais automatiquement : déverrouillage explicite requis (empreinte, PIN ou Google) et verrouillage auto après 5 min.'}
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F7B0F] dark:text-[#6CCB5F] shrink-0">
          <ShieldCheck className="w-4 h-4" />
          <span>
            {lang === 'ar' ? 'الفتح التلقائي معطّل' : 'Auto-ouverture désactivée'}
          </span>
        </span>
      </div>

      {/* Enroll this phone */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <input
          type="text"
          value={deviceLabel}
          onChange={(e) => setDeviceLabel(e.target.value)}
          maxLength={60}
          placeholder={lang === 'ar' ? 'اسم الهاتف (مثال: هاتفي Samsung)' : 'Nom de l’appareil'}
          className="flex-1 h-10 px-3 text-xs rounded-xl border border-[#D4DBE4] dark:border-white/[0.14] bg-white dark:bg-[#1E1E20] focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
        />
        <button
          type="button"
          onClick={() => void handleEnroll()}
          disabled={loading || !adminToken}
          className="btn-primary h-10 px-4 text-xs whitespace-nowrap disabled:opacity-60"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Fingerprint className="w-4 h-4" />
          )}
          <span>
            {lang === 'ar' ? 'تفعيل بصمة هذا الهاتف' : 'Activer l’empreinte de cet appareil'}
          </span>
        </button>
      </div>

      {supported === false && (
        <div className="p-3 rounded-xl border border-[#B45309]/30 bg-[#B45309]/10 text-xs text-[#92400E] dark:text-[#FBBF24]">
          {lang === 'ar'
            ? 'افتح المنصة مباشرة من متصفح هاتفك على الرابط الرئيسي (https://qit-a-tn.ai.studio) لتسجيل البصمة أو Face ID.'
            : 'Ouvrez https://qit-a-tn.ai.studio directement sur votre téléphone pour enregistrer votre empreinte.'}
        </div>
      )}

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.ok
              ? 'border-[#0F7B0F]/30 bg-[#0F7B0F]/10 text-[#0F7B0F] dark:text-[#6CCB5F]'
              : 'border-[#B45309]/30 bg-[#B45309]/10 text-[#92400E] dark:text-[#FBBF24]'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <Lock className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Registered devices list */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-[#334155] dark:text-[#E2E8F0]">
          <span>
            {lang === 'ar'
              ? `الأجهزة المفعّلة بالبصمة (${currentDomainDevices.length})`
              : `Appareils enregistrés (${currentDomainDevices.length})`}
          </span>
          {currentRpId && (
            <span className="font-mono text-[11px] text-[#64748B] dark:text-[#94A3B8]" dir="ltr">
              {currentRpId}
            </span>
          )}
        </div>

        {devices.length === 0 ? (
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] py-2">
            {lang === 'ar'
              ? 'لم يتم تسجيل بصمة هاتف بعد. اضغط زر «تفعيل بصمة هذا الهاتف» بالأعلى لحفظ بصمتك.'
              : 'Aucune empreinte enregistrée pour le moment.'}
          </p>
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-white/[0.08] rounded-xl border border-[#E2E8F0] dark:border-white/[0.08] overflow-hidden">
            {devices.map((dev) => (
              <div
                key={dev.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white/70 dark:bg-white/[0.02] text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Smartphone className="w-4 h-4 text-[#0067C0] dark:text-[#4CC2FF] shrink-0" />
                  <div className="min-w-0">
                    <div className="font-semibold text-[#1B1B1B] dark:text-[#F5F5F5] truncate">
                      {dev.deviceLabel}
                    </div>
                    <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] font-mono-tabular truncate" dir="ltr">
                      {dev.rpId} · {new Date(dev.createdAt).toLocaleDateString(lang === 'ar' ? 'ar-TN' : 'fr-FR')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={removingId === dev.id}
                  onClick={() => void handleRemove(dev.id)}
                  className="h-8 px-2.5 rounded-lg inline-flex items-center gap-1 text-[11px] font-semibold text-[#B91C1C] dark:text-[#FCA5A5] hover:bg-[#B91C1C]/10 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'حذف' : 'Retirer'}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
