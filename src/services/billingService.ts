import { getBillingPlanById } from '../config/paymentConfig';
import { computeEscrowBreakdown } from '../context/SettingsContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { notifyAdminD17Payment } from './ntfyService';

export type SubscriptionTier = 'trial' | 'standard' | 'pro';
export type SubscriptionStatus = 'active' | 'expired' | 'suspended';
export type PaymentStatus = 'pending' | 'approved' | 'rejected';
export type EscrowStatus =
  | 'awaiting_payment'
  | 'funds_held'
  | 'shipped'
  | 'completed_released'
  | 'disputed'
  | 'refunded';

export interface MerchantSubscriptionRecord {
  merchant_id: string;
  tier: SubscriptionTier;
  credits_balance: number;
  status: SubscriptionStatus;
  expires_at: string; // ISO
  updated_at: string; // ISO
}

export interface D17PaymentRecord {
  id: string;
  merchant_id: string;
  merchant_name?: string;
  plan_or_pack: 'standard_30d' | 'pro_30d' | 'credits_20' | string;
  amount_tnd: number;
  method: 'd17';
  reference_number: string;
  receipt_url?: string;
  status: PaymentStatus;
  reviewed_by?: string;
  reviewed_at?: string;
  created_at: string;
}

export interface EscrowOrderRecord {
  id: string;
  offer_id: string;
  request_id?: string;
  part_name?: string;
  reference_code?: string;
  buyer_phone: string;
  buyer_name?: string;
  merchant_id: string;
  merchant_name?: string;
  part_price_tnd: number;
  platform_fee_tnd: number;
  total_paid_tnd: number;
  buyer_d17_ref?: string;
  buyer_receipt_url?: string;
  status: EscrowStatus;
  created_at: string;
  updated_at: string;
}

export interface BillingSnapshot {
  subscriptions: Record<string, MerchantSubscriptionRecord>;
  payments: D17PaymentRecord[];
  escrowOrders: EscrowOrderRecord[];
  unlockedPhones: Record<string, string[]>; // merchant_id -> request_id[]
}

const BILLING_STORAGE_KEY = 'qita_tn_billing_d17_v1';
const BILLING_EVENT = 'qita_tn:billing-updated';

function addDaysIso(baseIso: string | undefined, days: number): string {
  const now = Date.now();
  const baseMs = baseIso ? Math.max(new Date(baseIso).getTime(), now) : now;
  return new Date(baseMs + days * 24 * 60 * 60 * 1000).toISOString();
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptySnapshot(): BillingSnapshot {
  return {
    subscriptions: {},
    payments: [],
    escrowOrders: [],
    unlockedPhones: {},
  };
}

let memorySnapshot: BillingSnapshot | null = null;

function readSnapshot(): BillingSnapshot {
  if (memorySnapshot) return memorySnapshot;
  if (typeof window === 'undefined') {
    memorySnapshot = createEmptySnapshot();
    return memorySnapshot;
  }
  try {
    const raw = window.localStorage.getItem(BILLING_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BillingSnapshot>;
      memorySnapshot = {
        subscriptions: parsed.subscriptions ?? {},
        payments: Array.isArray(parsed.payments) ? parsed.payments : [],
        escrowOrders: Array.isArray(parsed.escrowOrders) ? parsed.escrowOrders : [],
        unlockedPhones: parsed.unlockedPhones ?? {},
      };
      return memorySnapshot;
    }
  } catch {
    // Fallback to clean state
  }
  memorySnapshot = createEmptySnapshot();
  return memorySnapshot;
}

function writeSnapshot(next: BillingSnapshot): BillingSnapshot {
  memorySnapshot = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BILLING_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota exceeded (e.g., very large receipt images)
    }
    window.dispatchEvent(new CustomEvent(BILLING_EVENT, { detail: next }));
  }
  return next;
}

export function getBillingSnapshot(): BillingSnapshot {
  return readSnapshot();
}

