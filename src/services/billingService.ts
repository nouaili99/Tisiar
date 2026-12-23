import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { getBillingPlanById } from '../config/paymentConfig';
import { computeEscrowBreakdown } from '../context/SettingsContext';
import {
  OperationType,
  auth,
  db,
  handleFirestoreOperationError,
  isFirebaseConfigured,
} from '../lib/firebase';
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
const PAYMENTS_COLLECTION = 'd17_payments';
const ESCROW_COLLECTION = 'escrow_orders';
const SUBS_COLLECTION = 'merchant_subscriptions';
const DIAG_PASSES_COLLECTION = 'diagnostic_passes';
const SETTINGS_COLLECTION = 'platform_settings';

export interface DiagnosticPolicy {
  paidModeEnabled: boolean;
  pricePerDiagnosisTnd: number;
  freeLaunchDays: number;
  freeWelcomeQuota: number;
  updatedAt?: string;
}

export interface DiagnosticPass {
  code: string;
  totalCredits: number;
  remainingCredits: number;
  amountTnd: number;
  buyerPhone?: string;
  buyerName?: string;
  sourcePaymentId?: string;
  status: 'active' | 'exhausted' | 'revoked';
  createdAtIso: string;
  updatedAtIso?: string;
}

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

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned.length >= 2 ? cleaned : `id-${Date.now()}`;
}

function safeHttpsReceiptUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^https:\/\//i.test(trimmed) && trimmed.length <= 512) {
    return trimmed;
  }
  return undefined;
}

function canAdminSyncFirestore(): boolean {
  return Boolean(isFirebaseConfigured && auth.currentUser);
}

async function syncPaymentCreateToFirestore(payment: D17PaymentRecord): Promise<void> {
  if (!isFirebaseConfigured) return;
  const id = sanitizeDocId(payment.id);
  const merchantId = sanitizeDocId(payment.merchant_id);
  const receiptUrl = safeHttpsReceiptUrl(payment.receipt_url);
  const payload: Record<string, unknown> = {
    id,
    merchantId,
    planOrPack: payment.plan_or_pack.slice(0, 64),
    amountTnd: Math.max(0, Math.min(100000, Number(payment.amount_tnd) || 0)),
    method: 'd17',
    referenceNumber: payment.reference_number.trim().slice(0, 80) || 'D17',
    hasReceipt: Boolean(payment.receipt_url),
    status: 'pending',
    createdAtIso: payment.created_at.slice(0, 40),
    createdAt: serverTimestamp(),
  };
  if (payment.merchant_name) payload.merchantName = payment.merchant_name.slice(0, 160);
  if (receiptUrl) payload.receiptUrl = receiptUrl;
  try {
    await setDoc(doc(db, PAYMENTS_COLLECTION, id), payload);
  } catch (err) {
    try {
      handleFirestoreOperationError(err, OperationType.CREATE, `${PAYMENTS_COLLECTION}/${id}`);
    } catch {
      // Non-fatal fallback: keep local snapshot intact
    }
  }
}

