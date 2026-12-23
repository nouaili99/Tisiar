import { Language } from '../types/marketplace';

export interface BiometricDeviceRecord {
  id: string;
  deviceLabel: string;
  rpId: string;
  createdAt: string;
  currentDomain?: boolean;
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4));
  const binary = atob(padded + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function isPhoneBiometricSupported(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) {
    return false;
  }
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function describeBiometricError(err: unknown, lang: Language): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const name = err instanceof Error ? err.name : '';

  if (name === 'NotAllowedError') {
    return lang === 'ar'
      ? 'تم إلغاء البصمة أو أن المتصفح يحجبها داخل نافذة المعاينة. افتح المنصة مباشرة على رابطها الرئيسي (https://qit-a-tn.ai.studio) وجرّب مجدداً.'
      : 'Authentification biométrique annulée ou bloquée dans l’aperçu. Ouvrez l’application directement sur https://qit-a-tn.ai.studio.';
  }
  if (name === 'SecurityError' || /iframe|feature|policy/i.test(raw)) {
    return lang === 'ar'
      ? 'المتصفح يتطلب فتح المنصة مباشرة على رابطها الرسمي (https://qit-a-tn.ai.studio) لتشغيل بصمة الهاتف.'
      : 'Ouvrez le site directement sur https://qit-a-tn.ai.studio pour activer la biométrie.';
  }
  if (name === 'InvalidStateError') {
    return lang === 'ar'
      ? 'بصمة هذا الجهاز مسجّلة بالفعل.'
      : 'Cet appareil est déjà enregistré.';
  }
  if (raw === 'NO_BIOMETRIC_REGISTERED') {
    return lang === 'ar'
      ? 'لم تُسجَّل بصمة هاتف بعد على هذا النطاق. افتح الإدارة أولاً بالرقم السري أو Google ثم فعّل بصمة هاتفك.'
      : 'Aucune empreinte enregistrée sur ce domaine. Ouvrez Admin avec PIN ou Google pour l’activer.';
  }
  if (raw === 'TOO_MANY_ATTEMPTS') {
    return lang === 'ar'
      ? 'محاولات كثيرة خاطئة. يرجى الانتظار 5 دقائق.'
      : 'Trop de tentatives. Patientez 5 minutes.';
  }
  if (raw === 'SPKI_UNSUPPORTED') {
    return lang === 'ar'
      ? 'هذا المتصفح لا يدعم استخراج مفتاح البصمة الحديث. حدّث المتصفح أو استخدم الرقم السري / Google.'
      : 'Navigateur incompatible avec la clé biométrique. Utilisez PIN ou Google.';
  }
  return lang === 'ar'
    ? 'تعذر التحقق ببصمة الهاتف حالياً. يمكنك الدخول بالرقم السري أو Google.'
    : 'Vérification biométrique impossible. Utilisez votre PIN ou Google.';
}