export function subscribeBilling(listener: (snapshot: BillingSnapshot) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener(readSnapshot());
  const storageHandler = (e: StorageEvent) => {
    if (e.key === BILLING_STORAGE_KEY) {
      memorySnapshot = null;
      listener(readSnapshot());
    }
  };
  window.addEventListener(BILLING_EVENT, handler);
  window.addEventListener('storage', storageHandler);
  return () => {
    window.removeEventListener(BILLING_EVENT, handler);
    window.removeEventListener('storage', storageHandler);
  };
}

export function getMerchantSubscription(merchantId: string): MerchantSubscriptionRecord {
  const snap = readSnapshot();
  const existing = snap.subscriptions[merchantId];
  if (existing) {
    // Auto-derive expired status visually if past expires_at and not suspended
    const isExpired =
      existing.status === 'active' && new Date(existing.expires_at).getTime() < Date.now();
    return isExpired ? { ...existing, status: 'expired' } : existing;
  }
  const nowIso = new Date().toISOString();
  return {
    merchant_id: merchantId,
    tier: 'trial',
    credits_balance: 5,
    status: 'active',
    expires_at: addDaysIso(nowIso, 30),
    updated_at: nowIso,
  };
}

export function hasUnlockedPhone(merchantId: string, requestId: string): boolean {
  const list = readSnapshot().unlockedPhones[merchantId];
  return Array.isArray(list) && list.includes(requestId);
}

export function unlockBuyerPhoneWithCredit(
  merchantId: string,
  requestId: string
): { ok: boolean; remainingCredits: number; reason?: 'no_credits' } {
  const snap = readSnapshot();
  const currentList = snap.unlockedPhones[merchantId] ?? [];
  if (currentList.includes(requestId)) {
    const sub = getMerchantSubscription(merchantId);
    return { ok: true, remainingCredits: sub.credits_balance };
  }

  const sub = getMerchantSubscription(merchantId);
  if (sub.credits_balance <= 0) {
    return { ok: false, remainingCredits: 0, reason: 'no_credits' };
  }

  const updatedSub: MerchantSubscriptionRecord = {
    ...sub,
    credits_balance: sub.credits_balance - 1,
    updated_at: new Date().toISOString(),
  };

  writeSnapshot({
    ...snap,
    subscriptions: { ...snap.subscriptions, [merchantId]: updatedSub },
    unlockedPhones: {
      ...snap.unlockedPhones,
      [merchantId]: [...currentList, requestId],
    },
  });

  return { ok: true, remainingCredits: updatedSub.credits_balance };
}

export interface SubmitD17PaymentInput {
  merchantId: string;
  merchantName: string;
  planOrPack: 'standard_30d' | 'pro_30d' | 'credits_20';
  referenceNumber: string;
  receiptUrl?: string;
}

export async function submitD17Payment(input: SubmitD17PaymentInput): Promise<{
  payment: D17PaymentRecord;
  alertSent: boolean;
}> {
  const plan = getBillingPlanById(input.planOrPack);
  const amountTnd = plan?.amountTnd ?? 50;
  const nowIso = new Date().toISOString();

  const payment: D17PaymentRecord = {
    id: makeId('pay'),
    merchant_id: input.merchantId,
    merchant_name: input.merchantName,
    plan_or_pack: input.planOrPack,
    amount_tnd: amountTnd,
    method: 'd17',
    reference_number: input.referenceNumber.trim(),
    receipt_url: input.receiptUrl,
    status: 'pending',
    created_at: nowIso,
  };

  // Optional Supabase insert (ready when VITE_SUPABASE_URL & anon key are configured)
  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.from('payments').insert({
        merchant_id: input.merchantId,
        plan_or_pack: input.planOrPack,
        amount_tnd: amountTnd,
        method: 'd17',
        reference_number: payment.reference_number,
        receipt_url: payment.receipt_url ?? null,
        status: 'pending',
      });
    } catch {
      // Keep local fallback intact
    }
  }

  const snap = readSnapshot();
  writeSnapshot({
    ...snap,
    payments: [payment, ...snap.payments],
  });

  // Trigger instant ntfy alert (never throws or blocks saving)
  const alertRes = await notifyAdminD17Payment({
    type: input.planOrPack === 'credits_20' ? 'credits' : 'subscription',
    merchantOrBuyerName: input.merchantName,
    amountTnd,
    referenceNumber: payment.reference_number,
    planOrOrderId: input.planOrPack,
  });

  return { payment, alertSent: alertRes.ok };
}