async function syncPaymentReviewToFirestore(
  paymentId: string,
  status: 'approved' | 'rejected',
  reviewedBy: string,
  reviewedAtIso: string
): Promise<void> {
  if (!canAdminSyncFirestore()) return;
  const id = sanitizeDocId(paymentId);
  try {
    const ref = doc(db, PAYMENTS_COLLECTION, id);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await updateDoc(ref, {
      status,
      reviewedBy: reviewedBy.slice(0, 160),
      reviewedAtIso: reviewedAtIso.slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    try {
      handleFirestoreOperationError(err, OperationType.UPDATE, `${PAYMENTS_COLLECTION}/${id}`);
    } catch {
      // Non-fatal fallback
    }
  }
}

async function syncSubscriptionToFirestore(sub: MerchantSubscriptionRecord): Promise<void> {
  if (!canAdminSyncFirestore()) return;
  const merchantId = sanitizeDocId(sub.merchant_id);
  try {
    await setDoc(doc(db, SUBS_COLLECTION, merchantId), {
      merchantId,
      tier: sub.tier,
      creditsBalance: Math.max(0, Math.min(100000, Math.floor(sub.credits_balance))),
      status: sub.status,
      expiresAtIso: sub.expires_at.slice(0, 40),
      updatedAtIso: sub.updated_at.slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    try {
      handleFirestoreOperationError(err, OperationType.WRITE, `${SUBS_COLLECTION}/${merchantId}`);
    } catch {
      // Non-fatal fallback
    }
  }
}

async function syncEscrowCreateToFirestore(order: EscrowOrderRecord): Promise<void> {
  if (!isFirebaseConfigured) return;
  const id = sanitizeDocId(order.id);
  const offerId = sanitizeDocId(order.offer_id);
  const merchantId = sanitizeDocId(order.merchant_id);
  const buyerReceiptUrl = safeHttpsReceiptUrl(order.buyer_receipt_url);
  const partPrice = Math.max(1, Math.min(1000000, Number(order.part_price_tnd) || 1));
  const platformFee = Math.max(0, Math.min(500000, Number(order.platform_fee_tnd) || 0));
  const totalPaid = Math.max(partPrice, Math.min(1500000, Number(order.total_paid_tnd) || partPrice));
  const payload: Record<string, unknown> = {
    id,
    offerId,
    buyerPhone: order.buyer_phone.trim().slice(0, 40) || '00000000',
    merchantId,
    partPriceTnd: partPrice,
    platformFeeTnd: platformFee,
    totalPaidTnd: totalPaid,
    hasReceipt: Boolean(order.buyer_receipt_url),
    status: 'awaiting_payment',
    createdAtIso: order.created_at.slice(0, 40),
    updatedAtIso: order.updated_at.slice(0, 40),
    createdAt: serverTimestamp(),
  };
  if (order.request_id) payload.requestId = order.request_id.slice(0, 128);
  if (order.part_name) payload.partName = order.part_name.slice(0, 200);
  if (order.reference_code) payload.referenceCode = order.reference_code.slice(0, 64);
  if (order.buyer_name) payload.buyerName = order.buyer_name.slice(0, 120);
  if (order.merchant_name) payload.merchantName = order.merchant_name.slice(0, 160);
  if (order.buyer_d17_ref) payload.buyerD17Ref = order.buyer_d17_ref.slice(0, 80);
  if (buyerReceiptUrl) payload.buyerReceiptUrl = buyerReceiptUrl;

  try {
    await setDoc(doc(db, ESCROW_COLLECTION, id), payload);
  } catch (err) {
    try {
      handleFirestoreOperationError(err, OperationType.CREATE, `${ESCROW_COLLECTION}/${id}`);
    } catch {
      // Non-fatal fallback
    }
  }
}

async function syncEscrowStatusToFirestore(
  orderId: string,
  status: EscrowStatus,
  updatedAtIso: string
): Promise<void> {
  if (!canAdminSyncFirestore()) return;
  const id = sanitizeDocId(orderId);
  try {
    const ref = doc(db, ESCROW_COLLECTION, id);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await updateDoc(ref, {
      status,
      updatedAtIso: updatedAtIso.slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    try {
      handleFirestoreOperationError(err, OperationType.UPDATE, `${ESCROW_COLLECTION}/${id}`);
    } catch {
      // Non-fatal fallback
    }
  }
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

export async function loadBillingFromFirestore(): Promise<{
  ok: boolean;
  paymentsCount: number;
  escrowCount: number;
  subsCount: number;
}> {
  if (!canAdminSyncFirestore()) {
    return { ok: false, paymentsCount: 0, escrowCount: 0, subsCount: 0 };
  }
  try {
    const [paySnap, escrowSnap, subsSnap] = await Promise.all([
      getDocs(query(collection(db, PAYMENTS_COLLECTION), limit(200))),
      getDocs(query(collection(db, ESCROW_COLLECTION), limit(200))),
      getDocs(query(collection(db, SUBS_COLLECTION), limit(300))),
    ]);
    const local = readSnapshot();

    const payById = new Map<string, D17PaymentRecord>();
    for (const p of local.payments) payById.set(p.id, p);
    paySnap.forEach((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      const id = String(d.id || docSnap.id);
      const localMatch = payById.get(id);
      payById.set(id, {
        id,
        merchant_id: String(d.merchantId || ''),
        merchant_name: typeof d.merchantName === 'string' ? d.merchantName : localMatch?.merchant_name,
        plan_or_pack: String(d.planOrPack || 'standard_30d'),
        amount_tnd: Number(d.amountTnd ?? 0),
        method: 'd17',
        reference_number: String(d.referenceNumber || ''),
        receipt_url: typeof d.receiptUrl === 'string' ? d.receiptUrl : localMatch?.receipt_url,
        status: (d.status as PaymentStatus) || 'pending',
        reviewed_by: typeof d.reviewedBy === 'string' ? d.reviewedBy : undefined,
        reviewed_at: typeof d.reviewedAtIso === 'string' ? d.reviewedAtIso : undefined,
        created_at: typeof d.createdAtIso === 'string' ? d.createdAtIso : new Date().toISOString(),
      });
    });

    const escrowById = new Map<string, EscrowOrderRecord>();
    for (const o of local.escrowOrders) escrowById.set(o.id, o);
    escrowSnap.forEach((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      const id = String(d.id || docSnap.id);
      const localMatch = escrowById.get(id);
      escrowById.set(id, {
        id,
        offer_id: String(d.offerId || ''),
        request_id: typeof d.requestId === 'string' ? d.requestId : undefined,
        part_name: typeof d.partName === 'string' ? d.partName : undefined,
        reference_code: typeof d.referenceCode === 'string' ? d.referenceCode : undefined,
        buyer_phone: String(d.buyerPhone || ''),
        buyer_name: typeof d.buyerName === 'string' ? d.buyerName : undefined,
        merchant_id: String(d.merchantId || ''),
        merchant_name: typeof d.merchantName === 'string' ? d.merchantName : undefined,
        part_price_tnd: Number(d.partPriceTnd ?? 0),
        platform_fee_tnd: Number(d.platformFeeTnd ?? 0),
        total_paid_tnd: Number(d.totalPaidTnd ?? 0),
        buyer_d17_ref: typeof d.buyerD17Ref === 'string' ? d.buyerD17Ref : undefined,
        buyer_receipt_url:
          typeof d.buyerReceiptUrl === 'string' ? d.buyerReceiptUrl : localMatch?.buyer_receipt_url,
        status: (d.status as EscrowStatus) || 'awaiting_payment',
        created_at: typeof d.createdAtIso === 'string' ? d.createdAtIso : new Date().toISOString(),
        updated_at: typeof d.updatedAtIso === 'string' ? d.updatedAtIso : new Date().toISOString(),
      });
    });

    const nextSubs: Record<string, MerchantSubscriptionRecord> = { ...local.subscriptions };
    subsSnap.forEach((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      const mId = String(d.merchantId || docSnap.id);
      nextSubs[mId] = {
        merchant_id: mId,
        tier: (d.tier as SubscriptionTier) || 'trial',
        credits_balance: Math.max(0, Math.floor(Number(d.creditsBalance ?? 0))),
        status: (d.status as SubscriptionStatus) || 'active',
        expires_at: typeof d.expiresAtIso === 'string' ? d.expiresAtIso : new Date().toISOString(),
        updated_at: typeof d.updatedAtIso === 'string' ? d.updatedAtIso : new Date().toISOString(),
      };
    });

    const nextPayments = Array.from(payById.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    const nextEscrow = Array.from(escrowById.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    writeSnapshot({
      ...local,
      payments: nextPayments,
      escrowOrders: nextEscrow,
      subscriptions: nextSubs,
    });

    return {
      ok: true,
      paymentsCount: paySnap.size,
      escrowCount: escrowSnap.size,
      subsCount: subsSnap.size,
    };
  } catch (err) {
    try {
      handleFirestoreOperationError(err, OperationType.LIST, PAYMENTS_COLLECTION);
    } catch {
      // Non-fatal fallback
    }
    return { ok: false, paymentsCount: 0, escrowCount: 0, subsCount: 0 };
  }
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
  planOrPack: 'standard_30d' | 'pro_30d' | 'credits_20' | 'diag_1' | 'diag_5' | 'diag_10';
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
    merchant_id: sanitizeDocId(input.merchantId),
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
        merchant_id: payment.merchant_id,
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

  void syncPaymentCreateToFirestore(payment);

  const snap = readSnapshot();
  writeSnapshot({
    ...snap,
    payments: [payment, ...snap.payments],
  });

  // Trigger instant ntfy alert (never throws or blocks saving)
  const isCreditLike =
    input.planOrPack === 'credits_20' || input.planOrPack.startsWith('diag_');
  const alertRes = await notifyAdminD17Payment({
    type: isCreditLike ? 'credits' : 'subscription',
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

  if (target.plan_or_pack.startsWith('diag_')) {
    void syncPaymentReviewToFirestore(paymentId, 'approved', adminId, nowIso);
    writeSnapshot({
      ...snap,
      payments: snap.payments.map((p) =>
        p.id === paymentId
          ? { ...p, status: 'approved', reviewed_by: adminId, reviewed_at: nowIso }
          : p
      ),
    });
    return { ok: true };
  }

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

  void syncSubscriptionToFirestore(nextSub);
  void syncPaymentReviewToFirestore(paymentId, 'approved', adminId, nowIso);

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
  void syncPaymentReviewToFirestore(paymentId, 'rejected', adminId, nowIso);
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

  void syncSubscriptionToFirestore(updated);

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

  void syncEscrowCreateToFirestore(order);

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

  if (updatedOrder) {
    void syncEscrowStatusToFirestore(orderId, status, nowIso);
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

async function syncDiagnosticPassToFirestore(pass: DiagnosticPass): Promise<void> {
  if (!canAdminSyncFirestore()) return;
  const code = sanitizeDocId(pass.code);
  try {
    const ref = doc(db, DIAG_PASSES_COLLECTION, code);
    const snap = await getDoc(ref);
    const totalCredits = Math.max(1, Math.min(1000, Math.floor(Number(pass.totalCredits) || 1)));
    const remainingCredits = Math.max(
      0,
      Math.min(totalCredits, Math.floor(Number(pass.remainingCredits) ?? totalCredits))
    );
    const payload: Record<string, unknown> = {
      code,
      totalCredits,
      remainingCredits,
      amountTnd: Math.max(0, Math.min(10000, Number(pass.amountTnd) || 0)),
      status: pass.status,
      createdAtIso: (pass.createdAtIso || new Date().toISOString()).slice(0, 40),
    };
    if (pass.buyerPhone) payload.buyerPhone = pass.buyerPhone.slice(0, 40);
    if (pass.buyerName) payload.buyerName = pass.buyerName.slice(0, 120);
    if (pass.sourcePaymentId) payload.sourcePaymentId = pass.sourcePaymentId.slice(0, 128);

    if (snap.exists()) {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    try {
      handleFirestoreOperationError(err, OperationType.WRITE, `${DIAG_PASSES_COLLECTION}/${code}`);
    } catch {
      // Non-fatal fallback
    }
  }
}

export async function saveDiagnosticPolicy(
  policy: DiagnosticPolicy,
  adminToken?: string | null
): Promise<{ ok: boolean; policy?: DiagnosticPolicy; error?: string }> {
  const normalized: DiagnosticPolicy = {
    paidModeEnabled: Boolean(policy.paidModeEnabled),
    pricePerDiagnosisTnd: Math.max(0.5, Math.min(100, Number(policy.pricePerDiagnosisTnd) || 1)),
    freeLaunchDays: Math.max(0, Math.min(365, Math.floor(Number(policy.freeLaunchDays) || 60))),
    freeWelcomeQuota: Math.max(0, Math.min(10, Math.floor(Number(policy.freeWelcomeQuota) || 1))),
    updatedAt: new Date().toISOString(),
  };

  if (canAdminSyncFirestore()) {
    try {
      await setDoc(doc(db, SETTINGS_COLLECTION, 'diagnostic_policy'), {
        paidModeEnabled: normalized.paidModeEnabled,
        pricePerDiagnosisTnd: normalized.pricePerDiagnosisTnd,
        freeLaunchDays: normalized.freeLaunchDays,
        freeWelcomeQuota: normalized.freeWelcomeQuota,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      try {
        handleFirestoreOperationError(
          err,
          OperationType.WRITE,
          `${SETTINGS_COLLECTION}/diagnostic_policy`
        );
      } catch {
        // Ignore Firestore fallback error
      }
    }
  }

  if (adminToken) {
    try {
      const resp = await fetch('/api/admin/diagnostic-policy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(normalized),
      });
      const data = await resp.json();
      if (resp.ok && data?.ok && data?.policy) {
        return { ok: true, policy: data.policy as DiagnosticPolicy };
      }
      return { ok: false, error: data?.error || 'POLICY_SAVE_FAILED' };
    } catch {
      return { ok: false, error: 'NETWORK_ERROR' };
    }
  }

  return { ok: true, policy: normalized };
}

export async function loadAndSyncDiagnosticPasses(adminToken?: string | null): Promise<{
  ok: boolean;
  policy?: DiagnosticPolicy;
  passes: DiagnosticPass[];
}> {
  let serverPolicy: DiagnosticPolicy | undefined;
  let serverPasses: DiagnosticPass[] = [];

  if (adminToken) {
    try {
      const resp = await fetch('/api/admin/diagnostic-passes', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = await resp.json();
      if (resp.ok && data?.ok) {
        serverPolicy = data.policy as DiagnosticPolicy;
        serverPasses = Array.isArray(data.passes) ? (data.passes as DiagnosticPass[]) : [];
      }
    } catch {
      // Fallback to Firestore
    }
  }

  const merged = new Map<string, DiagnosticPass>();
  for (const p of serverPasses) {
    merged.set(p.code, p);
  }

  if (canAdminSyncFirestore()) {
    try {
      const snap = await getDocs(query(collection(db, DIAG_PASSES_COLLECTION), limit(200)));
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        const code = String(d.code || docSnap.id).toUpperCase();
        const fsPass: DiagnosticPass = {
          code,
          totalCredits: Math.max(1, Math.floor(Number(d.totalCredits ?? 1))),
          remainingCredits: Math.max(0, Math.floor(Number(d.remainingCredits ?? 0))),
          amountTnd: Number(d.amountTnd ?? 0),
          buyerPhone: typeof d.buyerPhone === 'string' ? d.buyerPhone : undefined,
          buyerName: typeof d.buyerName === 'string' ? d.buyerName : undefined,
          sourcePaymentId: typeof d.sourcePaymentId === 'string' ? d.sourcePaymentId : undefined,
          status:
            d.status === 'revoked'
              ? 'revoked'
              : Number(d.remainingCredits ?? 0) === 0
                ? 'exhausted'
                : 'active',
          createdAtIso:
            typeof d.createdAtIso === 'string' ? d.createdAtIso : new Date().toISOString(),
        };
        if (!merged.has(code)) {
          merged.set(code, fsPass);
        }
      });
    } catch {
      // Ignore Firestore list error if unauthorized
    }
  }

  const allPasses = Array.from(merged.values()).sort((a, b) =>
    b.createdAtIso.localeCompare(a.createdAtIso)
  );

  if (adminToken && allPasses.length > serverPasses.length) {
    try {
      await fetch('/api/admin/diagnostic-passes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ action: 'sync', passes: allPasses }),
      });
    } catch {
      // Ignore sync error
    }
  }

  return { ok: true, policy: serverPolicy, passes: allPasses };
}

export async function issueDiagnosticPass(
  input: {
    credits: number;
    amountTnd: number;
    buyerPhone?: string;
    buyerName?: string;
    sourcePaymentId?: string;
  },
  adminToken?: string | null
): Promise<{ ok: boolean; pass?: DiagnosticPass; passes?: DiagnosticPass[]; error?: string }> {
  if (!adminToken) {
    return { ok: false, error: 'ADMIN_TOKEN_REQUIRED' };
  }
  try {
    const resp = await fetch('/api/admin/diagnostic-passes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        action: 'create',
        credits: input.credits,
        amountTnd: input.amountTnd,
        buyerPhone: input.buyerPhone,
        buyerName: input.buyerName,
        sourcePaymentId: input.sourcePaymentId,
      }),
    });
    const data = await resp.json();
    if (!resp.ok || !data?.ok || !data?.pass) {
      return { ok: false, error: data?.error || 'PASS_CREATE_FAILED' };
    }
    const created = data.pass as DiagnosticPass;
    void syncDiagnosticPassToFirestore(created);
    return {
      ok: true,
      pass: created,
      passes: Array.isArray(data.passes) ? (data.passes as DiagnosticPass[]) : undefined,
    };
  } catch {
    return { ok: false, error: 'NETWORK_ERROR' };
  }
}

export async function revokeDiagnosticPass(
  code: string,
  adminToken?: string | null
): Promise<{ ok: boolean; passes?: DiagnosticPass[]; error?: string }> {
  if (!adminToken) {
    return { ok: false, error: 'ADMIN_TOKEN_REQUIRED' };
  }
  try {
    const resp = await fetch('/api/admin/diagnostic-passes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ action: 'revoke', code }),
    });
    const data = await resp.json();
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'PASS_REVOKE_FAILED' };
    }
    const passes = Array.isArray(data.passes) ? (data.passes as DiagnosticPass[]) : [];
    const target = passes.find((p) => p.code === code);
    if (target) {
      void syncDiagnosticPassToFirestore(target);
    }
    return { ok: true, passes };
  } catch {
    return { ok: false, error: 'NETWORK_ERROR' };
  }
}
