import { NTFY_SERVER_URL, NTFY_TOPIC } from '../config/appConfig';
import { getStoredSettings } from '../context/SettingsContext';
import { showDeviceNotification } from '../lib/nativeNotifications';
import { getStoredNtfyConfig } from '../lib/ntfy';

export type D17AlertType = 'subscription' | 'credits' | 'escrow';

export interface D17PaymentAlertPayload {
  type: D17AlertType;
  merchantOrBuyerName: string;
  amountTnd: number;
  referenceNumber: string;
  planOrOrderId: string;
  topicOverride?: string;
}

const ALERT_TYPE_LABELS_AR: Record<D17AlertType, string> = {
  subscription: 'اشتراك شهري D17',
  credits: 'شحن رصيد نقاط D17',
  escrow: 'طلب شراء مضمون (Escrow D17)',
};

function resolveActiveNtfyTarget(topicOverride?: string): { serverUrl: string; topic: string } {
  const stored = getStoredNtfyConfig();
  const liveSettings = getStoredSettings();
  const serverUrl = (stored?.serverUrl || NTFY_SERVER_URL).replace(/\/+$/, '');

  const override = topicOverride?.trim();
  if (override) {
    return { serverUrl, topic: override };
  }

  const liveTopic = liveSettings.ntfy_topic?.trim();
  if (liveTopic && !liveTopic.includes('CHANGE_ME')) {
    return { serverUrl, topic: liveTopic };
  }

  if (stored?.enabled && stored.topic && !stored.topic.includes('CHANGE_ME')) {
    return { serverUrl, topic: stored.topic.trim() };
  }

  return { serverUrl, topic: NTFY_TOPIC.trim() };
}

/**
 * Instant mobile push notification for D17 subscriptions, credits packs, and Escrow orders.
 * Wrapped in try/catch so a network/CORS error never blocks saving payment records locally or in Supabase.
 */
export async function notifyAdminD17Payment(
  payload: D17PaymentAlertPayload
): Promise<{ ok: boolean; via?: 'proxy' | 'direct'; error?: string }> {
  const safeTypeLabel = ALERT_TYPE_LABELS_AR[payload.type] ?? payload.type;
  const amountFormatted = Number(payload.amountTnd || 0).toFixed(2);
  const title = "Qit'a TN - D17 Payment Alert";
  const body = [
    `🔔 تنبيه دفع D17 جديد — ${safeTypeLabel}`,
    `المبلغ: ${amountFormatted} د.ت`,
    `المرجع (Ref): ${payload.referenceNumber.trim()}`,
    `المرسل: ${payload.merchantOrBuyerName.trim()}`,
    `الباقة / الطلب: ${payload.planOrOrderId}`,
  ].join('\n');

  // Always mirror into the local in-app notification center immediately
  try {
    void showDeviceNotification({
      title,
      message: body,
      type: payload.type === 'escrow' ? 'accepted' : 'quote',
    });
  } catch {
    // Never block payment flow
  }

  const { serverUrl, topic } = resolveActiveNtfyTarget(payload.topicOverride);

  // Attempt 1: Server-side /api/notify proxy (reliable UTF-8 Arabic & avoids browser CORS blocks)
  try {
    const proxyRes = await fetch('/api/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic,
        title,
        message: body,
        priority: 4,
        tags: ['money_with_wings', 'car'],
        serverUrl,
      }),
    });
    if (proxyRes.ok) {
      return { ok: true, via: 'proxy' };
    }
  } catch {
    // Fall through to direct ntfy.sh POST
  }

  // Attempt 2: Direct JSON POST to ${serverUrl}/ (uses user's own IP if cloud server IP hits 429 quota)
  try {
    const directRes = await fetch(`${serverUrl}/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic,
        title,
        message: body,
        priority: 4,
        tags: ['money_with_wings', 'car'],
      }),
    });
    if (directRes.ok) {
      return { ok: true, via: 'direct' };
    }
    return { ok: false, error: `HTTP ${directRes.status}` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function sendTestD17NtfyAlert(topicOverride?: string): Promise<{
  ok: boolean;
  via?: 'proxy' | 'direct';
  error?: string;
}> {
  return notifyAdminD17Payment({
    type: 'subscription',
    merchantOrBuyerName: 'اختبار لوحة الإدارة (Test)',
    amountTnd: 90,
    referenceNumber: `TEST-${Date.now().toString().slice(-6)}`,
    planOrOrderId: 'pro_30d',
    topicOverride,
  });
}