export async function approveD17Payment(
  paymentId: string,
  adminId: string
): Promise<{ ok: boolean; error?: string }> {
  const snap = readSnapshot();
  const target = snap.payments.find((p) => p.id === paymentId && p.status === 'pending');
  if (!target) {
    return { ok: false, error: 'PAYMENT_NOT_FOUND' };
  }

  // Optional Supabase atomic RPC when connected
  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.rpc('approve_payment', {
        p_payment_id: paymentId,
        p_admin_id: adminId,
      });
    } catch {
      // Keep local fallback intact
    }
  }

  const nowIso = new Date().toISOString();
  const existingSub = getMerchantSubscription(target.merchant_id);

  let nextSub: MerchantSubscriptionRecord;
  if (target.plan_or_pack === 'credits_20') {
    nextSub = {
      ...existingSub,
      credits_balance: existingSub.credits_balance + 20,
      status: 'active',
      updated_at: nowIso,
    };
  } else if (target.plan_or_pack === 'pro_30d') {
    nextSub = {
      ...existingSub,
      tier: 'pro',
      status: 'active',
      expires_at: addDaysIso(existingSub.expires_at, 30),
      updated_at: nowIso,
    };
  } else {
    nextSub = {
      ...existingSub,
      tier: 'standard',
      status: 'active',
      expires_at: addDaysIso(existingSub.expires_at, 30),
      updated_at: nowIso,
    };
  }

  writeSnapshot({
    ...snap,
    subscriptions: {
      ...snap.subscriptions,
      [target.merchant_id]: nextSub,
    },
    payments: snap.payments.map((p) =>
      p.id === paymentId
        ? { ...p, status: 'approved', reviewed_by: adminId, reviewed_at: nowIso }
        : p
    ),
  });

  return { ok: true };
}

export function rejectD17Payment(
  paymentId: string,
  adminId: string
): { ok: boolean } {
  const snap = readSnapshot();
  const nowIso = new Date().toISOString();
  writeSnapshot({
    ...snap,
    payments: snap.payments.map((p) =>
      p.id === paymentId
        ? { ...p, status: 'rejected', reviewed_by: adminId, reviewed_at: nowIso }
        : p
    ),
  });
  return { ok: true };
}

export function adminUpdateSubscription(
  merchantId: string,
  patch: {
    tier?: SubscriptionTier;
    status?: SubscriptionStatus;
    addDays?: number;
    creditsBalance?: number;
  }
): MerchantSubscriptionRecord {
  const snap = readSnapshot();
  const current = getMerchantSubscription(merchantId);
  const nowIso = new Date().toISOString();

  const updated: MerchantSubscriptionRecord = {
    ...current,
    tier: patch.tier ?? current.tier,
    status: patch.status ?? current.status,
    credits_balance:
      patch.creditsBalance !== undefined
        ? Math.max(0, Math.floor(patch.creditsBalance))
        : current.credits_balance,
    expires_at:
      patch.addDays && patch.addDays !== 0
        ? addDaysIso(current.expires_at, patch.addDays)
        : current.expires_at,
    updated_at: nowIso,
  };

  if (isSupabaseConfigured && supabase) {
    void supabase.from('merchant_subscriptions').upsert({
      merchant_id: updated.merchant_id,
      tier: updated.tier,
      credits_balance: updated.credits_balance,
      status: updated.status,
      expires_at: updated.expires_at,
      updated_at: updated.updated_at,
    });
  }

  writeSnapshot({
    ...snap,
    subscriptions: {
      ...snap.subscriptions,
      [merchantId]: updated,
    },
  });

  return updated;
}