export async function registerAdminBiometric(
  adminToken: string,
  deviceLabel: string
): Promise<{ ok: true; device: BiometricDeviceRecord } | { ok: false; error: string }> {
  const optRes = await fetch('/api/admin/biometric/register/options', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
  });
  const optData = (await optRes.json().catch(() => ({}))) as {
    ok?: boolean;
    challengeId?: string;
    options?: {
      challenge: string;
      rp: { name: string; id: string };
      user: { id: string; name: string; displayName: string };
      pubKeyCredParams: Array<{ type: 'public-key'; alg: number }>;
      timeout: number;
      attestation: AttestationConveyancePreference;
      authenticatorSelection: AuthenticatorSelectionCriteria;
      excludeCredentials?: Array<{ type: 'public-key'; id: string }>;
    };
    error?: string;
  };

  if (!optRes.ok || !optData.ok || !optData.options || !optData.challengeId) {
    return { ok: false, error: optData.error || `HTTP_${optRes.status}` };
  }

  const publicKey: PublicKeyCredentialCreationOptions = {
    challenge: toArrayBuffer(base64UrlToUint8Array(optData.options.challenge)),
    rp: optData.options.rp,
    user: {
      id: toArrayBuffer(base64UrlToUint8Array(optData.options.user.id)),
      name: optData.options.user.name,
      displayName: optData.options.user.displayName,
    },
    pubKeyCredParams: optData.options.pubKeyCredParams,
    timeout: optData.options.timeout,
    attestation: optData.options.attestation,
    authenticatorSelection: optData.options.authenticatorSelection,
    excludeCredentials: (optData.options.excludeCredentials || []).map((c) => ({
      type: c.type,
      id: toArrayBuffer(base64UrlToUint8Array(c.id)),
    })),
  };

  const credential = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
  if (!credential) {
    return { ok: false, error: 'CANCELLED' };
  }

  const response = credential.response as AuthenticatorAttestationResponse;
  if (typeof response.getPublicKey !== 'function' || typeof response.getPublicKeyAlgorithm !== 'function') {
    return { ok: false, error: 'SPKI_UNSUPPORTED' };
  }

  const spkiBuffer = response.getPublicKey();
  if (!spkiBuffer) {
    return { ok: false, error: 'SPKI_UNSUPPORTED' };
  }

  const verifyRes = await fetch('/api/admin/biometric/register/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      challengeId: optData.challengeId,
      id: bufferToBase64Url(credential.rawId),
      clientDataJSON: bufferToBase64Url(response.clientDataJSON),
      publicKeySpki: bufferToBase64Url(spkiBuffer),
      alg: response.getPublicKeyAlgorithm(),
      deviceLabel: deviceLabel.trim() || 'هاتف المالك (بصمة)',
    }),
  });

  const verifyData = (await verifyRes.json().catch(() => ({}))) as {
    ok?: boolean;
    device?: BiometricDeviceRecord;
    error?: string;
  };
  if (!verifyRes.ok || !verifyData.ok || !verifyData.device) {
    return { ok: false, error: verifyData.error || `HTTP_${verifyRes.status}` };
  }
  return { ok: true, device: verifyData.device };
}

export async function authenticateAdminBiometric(): Promise<
  { ok: true; token: string; email: string } | { ok: false; error: string }
> {
  const optRes = await fetch('/api/admin/biometric/auth/options', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const optData = (await optRes.json().catch(() => ({}))) as {
    ok?: boolean;
    challengeId?: string;
    options?: {
      challenge: string;
      rpId: string;
      timeout: number;
      userVerification: UserVerificationRequirement;
      allowCredentials: Array<{ type: 'public-key'; id: string }>;
    };
    error?: string;
  };

  if (!optRes.ok || !optData.ok || !optData.options || !optData.challengeId) {
    return { ok: false, error: optData.error || `HTTP_${optRes.status}` };
  }

  const publicKey: PublicKeyCredentialRequestOptions = {
    challenge: toArrayBuffer(base64UrlToUint8Array(optData.options.challenge)),
    rpId: optData.options.rpId,
    timeout: optData.options.timeout,
    userVerification: optData.options.userVerification,
    allowCredentials: optData.options.allowCredentials.map((c) => ({
      type: c.type,
      id: toArrayBuffer(base64UrlToUint8Array(c.id)),
    })),
  };

  const assertion = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential | null;
  if (!assertion) {
    return { ok: false, error: 'CANCELLED' };
  }

  const response = assertion.response as AuthenticatorAssertionResponse;
  const verifyRes = await fetch('/api/admin/biometric/auth/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      challengeId: optData.challengeId,
      id: bufferToBase64Url(assertion.rawId),
      clientDataJSON: bufferToBase64Url(response.clientDataJSON),
      authenticatorData: bufferToBase64Url(response.authenticatorData),
      signature: bufferToBase64Url(response.signature),
    }),
  });
  const verifyData = (await verifyRes.json().catch(() => ({}))) as {
    ok?: boolean;
    token?: string;
    email?: string;
    error?: string;
  };
  if (!verifyRes.ok || !verifyData.ok || !verifyData.token) {
    return { ok: false, error: verifyData.error || `HTTP_${verifyRes.status}` };
  }
  return { ok: true, token: verifyData.token, email: verifyData.email || 'admin' };
}