export interface CreateEscrowOrderInput {
  offerId: string;
  requestId?: string;
  partName?: string;
  referenceCode?: string;
  buyerPhone: string;
  buyerName?: string;
  merchantId: string;
  merchantName: string;
  partPriceTnd: number;
  buyerD17Ref: string;
  buyerReceiptUrl?: string;
}

export async function createEscrowOrder(input: CreateEscrowOrderInput): Promise<{
  order: EscrowOrderRecord;
  alertSent: boolean;
}> {
  const breakdown = computeEscrowBreakdown(input.partPriceTnd);
  const nowIso = new Date().toISOString();

  const order: EscrowOrderRecord = {
    id: makeId('escrow'),
    offer_id: input.offerId,
    request_id: input.requestId,
    part_name: input.partName,
    reference_code: input.referenceCode,
    buyer_phone: input.buyerPhone.trim(),
    buyer_name: input.buyerName?.trim(),
    merchant_id: input.merchantId,
    merchant_name: input.merchantName,
    part_price_tnd: breakdown.partPriceTnd,
    platform_fee_tnd: breakdown.platformFeeTnd,
    total_paid_tnd: breakdown.totalPaidTnd,
    buyer_d17_ref: input.buyerD17Ref.trim(),
    buyer_receipt_url: input.buyerReceiptUrl,
    status: 'awaiting_payment',
    created_at: nowIso,
    updated_at: nowIso,
  };

  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.from('escrow_orders').insert({
        offer_id: order.offer_id,
        buyer_phone: order.buyer_phone,
        merchant_id: order.merchant_id,
        part_price_tnd: order.part_price_tnd,
        platform_fee_tnd: order.platform_fee_tnd,
        total_paid_tnd: order.total_paid_tnd,
        buyer_d17_ref: order.buyer_d17_ref,
        buyer_receipt_url: order.buyer_receipt_url ?? null,
        status: 'awaiting_payment',
      });
    } catch {
      // Keep local fallback intact
    }
  }

  const snap = readSnapshot();
  writeSnapshot({
    ...snap,
    escrowOrders: [order, ...snap.escrowOrders],
  });

  const alertRes = await notifyAdminD17Payment({
    type: 'escrow',
    merchantOrBuyerName: `${order.buyer_name || order.buyer_phone} → ${order.merchant_name || ''}`.trim(),
    amountTnd: order.total_paid_tnd,
    referenceNumber: order.buyer_d17_ref || order.id,
    planOrOrderId: order.reference_code || order.offer_id,
  });

  return { order, alertSent: alertRes.ok };
}

export function updateEscrowStatus(
  orderId: string,
  status: EscrowStatus
): EscrowOrderRecord | null {
  const snap = readSnapshot();
  const nowIso = new Date().toISOString();
  let updatedOrder: EscrowOrderRecord | null = null;

  const nextOrders = snap.escrowOrders.map((o) => {
    if (o.id !== orderId) return o;
    updatedOrder = { ...o, status, updated_at: nowIso };
    return updatedOrder;
  });

  if (updatedOrder && isSupabaseConfigured && supabase) {
    void supabase
      .from('escrow_orders')
      .update({ status, updated_at: nowIso })
      .eq('id', orderId);
  }

  writeSnapshot({
    ...snap,
    escrowOrders: nextOrders,
  });

  return updatedOrder;
}

export function getEscrowOrderForOffer(offerId: string): EscrowOrderRecord | undefined {
  return readSnapshot().escrowOrders.find((o) => o.offer_id === offerId);
}
