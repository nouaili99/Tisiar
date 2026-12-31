import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface ClaimedPinRecord {
  salt: string;
  hashHex: string;
  email: string;
}

// In-memory first-run fallback when ADMIN_PIN env var is not yet set
let claimedPin: ClaimedPinRecord | null = null;

// Token revocation list & simple IP rate limiter for PIN attempts
const revokedTokens = new Set<string>();
const failedAttempts = new Map<string, { count: number; lockedUntil: number }>();
const shortLinks = new Map<string, string>();
const externalShortCache = new Map<string, string>();
let shortLinkCounter = 1;
const DEFAULT_PLATFORM_SHORT_URL = 'https://is.gd/HWcfFd';
const PUBLIC_SHARE_ORIGIN = 'https://qit-a-tn.ai.studio';

interface WhatsAppInboxEntry {
  id: string;
  from: string;
  text: string;
  repliedText?: string;
  optedOut?: boolean;
  receivedAt: string;
}
const whatsappOptOuts = new Set<string>();
const whatsappInbox: WhatsAppInboxEntry[] = [];
const aiAcquisitionMetrics = {
  aiDraftsGenerated: 0,
  waAutoRepliesSent: 0,
  waOutboundSent: 0,
};
const whatsappWebhookDiagnostics: {
  lastWebhookAt?: string;
  lastMessageAt?: string;
  lastWebhookError?: string;
  lastAutoReplyError?: string;
} = {};
const urgentAlertCooldowns = new Map<string, number>();
interface PlatformDigestSnapshot {
  requestsTotal: number;
  openRequests: number;
  openNoQuotes: number;
  merchantsTotal: number;
  verifiedMerchants: number;
  pendingMerchants: number;
  mechanicsTotal: number;
  pendingMechanics: number;
  quotesTotal: number;
  fbGroupsCount: number;
  fbGroupsPosted: number;
  outreachTotal: number;
  outreachRegistered: number;
  gapGovernorates: string[];
  updatedAt: string;
}
const PLATFORM_DIGEST_FILE = path.join(process.cwd(), '.data', 'platform-digest.json');

interface TelegramAutoLead {
  id: string;
  chatId: string;
  senderId: string;
  firstName: string;
  username: string;
  phone: string;
  source: string;
  roleBot: string;
  firstSeenAt: string;
  lastSeenAt: string;
  interactions: number;
}
const TELEGRAM_LEADS_FILE = path.join(process.cwd(), '.data', 'telegram-leads.json');

function readTelegramLeads(): TelegramAutoLead[] {
  try {
    if (!fs.existsSync(TELEGRAM_LEADS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(TELEGRAM_LEADS_FILE, 'utf8'));
    return Array.isArray(parsed) ? (parsed as TelegramAutoLead[]) : [];
  } catch {
    return [];
  }
}

function writeTelegramLeads(leads: TelegramAutoLead[]): void {
  try {
    const dir = path.dirname(TELEGRAM_LEADS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(TELEGRAM_LEADS_FILE, JSON.stringify(leads.slice(0, 500), null, 2), 'utf8');
  } catch {
    // Non-fatal persistence error
  }
}

function sanitizeStartSource(raw?: string): string {
  const clean = (raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return clean.length >= 2 ? clean : '';
}

function upsertTelegramLead(params: {
  chatId: string;
  senderId: string;
  firstName?: string;
  username?: string;
  phone?: string;
  source?: string;
  roleBot: string;
}): { lead: TelegramAutoLead; isNew: boolean; phoneAdded: boolean } {
  const leads = readTelegramLeads();
  const key = params.senderId || params.chatId;
  const nowIso = new Date().toISOString();
  const existingIdx = leads.findIndex((l) => (l.senderId || l.chatId) === key);
  const cleanPhone = (params.phone || '').replace(/[^\d+]/g, '').slice(0, 20);
  const cleanSource = sanitizeStartSource(params.source);

  if (existingIdx >= 0) {
    const cur = leads[existingIdx];
    const phoneAdded = Boolean(cleanPhone && cleanPhone !== cur.phone);
    const updated: TelegramAutoLead = {
      ...cur,
      chatId: params.chatId || cur.chatId,
      firstName: (params.firstName || cur.firstName || '').slice(0, 80),
      username: (params.username || cur.username || '').replace(/^@+/, '').slice(0, 64),
      phone: cleanPhone || cur.phone || '',
      source: cleanSource && (!cur.source || cur.source === 'telegram_direct') ? cleanSource : cur.source || cleanSource || 'telegram_direct',
      roleBot: params.roleBot || cur.roleBot,
      lastSeenAt: nowIso,
      interactions: (cur.interactions || 1) + 1,
    };
    leads.splice(existingIdx, 1);
    leads.unshift(updated);
    writeTelegramLeads(leads);
    return { lead: updated, isNew: false, phoneAdded };
  }

  const created: TelegramAutoLead = {
    id: `tg_${key}`,
    chatId: params.chatId,
    senderId: params.senderId || params.chatId,
    firstName: (params.firstName || '').slice(0, 80),
    username: (params.username || '').replace(/^@+/, '').slice(0, 64),
    phone: cleanPhone,
    source: cleanSource || 'telegram_direct',
    roleBot: params.roleBot,
    firstSeenAt: nowIso,
    lastSeenAt: nowIso,
    interactions: 1,
  };
  leads.unshift(created);
  writeTelegramLeads(leads);
  return { lead: created, isNew: true, phoneAdded: Boolean(cleanPhone) };
}

function loadPersistedDigestSnapshot(): PlatformDigestSnapshot | null {
  try {
    if (!fs.existsSync(PLATFORM_DIGEST_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(PLATFORM_DIGEST_FILE, 'utf8')) as Partial<PlatformDigestSnapshot>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      requestsTotal: Number(parsed.requestsTotal ?? 0),
      openRequests: Number(parsed.openRequests ?? 0),
      openNoQuotes: Number(parsed.openNoQuotes ?? 0),
      merchantsTotal: Number(parsed.merchantsTotal ?? 0),
      verifiedMerchants: Number(parsed.verifiedMerchants ?? 0),
      pendingMerchants: Number(parsed.pendingMerchants ?? 0),
      mechanicsTotal: Number(parsed.mechanicsTotal ?? 0),
      pendingMechanics: Number(parsed.pendingMechanics ?? 0),
      quotesTotal: Number(parsed.quotesTotal ?? 0),
      fbGroupsCount: Number(parsed.fbGroupsCount ?? 0),
      fbGroupsPosted: Number(parsed.fbGroupsPosted ?? 0),
      outreachTotal: Number(parsed.outreachTotal ?? 0),
      outreachRegistered: Number(parsed.outreachRegistered ?? 0),
      gapGovernorates: Array.isArray(parsed.gapGovernorates)
        ? parsed.gapGovernorates.map((g) => String(g).slice(0, 40)).slice(0, 6)
        : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}
function savePersistedDigestSnapshot(snap: PlatformDigestSnapshot): void {
  try {
    const dir = path.dirname(PLATFORM_DIGEST_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(PLATFORM_DIGEST_FILE, JSON.stringify(snap, null, 2), { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Non-fatal persistence error
  }
}
let latestPlatformDigestSnapshot: PlatformDigestSnapshot | null = loadPersistedDigestSnapshot();
const STOP_KEYWORD_REGEX = /^\s*(stop|unsubscribe|الغاء|إلغاء|ايقاف|إيقاف|توقف)\s*$/i;

function hashPin(pin: string, saltHex: string): string {
  return crypto.scryptSync(pin, saltHex, 64).toString('hex');
}

function timingSafeCompareText(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

interface AdminSessionPayload {
  sub: 'admin';
  method: 'pin' | 'email' | 'biometric';
  email: string;
  jti: string;
  exp: number;
}

interface StoredPasskey {
  id: string; // base64url credential ID
  publicKeySpki: string; // base64 DER SPKI
  alg: number; // -7 (ES256) or -257 (RS256)
  counter: number;
  rpId: string;
  deviceLabel: string;
  createdAt: string;
}

interface WebAuthnChallenge {
  challenge: string; // base64url
  rpId: string;
  origin: string;
  kind: 'register' | 'auth';
  expiresAt: number;
}

const PASSKEYS_DIR = path.resolve(process.cwd(), '.data');
const PASSKEYS_FILE = path.join(PASSKEYS_DIR, 'admin-passkeys.json');
const webauthnChallenges = new Map<string, WebAuthnChallenge>();

function loadStoredPasskeys(): StoredPasskey[] {
  try {
    if (!fs.existsSync(PASSKEYS_FILE)) return [];
    const raw = fs.readFileSync(PASSKEYS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredPasskey[]) : [];
  } catch {
    return [];
  }
}

let storedPasskeys: StoredPasskey[] = loadStoredPasskeys();

function persistPasskeys(): void {
  try {
    if (!fs.existsSync(PASSKEYS_DIR)) {
      fs.mkdirSync(PASSKEYS_DIR, { recursive: true, mode: 0o700 });
    }
    fs.writeFileSync(PASSKEYS_FILE, JSON.stringify(storedPasskeys, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch {
    // Keep working in-memory if filesystem is read-only
  }
}

function purgeExpiredChallenges(): void {
  const now = Date.now();
  for (const [key, entry] of webauthnChallenges.entries()) {
    if (entry.expiresAt < now) webauthnChallenges.delete(key);
  }
  if (webauthnChallenges.size > 100) {
    const oldest = Array.from(webauthnChallenges.keys()).slice(0, webauthnChallenges.size - 100);
    for (const key of oldest) webauthnChallenges.delete(key);
  }
}

function getSafeWebAuthnOriginAndRpId(req: express.Request): { origin: string; rpId: string } {
  const rawOriginHeader = String(req.get('origin') || '').trim();
  if (rawOriginHeader) {
    try {
      const u = new URL(rawOriginHeader);
      const host = u.hostname.toLowerCase();
      const allowedHost =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        /^[a-z0-9.-]+\.ai\.studio$/.test(host) ||
        /^[a-z0-9.-]+\.run\.app$/.test(host);
      if (allowedHost && (u.protocol === 'https:' || host === 'localhost' || host === '127.0.0.1')) {
        return { origin: u.origin, rpId: host };
      }
    } catch {
      // Fallback below
    }
  }
  const fallbackOrigin = PUBLIC_SHARE_ORIGIN;
  return { origin: fallbackOrigin, rpId: new URL(fallbackOrigin).hostname.toLowerCase() };
}

function decodeBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

function encodeBase64Url(buf: Buffer): string {
  return buf.toString('base64url');
}

function signAdminToken(method: 'pin' | 'email' | 'biometric', email: string): string {
  const payload: AdminSessionPayload = {
    sub: 'admin',
    method,
    email,
    jti: crypto.randomUUID(),
    exp: Date.now() + 8 * 60 * 60 * 1000, // 8 hours
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function verifyAdminToken(token: string): AdminSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(body)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8')
    ) as AdminSessionPayload;
    if (
      parsed.sub !== 'admin' ||
      !parsed.exp ||
      parsed.exp < Date.now() ||
      revokedTokens.has(parsed.jti)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractBearerToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim() || null;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.slice(0, 2);
  return `${visible}***@${domain}`;
}

function getEffectiveAdminEmail(): string {
  return (
    process.env.ADMIN_EMAIL?.trim() ||
    claimedPin?.email ||
    'nouailikamel99@gmail.com'
  );
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  const defaultJsonParser = express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      if (req.url?.startsWith('/api/whatsapp/webhook')) {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      }
    },
  });
  app.use((req, res, next) => {
    if (req.path === '/api/diagnose') {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });

  // Admin auth status (no secrets exposed)
  app.get('/api/admin/status', (req, res) => {
    const envPinSet = Boolean(process.env.ADMIN_PIN && process.env.ADMIN_PIN.trim().length > 0);
    const pinConfigured = envPinSet || claimedPin !== null;
    const supabaseConfigured = Boolean(
      process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_ANON_KEY
    );
    const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const firebaseConfigured = fs.existsSync(firebaseConfigPath);
    const email = getEffectiveAdminEmail();
    const { rpId } = getSafeWebAuthnOriginAndRpId(req);
    const matchingPasskeys = storedPasskeys.filter((p) => p.rpId === rpId);
    res.json({
      pinConfigured,
      setupRequired: !pinConfigured,
      supabaseConfigured,
      firebaseConfigured,
      adminEmailHint: email ? maskEmail(email) : null,
      biometricConfigured: matchingPasskeys.length > 0,
      biometricCount: matchingPasskeys.length,
      biometricTotalCount: storedPasskeys.length,
      rpId,
    });
  });

  // WebAuthn / Phone Fingerprint Passkey Management & Authentication
  app.get('/api/admin/biometric/list', (req, res) => {
    const token = extractBearerToken(req);
    const payload = token ? verifyAdminToken(token) : null;
    if (!payload) {
      res.status(401).json({ ok: false, error: 'ADMIN_AUTH_REQUIRED' });
      return;
    }
    const { rpId } = getSafeWebAuthnOriginAndRpId(req);
    res.json({
      ok: true,
      rpId,
      devices: storedPasskeys.map((p) => ({
        id: p.id,
        deviceLabel: p.deviceLabel,
        rpId: p.rpId,
        createdAt: p.createdAt,
        currentDomain: p.rpId === rpId,
      })),
    });
  });

  app.post('/api/admin/biometric/remove', (req, res) => {
    const token = extractBearerToken(req);
    const payload = token ? verifyAdminToken(token) : null;
    if (!payload) {
      res.status(401).json({ ok: false, error: 'ADMIN_AUTH_REQUIRED' });
      return;
    }
    const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    if (!id) {
      res.status(400).json({ ok: false, error: 'CREDENTIAL_ID_REQUIRED' });
      return;
    }
    const before = storedPasskeys.length;
    storedPasskeys = storedPasskeys.filter((p) => p.id !== id);
    if (storedPasskeys.length !== before) {
      persistPasskeys();
    }
    res.json({ ok: true, remaining: storedPasskeys.length });
  });

  app.post('/api/admin/biometric/register/options', (req, res) => {
    const token = extractBearerToken(req);
    const payload = token ? verifyAdminToken(token) : null;
    if (!payload) {
      res.status(401).json({ ok: false, error: 'ADMIN_AUTH_REQUIRED' });
      return;
    }
    purgeExpiredChallenges();
    const { origin, rpId } = getSafeWebAuthnOriginAndRpId(req);
    const challenge = encodeBase64Url(crypto.randomBytes(32));
    const challengeId = crypto.randomUUID();
    webauthnChallenges.set(challengeId, {
      challenge,
      rpId,
      origin,
      kind: 'register',
      expiresAt: Date.now() + 2 * 60 * 1000,
    });
    const adminEmail = getEffectiveAdminEmail();
    res.json({
      ok: true,
      challengeId,
      options: {
        challenge,
        rp: { name: "Texiar Admin", id: rpId },
        user: {
          id: encodeBase64Url(crypto.createHash('sha256').update(adminEmail).digest()),
          name: adminEmail,
          displayName: "Texiar Owner",
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        timeout: 60000,
        attestation: 'none',
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        excludeCredentials: storedPasskeys
          .filter((p) => p.rpId === rpId)
          .map((p) => ({ type: 'public-key', id: p.id })),
      },
    });
  });

  app.post('/api/admin/biometric/register/verify', (req, res) => {
    const token = extractBearerToken(req);
    const payload = token ? verifyAdminToken(token) : null;
    if (!payload) {
      res.status(401).json({ ok: false, error: 'ADMIN_AUTH_REQUIRED' });
      return;
    }
    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
    const record = webauthnChallenges.get(challengeId);
    webauthnChallenges.delete(challengeId);
    if (!record || record.kind !== 'register' || record.expiresAt < Date.now()) {
      res.status(400).json({ ok: false, error: 'INVALID_OR_EXPIRED_CHALLENGE' });
      return;
    }

    const credId = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    const clientDataB64 =
      typeof req.body?.clientDataJSON === 'string' ? req.body.clientDataJSON : '';
    const spkiB64 = typeof req.body?.publicKeySpki === 'string' ? req.body.publicKeySpki : '';
    const alg = Number(req.body?.alg);
    const deviceLabel =
      (typeof req.body?.deviceLabel === 'string' ? req.body.deviceLabel.trim() : '')
        .slice(0, 60) || 'هاتف المالك (بصمة)';

    if (!credId || !clientDataB64 || !spkiB64 || (alg !== -7 && alg !== -257)) {
      res.status(400).json({ ok: false, error: 'INVALID_CREDENTIAL_PAYLOAD' });
      return;
    }

    try {
      const clientData = JSON.parse(decodeBase64Url(clientDataB64).toString('utf8')) as {
        type?: string;
        challenge?: string;
        origin?: string;
      };
      if (
        clientData.type !== 'webauthn.create' ||
        !clientData.challenge ||
        !timingSafeCompareText(clientData.challenge, record.challenge) ||
        clientData.origin !== record.origin
      ) {
        res.status(400).json({ ok: false, error: 'CLIENT_DATA_MISMATCH' });
        return;
      }

      const spkiBuf = decodeBase64Url(spkiB64);
      const keyObj = crypto.createPublicKey({ key: spkiBuf, format: 'der', type: 'spki' });
      if (
        (alg === -7 && keyObj.asymmetricKeyType !== 'ec') ||
        (alg === -257 && keyObj.asymmetricKeyType !== 'rsa')
      ) {
        res.status(400).json({ ok: false, error: 'UNSUPPORTED_PUBLIC_KEY_TYPE' });
        return;
      }

      const nextRecord: StoredPasskey = {
        id: credId,
        publicKeySpki: spkiBuf.toString('base64'),
        alg,
        counter: 0,
        rpId: record.rpId,
        deviceLabel,
        createdAt: new Date().toISOString(),
      };
      storedPasskeys = [...storedPasskeys.filter((p) => p.id !== credId), nextRecord];
      persistPasskeys();
      res.json({
        ok: true,
        device: {
          id: nextRecord.id,
          deviceLabel: nextRecord.deviceLabel,
          rpId: nextRecord.rpId,
          createdAt: nextRecord.createdAt,
        },
      });
    } catch {
      res.status(400).json({ ok: false, error: 'PUBLIC_KEY_PARSE_FAILED' });
    }
  });

  app.post('/api/admin/biometric/auth/options', (req, res) => {
    purgeExpiredChallenges();
    const { origin, rpId } = getSafeWebAuthnOriginAndRpId(req);
    const matching = storedPasskeys.filter((p) => p.rpId === rpId);
    if (matching.length === 0) {
      res.status(404).json({ ok: false, error: 'NO_BIOMETRIC_REGISTERED' });
      return;
    }
    const challenge = encodeBase64Url(crypto.randomBytes(32));
    const challengeId = crypto.randomUUID();
    webauthnChallenges.set(challengeId, {
      challenge,
      rpId,
      origin,
      kind: 'auth',
      expiresAt: Date.now() + 2 * 60 * 1000,
    });
    res.json({
      ok: true,
      challengeId,
      options: {
        challenge,
        rpId,
        timeout: 60000,
        userVerification: 'required',
        allowCredentials: matching.map((p) => ({ type: 'public-key', id: p.id })),
      },
    });
  });

  app.post('/api/admin/biometric/auth/verify', (req, res) => {
    const clientIp = req.ip || 'unknown';
    const attempt = failedAttempts.get(clientIp);
    if (attempt && attempt.lockedUntil > Date.now()) {
      res.status(429).json({ ok: false, error: 'TOO_MANY_ATTEMPTS' });
      return;
    }

    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
    const record = webauthnChallenges.get(challengeId);
    webauthnChallenges.delete(challengeId);
    if (!record || record.kind !== 'auth' || record.expiresAt < Date.now()) {
      res.status(400).json({ ok: false, error: 'INVALID_OR_EXPIRED_CHALLENGE' });
      return;
    }

    const credId = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    const clientDataB64 =
      typeof req.body?.clientDataJSON === 'string' ? req.body.clientDataJSON : '';
    const authDataB64 =
      typeof req.body?.authenticatorData === 'string' ? req.body.authenticatorData : '';
    const sigB64 = typeof req.body?.signature === 'string' ? req.body.signature : '';

    const stored = storedPasskeys.find((p) => p.id === credId && p.rpId === record.rpId);
    if (!stored || !clientDataB64 || !authDataB64 || !sigB64) {
      res.status(401).json({ ok: false, error: 'BIOMETRIC_NOT_RECOGNIZED' });
      return;
    }

    let verified = false;
    try {
      const clientDataBuf = decodeBase64Url(clientDataB64);
      const clientData = JSON.parse(clientDataBuf.toString('utf8')) as {
        type?: string;
        challenge?: string;
        origin?: string;
      };
      const authDataBuf = decodeBase64Url(authDataB64);
      const sigBuf = decodeBase64Url(sigB64);

      if (
        clientData.type === 'webauthn.get' &&
        clientData.challenge &&
        timingSafeCompareText(clientData.challenge, record.challenge) &&
        clientData.origin === record.origin &&
        authDataBuf.length >= 37
      ) {
        const rpIdHash = authDataBuf.subarray(0, 32);
        const expectedRpIdHash = crypto.createHash('sha256').update(record.rpId).digest();
        const flags = authDataBuf[32];
        const userPresent = (flags & 0x01) !== 0;
        const userVerified = (flags & 0x04) !== 0;
        const newCounter = authDataBuf.readUInt32BE(33);
        const counterValid =
          stored.counter === 0 || newCounter === 0 || newCounter > stored.counter;

        if (
          crypto.timingSafeEqual(rpIdHash, expectedRpIdHash) &&
          userPresent &&
          userVerified &&
          counterValid
        ) {
          const clientDataHash = crypto.createHash('sha256').update(clientDataBuf).digest();
          const signedPayload = Buffer.concat([authDataBuf, clientDataHash]);
          const publicKeyObj = crypto.createPublicKey({
            key: Buffer.from(stored.publicKeySpki, 'base64'),
            format: 'der',
            type: 'spki',
          });
          verified = crypto.verify('sha256', signedPayload, publicKeyObj, sigBuf);
          if (verified && newCounter > stored.counter) {
            stored.counter = newCounter;
            persistPasskeys();
          }
        }
      }
    } catch {
      verified = false;
    }

    if (!verified) {
      const nextCount = (attempt?.count ?? 0) + 1;
      failedAttempts.set(clientIp, {
        count: nextCount,
        lockedUntil: nextCount >= 5 ? Date.now() + 5 * 60 * 1000 : 0,
      });
      res.status(401).json({ ok: false, error: 'BIOMETRIC_VERIFICATION_FAILED' });
      return;
    }

    failedAttempts.delete(clientIp);
    const email = getEffectiveAdminEmail();
    const token = signAdminToken('biometric', email);
    res.json({ ok: true, token, method: 'biometric', email });
  });

  // First-run atomic PIN claim (only allowed when ADMIN_PIN env var is unset and no claimed PIN exists)
  app.post('/api/admin/setup-pin', (req, res) => {
    const envPinSet = Boolean(process.env.ADMIN_PIN && process.env.ADMIN_PIN.trim().length > 0);
    if (envPinSet || claimedPin !== null) {
      res.status(409).json({ error: 'PIN_ALREADY_CONFIGURED' });
      return;
    }

    const rawPin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    const rawEmail =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (rawPin.length < 4 || rawPin.length > 20) {
      res.status(400).json({ error: 'INVALID_PIN_LENGTH' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hashHex = hashPin(rawPin, salt);
    const adminEmail =
      rawEmail && rawEmail.includes('@') ? rawEmail : getEffectiveAdminEmail();

    claimedPin = { salt, hashHex, email: adminEmail };
    const token = signAdminToken('pin', adminEmail);
    res.json({ token, method: 'pin', email: adminEmail });
  });

  // Verify PIN against server env or claimed scrypt hash
  app.post('/api/admin/verify-pin', (req, res) => {
    const clientIp = req.ip || 'unknown';
    const record = failedAttempts.get(clientIp);
    if (record && record.lockedUntil > Date.now()) {
      res.status(429).json({ error: 'TOO_MANY_ATTEMPTS' });
      return;
    }

    const rawPin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!rawPin) {
      res.status(400).json({ error: 'PIN_REQUIRED' });
      return;
    }

    const envPin = process.env.ADMIN_PIN?.trim();
    let isValid = false;

    if (envPin && envPin.length > 0) {
      isValid = timingSafeCompareText(rawPin, envPin);
    } else if (claimedPin) {
      const candidateHash = hashPin(rawPin, claimedPin.salt);
      const candBuf = Buffer.from(candidateHash, 'hex');
      const storedBuf = Buffer.from(claimedPin.hashHex, 'hex');
      isValid =
        candBuf.length === storedBuf.length &&
        crypto.timingSafeEqual(candBuf, storedBuf);
    } else {
      res.status(409).json({ error: 'SETUP_REQUIRED' });
      return;
    }

    if (!isValid) {
      const nextCount = (record?.count ?? 0) + 1;
      failedAttempts.set(clientIp, {
        count: nextCount,
        lockedUntil: nextCount >= 5 ? Date.now() + 5 * 60 * 1000 : 0,
      });
      res.status(401).json({ error: 'INVALID_PIN' });
      return;
    }

    failedAttempts.delete(clientIp);
    const email = getEffectiveAdminEmail();
    const token = signAdminToken('pin', email);
    res.json({ token, method: 'pin', email });
  });

  // Exchange verified Firebase Auth ID token for an Admin Bearer session if email matches authorized Admin
  app.post('/api/admin/verify-firebase-token', async (req, res) => {
    const idToken =
      typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');

    if (!fs.existsSync(firebaseConfigPath)) {
      res.status(503).json({ error: 'FIREBASE_NOT_CONFIGURED' });
      return;
    }
    if (!idToken) {
      res.status(400).json({ error: 'ID_TOKEN_REQUIRED' });
      return;
    }

    try {
      const configRaw = fs.readFileSync(firebaseConfigPath, 'utf8');
      const config = JSON.parse(configRaw) as { apiKey?: string };
      if (!config.apiKey) {
        res.status(503).json({ error: 'FIREBASE_API_KEY_MISSING' });
        return;
      }

      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(config.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        }
      );

      if (!lookupRes.ok) {
        res.status(401).json({ error: 'INVALID_FIREBASE_TOKEN' });
        return;
      }

      const lookupData = (await lookupRes.json()) as {
        users?: Array<{ email?: string; emailVerified?: boolean }>;
      };
      const verifiedUser = lookupData.users?.[0];
      const userEmail = verifiedUser?.email?.trim().toLowerCase();
      const allowedEmail = getEffectiveAdminEmail().toLowerCase();

      if (!verifiedUser?.emailVerified || !userEmail || userEmail !== allowedEmail) {
        res.status(403).json({ error: 'UNAUTHORIZED_ADMIN_EMAIL' });
        return;
      }

      const token = signAdminToken('email', userEmail);
      res.json({ token, method: 'email', email: userEmail });
    } catch {
      res.status(502).json({ error: 'FIREBASE_VERIFICATION_FAILED' });
    }
  });

  // Exchange verified Supabase Auth JWT for an Admin Bearer session if email matches authorized Admin
  app.post('/api/admin/verify-supabase-token', async (req, res) => {
    const accessToken =
      typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';
    const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim();
    const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY?.trim();

    if (!supabaseUrl || !supabaseAnonKey) {
      res.status(503).json({ error: 'SUPABASE_NOT_CONFIGURED' });
      return;
    }
    if (!accessToken) {
      res.status(400).json({ error: 'ACCESS_TOKEN_REQUIRED' });
      return;
    }

    try {
      const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          apikey: supabaseAnonKey,
        },
      });
      if (!userRes.ok) {
        res.status(401).json({ error: 'INVALID_SUPABASE_SESSION' });
        return;
      }
      const userData = (await userRes.json()) as { email?: string };
      const userEmail = userData.email?.trim().toLowerCase();
      const allowedEmail = getEffectiveAdminEmail().toLowerCase();

      if (!userEmail || userEmail !== allowedEmail) {
        res.status(403).json({ error: 'UNAUTHORIZED_ADMIN_EMAIL' });
        return;
      }

      const token = signAdminToken('email', userEmail);
      res.json({ token, method: 'email', email: userEmail });
    } catch {
      res.status(502).json({ error: 'SUPABASE_VERIFICATION_FAILED' });
    }
  });

  // Validate active in-memory session token
  app.get('/api/admin/session', (req, res) => {
    const token = extractBearerToken(req);
    const payload = token ? verifyAdminToken(token) : null;
    if (!payload) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({
      authenticated: true,
      method: payload.method,
      email: payload.email,
    });
  });

  // Logout & revoke token
  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearerToken(req);
    const payload = token ? verifyAdminToken(token) : null;
    if (payload) {
      revokedTokens.add(payload.jti);
    }
    res.json({ ok: true });
  });

  // Create ultra-short working redirect link (same-origin paths + cached external shortener)
  const publicShareHost = (() => {
    const candidates = [process.env.APP_URL, PUBLIC_SHARE_ORIGIN];
    for (const candidate of candidates) {
      if (!candidate || candidate === 'MY_APP_URL') continue;
      try {
        const u = new URL(candidate);
        if (u.protocol === 'https:' || u.protocol === 'http:') return u.host;
      } catch {
        // Ignore invalid env value
      }
    }
    return 'qit-a-tn.ai.studio';
  })();

  const isLocalHost = (host: string): boolean => {
    const lower = host.toLowerCase();
    return (
      lower.startsWith('localhost') ||
      lower.startsWith('127.0.0.1') ||
      lower.startsWith('[::1]') ||
      lower.startsWith('0.0.0.0')
    );
  };

  app.post('/api/short-links', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '/';
    const wantExternal = Boolean(req.body?.external);
    const rawAlias = typeof req.body?.alias === 'string' ? req.body.alias.trim().toLowerCase() : '';
    const safeAlias = /^[a-z0-9][a-z0-9_-]{1,28}$/.test(rawAlias) ? rawAlias : '';
    let safePath = '/';
    let fullUrlForExternal: string | null = null;

    const reqProto = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
    const reqHost = req.get('host') || `localhost:${PORT}`;
    const originBase = `${reqProto}://${reqHost}`;

    try {
      if (rawUrl.startsWith('/') && !rawUrl.startsWith('//')) {
        safePath = rawUrl;
        const externalOrigin =
          publicShareHost && isLocalHost(reqHost) ? `https://${publicShareHost}` : originBase;
        fullUrlForExternal = `${externalOrigin}${safePath}`;
      } else if (!rawUrl.startsWith('//')) {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          safePath = `${parsed.pathname || '/'}${parsed.search || ''}${parsed.hash || ''}`;
          const parsedHost = parsed.host.toLowerCase();
          const isAllowedOwnHost =
            parsedHost === reqHost.toLowerCase() ||
            (publicShareHost !== '' && parsedHost === publicShareHost.toLowerCase()) ||
            /^[a-z0-9.-]+\.ai\.studio(?::\d+)?$/.test(parsedHost);
          if (isAllowedOwnHost && !isLocalHost(parsed.host)) {
            fullUrlForExternal = parsed.toString();
          }
        }
      }
    } catch {
      safePath = '/';
    }

    if (!safePath.startsWith('/') || safePath.startsWith('//')) {
      safePath = '/';
    }

    if (wantExternal && fullUrlForExternal) {
      const cached = externalShortCache.get(fullUrlForExternal);
      if (cached) {
        res.json({ shortUrl: cached, path: safePath, provider: 'cache' });
        return;
      }

      try {
        const isGdRes = await fetch(
          `https://is.gd/create.php?format=simple&url=${encodeURIComponent(fullUrlForExternal)}`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (isGdRes.ok) {
          const text = (await isGdRes.text()).trim();
          const parsedShort = new URL(text);
          if (parsedShort.protocol === 'https:' && parsedShort.hostname === 'is.gd') {
            externalShortCache.set(fullUrlForExternal, parsedShort.toString());
            res.json({ shortUrl: parsedShort.toString(), path: safePath, provider: 'is.gd' });
            return;
          }
        }
      } catch {
        // Fall through to tinyurl
      }

      try {
        const tinyRes = await fetch(
          `https://tinyurl.com/api-create.php?url=${encodeURIComponent(fullUrlForExternal)}`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (tinyRes.ok) {
          const text = (await tinyRes.text()).trim();
          const parsedShort = new URL(text);
          if (parsedShort.protocol === 'https:' && parsedShort.hostname === 'tinyurl.com') {
            externalShortCache.set(fullUrlForExternal, parsedShort.toString());
            res.json({ shortUrl: parsedShort.toString(), path: safePath, provider: 'tinyurl' });
            return;
          }
        }
      } catch {
        // Fall through to local /s/:code
      }
    }

    const code = safeAlias || (shortLinkCounter++).toString(36);
    shortLinks.set(code, safePath);
    res.json({
      code,
      path: `/s/${code}`,
      target: safePath,
      shortUrl: `${originBase}/s/${code}`,
      provider: 'local',
    });
  });

  app.get('/api/short-links/default', async (_req, res) => {
    const targetUrl = `${PUBLIC_SHARE_ORIGIN}/`;
    const cached = externalShortCache.get(targetUrl);
    if (cached) {
      res.json({ shortUrl: cached, provider: 'cache' });
      return;
    }
    try {
      const isGdRes = await fetch(
        `https://is.gd/create.php?format=simple&url=${encodeURIComponent(targetUrl)}`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (isGdRes.ok) {
        const text = (await isGdRes.text()).trim();
        const parsedShort = new URL(text);
        if (parsedShort.protocol === 'https:' && parsedShort.hostname === 'is.gd') {
          externalShortCache.set(targetUrl, parsedShort.toString());
          res.json({ shortUrl: parsedShort.toString(), provider: 'is.gd' });
          return;
        }
      }
    } catch {
      // Fallback to pre-verified is.gd short link
    }
    res.json({ shortUrl: DEFAULT_PLATFORM_SHORT_URL, provider: 'default' });
  });

  app.get('/s/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toLowerCase();
    const target = shortLinks.get(code);
    const safeTarget =
      target && target.startsWith('/') && !target.startsWith('//') ? target : '/';
    res.redirect(302, safeTarget);
  });

  // Server-side notification proxy to ntfy server (bypasses browser CORS & cross-site restrictions)
  app.post('/api/notify', async (req, res) => {
    const rawTopic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
    const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : 'Texiar';
    const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const priority = Number(req.body?.priority) || 3;
    const rawServer = typeof req.body?.serverUrl === 'string' ? req.body.serverUrl.trim() : 'https://ntfy.sh';
    const tags = Array.isArray(req.body?.tags) ? req.body.tags : ['wrench', 'car'];
    const clickUrl = typeof req.body?.clickUrl === 'string' ? req.body.clickUrl : undefined;
    const authToken = typeof req.body?.authToken === 'string' ? req.body.authToken.trim() : undefined;

    if (!rawTopic) {
      res.status(400).json({ ok: false, error: 'TOPIC_REQUIRED' });
      return;
    }
    if (!rawMessage) {
      res.status(400).json({ ok: false, error: 'MESSAGE_REQUIRED' });
      return;
    }

    let targetServer = 'https://ntfy.sh';
    try {
      const parsed = new URL(rawServer);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        targetServer = parsed.toString().replace(/\/+$/, '');
      }
    } catch {
      targetServer = 'https://ntfy.sh';
    }

    const payload: Record<string, unknown> = {
      topic: rawTopic,
      title: rawTitle.slice(0, 140),
      message: rawMessage.slice(0, 1500),
      priority,
      tags,
    };
    if (clickUrl) {
      payload.click = clickUrl;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }

    try {
      const ntfyRes = await fetch(`${targetServer}/`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
      });

      const responseText = await ntfyRes.text().catch(() => '');
      if (ntfyRes.ok) {
        res.json({ ok: true, server: targetServer, topic: rawTopic });
      } else {
        res.status(ntfyRes.status).json({
          ok: false,
          status: ntfyRes.status,
          error: responseText || ntfyRes.statusText,
        });
      }
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  // Server-side AI FAQ Assistant for Texiar Outreach (uses gemini-helium via Interactions API)
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
  const aiClient = geminiApiKey
    ? new GoogleGenAI({
        apiKey: geminiApiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      })
    : null;

  // Dedicated v1beta client for TTS (gemini-3.8-flash-lite-tts requires v1beta)
  const audioAi = geminiApiKey
    ? new GoogleGenAI({
        apiKey: geminiApiKey,
        apiVersion: 'v1beta',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      })
    : null;

  app.post('/api/outreach-ai', async (req, res) => {
    const question =
      typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 1200) : '';
    const systemPrompt =
      typeof req.body?.systemPrompt === 'string'
        ? req.body.systemPrompt.trim().slice(0, 4000)
        : "You are the official AI assistant for Texiar, speaking friendly Tunisian Arabic and French. Help auto parts & ferraille merchants register for the 2-month free trial, explain how D17 payments and safe Escrow work, and always guide them to register on the platform or contact @Katounsi on Telegram.";

    if (!question) {
      res.status(400).json({ ok: false, error: 'QUESTION_REQUIRED' });
      return;
    }

    if (!aiClient) {
      res.json({ ok: false, fallback: true, reason: 'GEMINI_NOT_CONFIGURED' });
      return;
    }

    const defaultShort =
      externalShortCache.get(`${PUBLIC_SHARE_ORIGIN}/`) || DEFAULT_PLATFORM_SHORT_URL;

    try {
      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        system_instruction: `${systemPrompt}\nOfficial short platform link (include it when inviting or welcoming users): ${defaultShort}`,
        input: question,
        store: false,
      });
      const replyRaw = interaction.output_text?.trim();
      if (!replyRaw) {
        res.json({ ok: false, fallback: true, reason: 'EMPTY_REPLY' });
        return;
      }
      const reply = /https?:\/\//i.test(replyRaw) ? replyRaw : `${replyRaw}\n🔗 ${defaultShort}`;
      aiAcquisitionMetrics.aiDraftsGenerated += 1;
      res.json({ ok: true, reply, model: 'gemini-helium' });
    } catch (err) {
      res.json({
        ok: false,
        fallback: true,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  // Server-side AI Promo Voice Note Generator (WAV via gemini-3.8-flash-lite-tts on v1beta)
  const ALLOWED_TTS_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);

  app.post('/api/outreach-voice', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;

    const rawScript = typeof req.body?.script === 'string' ? req.body.script.trim() : '';
    const script = rawScript.slice(0, 700);
    const langParam = req.body?.lang === 'fr' ? 'fr' : 'ar';
    const requestedVoice = typeof req.body?.voice === 'string' ? req.body.voice.trim() : '';
    const voice = ALLOWED_TTS_VOICES.has(requestedVoice)
      ? requestedVoice
      : langParam === 'fr'
        ? 'Kore'
        : 'Charon';

    if (script.length < 8) {
      res.status(400).json({ ok: false, error: 'SCRIPT_TOO_SHORT' });
      return;
    }

    if (!audioAi) {
      res.status(503).json({ ok: false, error: 'GEMINI_NOT_CONFIGURED' });
      return;
    }

    const style =
      langParam === 'fr'
        ? 'Warm, trustworthy, natural Tunisian business voice speaking clear French for a short WhatsApp voice note'
        : 'Warm, friendly, confident Tunisian Arabic merchant voice speaking naturally for a short WhatsApp voice note, clear pace';

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: script,
            annotations: [
              {
                type: 'speech_metadata',
                style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: langParam === 'fr' ? 'fr-FR' : 'ar-TN',
              voice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ ok: false, error: 'EMPTY_AUDIO_OUTPUT' });
        return;
      }

      aiAcquisitionMetrics.aiDraftsGenerated += 1;
      res.json({
        ok: true,
        mimeType: audio.mime_type || 'audio/wav',
        audioBase64: audio.data,
        voice,
        model: 'gemini-3.8-flash-lite-tts',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(502).json({ ok: false, error: msg });
    }
  });

  // Multimodal Car Fault & Part Diagnostic Assistant (image + audio/voice + description via gemini-helium)
  interface DiagnosticResultPayload {
    diagnosisTitle: string;
    explanation: string;
    suggestedPartAr: string;
    suggestedPartFr: string;
    urgency: 'urgent' | 'soon' | 'normal';
    mechanicChecks: string[];
    safetyNote: string;
  }

  const ALLOWED_DIAG_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const ALLOWED_DIAG_AUDIO_MIMES = new Set([
    'audio/ogg',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/webm',
    'audio/mp4',
    'audio/aac',
  ]);
  const diagnoseRateLimiter = new Map<string, { count: number; resetAt: number }>();

  function normalizeDiagMime(raw: string, allowed: Set<string>): string | null {
    const clean = raw.split(';')[0].trim().toLowerCase();
    if (!allowed.has(clean)) return null;
    return clean === 'audio/mp3' ? 'audio/mpeg' : clean;
  }

  function isValidBase64Payload(raw: string): boolean {
    if (!raw || raw.length > 5_600_000) return false;
    return /^[A-Za-z0-9+/=]+$/.test(raw);
  }

  async function runMultimodalCarDiagnosis(params: {
    lang: 'ar' | 'fr';
    description?: string;
    vehicleContext?: string;
    image?: { mimeType: string; base64: string } | null;
    audio?: { mimeType: string; base64: string } | null;
  }): Promise<DiagnosticResultPayload> {
    if (!aiClient) {
      throw new Error('GEMINI_NOT_CONFIGURED');
    }

    const parts: Array<
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'audio'; mime_type: string; data: string }
      | { type: 'text'; text: string }
    > = [];

    if (params.image) {
      parts.push({
        type: 'image',
        mime_type: params.image.mimeType,
        data: params.image.base64,
      });
    }
    if (params.audio) {
      parts.push({
        type: 'audio',
        mime_type: params.audio.mimeType,
        data: params.audio.base64,
      });
    }

    const textLines = [
      params.vehicleContext ? `Vehicle: ${params.vehicleContext}` : '',
      params.description ? `Symptoms / Note: ${params.description}` : '',
      !params.description && params.image
        ? 'Please identify the car part, dashboard warning light, or visible mechanical issue shown in this image.'
        : '',
      !params.description && params.audio
        ? 'Please listen carefully to this engine/car sound or spoken description and diagnose the probable mechanical fault and part.'
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    parts.push({ type: 'text', text: textLines || 'Diagnose this vehicle issue.' });

    const outputLanguage = params.lang === 'fr' ? 'French' : 'clear Tunisian-friendly Arabic';
    const interaction = await aiClient.interactions.create({
      model: 'gemini-helium',
      system_instruction: `You are Texiar's master automotive diagnostician for Tunisia (Peugeot, Renault, Volkswagen, Hyundai, Kia, Toyota, Dacia, Isuzu, Fiat). Analyze any provided car photo, engine sound/voice recording, and symptom text carefully. Reply in ${outputLanguage} for diagnosisTitle, explanation, mechanicChecks, and safetyNote. Always provide suggestedPartAr (Arabic + Tunisian common mechanic term) and suggestedPartFr (standard French auto part name). If the photo or audio is unclear or unrelated to cars, state that honestly and ask for a clearer photo, recording, or symptom description instead of guessing wildly.`,
      input: parts,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            diagnosisTitle: {
              type: 'string',
              description: 'Concise fault title in the requested language.',
            },
            explanation: {
              type: 'string',
              description: '2-3 practical sentences explaining what the evidence shows.',
            },
            suggestedPartAr: {
              type: 'string',
              description: 'Likely part name in Arabic / Tunisian workshop terminology.',
            },
            suggestedPartFr: {
              type: 'string',
              description: 'Likely part name in French.',
            },
            urgency: {
              type: 'string',
              enum: ['urgent', 'soon', 'normal'],
              description: 'Safety urgency: urgent, soon, or normal.',
            },
            mechanicChecks: {
              type: 'array',
              items: { type: 'string' },
              description: '2 to 3 concise next checks for driver or mechanic.',
            },
            safetyNote: {
              type: 'string',
              description: 'Brief reminder that a certified mechanic inspection confirms the final diagnosis.',
            },
          },
          required: [
            'diagnosisTitle',
            'explanation',
            'suggestedPartAr',
            'suggestedPartFr',
            'urgency',
            'mechanicChecks',
            'safetyNote',
          ],
        },
      },
    });

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) {
      throw new Error('EMPTY_AI_DIAGNOSIS');
    }

    const parsed = JSON.parse(rawJson) as Partial<DiagnosticResultPayload>;
    const urgency: 'urgent' | 'soon' | 'normal' =
      parsed.urgency === 'urgent' || parsed.urgency === 'soon' || parsed.urgency === 'normal'
        ? parsed.urgency
        : 'soon';

    return {
      diagnosisTitle: String(parsed.diagnosisTitle || '').trim().slice(0, 140),
      explanation: String(parsed.explanation || '').trim().slice(0, 700),
      suggestedPartAr: String(parsed.suggestedPartAr || '').trim().slice(0, 120),
      suggestedPartFr: String(parsed.suggestedPartFr || '').trim().slice(0, 120),
      urgency,
      mechanicChecks: Array.isArray(parsed.mechanicChecks)
        ? parsed.mechanicChecks.map((item) => String(item).trim().slice(0, 160)).filter(Boolean).slice(0, 4)
        : [],
      safetyNote: String(parsed.safetyNote || '').trim().slice(0, 240),
    };
  }

  // Diagnostic Monetization: Free 2-Month Launch -> 1 TND/Diagnosis via D17 Pass Codes
  interface DiagnosticPolicyRecord {
    paidModeEnabled: boolean;
    pricePerDiagnosisTnd: number;
    freeLaunchDays: number;
    freeWelcomeQuota: number;
    updatedAt: string;
  }

  interface DiagnosticPassRecord {
    code: string;
    totalCredits: number;
    remainingCredits: number;
    amountTnd: number;
    buyerPhone?: string;
    buyerName?: string;
    sourcePaymentId?: string;
    status: 'active' | 'exhausted' | 'revoked';
    createdAtIso: string;
    updatedAtIso: string;
  }

  interface DiagnosticUsageState {
    webFreeUsedByIp: Record<string, number>;
    tgFreeUsedByUser: Record<string, number>;
    tgPassByUser: Record<string, string>;
  }

  const DIAG_POLICY_FILE = path.join(process.cwd(), '.data', 'diagnostic-policy.json');
  const DIAG_PASSES_FILE = path.join(process.cwd(), '.data', 'diagnostic-passes.json');
  const DIAG_USAGE_FILE = path.join(process.cwd(), '.data', 'diagnostic-usage.json');

  const DEFAULT_DIAG_POLICY: DiagnosticPolicyRecord = {
    paidModeEnabled: false,
    pricePerDiagnosisTnd: 1,
    freeLaunchDays: 60,
    freeWelcomeQuota: 1,
    updatedAt: new Date().toISOString(),
  };

  function ensureDataDir(): void {
    const dir = path.dirname(DIAG_POLICY_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }

  function readDiagnosticPolicy(): DiagnosticPolicyRecord {
    try {
      if (fs.existsSync(DIAG_POLICY_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(DIAG_POLICY_FILE, 'utf8')) as Partial<DiagnosticPolicyRecord>;
        return {
          paidModeEnabled: Boolean(parsed.paidModeEnabled),
          pricePerDiagnosisTnd:
            typeof parsed.pricePerDiagnosisTnd === 'number' && parsed.pricePerDiagnosisTnd >= 0.5
              ? Math.min(100, parsed.pricePerDiagnosisTnd)
              : 1,
          freeLaunchDays:
            typeof parsed.freeLaunchDays === 'number' && parsed.freeLaunchDays >= 0
              ? Math.min(365, Math.floor(parsed.freeLaunchDays))
              : 60,
          freeWelcomeQuota:
            typeof parsed.freeWelcomeQuota === 'number' && parsed.freeWelcomeQuota >= 0
              ? Math.min(10, Math.floor(parsed.freeWelcomeQuota))
              : 1,
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        };
      }
    } catch {
      // Fallback cleanly
    }
    return { ...DEFAULT_DIAG_POLICY };
  }

  function writeDiagnosticPolicy(next: DiagnosticPolicyRecord): void {
    try {
      ensureDataDir();
      fs.writeFileSync(DIAG_POLICY_FILE, JSON.stringify(next, null, 2), 'utf8');
    } catch {
      // Ignore write failures
    }
  }

  function readDiagnosticPasses(): DiagnosticPassRecord[] {
    try {
      if (fs.existsSync(DIAG_PASSES_FILE)) {
        const raw = JSON.parse(fs.readFileSync(DIAG_PASSES_FILE, 'utf8'));
        if (Array.isArray(raw)) return raw as DiagnosticPassRecord[];
      }
    } catch {
      // Ignore
    }
    return [];
  }

  function writeDiagnosticPasses(passes: DiagnosticPassRecord[]): void {
    try {
      ensureDataDir();
      fs.writeFileSync(DIAG_PASSES_FILE, JSON.stringify(passes.slice(0, 5000), null, 2), 'utf8');
    } catch {
      // Ignore
    }
  }

  function readDiagnosticUsage(): DiagnosticUsageState {
    try {
      if (fs.existsSync(DIAG_USAGE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(DIAG_USAGE_FILE, 'utf8')) as Partial<DiagnosticUsageState>;
        return {
          webFreeUsedByIp:
            parsed.webFreeUsedByIp && typeof parsed.webFreeUsedByIp === 'object'
              ? parsed.webFreeUsedByIp
              : {},
          tgFreeUsedByUser:
            parsed.tgFreeUsedByUser && typeof parsed.tgFreeUsedByUser === 'object'
              ? parsed.tgFreeUsedByUser
              : {},
          tgPassByUser:
            parsed.tgPassByUser && typeof parsed.tgPassByUser === 'object'
              ? parsed.tgPassByUser
              : {},
        };
      }
    } catch {
      // Ignore
    }
    return { webFreeUsedByIp: {}, tgFreeUsedByUser: {}, tgPassByUser: {} };
  }

  function writeDiagnosticUsage(usage: DiagnosticUsageState): void {
    try {
      ensureDataDir();
      fs.writeFileSync(DIAG_USAGE_FILE, JSON.stringify(usage, null, 2), 'utf8');
    } catch {
      // Ignore
    }
  }

  function normalizePassCode(raw: unknown): string {
    if (typeof raw !== 'string') return '';
    return raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 48);
  }

  function generateDiagnosticPassCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = crypto.randomBytes(8);
    let part1 = '';
    let part2 = '';
    for (let i = 0; i < 4; i++) {
      part1 += alphabet[bytes[i] % alphabet.length];
      part2 += alphabet[bytes[i + 4] % alphabet.length];
    }
    return `TXR-${part1}-${part2}`;
  }

  function authorizeDiagnosticUsage(
    channel: 'web' | 'telegram',
    actorKey: string,
    explicitCode?: string
  ): {
    allowed: boolean;
    mode: 'free_launch' | 'pass' | 'welcome_free';
    policy: DiagnosticPolicyRecord;
    passCode?: string;
    remainingCredits?: number;
    welcomeRemaining: number;
  } {
    const policy = readDiagnosticPolicy();
    const usage = readDiagnosticUsage();
    const usedMap = channel === 'web' ? usage.webFreeUsedByIp : usage.tgFreeUsedByUser;
    const usedCount = usedMap[actorKey] ?? 0;
    const welcomeRemaining = Math.max(0, policy.freeWelcomeQuota - usedCount);

    const normalizedCode =
      normalizePassCode(explicitCode) ||
      (channel === 'telegram' ? normalizePassCode(usage.tgPassByUser[actorKey]) : '');

    if (normalizedCode) {
      const passes = readDiagnosticPasses();
      const found = passes.find((p) => p.code === normalizedCode);
      if (found && found.status === 'active' && found.remainingCredits > 0) {
        return {
          allowed: true,
          mode: 'pass',
          policy,
          passCode: found.code,
          remainingCredits: found.remainingCredits,
          welcomeRemaining,
        };
      }
    }

    if (!policy.paidModeEnabled) {
      return {
        allowed: true,
        mode: 'free_launch',
        policy,
        welcomeRemaining,
      };
    }

    if (welcomeRemaining > 0) {
      return {
        allowed: true,
        mode: 'welcome_free',
        policy,
        welcomeRemaining,
      };
    }

    return {
      allowed: false,
      mode: 'pass',
      policy,
      welcomeRemaining: 0,
    };
  }

  function consumeDiagnosticCredit(
    channel: 'web' | 'telegram',
    actorKey: string,
    authInfo: ReturnType<typeof authorizeDiagnosticUsage>
  ): { remainingCredits?: number; welcomeRemaining: number } {
    if (authInfo.mode === 'pass' && authInfo.passCode) {
      const passes = readDiagnosticPasses();
      const idx = passes.findIndex((p) => p.code === authInfo.passCode);
      if (idx >= 0) {
        const nextRemaining = Math.max(0, passes[idx].remainingCredits - 1);
        passes[idx] = {
          ...passes[idx],
          remainingCredits: nextRemaining,
          status: nextRemaining === 0 ? 'exhausted' : passes[idx].status,
          updatedAtIso: new Date().toISOString(),
        };
        writeDiagnosticPasses(passes);
        return { remainingCredits: nextRemaining, welcomeRemaining: authInfo.welcomeRemaining };
      }
    }

    if (authInfo.mode === 'welcome_free') {
      const usage = readDiagnosticUsage();
      const map = channel === 'web' ? usage.webFreeUsedByIp : usage.tgFreeUsedByUser;
      map[actorKey] = (map[actorKey] ?? 0) + 1;
      const keys = Object.keys(map);
      if (keys.length > 2000) delete map[keys[0]];
      writeDiagnosticUsage(usage);
      const nextWelcome = Math.max(0, authInfo.policy.freeWelcomeQuota - map[actorKey]);
      return { welcomeRemaining: nextWelcome };
    }

    return { welcomeRemaining: authInfo.welcomeRemaining };
  }

  // Best-effort startup sync of public diagnostic_policy from Firestore
  void (async () => {
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (!fs.existsSync(cfgPath)) return;
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: string;
        firestoreDatabaseId?: string;
      };
      if (!cfg.projectId) return;
      const dbId = cfg.firestoreDatabaseId || '(default)';
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents/platform_settings/diagnostic_policy`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!resp.ok) return;
      const docJson = (await resp.json()) as {
        fields?: Record<string, { booleanValue?: boolean; integerValue?: string; doubleValue?: number }>;
      };
      const f = docJson.fields;
      if (!f) return;
      const remotePolicy: DiagnosticPolicyRecord = {
        paidModeEnabled: Boolean(f.paidModeEnabled?.booleanValue),
        pricePerDiagnosisTnd: Number(
          f.pricePerDiagnosisTnd?.doubleValue ?? f.pricePerDiagnosisTnd?.integerValue ?? 1
        ),
        freeLaunchDays: Number(f.freeLaunchDays?.integerValue ?? 60),
        freeWelcomeQuota: Number(f.freeWelcomeQuota?.integerValue ?? 1),
        updatedAt: new Date().toISOString(),
      };
      writeDiagnosticPolicy(remotePolicy);
    } catch {
      // Keep local policy file
    }
  })();

  app.get('/api/diagnostic/status', (req, res) => {
    const ip = req.ip || 'unknown';
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const authInfo = authorizeDiagnosticUsage('web', ip, rawCode);
    const cleanCode = normalizePassCode(rawCode);
    const foundPass = cleanCode
      ? readDiagnosticPasses().find((p) => p.code === cleanCode) || null
      : null;

    res.json({
      ok: true,
      policy: authInfo.policy,
      welcomeRemaining: authInfo.welcomeRemaining,
      passStatus: foundPass
        ? {
            code: foundPass.code,
            remainingCredits: foundPass.remainingCredits,
            totalCredits: foundPass.totalCredits,
            status: foundPass.status,
          }
        : null,
    });
  });

  app.post('/api/diagnostic/verify-pass', (req, res) => {
    const code = normalizePassCode(req.body?.code);
    if (!code) {
      res.status(400).json({ ok: false, error: 'PASS_CODE_REQUIRED' });
      return;
    }
    const found = readDiagnosticPasses().find((p) => p.code === code);
    if (!found) {
      res.status(404).json({ ok: false, error: 'PASS_NOT_FOUND' });
      return;
    }
    res.json({
      ok: true,
      pass: {
        code: found.code,
        remainingCredits: found.remainingCredits,
        totalCredits: found.totalCredits,
        status: found.status,
      },
    });
  });

  app.post('/api/admin/diagnostic-policy', (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const current = readDiagnosticPolicy();
    const next: DiagnosticPolicyRecord = {
      paidModeEnabled:
        typeof req.body?.paidModeEnabled === 'boolean'
          ? req.body.paidModeEnabled
          : current.paidModeEnabled,
      pricePerDiagnosisTnd:
        typeof req.body?.pricePerDiagnosisTnd === 'number' && req.body.pricePerDiagnosisTnd >= 0.5
          ? Math.min(100, Number(req.body.pricePerDiagnosisTnd))
          : current.pricePerDiagnosisTnd,
      freeLaunchDays:
        typeof req.body?.freeLaunchDays === 'number' && req.body.freeLaunchDays >= 0
          ? Math.min(365, Math.floor(req.body.freeLaunchDays))
          : current.freeLaunchDays,
      freeWelcomeQuota:
        typeof req.body?.freeWelcomeQuota === 'number' && req.body.freeWelcomeQuota >= 0
          ? Math.min(10, Math.floor(req.body.freeWelcomeQuota))
          : current.freeWelcomeQuota,
      updatedAt: new Date().toISOString(),
    };
    writeDiagnosticPolicy(next);
    res.json({ ok: true, policy: next });
  });

  app.get('/api/admin/diagnostic-passes', (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    res.json({
      ok: true,
      policy: readDiagnosticPolicy(),
      passes: readDiagnosticPasses(),
    });
  });

  app.post('/api/admin/diagnostic-passes', (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const action = typeof req.body?.action === 'string' ? req.body.action : 'create';
    const passes = readDiagnosticPasses();

    if (action === 'sync' && Array.isArray(req.body?.passes)) {
      const map = new Map<string, DiagnosticPassRecord>();
      for (const p of passes) map.set(p.code, p);
      for (const raw of req.body.passes as Array<Partial<DiagnosticPassRecord>>) {
        const code = normalizePassCode(raw.code);
        if (!code) continue;
        const existing = map.get(code);
        if (!existing || (raw.updatedAtIso && raw.updatedAtIso > existing.updatedAtIso)) {
          const total = Math.max(1, Math.min(1000, Math.floor(Number(raw.totalCredits) || 1)));
          const rem = Math.max(0, Math.min(total, Math.floor(Number(raw.remainingCredits) ?? total)));
          map.set(code, {
            code,
            totalCredits: total,
            remainingCredits: rem,
            amountTnd: Math.max(0, Math.min(10000, Number(raw.amountTnd) || 0)),
            buyerPhone: typeof raw.buyerPhone === 'string' ? raw.buyerPhone.slice(0, 40) : undefined,
            buyerName: typeof raw.buyerName === 'string' ? raw.buyerName.slice(0, 120) : undefined,
            sourcePaymentId:
              typeof raw.sourcePaymentId === 'string' ? raw.sourcePaymentId.slice(0, 128) : undefined,
            status:
              raw.status === 'revoked'
                ? 'revoked'
                : rem === 0
                  ? 'exhausted'
                  : 'active',
            createdAtIso: typeof raw.createdAtIso === 'string' ? raw.createdAtIso : new Date().toISOString(),
            updatedAtIso: typeof raw.updatedAtIso === 'string' ? raw.updatedAtIso : new Date().toISOString(),
          });
        }
      }
      const merged = Array.from(map.values()).sort((a, b) =>
        b.createdAtIso.localeCompare(a.createdAtIso)
      );
      writeDiagnosticPasses(merged);
      res.json({ ok: true, passes: merged });
      return;
    }

    if (action === 'revoke') {
      const code = normalizePassCode(req.body?.code);
      const updated = passes.map((p) =>
        p.code === code
          ? { ...p, status: 'revoked' as const, updatedAtIso: new Date().toISOString() }
          : p
      );
      writeDiagnosticPasses(updated);
      res.json({ ok: true, passes: updated });
      return;
    }

    const totalCredits = Math.max(1, Math.min(1000, Math.floor(Number(req.body?.credits) || 1)));
    const amountTnd = Math.max(0, Math.min(10000, Number(req.body?.amountTnd ?? totalCredits)));
    const requestedCode = normalizePassCode(req.body?.code);
    let code = requestedCode || generateDiagnosticPassCode();
    while (!requestedCode && passes.some((p) => p.code === code)) {
      code = generateDiagnosticPassCode();
    }
    const nowIso = new Date().toISOString();
    const record: DiagnosticPassRecord = {
      code,
      totalCredits,
      remainingCredits: totalCredits,
      amountTnd,
      buyerPhone:
        typeof req.body?.buyerPhone === 'string' ? req.body.buyerPhone.trim().slice(0, 40) : undefined,
      buyerName:
        typeof req.body?.buyerName === 'string' ? req.body.buyerName.trim().slice(0, 120) : undefined,
      sourcePaymentId:
        typeof req.body?.sourcePaymentId === 'string'
          ? req.body.sourcePaymentId.trim().slice(0, 128)
          : undefined,
      status: 'active',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
    const next = [record, ...passes.filter((p) => p.code !== code)];
    writeDiagnosticPasses(next);
    res.json({ ok: true, pass: record, passes: next });
  });

  app.post('/api/diagnose', express.json({ limit: '6mb' }), async (req, res) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const bucket = diagnoseRateLimiter.get(ip);
    if (bucket && now < bucket.resetAt && bucket.count >= 12) {
      res.status(429).json({ ok: false, error: 'RATE_LIMITED' });
      return;
    }
    if (!bucket || now >= bucket.resetAt) {
      diagnoseRateLimiter.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    } else {
      bucket.count += 1;
    }
    if (diagnoseRateLimiter.size > 500) {
      const oldestIp = diagnoseRateLimiter.keys().next().value;
      if (oldestIp) diagnoseRateLimiter.delete(oldestIp);
    }

    const lang: 'ar' | 'fr' = req.body?.lang === 'fr' ? 'fr' : 'ar';
    const passCode = normalizePassCode(req.body?.passCode);
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 1200) : '';
    const vehicleContext =
      typeof req.body?.vehicleContext === 'string'
        ? req.body.vehicleContext.trim().slice(0, 180)
        : '';

    const authInfo = authorizeDiagnosticUsage('web', ip, passCode);
    if (!authInfo.allowed) {
      res.status(402).json({
        ok: false,
        error: 'DIAGNOSTIC_PAYMENT_REQUIRED',
        priceTnd: authInfo.policy.pricePerDiagnosisTnd,
        welcomeRemaining: authInfo.welcomeRemaining,
      });
      return;
    }

    let imagePayload: { mimeType: string; base64: string } | null = null;
    if (req.body?.image && typeof req.body.image === 'object') {
      const rawMime = typeof req.body.image.mimeType === 'string' ? req.body.image.mimeType : '';
      const rawData = typeof req.body.image.base64 === 'string' ? req.body.image.base64.trim() : '';
      const mimeType = normalizeDiagMime(rawMime, ALLOWED_DIAG_IMAGE_MIMES);
      if (!mimeType || !isValidBase64Payload(rawData)) {
        res.status(400).json({ ok: false, error: 'INVALID_IMAGE_INPUT' });
        return;
      }
      imagePayload = { mimeType, base64: rawData };
    }

    let audioPayload: { mimeType: string; base64: string } | null = null;
    if (req.body?.audio && typeof req.body.audio === 'object') {
      const rawMime = typeof req.body.audio.mimeType === 'string' ? req.body.audio.mimeType : '';
      const rawData = typeof req.body.audio.base64 === 'string' ? req.body.audio.base64.trim() : '';
      const mimeType = normalizeDiagMime(rawMime, ALLOWED_DIAG_AUDIO_MIMES);
      if (!mimeType || !isValidBase64Payload(rawData)) {
        res.status(400).json({ ok: false, error: 'INVALID_AUDIO_INPUT' });
        return;
      }
      audioPayload = { mimeType, base64: rawData };
    }

    if (!description && !imagePayload && !audioPayload) {
      res.status(400).json({ ok: false, error: 'DIAGNOSTIC_INPUT_REQUIRED' });
      return;
    }

    if (!aiClient) {
      res.status(503).json({ ok: false, error: 'GEMINI_NOT_CONFIGURED' });
      return;
    }

    try {
      const diagnosis = await runMultimodalCarDiagnosis({
        lang,
        description,
        vehicleContext,
        image: imagePayload,
        audio: audioPayload,
      });
      aiAcquisitionMetrics.aiDraftsGenerated += 1;
      const consumed = consumeDiagnosticCredit('web', ip, authInfo);
      res.json({
        ok: true,
        diagnosis,
        model: 'gemini-helium',
        billing: {
          mode: authInfo.mode,
          paidModeEnabled: authInfo.policy.paidModeEnabled,
          passCode: authInfo.passCode || null,
          remainingCredits: consumed.remainingCredits ?? null,
          welcomeRemaining: consumed.welcomeRemaining,
        },
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'DIAGNOSIS_FAILED',
      });
    }
  });

  // SSRF-safe server-side relay for Make / Zapier / n8n / WhatsApp outreach webhooks
  function isSafeHttpsWebhookUrl(rawUrl: string): { safe: boolean; parsed?: URL; reason?: string } {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return { safe: false, reason: 'INVALID_URL' };
    }
    if (parsed.protocol !== 'https:') {
      return { safe: false, reason: 'HTTPS_REQUIRED' };
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      host === 'localhost' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.startsWith('0.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^(fc|fd|fe80)/i.test(host)
    ) {
      return { safe: false, reason: 'PRIVATE_HOST_BLOCKED' };
    }
    return { safe: true, parsed };
  }

  function requireAdminAuth(req: express.Request, res: express.Response): boolean {
    const token = extractBearerToken(req);
    const payload = token ? verifyAdminToken(token) : null;
    if (!payload || revokedTokens.has(payload.jti)) {
      res.status(401).json({ ok: false, error: 'ADMIN_AUTH_REQUIRED' });
      return false;
    }
    return true;
  }

  function escapeHtmlAttr(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  const PROMO_OG_PRESETS: Record<
    string,
    { imagePath: string; width: string; height: string; title: string; description: string }
  > = {
    parts_shop_hub: {
      imagePath: '/src/assets/images/promo_parts_shop_hub_1797814345941.jpg',
      width: '1200',
      height: '896',
      title: 'Texiar — دعوة لمحلات قطع الغيار (تسجيل مجاني)',
      description:
        'استقبل طلبات الحرفاء والميكانيكيين مصفّاة حسب الماركة ورقم الهيكل (VIN) في كامل ولايات تونس الـ 24 — اشتراك مجاني في فترة الإطلاق.',
    },
    ferraille_network: {
      imagePath: '/src/assets/images/promo_ferraille_network_1797814345987.jpg',
      width: '1200',
      height: '896',
      title: 'Texiar — شبكة محلات الفيراي والقطع الأصلية',
      description:
        'وصّل قطعك المستعملة الأصلية لحرفاء من كامل تونس في دقائق وبأسلوب منظم وبدون وسطاء.',
    },
    mechanic_diag: {
      imagePath: '/src/assets/images/promo_mechanic_diag_1797814347101.jpg',
      width: '1200',
      height: '896',
      title: 'Texiar — والآن بهذا التطبيق أصبح لهاتفك قيمة أخرى!',
      description:
        'صوّر القطعة أو سجّل صوت المحرك وشخّص العطل ذكياً مجاناً لمدة شهرين مع دليل ورشات 24 ولاية.',
    },
    mechanic_sync_3d: {
      imagePath: '/src/assets/images/promo_mechanic_sync_3d_1797814353875.jpg',
      width: '1024',
      height: '1024',
      title: 'Texiar — من تشخيص الهاتف في الورشة إلى وصول القطعة الصحيحة',
      description:
        'تشخيص أعطال بالصورة والصوت + عروض فورية للقطع عبر 24 ولاية تونسية (مجاني لمدة شهرين).',
    },
    vin_precision_banner: {
      imagePath: '/src/assets/images/promo_vin_precision_banner_1797814358501.jpg',
      width: '1280',
      height: '720',
      title: 'Texiar — تشخيص بالصورة ومطابقة برقم الهيكل (VIN)',
      description:
        'بهذا التطبيق أصبح لهاتفك قيمة أخرى: صوّر القطعة أو أدخل رقم الهيكل واستقبل عروض التجار بلا أخطاء.',
    },
    tunisia_b2b_glass: {
      imagePath: '/src/assets/images/promo_tunisia_b2b_glass_1797814347858.jpg',
      width: '1024',
      height: '1024',
      title: 'Texiar — لهاتفك قيمة أخرى في 24 ولاية',
      description:
        'تشخيص أعطال بالصورة والصوت + منصة قطع غيار السيارات والورشات المعتمدة مجاناً في فترة الإطلاق (60 يوماً).',
    },
  };

  function getRequestPublicOrigin(req: express.Request): string {
    const rawHost = String(req.get('x-forwarded-host') || req.get('host') || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (
      rawHost &&
      (/^[a-z0-9.-]+\.ai\.studio(?::\d+)?$/.test(rawHost) ||
        (/^[a-z0-9.-]+\.run\.app(?::\d+)?$/.test(rawHost) && !rawHost.startsWith('ais-dev-') && !rawHost.startsWith('ais-pre-')) ||
        /^localhost(?::\d+)?$/.test(rawHost) ||
        /^127\.0\.0\.1(?::\d+)?$/.test(rawHost))
    ) {
      const proto = rawHost.startsWith('localhost') || rawHost.startsWith('127.') ? 'http' : 'https';
      return `${proto}://${rawHost}`;
    }
    return PUBLIC_SHARE_ORIGIN;
  }

  function applyMetaTagsToHtml(html: string, req: express.Request): string {
    const origin = getRequestPublicOrigin(req);
    const promoKey = typeof req.query?.promo === 'string' ? req.query.promo.trim() : '';
    const preset = PROMO_OG_PRESETS[promoKey];
    const imageUrl = `${origin}${preset ? preset.imagePath : '/src/assets/images/promo_vin_precision_banner_1797814358501.jpg'}`;
    const pageUrl = preset ? `${origin}/?promo=${encodeURIComponent(promoKey)}` : `${origin}/`;

    let out = html
      .replace(
        /(<link\b[^>]*\brel="canonical"[^>]*\bhref=")[^"]*(")/i,
        `$1${escapeHtmlAttr(pageUrl)}$2`
      )
      .replace(
        /(<meta\b[^>]*\bproperty="og:url"[^>]*\bcontent=")[^"]*(")/i,
        `$1${escapeHtmlAttr(pageUrl)}$2`
      )
      .replace(
        /(<meta\b[^>]*\bproperty="og:image"[^>]*\bcontent=")[^"]*(")/i,
        `$1${escapeHtmlAttr(imageUrl)}$2`
      )
      .replace(
        /(<meta\b[^>]*\bname="twitter:image"[^>]*\bcontent=")[^"]*(")/i,
        `$1${escapeHtmlAttr(imageUrl)}$2`
      );

    if (preset) {
      out = out
        .replace(
          /<title>[\s\S]*?<\/title>/i,
          `<title>${escapeHtmlAttr(preset.title)}</title>`
        )
        .replace(
          /(<meta\b[^>]*\bname="description"[^>]*\bcontent=")[^"]*(")/i,
          `$1${escapeHtmlAttr(preset.description)}$2`
        )
        .replace(
          /(<meta\b[^>]*\bproperty="og:image:width"[^>]*\bcontent=")[^"]*(")/i,
          `$1${escapeHtmlAttr(preset.width)}$2`
        )
        .replace(
          /(<meta\b[^>]*\bproperty="og:image:height"[^>]*\bcontent=")[^"]*(")/i,
          `$1${escapeHtmlAttr(preset.height)}$2`
        )
        .replace(
          /(<meta\b[^>]*\bproperty="og:title"[^>]*\bcontent=")[^"]*(")/i,
          `$1${escapeHtmlAttr(preset.title)}$2`
        )
        .replace(
          /(<meta\b[^>]*\bname="twitter:title"[^>]*\bcontent=")[^"]*(")/i,
          `$1${escapeHtmlAttr(preset.title)}$2`
        )
        .replace(
          /(<meta\b[^>]*\bproperty="og:description"[^>]*\bcontent=")[^"]*(")/i,
          `$1${escapeHtmlAttr(preset.description)}$2`
        )
        .replace(
          /(<meta\b[^>]*\bname="twitter:description"[^>]*\bcontent=")[^"]*(")/i,
          `$1${escapeHtmlAttr(preset.description)}$2`
        );
    }

    const domainToken = getMetaDomainVerification();
    if (domainToken) {
      out = out.replace(
        '</head>',
        `    <meta name="facebook-domain-verification" content="${escapeHtmlAttr(domainToken)}" />\n  </head>`
      );
    }
    return out;
  }

  app.get('/robots.txt', (req, res) => {
    const origin = getRequestPublicOrigin(req);
    res
      .type('text/plain; charset=utf-8')
      .setHeader('Cache-Control', 'public, max-age=3600')
      .send(
        [
          'User-agent: *',
          'Allow: /',
          'Disallow: /api/',
          '',
          `Sitemap: ${origin}/sitemap.xml`,
          '',
        ].join('\n')
      );
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = getRequestPublicOrigin(req);
    const urls = [
      { loc: `${origin}/`, changefreq: 'daily', priority: '1.0' },
      ...Object.keys(PROMO_OG_PRESETS).map((key) => ({
        loc: `${origin}/?promo=${encodeURIComponent(key)}`,
        changefreq: 'weekly',
        priority: key === 'mechanic_diag' ? '0.9' : '0.8',
      })),
      { loc: `${origin}/privacy`, changefreq: 'monthly', priority: '0.4' },
      { loc: `${origin}/terms`, changefreq: 'monthly', priority: '0.4' },
      { loc: `${origin}/data-deletion`, changefreq: 'monthly', priority: '0.3' },
    ];
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls.map(
        (u) =>
          `  <url>\n    <loc>${escapeHtmlAttr(u.loc)}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
      ),
      '</urlset>',
      '',
    ].join('\n');
    res
      .type('application/xml; charset=utf-8')
      .setHeader('Cache-Control', 'public, max-age=3600')
      .send(xml);
  });

  app.post('/api/outreach-webhook', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const rawWebhookUrl =
      typeof req.body?.webhookUrl === 'string' ? req.body.webhookUrl.trim() : '';
    const recipients = Array.isArray(req.body?.recipients) ? req.body.recipients.slice(0, 200) : [];

    if (!rawWebhookUrl) {
      res.status(400).json({ ok: false, error: 'WEBHOOK_URL_REQUIRED' });
      return;
    }

    const check = isSafeHttpsWebhookUrl(rawWebhookUrl);
    if (!check.safe || !check.parsed) {
      res.status(400).json({ ok: false, error: check.reason || 'UNSAFE_WEBHOOK_URL' });
      return;
    }

    if (recipients.length === 0) {
      res.status(400).json({ ok: false, error: 'RECIPIENTS_REQUIRED' });
      return;
    }

    try {
      const hookRes = await fetch(check.parsed.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: "Texiar",
          telegram: 'https://t.me/Katounsi',
          count: recipients.length,
          sentAt: new Date().toISOString(),
          recipients,
        }),
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
      });

      if (hookRes.ok || (hookRes.status >= 300 && hookRes.status < 400)) {
        res.json({ ok: true, status: hookRes.status, count: recipients.length });
      } else {
        const text = await hookRes.text().catch(() => '');
        res.status(502).json({ ok: false, status: hookRes.status, error: text.slice(0, 300) });
      }
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  // Built-in Meta WhatsApp Cloud API integration (reads private env vars strictly on server)
  function normalizeTunisiaPhone(raw: unknown): string {
    const digits = String(raw ?? '').replace(/\D/g, '');
    if (digits.length === 8) return `216${digits}`;
    return digits;
  }

  function readEnvSmart(...candidates: string[]): string {
    const wanted = new Set(candidates.map((c) => c.trim().toLowerCase()));
    for (const candidate of candidates) {
      const exact = process.env[candidate];
      if (typeof exact === 'string' && exact.trim()) return exact.trim();
    }
    for (const [key, value] of Object.entries(process.env)) {
      if (typeof value !== 'string' || !value.trim()) continue;
      const normalizedKey = key.trim().toLowerCase();
      if (wanted.has(normalizedKey)) return value.trim();
    }
    return '';
  }

  const getWhatsAppToken = () =>
    readEnvSmart('WHATSAPP_TOKEN', 'META_WHATSAPP_TOKEN', 'WA_TOKEN', 'WHATSAPP_ACCESS_TOKEN')
      .replace(/^["'`]+|["'`]+$/g, '')
      .replace(/^bearer\s+/i, '')
      .replace(/\s+/g, '');
  const getWhatsAppPhoneNumberId = () =>
    readEnvSmart('WHATSAPP_PHONE_NUMBER_ID', 'PHONE_NUMBER_ID', 'WA_PHONE_NUMBER_ID', 'META_PHONE_NUMBER_ID');
  const getWhatsAppVerifyToken = () =>
    readEnvSmart('WHATSAPP_VERIFY_TOKEN', 'VERIFY_TOKEN', 'META_VERIFY_TOKEN', 'WEBHOOK_VERIFY_TOKEN', 'WA_VERIFY_TOKEN')
      .replace(/^["'`]+|["'`]+$/g, '')
      .trim();
  const getWhatsAppAppSecret = () =>
    readEnvSmart('WHATSAPP_APP_SECRET', 'APP_SECRET', 'META_APP_SECRET', 'FB_APP_SECRET', 'WA_APP_SECRET')
      .replace(/^["'`]+|["'`]+$/g, '')
      .trim();
  const getRawWhatsAppTemplateName = () =>
    readEnvSmart('WHATSAPP_TEMPLATE_NAME', 'TEMPLATE_NAME', 'WA_TEMPLATE_NAME');
  const getWhatsAppTemplateName = () => {
    const raw = getRawWhatsAppTemplateName();
    return /^[a-z0-9_]{2,64}$/.test(raw) && !/^\d+$/.test(raw) ? raw : '';
  };
  const getRawWhatsAppTemplateLang = () =>
    readEnvSmart('WHATSAPP_TEMPLATE_LANG', 'TEMPLATE_LANG', 'WA_TEMPLATE_LANG');
  const getWhatsAppTemplateLang = () => {
    const raw = getRawWhatsAppTemplateLang();
    if (!/^[a-z]{2}(?:_[a-z]{2})?$/i.test(raw)) return 'ar';
    const [langPart, countryPart] = raw.split('_');
    return countryPart
      ? `${langPart.toLowerCase()}_${countryPart.toUpperCase()}`
      : langPart.toLowerCase();
  };
  const getMetaDomainVerification = () =>
    readEnvSmart('META_DOMAIN_VERIFICATION', 'FACEBOOK_DOMAIN_VERIFICATION', 'FB_DOMAIN_VERIFICATION');

  async function sendMetaWhatsAppMessage(opts: {
    to: string;
    messageText: string;
    templateName?: string;
    templateLang?: string;
    templateParams?: string[];
  }): Promise<{ messageId?: string }> {
    const token = getWhatsAppToken();
    const phoneNumberId = getWhatsAppPhoneNumberId();
    if (!token || !phoneNumberId) {
      throw new Error('WHATSAPP_ENV_MISSING');
    }

    const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`;
    const useTemplate = Boolean(opts.templateName && opts.templateName.trim());

    const payload: Record<string, unknown> = useTemplate
      ? {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: opts.to,
          type: 'template',
          template: {
            name: opts.templateName!.trim(),
            language: { code: (opts.templateLang || 'ar').trim() },
            ...(opts.templateParams && opts.templateParams.length > 0
              ? {
                  components: [
                    {
                      type: 'body',
                      parameters: opts.templateParams.map((text) => ({
                        type: 'text',
                        text: String(text || '—').slice(0, 120),
                      })),
                    },
                  ],
                }
              : {}),
          },
        }
      : {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: opts.to,
          type: 'text',
          text: { preview_url: true, body: opts.messageText.slice(0, 4000) },
        };

    const metaRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });

    const data = (await metaRes.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };
    if (!metaRes.ok) {
      throw new Error(data.error?.message || `META_HTTP_${metaRes.status}`);
    }
    return { messageId: data.messages?.[0]?.id };
  }

  app.get('/api/whatsapp/status', async (req, res) => {
    const token = getWhatsAppToken();
    const phoneId = getWhatsAppPhoneNumberId().replace(/\D/g, '');
    const tokenConfigured = Boolean(token);
    const tokenFormatValid = /^EAA[A-Za-z0-9_-]{30,}$/.test(token);
    const phoneIdConfigured = Boolean(phoneId);
    const phoneIdFormatValid = /^\d{13,20}$/.test(phoneId);
    const configured = tokenConfigured && phoneIdConfigured;
    const verifyTokenConfigured = Boolean(getWhatsAppVerifyToken());
    const appSecretConfigured = Boolean(getWhatsAppAppSecret());
    const rawTemplateName = getRawWhatsAppTemplateName();
    const rawTemplateLang = getRawWhatsAppTemplateLang();
    const templateName = getWhatsAppTemplateName();
    const templateLang = getWhatsAppTemplateLang();
    const templateMisconfigured = Boolean(
      (rawTemplateName && !templateName) ||
        (rawTemplateLang && !/^[a-z]{2}(?:_[a-z]{2})?$/i.test(rawTemplateLang))
    );
    const domainVerificationConfigured = Boolean(getMetaDomainVerification());

    let tokenLiveValid: boolean | undefined;
    let tokenLiveError: string | undefined;
    let businessPhoneDisplay: string | undefined;

    if (req.query.verify === '1' && token) {
      if (!tokenFormatValid) {
        tokenLiveValid = false;
        tokenLiveError = 'INVALID_TOKEN_FORMAT';
      } else {
        try {
          const checkUrl = phoneIdFormatValid
            ? `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}?fields=display_phone_number,verified_name`
            : 'https://graph.facebook.com/v21.0/me?fields=id,name';
          const checkRes = await fetch(checkUrl, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(6000),
          });
          const checkData = (await checkRes.json().catch(() => ({}))) as {
            display_phone_number?: string;
            error?: { message?: string };
          };
          if (checkRes.ok) {
            tokenLiveValid = true;
            businessPhoneDisplay = checkData.display_phone_number;
            if (!phoneIdFormatValid) {
              tokenLiveError = phoneId ? 'INVALID_PHONE_NUMBER_ID' : 'MISSING_PHONE_NUMBER_ID';
            }
          } else {
            tokenLiveValid = false;
            tokenLiveError = checkData.error?.message || `META_HTTP_${checkRes.status}`;
            void pushUrgentOwnerAlert(
              'meta_token_invalid',
              'تنبيه عاجل: صلاحية رمز WhatsApp',
              `فشل فحص Meta Graph API: ${tokenLiveError}. افتح لوحة الإدارة لتحديث الرمز إذا كنت تستخدم الإرسال التلقائي.`,
              { priority: 5, tags: ['rotating_light', 'warning'], cooldownMs: 30 * 60 * 1000 }
            );
          }
        } catch (err) {
          tokenLiveValid = false;
          tokenLiveError = err instanceof Error ? err.message : 'NETWORK_ERROR';
        }
      }
    }

    res.json({
      configured,
      tokenConfigured,
      tokenFormatValid,
      tokenLiveValid,
      tokenLiveError,
      businessPhoneDisplay,
      phoneIdConfigured,
      phoneIdFormatValid,
      verifyTokenConfigured,
      appSecretConfigured,
      templateConfigured: Boolean(templateName),
      templateMisconfigured,
      domainVerificationConfigured,
      autoReplyReady: Boolean(
        configured && tokenFormatValid && phoneIdFormatValid && tokenLiveValid !== false && aiClient
      ),
      aiAvailable: Boolean(aiClient),
      aiMetrics: {
        ...aiAcquisitionMetrics,
        shortLinksCount: shortLinks.size,
      },
      optOutCount: whatsappOptOuts.size,
      inboxCount: whatsappInbox.length,
      webhookDiagnostics: { ...whatsappWebhookDiagnostics },
      templateName,
      templateLang,
      telegramHandle: '@Katounsi',
      telegramBotConfigured: Boolean(getTelegramBotToken() && getTelegramChatId()),
      defaultNtfyTopic: getDefaultNtfyTopic(),
      defaultNtfyServerUrl: getDefaultNtfyServerUrl(),
    });
  });

  app.get('/api/whatsapp/inbox', (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    res.json({
      ok: true,
      optOutCount: whatsappOptOuts.size,
      messages: whatsappInbox.slice(0, 50),
    });
  });

  app.post('/api/whatsapp/test', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const token = getWhatsAppToken();
    const phoneNumberId = getWhatsAppPhoneNumberId();
    if (!token || !phoneNumberId) {
      res.status(503).json({
        ok: false,
        configured: false,
        error: 'WHATSAPP_ENV_MISSING',
      });
      return;
    }

    const to = normalizeTunisiaPhone(req.body?.phone);
    if (to.length < 11) {
      res.status(400).json({ ok: false, error: 'INVALID_PHONE' });
      return;
    }

    const defaultShort =
      externalShortCache.get(`${PUBLIC_SHARE_ORIGIN}/`) || DEFAULT_PLATFORM_SHORT_URL;

    const customText =
      typeof req.body?.message === 'string' && req.body.message.trim()
        ? req.body.message.trim().slice(0, 500)
        : `عسلامة! اختبار ربط WhatsApp Cloud API لمنصة Texiar — الربط يعمل بنجاح!\n🔗 ${defaultShort}`;

    const reqTemplateName =
      typeof req.body?.templateName === 'string' ? req.body.templateName.trim() : '';
    const templateName =
      /^[a-z0-9_]{2,64}$/.test(reqTemplateName) && !/^\d+$/.test(reqTemplateName)
        ? reqTemplateName
        : '';
    const reqTemplateLang =
      typeof req.body?.templateLang === 'string' ? req.body.templateLang.trim() : '';
    const templateLang = /^[a-z]{2}(?:_[a-z]{2})?$/i.test(reqTemplateLang)
      ? reqTemplateLang
      : getWhatsAppTemplateLang();

    try {
      const sent = await sendMetaWhatsAppMessage({
        to,
        messageText: customText,
        templateName: templateName || undefined,
        templateLang,
        templateParams: templateName ? ['المالك', 'تونس', 'كل الماركات'] : undefined,
      });
      aiAcquisitionMetrics.waOutboundSent += 1;
      res.json({ ok: true, to, messageId: sent.messageId });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post('/api/whatsapp/send', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const token = getWhatsAppToken();
    const phoneNumberId = getWhatsAppPhoneNumberId();
    if (!token || !phoneNumberId) {
      res.status(503).json({
        ok: false,
        configured: false,
        error: 'WHATSAPP_ENV_MISSING',
      });
      return;
    }

    const recipients = Array.isArray(req.body?.recipients)
      ? req.body.recipients.slice(0, 100)
      : [];
    if (recipients.length === 0) {
      res.status(400).json({ ok: false, error: 'RECIPIENTS_REQUIRED' });
      return;
    }

    const useTemplate = Boolean(req.body?.useTemplate);
    const reqSendTemplateName =
      typeof req.body?.templateName === 'string' ? req.body.templateName.trim() : '';
    const rawTemplateName =
      /^[a-z0-9_]{2,64}$/.test(reqSendTemplateName) && !/^\d+$/.test(reqSendTemplateName)
        ? reqSendTemplateName
        : getWhatsAppTemplateName();
    const reqSendTemplateLang =
      typeof req.body?.templateLang === 'string' ? req.body.templateLang.trim() : '';
    const templateLang = /^[a-z]{2}(?:_[A-Z]{2})?$/i.test(reqSendTemplateLang)
      ? reqSendTemplateLang
      : getWhatsAppTemplateLang();

    const results: Array<{ phone: string; ok: boolean; id?: string; error?: string }> = [];

    for (let i = 0; i < recipients.length; i += 1) {
      const item = recipients[i] as Record<string, unknown>;
      const to = normalizeTunisiaPhone(item?.phone);
      const messageText = String(item?.message ?? '').trim();

      if (to.length < 11 || (!useTemplate && !messageText)) {
        results.push({ phone: String(item?.phone ?? ''), ok: false, error: 'INVALID_RECIPIENT' });
        continue;
      }

      if (whatsappOptOuts.has(to)) {
        results.push({ phone: to, ok: false, error: 'OPTED_OUT' });
        continue;
      }

      try {
        const sent = await sendMetaWhatsAppMessage({
          to,
          messageText,
          templateName: useTemplate ? rawTemplateName : undefined,
          templateLang,
          templateParams: useTemplate
            ? [
                String(item?.name ?? item?.shopName ?? 'شريكنا العزيز'),
                String(item?.governorate ?? 'تونس'),
                String(item?.specialtyBrands ?? 'قطع الغيار'),
              ]
            : undefined,
        });
        aiAcquisitionMetrics.waOutboundSent += 1;
        results.push({ phone: to, ok: true, id: sent.messageId });
      } catch (err) {
        results.push({
          phone: to,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }

      if (i < recipients.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
    }

    const sentCount = results.filter((r) => r.ok).length;
    res.status(sentCount > 0 ? 200 : 502).json({
      ok: sentCount > 0,
      sentCount,
      failedCount: results.length - sentCount,
      total: results.length,
      results,
    });
  });

  type TelegramBotRole = 'main' | 'club' | 'diag';
  const TELEGRAM_BOT_ROLES: TelegramBotRole[] = ['main', 'club', 'diag'];

  function sanitizeTelegramBotToken(raw: string): string {
    const cleaned = raw.trim().replace(/^["'`]+|["'`]+$/g, '');
    if (!cleaned) return '';
    // Handle common BotFather copy mistake where user leaves a leading "bot" prefix
    const withoutPrefix = cleaned.replace(/^bot(?=\d{6,14}:)/i, '');
    const match = withoutPrefix.match(/(\d{6,14}:[A-Za-z0-9_-]{30,})/);
    return match ? match[1] : withoutPrefix.replace(/\s+/g, '');
  }

  const getDedicatedTelegramBotToken = (role: TelegramBotRole): string => {
    if (role === 'main') {
      return sanitizeTelegramBotToken(
        readEnvSmart('TELEGRAM_BOT_TOKEN', 'TG_BOT_TOKEN', 'TELEGRAM_OWNER_BOT_TOKEN', 'TG_OWNER_BOT_TOKEN')
      );
    }
    if (role === 'club') {
      return sanitizeTelegramBotToken(
        readEnvSmart('TELEGRAM_CLUB_BOT_TOKEN', 'TG_CLUB_BOT_TOKEN', 'TELEGRAM_BOT_TOKEN_2', 'TG_BOT_TOKEN_2')
      );
    }
    return sanitizeTelegramBotToken(
      readEnvSmart(
        'TELEGRAM_DIAG_BOT_TOKEN',
        'TG_DIAG_BOT_TOKEN',
        'TELEGRAM_BOT_TOKEN_3',
        'TG_BOT_TOKEN_3',
        'TELEGRAM_SUPPORT_BOT_TOKEN',
        'TG_SUPPORT_BOT_TOKEN'
      )
    );
  };

  const getTelegramBotTokenForRole = (role: TelegramBotRole = 'main'): string => {
    const dedicated = getDedicatedTelegramBotToken(role);
    if (dedicated) return dedicated;
    return getDedicatedTelegramBotToken('main');
  };

  const getTelegramBotToken = () => getTelegramBotTokenForRole('main');

  const isRoleUsingDedicatedToken = (role: TelegramBotRole): boolean => {
    const dedicated = getDedicatedTelegramBotToken(role);
    if (!dedicated) return false;
    if (role === 'main') return true;
    const mainToken = getDedicatedTelegramBotToken('main');
    if (mainToken && timingSafeCompareText(dedicated, mainToken)) return false;
    if (role === 'diag') {
      const clubToken = getDedicatedTelegramBotToken('club');
      if (clubToken && timingSafeCompareText(dedicated, clubToken)) return false;
    }
    return true;
  };

  const getTelegramChatId = () =>
    readEnvSmart('TELEGRAM_CHAT_ID', 'TELEGRAM_OWNER_CHAT_ID', 'TG_CHAT_ID');

  const getTelegramWebhookSecretForRole = (role: TelegramBotRole = 'main'): string => {
    const explicit =
      role === 'main'
        ? readEnvSmart('TELEGRAM_WEBHOOK_SECRET', 'TG_WEBHOOK_SECRET')
        : role === 'club'
          ? readEnvSmart('TELEGRAM_CLUB_WEBHOOK_SECRET', 'TG_CLUB_WEBHOOK_SECRET')
          : readEnvSmart('TELEGRAM_DIAG_WEBHOOK_SECRET', 'TG_DIAG_WEBHOOK_SECRET');
    if (explicit && /^[a-zA-Z0-9_-]{12,256}$/.test(explicit)) return explicit;
    const botToken = getTelegramBotTokenForRole(role);
    if (!botToken) return '';
    const domain = role === 'main' ? 'qitatn-telegram-webhook-v1' : `qitatn-telegram-webhook-${role}-v1`;
    return crypto
      .createHmac('sha256', botToken)
      .update(domain)
      .digest('base64url')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 48);
  };
  const telegramReplyCooldowns = new Map<string, number>();

  async function telegramApiCall<T = unknown>(
    method: string,
    body?: Record<string, unknown>,
    role: TelegramBotRole = 'main'
  ): Promise<{ ok: boolean; configured: boolean; result?: T; error?: string }> {
    const botToken = getTelegramBotTokenForRole(role);
    if (!botToken) {
      return { ok: false, configured: false, error: 'TELEGRAM_BOT_NOT_CONFIGURED' };
    }
    try {
      const tgRes = await fetch(
        `https://api.telegram.org/bot${encodeURIComponent(botToken)}/${method}`,
        {
          method: body ? 'POST' : 'GET',
          headers: body ? { 'Content-Type': 'application/json' } : undefined,
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(9000),
        }
      );
      const data = (await tgRes.json().catch(() => ({}))) as {
        ok?: boolean;
        result?: T;
        description?: string;
      };
      if (tgRes.ok && data.ok) {
        return { ok: true, configured: true, result: data.result };
      }
      return {
        ok: false,
        configured: true,
        error: data.description || `TELEGRAM_HTTP_${tgRes.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        configured: true,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  const getDefaultNtfyServerUrl = () => {
    const raw = readEnvSmart('NTFY_SERVER_URL') || 'https://ntfy.sh';
    return raw.replace(/\/+$/, '');
  };
  const getDefaultNtfyTopic = () => {
    const raw = readEnvSmart('NTFY_TOPIC', 'OWNER_NTFY_TOPIC') || 'qitatn_tunis_alerts_2026';
    return /^[a-zA-Z0-9_-]{3,80}$/.test(raw) ? raw : 'qitatn_tunis_alerts_2026';
  };

  async function sendServerNtfyAlert(opts: {
    title: string;
    message: string;
    priority?: 1 | 2 | 3 | 4 | 5;
    tags?: string[];
    topic?: string;
    serverUrl?: string;
    clickUrl?: string;
  }): Promise<{ ok: boolean; topic: string; serverUrl: string; error?: string }> {
    const rawTopic = (opts.topic || getDefaultNtfyTopic()).trim();
    const safeTopic = /^[a-zA-Z0-9_-]{3,80}$/.test(rawTopic)
      ? rawTopic
      : getDefaultNtfyTopic();
    const rawServer = (opts.serverUrl || getDefaultNtfyServerUrl()).trim().replace(/\/+$/, '');
    let safeServer = getDefaultNtfyServerUrl();
    try {
      const parsed = new URL(rawServer);
      if (parsed.protocol === 'https:') {
        safeServer = parsed.toString().replace(/\/+$/, '');
      }
    } catch {
      // Keep default server
    }

    const authToken = process.env.NTFY_TOKEN?.trim();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }

    try {
      const ntfyRes = await fetch(`${safeServer}/`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          topic: safeTopic,
          title: opts.title.slice(0, 140),
          message: opts.message.slice(0, 1500),
          priority: opts.priority ?? 4,
          tags: opts.tags && opts.tags.length > 0 ? opts.tags.slice(0, 6) : ['wrench', 'car'],
          click: opts.clickUrl || PUBLIC_SHARE_ORIGIN,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (ntfyRes.ok) {
        return { ok: true, topic: safeTopic, serverUrl: safeServer };
      }
      const txt = await ntfyRes.text().catch(() => '');
      return {
        ok: false,
        topic: safeTopic,
        serverUrl: safeServer,
        error: txt.slice(0, 200) || `HTTP_${ntfyRes.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        topic: safeTopic,
        serverUrl: safeServer,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async function sendTelegramBotMessage(
    text: string,
    overrideChatId?: string | number,
    role: TelegramBotRole = 'main'
  ): Promise<{ ok: boolean; configured: boolean; messageId?: number; error?: string }> {
    const botToken = getTelegramBotTokenForRole(role);
    const chatId = overrideChatId !== undefined ? String(overrideChatId) : getTelegramChatId();
    if (!botToken || !chatId) {
      return { ok: false, configured: false, error: 'TELEGRAM_BOT_NOT_CONFIGURED' };
    }
    const res = await telegramApiCall<{ message_id?: number }>(
      'sendMessage',
      {
        chat_id: chatId,
        text: text.slice(0, 4000),
        disable_web_page_preview: false,
      },
      role
    );
    if (res.ok) {
      return { ok: true, configured: true, messageId: res.result?.message_id };
    }
    return { ok: false, configured: res.configured, error: res.error };
  }

  async function pushUrgentOwnerAlert(
    key: string,
    title: string,
    message: string,
    options?: { priority?: 4 | 5; tags?: string[]; cooldownMs?: number; clickUrl?: string }
  ): Promise<void> {
    const cooldown = options?.cooldownMs ?? 5 * 60 * 1000;
    if (cooldown > 0) {
      const last = urgentAlertCooldowns.get(key) ?? 0;
      if (Date.now() - last < cooldown) return;
      urgentAlertCooldowns.set(key, Date.now());
    }

    const defaultTopic = getDefaultNtfyTopic();
    const tasks: Array<Promise<unknown>> = [
      sendServerNtfyAlert({
        title,
        message,
        priority: options?.priority ?? 5,
        tags: options?.tags ?? ['rotating_light', 'car'],
        topic: defaultTopic,
        clickUrl: options?.clickUrl || PUBLIC_SHARE_ORIGIN,
      }),
    ];
    if (defaultTopic !== 'qita-tn-d17-alerts') {
      tasks.push(
        sendServerNtfyAlert({
          title,
          message,
          priority: options?.priority ?? 5,
          tags: options?.tags ?? ['rotating_light', 'car'],
          topic: 'qita-tn-d17-alerts',
          clickUrl: options?.clickUrl || PUBLIC_SHARE_ORIGIN,
        })
      );
    }
    if (getTelegramBotToken() && getTelegramChatId()) {
      tasks.push(sendTelegramBotMessage(`🚨 ${title}\n\n${message}\n🔗 ${PUBLIC_SHARE_ORIGIN}`));
    }
    await Promise.allSettled(tasks);
  }

  async function buildOwnerDiagnosticBriefing(
    snapshotInput?: Partial<PlatformDigestSnapshot>
  ): Promise<{
    text: string;
    ntfySummary: string;
    hasUrgentIssues: boolean;
    urgentCount: number;
    source: 'gemini' | 'structured';
  }> {
    const snap: PlatformDigestSnapshot = {
      requestsTotal: Number(snapshotInput?.requestsTotal ?? latestPlatformDigestSnapshot?.requestsTotal ?? 0),
      openRequests: Number(snapshotInput?.openRequests ?? latestPlatformDigestSnapshot?.openRequests ?? 0),
      openNoQuotes: Number(snapshotInput?.openNoQuotes ?? latestPlatformDigestSnapshot?.openNoQuotes ?? 0),
      merchantsTotal: Number(snapshotInput?.merchantsTotal ?? latestPlatformDigestSnapshot?.merchantsTotal ?? 0),
      verifiedMerchants: Number(snapshotInput?.verifiedMerchants ?? latestPlatformDigestSnapshot?.verifiedMerchants ?? 0),
      pendingMerchants: Number(snapshotInput?.pendingMerchants ?? latestPlatformDigestSnapshot?.pendingMerchants ?? 0),
      mechanicsTotal: Number(snapshotInput?.mechanicsTotal ?? latestPlatformDigestSnapshot?.mechanicsTotal ?? 0),
      pendingMechanics: Number(snapshotInput?.pendingMechanics ?? latestPlatformDigestSnapshot?.pendingMechanics ?? 0),
      quotesTotal: Number(snapshotInput?.quotesTotal ?? latestPlatformDigestSnapshot?.quotesTotal ?? 0),
      fbGroupsCount: Number(snapshotInput?.fbGroupsCount ?? latestPlatformDigestSnapshot?.fbGroupsCount ?? 0),
      fbGroupsPosted: Number(snapshotInput?.fbGroupsPosted ?? latestPlatformDigestSnapshot?.fbGroupsPosted ?? 0),
      outreachTotal: Number(snapshotInput?.outreachTotal ?? latestPlatformDigestSnapshot?.outreachTotal ?? 0),
      outreachRegistered: Number(snapshotInput?.outreachRegistered ?? latestPlatformDigestSnapshot?.outreachRegistered ?? 0),
      gapGovernorates: Array.isArray(snapshotInput?.gapGovernorates)
        ? snapshotInput!.gapGovernorates.map((g) => String(g).slice(0, 40)).slice(0, 6)
        : latestPlatformDigestSnapshot?.gapGovernorates ?? [],
      updatedAt: new Date().toISOString(),
    };

    const issues: string[] = [];
    const suggestions: string[] = [];

    if (snap.openNoQuotes > 0) {
      issues.push(`توجد ${snap.openNoQuotes} طلبات قطع مفتوحة بدون أي عرض سعر من التجار حتى الآن.`);
      suggestions.push('ادخل لتبويب القيادة والإشهار وروّج الطلبات بدون عروض أو راسل تجار نفس الولاية.');
    }
    if (snap.pendingMerchants > 0 || snap.pendingMechanics > 0) {
      issues.push(`بانتظار المراجعة: ${snap.pendingMerchants} محل تجاري و ${snap.pendingMechanics} ورشة ميكانيك.`);
      suggestions.push('راجع وفعّل الحسابات المنتظرة بسرعة لتظهر للزبائن.');
    }
    if (snap.gapGovernorates.length > 0) {
      issues.push(`ولايات فيها طلبات دون تجار موثقين: ${snap.gapGovernorates.join('، ')}.`);
      suggestions.push(`افتح مكتبة مجموعات فيسبوك وانشر في مجموعات: ${snap.gapGovernorates.slice(0, 3).join('، ')}.`);
    }
    if (snap.fbGroupsPosted === 0) {
      suggestions.push('ابدأ بنشر منشور واحد بالذكاء الاصطناعي في 3 مجموعات فيسبوك تونسية مستهدفة اليوم.');
    }

    const urgentCount = issues.length;
    const hasUrgentIssues =
      snap.openNoQuotes > 0 ||
      snap.pendingMerchants > 0 ||
      snap.pendingMechanics > 0 ||
      snap.gapGovernorates.length > 0;

    if (issues.length === 0) {
      issues.push('لا توجد مشاكل عاجلة الآن — الأنظمة الأساسية والذكاء الاصطناعي تعمل بشكل سليم.');
    }
    if (suggestions.length === 0) {
      suggestions.push('واصل متابعة مجموعات فيسبوك وتحديث قائمة التجار الموثقين يومياً.');
    }

    const shortLink =
      externalShortCache.get(`${PUBLIC_SHARE_ORIGIN}/`) || DEFAULT_PLATFORM_SHORT_URL;

    const ntfySummary = [
      `الطلبات: ${snap.requestsTotal} (${snap.openNoQuotes} بلا عروض) · التجار: ${snap.verifiedMerchants}/${snap.merchantsTotal}`,
      hasUrgentIssues ? `⚠️ ${issues[0]}` : '✅ الوضع مستقر بدون حالات حرجة',
      `💡 ${suggestions[0]}`,
    ]
      .join('\n')
      .slice(0, 900);

    const structuredFallback = [
      `📊 تقرير Texiar`,
      `• الطلبات: ${snap.requestsTotal} (${snap.openRequests} مفتوح · ${snap.openNoQuotes} بلا عروض)`,
      `• التجار والورشات: ${snap.verifiedMerchants}/${snap.merchantsTotal} تاجر · ${snap.mechanicsTotal} ورشة`,
      `• الاستقطاب: ${snap.outreachRegistered}/${snap.outreachTotal} مسجّل · مجموعات فيسبوك منشورة: ${snap.fbGroupsPosted}/${snap.fbGroupsCount}`,
      `• الذكاء الاصطناعي: ${aiAcquisitionMetrics.aiDraftsGenerated} صياغة · ${whatsappInbox.length} رسالة واردة · ${aiAcquisitionMetrics.waAutoRepliesSent} رد آلي`,
      ``,
      `⚠️ المشاكل والتنبيهات العاجلة:`,
      ...issues.map((i) => `- ${i}`),
      ``,
      `💡 الاقتراحات العملية الآن:`,
      ...suggestions.map((s) => `- ${s}`),
      ``,
      `🔗 ${shortLink}`,
    ].join('\n');

    if (!aiClient) {
      return {
        text: structuredFallback,
        ntfySummary,
        hasUrgentIssues,
        urgentCount,
        source: 'structured',
      };
    }

    try {
      const prompt = `اكتب تقريراً تنفيذياً مختصراً وواضحاً بالعربية لمالك منصة "Texiar" ليصله على تليغرام وتنبيهات ntfy.
البيانات الحقيقية الحالية (لا تخترع أي رقم خارجها):
- إجمالي الطلبات: ${snap.requestsTotal} (المفتوحة: ${snap.openRequests}، المفتوحة بدون أي عرض سعر: ${snap.openNoQuotes})
- التجار: ${snap.merchantsTotal} (الموثقون: ${snap.verifiedMerchants}، بانتظار التفعيل: ${snap.pendingMerchants})
- الورشات: ${snap.mechanicsTotal} (بانتظار التفعيل: ${snap.pendingMechanics})
- عروض الأسعار المقدمة: ${snap.quotesTotal}
- ولايات فيها طلبات بلا تجار موثقين: ${snap.gapGovernorates.join('، ') || 'لا يوجد'}
- سجل الاستقطاب: ${snap.outreachTotal} جهة (${snap.outreachRegistered} مسجّلة)
- مجموعات فيسبوك: ${snap.fbGroupsCount} محفوظة (${snap.fbGroupsPosted} تم النشر فيها)
- نشاط الذكاء الاصطناعي على الخادم: ${aiAcquisitionMetrics.aiDraftsGenerated} صياغة محتوى، ${whatsappInbox.length} رسالة واردة، ${aiAcquisitionMetrics.waAutoRepliesSent} رد آلي ذكي.

نسّق التقرير بـ 3 أقسام مختصرة ومباشرة لقراءة الهاتف على تليغرام:
1) 📊 ملخص الوضع بالأرقام
2) ⚠️ أهم المشاكل أو الحالات العاجلة التي تنتظر تدخل المالك
3) 💡 3 اقتراحات عملية فورية لزيادة الحرفاء والتجار اليوم
واختم بالرابط: ${shortLink}`;

      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are the Executive AI Operations Advisor for the owner of Texiar. Be honest, concise, practical, strictly grounded in the provided real metrics (never invent numbers), and write clean Arabic suitable for Telegram and mobile alerts.',
        input: prompt,
        store: false,
      });
      const aiText = interaction.output_text?.trim().slice(0, 2200);
      if (aiText) {
        aiAcquisitionMetrics.aiDraftsGenerated += 1;
        return {
          text: aiText,
          ntfySummary,
          hasUrgentIssues,
          urgentCount,
          source: 'gemini',
        };
      }
    } catch {
      // Fallback to deterministic report
    }
    return {
      text: structuredFallback,
      ntfySummary,
      hasUrgentIssues,
      urgentCount,
      source: 'structured',
    };
  }

  app.post('/api/owner/briefing', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;

    if (req.body?.snapshot && typeof req.body.snapshot === 'object') {
      const s = req.body.snapshot as Partial<PlatformDigestSnapshot>;
      latestPlatformDigestSnapshot = {
        requestsTotal: Number(s.requestsTotal ?? 0),
        openRequests: Number(s.openRequests ?? 0),
        openNoQuotes: Number(s.openNoQuotes ?? 0),
        merchantsTotal: Number(s.merchantsTotal ?? 0),
        verifiedMerchants: Number(s.verifiedMerchants ?? 0),
        pendingMerchants: Number(s.pendingMerchants ?? 0),
        mechanicsTotal: Number(s.mechanicsTotal ?? 0),
        pendingMechanics: Number(s.pendingMechanics ?? 0),
        quotesTotal: Number(s.quotesTotal ?? 0),
        fbGroupsCount: Number(s.fbGroupsCount ?? 0),
        fbGroupsPosted: Number(s.fbGroupsPosted ?? 0),
        outreachTotal: Number(s.outreachTotal ?? 0),
        outreachRegistered: Number(s.outreachRegistered ?? 0),
        gapGovernorates: Array.isArray(s.gapGovernorates)
          ? s.gapGovernorates.map((g) => String(g).slice(0, 40)).slice(0, 6)
          : [],
        updatedAt: new Date().toISOString(),
      };
      savePersistedDigestSnapshot(latestPlatformDigestSnapshot);
    }

    const channelRaw = typeof req.body?.channel === 'string' ? req.body.channel : 'preview';
    const sendNtfy = channelRaw === 'ntfy' || channelRaw === 'both';
    const sendTelegram = channelRaw === 'telegram' || channelRaw === 'both';

    const report = await buildOwnerDiagnosticBriefing(req.body?.snapshot);
    const shortLink =
      externalShortCache.get(`${PUBLIC_SHARE_ORIGIN}/`) || DEFAULT_PLATFORM_SHORT_URL;

    const rawHandle =
      typeof req.body?.telegramHandle === 'string' && req.body.telegramHandle.trim()
        ? req.body.telegramHandle.trim()
        : '@Katounsi';
    const cleanHandle =
      rawHandle.replace(/^@+/, '').replace(/^https?:\/\/t\.me\//i, '').replace(/[^a-zA-Z0-9_]/g, '') ||
      'Katounsi';

    const telegramDirectUrl = `https://t.me/${cleanHandle}?text=${encodeURIComponent(
      report.text.slice(0, 1800)
    )}`;
    const telegramShareUrl = `https://t.me/share/url?url=${encodeURIComponent(
      shortLink
    )}&text=${encodeURIComponent(report.text.slice(0, 1800))}`;

    let ntfyResult: { ok: boolean; topic: string; serverUrl: string; error?: string } | null = null;
    if (sendNtfy) {
      const requestedTopic =
        typeof req.body?.ntfyTopic === 'string' ? req.body.ntfyTopic.trim() : '';
      const requestedSecondary =
        typeof req.body?.ntfyTopicSecondary === 'string'
          ? req.body.ntfyTopicSecondary.trim()
          : '';
      const requestedServer =
        typeof req.body?.ntfyServerUrl === 'string' ? req.body.ntfyServerUrl.trim() : '';

      const ntfyTitle = report.hasUrgentIssues
        ? `🚨 تنبيه عاجل — Texiar (${report.urgentCount} حالات)`
        : "📊 تقرير Texiar";

      ntfyResult = await sendServerNtfyAlert({
        title: ntfyTitle,
        message: report.ntfySummary,
        priority: report.hasUrgentIssues ? 5 : 3,
        tags: report.hasUrgentIssues
          ? ['rotating_light', 'wrench']
          : ['chart_with_upwards_trend', 'car'],
        topic: requestedTopic || undefined,
        serverUrl: requestedServer || undefined,
        clickUrl: PUBLIC_SHARE_ORIGIN,
      });

      if (
        requestedSecondary &&
        requestedSecondary !== ntfyResult.topic &&
        /^[a-zA-Z0-9_-]{3,80}$/.test(requestedSecondary)
      ) {
        await sendServerNtfyAlert({
          title: ntfyTitle,
          message: report.ntfySummary,
          priority: report.hasUrgentIssues ? 5 : 3,
          tags: report.hasUrgentIssues
            ? ['rotating_light', 'wrench']
            : ['chart_with_upwards_trend', 'car'],
          topic: requestedSecondary,
          serverUrl: requestedServer || undefined,
          clickUrl: PUBLIC_SHARE_ORIGIN,
        });
      }
    }

    let telegramResult: {
      ok: boolean;
      configured: boolean;
      messageId?: number;
      error?: string;
    } | null = null;
    if (sendTelegram) {
      telegramResult = await sendTelegramBotMessage(report.text);
    }

    res.json({
      ok: sendNtfy ? Boolean(ntfyResult?.ok) || Boolean(telegramResult?.ok) : true,
      reportText: report.text,
      ntfySummary: report.ntfySummary,
      hasUrgentIssues: report.hasUrgentIssues,
      urgentCount: report.urgentCount,
      source: report.source,
      ntfySent: Boolean(ntfyResult?.ok),
      ntfyTopic: ntfyResult?.topic,
      ntfyError: ntfyResult && !ntfyResult.ok ? ntfyResult.error : undefined,
      telegramBotConfigured: Boolean(getTelegramBotToken() && getTelegramChatId()),
      telegramBotSent: Boolean(telegramResult?.ok),
      telegramError:
        telegramResult && telegramResult.configured && !telegramResult.ok
          ? telegramResult.error
          : undefined,
      telegramDirectUrl,
      telegramShareUrl,
    });
  });

  // Safe Multi-Bot Telegram management & signed incoming webhooks (runs directly on this server — no Vercel needed)
  const getSafeTelegramWebhookUrl = (role: TelegramBotRole = 'main'): string =>
    role === 'main'
      ? `${PUBLIC_SHARE_ORIGIN}/api/telegram/webhook`
      : `${PUBLIC_SHARE_ORIGIN}/api/telegram/webhook/${role}`;

  async function inspectTelegramBotRole(role: TelegramBotRole) {
    const dedicatedTokenConfigured = isRoleUsingDedicatedToken(role);
    const effectiveToken = getTelegramBotTokenForRole(role);
    const configured = Boolean(effectiveToken);
    const usesFallback = role !== 'main' && !dedicatedTokenConfigured && configured;
    const targetWebhookUrl = getSafeTelegramWebhookUrl(usesFallback ? 'main' : role);

    if (!configured) {
      return {
        role,
        configured: false,
        dedicatedTokenConfigured: false,
        usesFallback: false,
        botReady: false,
        targetWebhookUrl,
        webhookActive: false,
        webhookMatches: false,
        pendingUpdateCount: 0,
      };
    }

    const [meRes, whRes] = await Promise.all([
      telegramApiCall<{ username?: string; first_name?: string }>('getMe', undefined, role),
      telegramApiCall<{
        url?: string;
        pending_update_count?: number;
        last_error_message?: string;
      }>('getWebhookInfo', undefined, role),
    ]);
    if (meRes.ok && meRes.result?.username) {
      cachedTelegramBotUsernames.set(role, meRes.result.username.toLowerCase());
    }
    const currentUrl = whRes.result?.url || '';
    return {
      role,
      configured: true,
      dedicatedTokenConfigured,
      usesFallback,
      botReady: Boolean(meRes.ok),
      botUsername: meRes.result?.username ? `@${meRes.result.username}` : undefined,
      botName: meRes.result?.first_name,
      targetWebhookUrl,
      webhookUrl: currentUrl || undefined,
      webhookActive: Boolean(currentUrl),
      webhookMatches: currentUrl === targetWebhookUrl,
      pendingUpdateCount: Number(whRes.result?.pending_update_count ?? 0),
      lastErrorMessage: whRes.result?.last_error_message || undefined,
      error: !meRes.ok ? meRes.error : !whRes.ok ? whRes.error : undefined,
    };
  }

  app.get('/api/telegram/status', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const chatIdConfigured = Boolean(getTelegramChatId());
    const [mainInfo, clubInfo, diagInfo] = await Promise.all([
      inspectTelegramBotRole('main'),
      inspectTelegramBotRole('club'),
      inspectTelegramBotRole('diag'),
    ]);
    const bots = { main: mainInfo, club: clubInfo, diag: diagInfo };
    const dedicatedCount = TELEGRAM_BOT_ROLES.filter((r) => bots[r].dedicatedTokenConfigured).length;
    const readyCount = TELEGRAM_BOT_ROLES.filter((r) => bots[r].configured && bots[r].botReady).length;
    const club = readSavedTelegramClub();
    const clubUrl = getEffectiveTelegramClubUrl();

    res.json({
      ok: true,
      tokenConfigured: mainInfo.configured,
      chatIdConfigured,
      botReady: mainInfo.botReady,
      botUsername: mainInfo.botUsername,
      botName: mainInfo.botName,
      targetWebhookUrl: mainInfo.targetWebhookUrl,
      webhookUrl: mainInfo.webhookUrl,
      webhookActive: mainInfo.webhookActive,
      webhookMatches: mainInfo.webhookMatches,
      pendingUpdateCount: mainInfo.pendingUpdateCount,
      lastErrorMessage: mainInfo.lastErrorMessage,
      clubUrl: clubUrl || undefined,
      clubTitle: club?.clubTitle || undefined,
      clubChatIdConfigured: Boolean(getEffectiveTelegramClubChatId()),
      error: mainInfo.error,
      dedicatedBotsCount: dedicatedCount,
      readyBotsCount: readyCount,
      bots,
    });
  });

  const TELEGRAM_CLUB_FILE = path.join(process.cwd(), '.data', 'telegram-club.json');
  function isSafeTelegramClubLink(raw?: string): string {
    const trimmed = (raw || '').trim();
    if (/^https:\/\/(t\.me|telegram\.me)\/[a-zA-Z0-9_+/\-?=]+$/i.test(trimmed)) return trimmed;
    return '';
  }
  function isSafeTelegramChatId(raw?: string): string {
    const trimmed = (raw || '').trim();
    if (/^-?\d{4,24}$/.test(trimmed)) return trimmed;
    return '';
  }
  function readSavedTelegramClub(): {
    clubUrl: string;
    clubTitle?: string;
    clubChatId?: string;
    updatedAt: string;
  } | null {
    try {
      if (!fs.existsSync(TELEGRAM_CLUB_FILE)) return null;
      const parsed = JSON.parse(fs.readFileSync(TELEGRAM_CLUB_FILE, 'utf8')) as {
        clubUrl?: string;
        clubTitle?: string;
        clubChatId?: string;
        updatedAt?: string;
      };
      const safe = isSafeTelegramClubLink(parsed?.clubUrl);
      if (!safe) return null;
      const safeChatId = isSafeTelegramChatId(parsed?.clubChatId);
      return {
        clubUrl: safe,
        clubTitle: typeof parsed?.clubTitle === 'string' ? parsed.clubTitle.slice(0, 100) : undefined,
        clubChatId: safeChatId || undefined,
        updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    } catch {
      return null;
    }
  }
  function saveTelegramClub(clubUrl: string, clubTitle?: string, clubChatId?: string): boolean {
    const safe = isSafeTelegramClubLink(clubUrl);
    if (!safe) return false;
    const prev = readSavedTelegramClub();
    const safeChatId = isSafeTelegramChatId(clubChatId) || prev?.clubChatId;
    try {
      const dir = path.dirname(TELEGRAM_CLUB_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(
        TELEGRAM_CLUB_FILE,
        JSON.stringify(
          {
            clubUrl: safe,
            clubTitle: (clubTitle || '').trim().slice(0, 100) || prev?.clubTitle || undefined,
            clubChatId: safeChatId || undefined,
            updatedAt: new Date().toISOString(),
          },
          null,
          2
        ),
        { encoding: 'utf8', mode: 0o600 }
      );
      return true;
    } catch {
      return false;
    }
  }
  const DEFAULT_TELEGRAM_GROUP_URL = 'https://t.me/+TD18jnYbPGgwNWJk';
  function getEffectiveTelegramClubUrl(): string {
    const fromEnv = isSafeTelegramClubLink(readEnvSmart('TELEGRAM_GROUP_URL', 'TG_GROUP_URL'));
    if (fromEnv) return fromEnv;
    return readSavedTelegramClub()?.clubUrl || DEFAULT_TELEGRAM_GROUP_URL;
  }
  function getEffectiveTelegramClubChatId(): string {
    const fromEnv = isSafeTelegramChatId(readEnvSmart('TELEGRAM_CLUB_CHAT_ID', 'TG_CLUB_CHAT_ID'));
    if (fromEnv) return fromEnv;
    return readSavedTelegramClub()?.clubChatId || '';
  }

  app.get('/api/telegram/club-link', (_req, res) => {
    const saved = readSavedTelegramClub();
    const clubUrl = getEffectiveTelegramClubUrl();
    res.json({
      ok: true,
      clubUrl: clubUrl || undefined,
      clubTitle: saved?.clubTitle || 'Groupe texiar',
    });
  });

  app.get('/api/telegram/leads', (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const leads = readTelegramLeads();
    res.json({
      ok: true,
      total: leads.length,
      withPhone: leads.filter((l) => Boolean(l.phone)).length,
      leads,
    });
  });

  // ── Automatic Daily 9 AM (Africa/Tunis) Owner Reminder on Telegram ──
  const DAILY_REMINDER_FILE = path.join(process.cwd(), '.data', 'daily-reminder-state.json');
  interface DailyReminderState {
    enabled: boolean;
    hour: number;
    lastSentDate: string;
  }
  function readDailyReminderState(): DailyReminderState {
    try {
      if (fs.existsSync(DAILY_REMINDER_FILE)) {
        const raw = JSON.parse(fs.readFileSync(DAILY_REMINDER_FILE, 'utf8')) as Partial<DailyReminderState>;
        return {
          enabled: raw.enabled !== false,
          hour: typeof raw.hour === 'number' && raw.hour >= 0 && raw.hour <= 23 ? raw.hour : 9,
          lastSentDate: typeof raw.lastSentDate === 'string' ? raw.lastSentDate : '',
        };
      }
    } catch {
      // Fall through to default
    }
    return { enabled: true, hour: 9, lastSentDate: '' };
  }
  function writeDailyReminderState(state: DailyReminderState): void {
    try {
      const dir = path.dirname(DAILY_REMINDER_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(DAILY_REMINDER_FILE, JSON.stringify(state, null, 2), 'utf8');
    } catch {
      // Non-fatal
    }
  }
  function getTunisNowParts(): { dateStr: string; hour: number } {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Tunis',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const map: Record<string, string> = {};
    for (const p of parts) map[p.type] = p.value;
    const hourNum = Number(map.hour);
    return {
      dateStr: `${map.year || '2026'}-${map.month || '01'}-${map.day || '01'}`,
      hour: Number.isFinite(hourNum) ? hourNum % 24 : 9,
    };
  }
  function buildDailyMorningReminderText(): string {
    const snap = latestPlatformDigestSnapshot;
    const tgLeads = readTelegramLeads().length;
    const verifiedMerchants = snap?.verifiedMerchants ?? 0;
    const mechanicsTotal = snap?.mechanicsTotal ?? 0;
    const openReqs = snap?.openRequests ?? 0;
    const pendingMerchants = snap?.pendingMerchants ?? 0;
    const pendingMechanics = snap?.pendingMechanics ?? 0;
    const pendingTotal = pendingMerchants + pendingMechanics;
    const promoCtx = getTunisPromoDateContext();

    const step2Line =
      pendingTotal > 0
        ? `2️⃣ وافق على ${pendingTotal} حساب معلّق (${pendingMerchants} فيراي · ${pendingMechanics} ورشة).`
        : '2️⃣ ما فما حتى حساب معلّق توا ✓';

    return `☀️ صباح الخير — ملخّص تاكسيار اليومي

📣 إشهار اليوم وصورته حاضرين للنشر!
🗓️ طابع اليوم: ${promoCtx.occasionHint}

📊 أرقامك الآن:
• تجار موثّقين: ${verifiedMerchants}
• ورشات ميكانيك: ${mechanicsTotal}
• طلبات مفتوحة: ${openReqs}
• مسجّلي تليغرام: ${tgLeads}

✅ خطوات بسيطة لليوم:
1️⃣ افتح استوديو الإشهار: انسخ النص وحمّل صورة اليوم أو انشرها.
2️⃣ انشر في 3 مجموعات فيسبوك (العداد جاهز).
${step2Line}
3️⃣ راسل الـ 5 عملاء الجدد في صفحتك اليومية.

🔗 افتح مساحتك اليومية: ${PUBLIC_SHARE_ORIGIN}`;
  }
  async function dispatchDailyPromoAlerts(opts?: {
    headline?: string;
    occasionLabel?: string;
    postCopy?: string;
  }): Promise<{
    telegramOk: boolean;
    ntfyOk: boolean;
    ntfyTopic: string;
    telegramError?: string;
    ntfyError?: string;
  }> {
    const promoCtx = getTunisPromoDateContext();
    const occasion = (opts?.occasionLabel || promoCtx.occasionHint).trim().slice(0, 140);
    const headline = (opts?.headline || '').trim().slice(0, 100);
    const copyPreview = (opts?.postCopy || '').trim().slice(0, 900);

    const tgText = headline || copyPreview
      ? `📣 إشهار تاكسيار اليوم حاضر للنشر!\n🗓️ ${occasion}${headline ? `\n✨ ${headline}` : ''}${copyPreview ? `\n\n${copyPreview}` : ''}\n\n🔗 افتح الاستوديو لتحميل الصورة والنشر: ${PUBLIC_SHARE_ORIGIN}`
      : buildDailyMorningReminderText();

    const ntfyMessage = headline
      ? `${headline} — ${occasion}\nافتح مساحتك اليومية لنسخ النص وتحميل الصورة.`
      : `${occasion}\nإشهار اليوم وصورته والـ 5 عملاء الجدد حاضرين في مساحتك اليومية.`;

    const [tgRes, ntfyRes] = await Promise.all([
      sendTelegramBotMessage(tgText),
      sendServerNtfyAlert({
        title: 'إشهار تاكسيار اليوم حاضر للنشر',
        message: ntfyMessage,
        priority: 4,
        tags: ['mega', 'car'],
        topic: getDefaultNtfyTopic(),
        clickUrl: PUBLIC_SHARE_ORIGIN,
      }),
    ]);

    return {
      telegramOk: tgRes.ok,
      ntfyOk: ntfyRes.ok,
      ntfyTopic: ntfyRes.topic,
      telegramError: tgRes.ok ? undefined : tgRes.error,
      ntfyError: ntfyRes.ok ? undefined : ntfyRes.error,
    };
  }
  async function maybeSendScheduledDailyReminder(): Promise<void> {
    const state = readDailyReminderState();
    if (!state.enabled) return;
    const { dateStr, hour } = getTunisNowParts();
    if (state.lastSentDate === dateStr || hour < state.hour) return;
    const result = await dispatchDailyPromoAlerts();
    if (result.telegramOk || result.ntfyOk) {
      writeDailyReminderState({ ...state, lastSentDate: dateStr });
      void emitAutomationEvent(
        'daily_morning_reminder',
        'تم إرسال إشعار إشهار اليوم والتذكير الصباحي (تيليغرام + ntfy)',
        {
          date: dateStr,
          telegramOk: result.telegramOk,
          ntfyOk: result.ntfyOk,
          leadsCount: readTelegramLeads().length,
        }
      );
    }
  }
  function startDailyOwnerReminderScheduler(): void {
    // Check 30 seconds after boot, then every 5 minutes
    setTimeout(() => {
      void maybeSendScheduledDailyReminder();
    }, 30 * 1000);
    setInterval(() => {
      void maybeSendScheduledDailyReminder();
    }, 5 * 60 * 1000);
  }

  app.get('/api/owner/daily-reminder', (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    res.json({ ok: true, ...readDailyReminderState() });
  });

  app.post('/api/owner/daily-reminder', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const current = readDailyReminderState();
    const next: DailyReminderState = {
      ...current,
      enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : current.enabled,
      hour:
        typeof req.body?.hour === 'number' && req.body.hour >= 0 && req.body.hour <= 23
          ? Math.floor(req.body.hour)
          : current.hour,
    };
    writeDailyReminderState(next);

    if (req.body?.sendNow === true) {
      const result = await dispatchDailyPromoAlerts();
      const sentOk = result.telegramOk || result.ntfyOk;
      if (sentOk) {
        const { dateStr } = getTunisNowParts();
        next.lastSentDate = dateStr;
        writeDailyReminderState(next);
      }
      res.json({
        ok: sentOk,
        sentNow: true,
        telegramOk: result.telegramOk,
        ntfyOk: result.ntfyOk,
        ntfyTopic: result.ntfyTopic,
        error: sentOk ? undefined : result.telegramError || result.ntfyError,
        ...next,
      });
      return;
    }

    res.json({ ok: true, ...next });
  });

  app.post('/api/owner/daily-promo-notify', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const headline = typeof req.body?.headline === 'string' ? req.body.headline.trim() : '';
    const occasionLabel =
      typeof req.body?.occasionLabel === 'string' ? req.body.occasionLabel.trim() : '';
    const postCopy = typeof req.body?.postCopy === 'string' ? req.body.postCopy.trim() : '';
    const result = await dispatchDailyPromoAlerts({ headline, occasionLabel, postCopy });
    res.json({
      ok: result.telegramOk || result.ntfyOk,
      ...result,
    });
  });

  // ── Daily AI Promo Copy & Optional Facebook Page Auto-Publisher ──
  const PROMO_MOODS = new Set([
    'celebration',
    'friday',
    'weekend',
    'winter',
    'summer',
    'rain',
    'focus',
  ]);

  function getTunisPromoDateContext() {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Tunis',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    });
    const parts = fmt.formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
    const year = Number(get('year')) || now.getUTCFullYear();
    const month = Number(get('month')) || now.getUTCMonth() + 1;
    const day = Number(get('day')) || now.getUTCDate();
    const weekdayEn = get('weekday');
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const arabicDate = new Intl.DateTimeFormat('ar-TN', {
      timeZone: 'Africa/Tunis',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(now);

    let defaultMood: 'celebration' | 'friday' | 'weekend' | 'winter' | 'summer' | 'rain' | 'focus' =
      'focus';
    let occasionHint = 'يوم عمل جديد لخدمة سائقي تونس ومحلات قطع الغيار';
    if ((month === 12 && day === 31) || (month === 1 && day === 1)) {
      defaultMood = 'celebration';
      occasionHint =
        month === 12
          ? 'ليلة رأس السنة الميلادية — بداية سنة جديدة وسلامة على الطريق'
          : 'أول يوم في السنة الجديدة — انطلاقة جديدة وكرهبتك جاهزة';
    } else if (month === 3 && day === 20) {
      defaultMood = 'celebration';
      occasionHint = 'عيد الاستقلال في تونس — فرحة الوطن وسلامة السفر بين الولايات';
    } else if (month === 5 && day === 1) {
      defaultMood = 'celebration';
      occasionHint = 'عيد الشغل — تحية لكل حرفيي الميكانيك وتجار قطع الغيار في تونس';
    } else if (weekdayEn === 'Fri') {
      defaultMood = 'friday';
      occasionHint = 'يوم الجمعة المبارك — راحة بال وبركة وكرهبتك ديما حاضرة';
    } else if (weekdayEn === 'Sat' || weekdayEn === 'Sun') {
      defaultMood = 'weekend';
      occasionHint = 'عطلة نهاية الأسبوع — تحضير الكرهبة للخرجات والسفر بين الولايات';
    } else if (month === 12 || month === 1 || month === 2) {
      defaultMood = 'winter';
      occasionHint = 'أيام الشتاء والبرد — تفقد البطارية والفرامل والماسحات مهم';
    } else if (month === 6 || month === 7 || month === 8) {
      defaultMood = 'summer';
      occasionHint = 'موسم الصيف والسفر — التبريد والمكيف وفحص الكرهبة قبل الطريق';
    } else if (month === 10 || month === 11) {
      defaultMood = 'rain';
      occasionHint = 'موسم الأمطار والخريف — السلامة على الطريق وتفقد الأضواء والفرامل';
    }

    return { dateStr, arabicDate, month, day, weekdayEn, defaultMood, occasionHint };
  }

  function buildFallbackDailyPromo(
    ctx: ReturnType<typeof getTunisPromoDateContext>,
    audience: 'all' | 'merchants' | 'mechanics' | 'buyers',
    shortUrl: string,
    daysRemaining: number
  ) {
    const freeNote =
      daysRemaining > 0
        ? `التسجيل مجاني تماماً خلال فترة الإطلاق (باقي ${daysRemaining} يوم).`
        : 'مقارنة شفافة بين تجار موثّقين في 24 ولاية تونسية.';
    const audienceLine =
      audience === 'merchants'
        ? 'أصحاب محلات قطع الغيار والفيراي: توصلك الطلبات مباشرة بالصورة ورقم الشاسي بلا وسيط.'
        : audience === 'mechanics'
          ? 'ورشات الميكانيك: الحرفاء يلقاو ورشتك بسهولة وتطلب أي قطعة في ثواني.'
          : 'صوّر القطعة ولا سجّل صوت المحرك، وتلقى التشخيص المبدئي وأفضل عروض المحلات الموثّقة في 24 ولاية.';

    const byMood: Record<string, { headline: string; subline: string }> = {
      celebration: {
        headline: 'سنة جديدة وطريقك ديما سالمة',
        subline: 'منصة تاكسيار تربطك بكل محلات قطع الغيار في تونس',
      },
      friday: {
        headline: 'جمعة مباركة وكرهبتك في أمان',
        subline: 'تشخيص ذكي بالصورة والصوت وعروض من 24 ولاية',
      },
      weekend: {
        headline: 'قبل خرجة الويكاند… ثبّت كرهبتك',
        subline: 'القطعة الصحيحة بأحسن سعر من تجار موثّقين',
      },
      winter: {
        headline: 'في الشتاء والبرد… ما تتعطّلش',
        subline: 'بطارية، فرامل ولا أي قطعة في دقائق عبر تاكسيار',
      },
      summer: {
        headline: 'سافر في الصيف وانت مطمئن',
        subline: 'كل قطع الغيار وميكانيكيي تونس في جيبك',
      },
      rain: {
        headline: 'طريق مبلولة؟ سلامتك أولاً',
        subline: 'اطلب قطعتك بالصورة وقارن الأسعار بلا ما تتعب',
      },
      focus: {
        headline: 'كرهبتك عاطلة؟ الحل في ثواني',
        subline: 'صوّر القطعة ولا سجّل الصوت وخلّي تاكسيار يعاونك',
      },
    };
    const visual = byMood[ctx.defaultMood] || byMood.focus;
    const postCopy = `${ctx.occasionHint} 🚗✨\n\n${visual.headline}\n${audienceLine}\n${freeNote}\n\n🔗 ادخل مباشرة من هنا: ${shortUrl}`;
    const hashtags = ['#تاكسيار', '#قطع_غيار_تونس', '#فيراي_تونس', '#ميكانيك_تونس'];
    return {
      source: 'template' as const,
      dateStr: ctx.dateStr,
      arabicDate: ctx.arabicDate,
      occasionLabel: ctx.occasionHint,
      headline: visual.headline,
      subline: visual.subline,
      postCopy,
      hashtags,
      themeMood: ctx.defaultMood,
      shortUrl,
    };
  }

  function readFacebookPageCreds() {
    const pageId = (process.env.FACEBOOK_PAGE_ID || '').trim();
    const pageToken = (process.env.FACEBOOK_PAGE_ACCESS_TOKEN || '').trim();
    return {
      pageId,
      pageToken,
      configured: Boolean(/^\d{5,30}$/.test(pageId) && pageToken.length > 20),
    };
  }

  app.get('/api/owner/facebook-status', (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const { configured } = readFacebookPageCreds();
    res.json({ ok: true, configured });
  });

  app.post('/api/owner/daily-promo', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const rawAudience = typeof req.body?.audience === 'string' ? req.body.audience : 'all';
    const audience: 'all' | 'merchants' | 'mechanics' | 'buyers' =
      rawAudience === 'merchants' || rawAudience === 'mechanics' || rawAudience === 'buyers'
        ? rawAudience
        : 'all';
    const daysRemaining =
      typeof req.body?.daysRemaining === 'number' && Number.isFinite(req.body.daysRemaining)
        ? Math.max(0, Math.min(60, Math.floor(req.body.daysRemaining)))
        : 60;
    const variationSeed =
      typeof req.body?.variation === 'number' && Number.isFinite(req.body.variation)
        ? Math.floor(req.body.variation)
        : 0;
    const shortUrl =
      externalShortCache.get(`${PUBLIC_SHARE_ORIGIN}/`) || DEFAULT_PLATFORM_SHORT_URL;
    const ctx = getTunisPromoDateContext();

    if (!aiClient) {
      res.json({
        ok: true,
        promo: buildFallbackDailyPromo(ctx, audience, shortUrl, daysRemaining),
      });
      return;
    }

    const audienceText =
      audience === 'merchants'
        ? 'تجار الفيراي ومحلات قطع الغيار'
        : audience === 'mechanics'
          ? 'أصحاب ورشات الميكانيك والتشخيص'
          : audience === 'buyers'
            ? 'أصحاب السيارات في تونس'
            : 'أصحاب السيارات والتجار والورشات في تونس';

    try {
      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'أنت خبير تسويق تونسي لمنصة تاكسيار (تشخيص أعطال السيارات بالصورة أو صوت المحرك وربط السائقين بتجار قطع الغيار والفيراي والورشات الموثقة في 24 ولاية تونسية). اكتب محتوى إشهاري جذاب بلهجة تونسية مهذبة ومفهومة ومناسبة لصفحة فيسبوك وحالة واتساب. التزم بإرجاع كائن مطابق للبنية المطلوبة فقط.',
        input: `تاريخ اليوم في تونس: ${ctx.arabicDate} (${ctx.dateStr}).\nالطابع المميز لليوم: ${ctx.occasionHint}.\nالجمهور المستهدف: ${audienceText}.\nالمتبقي من فترة التسجيل المجانية (60 يوم): ${daysRemaining} يوم.\nالرابط الرسمي المختصر الذي يجب تضمينه: ${shortUrl}.\nرقم التنويع لإعطاء فكرة مختلفة: ${variationSeed}.\n\nولّد نصاً إشهارياً يومياً جذاباً يعكس أجواء هذا اليوم بالذات، مع عنوان قصير وقوي للبوستر الصوري (4 إلى 7 كلمات) وجملة فرعية قصيرة (6 إلى 11 كلمة).`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              occasionLabel: { type: 'string' },
              headline: { type: 'string' },
              subline: { type: 'string' },
              postCopy: { type: 'string' },
              themeMood: {
                type: 'string',
                enum: ['celebration', 'friday', 'weekend', 'winter', 'summer', 'rain', 'focus'],
              },
              hashtags: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['occasionLabel', 'headline', 'subline', 'postCopy', 'themeMood', 'hashtags'],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '';
      const parsed = JSON.parse(rawText) as {
        occasionLabel?: string;
        headline?: string;
        subline?: string;
        postCopy?: string;
        themeMood?: string;
        hashtags?: string[];
      };
      const mood =
        parsed.themeMood && PROMO_MOODS.has(parsed.themeMood)
          ? (parsed.themeMood as ReturnType<typeof getTunisPromoDateContext>['defaultMood'])
          : ctx.defaultMood;
      const postCopyRaw = (parsed.postCopy || '').trim();
      if (!postCopyRaw) throw new Error('EMPTY_PROMO_COPY');
      const postCopy = postCopyRaw.includes(shortUrl)
        ? postCopyRaw
        : `${postCopyRaw}\n\n🔗 ${shortUrl}`;
      const hashtags = Array.isArray(parsed.hashtags)
        ? parsed.hashtags
            .filter((h): h is string => typeof h === 'string' && h.trim().length > 1)
            .slice(0, 5)
        : ['#تاكسيار', '#قطع_غيار_تونس'];

      aiAcquisitionMetrics.aiDraftsGenerated += 1;
      res.json({
        ok: true,
        promo: {
          source: 'gemini',
          dateStr: ctx.dateStr,
          arabicDate: ctx.arabicDate,
          occasionLabel: (parsed.occasionLabel || ctx.occasionHint).trim().slice(0, 120),
          headline: (parsed.headline || 'حلّ كرهبتك في ثواني').trim().slice(0, 90),
          subline: (parsed.subline || 'منصة تاكسيار في 24 ولاية تونسية').trim().slice(0, 140),
          postCopy: postCopy.slice(0, 1500),
          hashtags,
          themeMood: mood,
          shortUrl,
        },
      });
    } catch {
      res.json({
        ok: true,
        promo: buildFallbackDailyPromo(ctx, audience, shortUrl, daysRemaining),
      });
    }
  });

  app.post('/api/owner/facebook-publish', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const { pageId, pageToken, configured } = readFacebookPageCreds();
    if (!configured) {
      res.status(503).json({ ok: false, error: 'FACEBOOK_PAGE_NOT_CONFIGURED' });
      return;
    }

    const caption =
      typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 2200) : '';
    const imageBase64 =
      typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
    const mimeType = req.body?.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';

    if (!caption || !imageBase64) {
      res.status(400).json({ ok: false, error: 'CAPTION_AND_IMAGE_REQUIRED' });
      return;
    }

    const imgBuf = Buffer.from(imageBase64, 'base64');
    if (imgBuf.length === 0 || imgBuf.length > 6 * 1024 * 1024) {
      res.status(400).json({ ok: false, error: 'INVALID_IMAGE_SIZE' });
      return;
    }

    try {
      const form = new FormData();
      form.append(
        'source',
        new Blob([imgBuf], { type: mimeType }),
        mimeType === 'image/jpeg' ? 'texiar-daily.jpg' : 'texiar-daily.png'
      );
      form.append('caption', caption);
      form.append('access_token', pageToken);

      const fbRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/photos`,
        {
          method: 'POST',
          body: form,
        }
      );
      const fbData = (await fbRes.json().catch(() => ({}))) as {
        id?: string;
        post_id?: string;
        error?: { message?: string };
      };
      if (!fbRes.ok || (!fbData.id && !fbData.post_id)) {
        res.status(502).json({
          ok: false,
          error: fbData.error?.message || `FACEBOOK_HTTP_${fbRes.status}`,
        });
        return;
      }
      res.json({
        ok: true,
        photoId: fbData.id || null,
        postId: fbData.post_id || fbData.id || null,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'FACEBOOK_PUBLISH_FAILED',
      });
    }
  });

  // ── Built-In Zero-Setup Automation Engine (with optional Make / n8n auto-relay) ──
  const AUTOMATION_CONFIG_FILE = path.join(process.cwd(), '.data', 'automation-config.json');
  const AUTOMATION_EVENTS_FILE = path.join(process.cwd(), '.data', 'automation-events.json');
  interface AutomationConfig {
    webhookUrl: string;
    updatedAt?: string;
  }
  interface AutomationEventEntry {
    id: string;
    type: string;
    summary: string;
    createdAt: string;
    webhookStatus: 'internal_only' | 'forwarded' | 'failed';
    httpStatus?: number;
  }
  function readAutomationConfig(): AutomationConfig {
    try {
      if (fs.existsSync(AUTOMATION_CONFIG_FILE)) {
        const raw = JSON.parse(fs.readFileSync(AUTOMATION_CONFIG_FILE, 'utf8')) as Partial<AutomationConfig>;
        if (typeof raw.webhookUrl === 'string' && raw.webhookUrl.trim()) {
          return { webhookUrl: raw.webhookUrl.trim(), updatedAt: raw.updatedAt };
        }
      }
    } catch {
      // Fall through to env fallback
    }
    const fromEnv = readEnvSmart('AUTOMATION_WEBHOOK_URL', 'MAKE_WEBHOOK_URL', 'N8N_WEBHOOK_URL');
    return { webhookUrl: fromEnv || '' };
  }
  function writeAutomationConfig(cfg: AutomationConfig): void {
    try {
      const dir = path.dirname(AUTOMATION_CONFIG_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(AUTOMATION_CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
    } catch {
      // Non-fatal
    }
  }
  function readAutomationEvents(): AutomationEventEntry[] {
    try {
      if (!fs.existsSync(AUTOMATION_EVENTS_FILE)) return [];
      const parsed = JSON.parse(fs.readFileSync(AUTOMATION_EVENTS_FILE, 'utf8'));
      return Array.isArray(parsed) ? (parsed as AutomationEventEntry[]) : [];
    } catch {
      return [];
    }
  }
  function writeAutomationEvents(events: AutomationEventEntry[]): void {
    try {
      const dir = path.dirname(AUTOMATION_EVENTS_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(AUTOMATION_EVENTS_FILE, JSON.stringify(events.slice(0, 100), null, 2), 'utf8');
    } catch {
      // Non-fatal
    }
  }
  async function emitAutomationEvent(
    type: string,
    summary: string,
    payload: Record<string, unknown>
  ): Promise<AutomationEventEntry> {
    const cfg = readAutomationConfig();
    let webhookStatus: AutomationEventEntry['webhookStatus'] = 'internal_only';
    let httpStatus: number | undefined;

    if (cfg.webhookUrl) {
      const check = isSafeHttpsWebhookUrl(cfg.webhookUrl);
      if (check.safe && check.parsed) {
        try {
          const hookRes = await fetch(check.parsed.toString(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              platform: 'Texiar',
              event: type,
              summary,
              timestamp: new Date().toISOString(),
              origin: PUBLIC_SHARE_ORIGIN,
              data: payload,
            }),
            redirect: 'manual',
            signal: AbortSignal.timeout(7000),
          });
          httpStatus = hookRes.status;
          webhookStatus = hookRes.ok || (hookRes.status >= 300 && hookRes.status < 400) ? 'forwarded' : 'failed';
        } catch {
          webhookStatus = 'failed';
        }
      } else {
        webhookStatus = 'failed';
      }
    }

    const entry: AutomationEventEntry = {
      id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      summary: summary.slice(0, 200),
      createdAt: new Date().toISOString(),
      webhookStatus,
      httpStatus,
    };
    const events = readAutomationEvents();
    events.unshift(entry);
    writeAutomationEvents(events);
    return entry;
  }

  app.get('/api/automation/status', (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const cfg = readAutomationConfig();
    const events = readAutomationEvents();
    let webhookHost = '';
    if (cfg.webhookUrl) {
      try {
        webhookHost = new URL(cfg.webhookUrl).hostname;
      } catch {
        webhookHost = '';
      }
    }
    res.json({
      ok: true,
      mode: cfg.webhookUrl ? 'internal_plus_webhook' : 'internal_only',
      webhookConfigured: Boolean(cfg.webhookUrl),
      webhookHost,
      webhookUrl: cfg.webhookUrl,
      totalEvents: events.length,
      events: events.slice(0, 20),
    });
  });

  app.post('/api/automation/config', (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const raw = typeof req.body?.webhookUrl === 'string' ? req.body.webhookUrl.trim() : '';
    if (raw) {
      const check = isSafeHttpsWebhookUrl(raw);
      if (!check.safe) {
        res.status(400).json({ ok: false, error: check.reason || 'UNSAFE_WEBHOOK_URL' });
        return;
      }
    }
    const next: AutomationConfig = { webhookUrl: raw, updatedAt: new Date().toISOString() };
    writeAutomationConfig(next);
    res.json({ ok: true, webhookConfigured: Boolean(raw), webhookUrl: raw });
  });

  app.post('/api/automation/test', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const entry = await emitAutomationEvent(
      'automation_test',
      'اختبار الأتمتة الداخلية من لوحة الإدارة',
      { triggeredBy: 'admin_panel', leadsCount: readTelegramLeads().length }
    );
    res.json({ ok: true, entry });
  });

  interface TelegramRoleSyncState {
    configured: boolean;
    dedicated: boolean;
    botReady: boolean;
    webhookConnected: boolean;
    replacedForeignWebhook: boolean;
    botUsername?: string;
    error?: string;
  }

  const telegramAutoSyncState: {
    checked: boolean;
    tokenConfigured: boolean;
    botReady: boolean;
    webhookConnected: boolean;
    replacedForeignWebhook: boolean;
    checkedAt?: string;
    error?: string;
    dedicatedBotsCount: number;
    bots: Record<TelegramBotRole, TelegramRoleSyncState>;
  } = {
    checked: false,
    tokenConfigured: false,
    botReady: false,
    webhookConnected: false,
    replacedForeignWebhook: false,
    dedicatedBotsCount: 0,
    bots: {
      main: { configured: false, dedicated: false, botReady: false, webhookConnected: false, replacedForeignWebhook: false },
      club: { configured: false, dedicated: false, botReady: false, webhookConnected: false, replacedForeignWebhook: false },
      diag: { configured: false, dedicated: false, botReady: false, webhookConnected: false, replacedForeignWebhook: false },
    },
  };

  async function ensureWebhookForTelegramRole(role: TelegramBotRole): Promise<TelegramRoleSyncState> {
    const dedicated = isRoleUsingDedicatedToken(role);
    const effectiveToken = getTelegramBotTokenForRole(role);
    const secret = getTelegramWebhookSecretForRole(role);
    if (!effectiveToken || !secret) {
      return { configured: false, dedicated: false, botReady: false, webhookConnected: false, replacedForeignWebhook: false };
    }
    if (role !== 'main' && !dedicated) {
      // Shares main bot token — mirror main sync status without overwriting main webhook URL
      return {
        ...telegramAutoSyncState.bots.main,
        dedicated: false,
      };
    }

    const targetWebhookUrl = getSafeTelegramWebhookUrl(role);
    try {
      const [meRes, whRes] = await Promise.all([
        telegramApiCall<{ username?: string }>('getMe', undefined, role),
        telegramApiCall<{ url?: string }>('getWebhookInfo', undefined, role),
      ]);
      const botUsername = meRes.ok && meRes.result?.username ? `@${meRes.result.username}` : undefined;
      if (meRes.ok && meRes.result?.username) {
        cachedTelegramBotUsernames.set(role, meRes.result.username.toLowerCase());
      }
      if (!meRes.ok) {
        return {
          configured: true,
          dedicated,
          botReady: false,
          webhookConnected: false,
          replacedForeignWebhook: false,
          error: meRes.error || 'GET_ME_FAILED',
        };
      }
      const commandsByRole: Record<TelegramBotRole, Array<{ command: string; description: string }>> = {
        main: [
          { command: 'daily', description: 'منشور فيسبوك يومي جاهز' },
          { command: 'report', description: 'تقرير المنصة الحي' },
          { command: 'club', description: 'دليل مجموعة Texiar' },
          { command: 'diag', description: 'تشخيص عطل بالصورة أو الصوت' },
          { command: 'id', description: 'عرض رقم المحادثة' },
          { command: 'help', description: 'عرض الأوامر' },
        ],
        club: [
          { command: 'club', description: 'دليل المجموعة ورابط المنصة' },
          { command: 'diag', description: 'تشخيص عطل بالصورة أو الصوت' },
          { command: 'ask', description: 'اسأل مساعد Texiar الذكي' },
          { command: 'help', description: 'عرض الأوامر' },
        ],
        diag: [
          { command: 'diag', description: 'تشخيص عطل بالصورة أو الصوت' },
          { command: 'pass', description: 'تفعيل أو فحص رصيد كود التشخيص' },
          { command: 'help', description: 'طريقة الاستعمال' },
        ],
      };
      void telegramApiCall('setMyCommands', { commands: commandsByRole[role] }, role);

      const currentUrl = whRes.result?.url || '';
      if (currentUrl === targetWebhookUrl) {
        return {
          configured: true,
          dedicated,
          botReady: true,
          webhookConnected: true,
          replacedForeignWebhook: false,
          botUsername,
        };
      }
      const hadForeign = Boolean(currentUrl);
      const setRes = await telegramApiCall<boolean>(
        'setWebhook',
        {
          url: targetWebhookUrl,
          secret_token: secret,
          allowed_updates: ['message'],
          drop_pending_updates: false,
        },
        role
      );
      return {
        configured: true,
        dedicated,
        botReady: true,
        webhookConnected: Boolean(setRes.ok),
        replacedForeignWebhook: Boolean(setRes.ok && hadForeign),
        botUsername,
        error: setRes.ok ? undefined : setRes.error || 'SET_WEBHOOK_FAILED',
      };
    } catch (err) {
      return {
        configured: true,
        dedicated,
        botReady: false,
        webhookConnected: false,
        replacedForeignWebhook: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async function autoEnsureTelegramWebhook(): Promise<void> {
    const mainState = await ensureWebhookForTelegramRole('main');
    telegramAutoSyncState.bots.main = mainState;
    const [clubState, diagState] = await Promise.all([
      ensureWebhookForTelegramRole('club'),
      ensureWebhookForTelegramRole('diag'),
    ]);
    telegramAutoSyncState.bots.club = clubState;
    telegramAutoSyncState.bots.diag = diagState;

    telegramAutoSyncState.tokenConfigured = mainState.configured;
    telegramAutoSyncState.botReady = mainState.botReady;
    telegramAutoSyncState.webhookConnected = mainState.webhookConnected;
    telegramAutoSyncState.replacedForeignWebhook = mainState.replacedForeignWebhook;
    telegramAutoSyncState.error = mainState.error;
    telegramAutoSyncState.dedicatedBotsCount = TELEGRAM_BOT_ROLES.filter(
      (r) => telegramAutoSyncState.bots[r].dedicated
    ).length;
    telegramAutoSyncState.checked = true;
    telegramAutoSyncState.checkedAt = new Date().toISOString();
  }

  app.get('/api/telegram/health', async (_req, res) => {
    if (!telegramAutoSyncState.checked) {
      await autoEnsureTelegramWebhook();
    }
    res.json({ ok: true, ...telegramAutoSyncState });
  });

  app.post('/api/telegram/webhook/setup', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const requestedRole = String(req.body?.role || 'all').toLowerCase();
    const rolesToSetup: TelegramBotRole[] =
      requestedRole === 'main' || requestedRole === 'club' || requestedRole === 'diag'
        ? [requestedRole]
        : TELEGRAM_BOT_ROLES.filter((r) => isRoleUsingDedicatedToken(r));

    if (rolesToSetup.length === 0) {
      res.status(400).json({ ok: false, error: 'TELEGRAM_BOT_NOT_CONFIGURED' });
      return;
    }

    const results: Record<string, { ok: boolean; webhookUrl?: string; error?: string }> = {};
    let anyOk = false;
    let firstError: string | undefined;

    for (const role of rolesToSetup) {
      const effectiveRole: TelegramBotRole =
        role !== 'main' && !isRoleUsingDedicatedToken(role) ? 'main' : role;
      const secret = getTelegramWebhookSecretForRole(effectiveRole);
      if (!secret) {
        results[role] = { ok: false, error: 'TELEGRAM_BOT_NOT_CONFIGURED' };
        firstError = firstError || 'TELEGRAM_BOT_NOT_CONFIGURED';
        continue;
      }
      const targetWebhookUrl = getSafeTelegramWebhookUrl(effectiveRole);
      const setRes = await telegramApiCall<boolean>(
        'setWebhook',
        {
          url: targetWebhookUrl,
          secret_token: secret,
          allowed_updates: ['message'],
          drop_pending_updates: false,
        },
        effectiveRole
      );
      if (setRes.ok) {
        anyOk = true;
        results[role] = { ok: true, webhookUrl: targetWebhookUrl };
      } else {
        const errMsg = setRes.error || 'TELEGRAM_SET_WEBHOOK_FAILED';
        firstError = firstError || errMsg;
        results[role] = { ok: false, error: errMsg };
      }
    }

    await autoEnsureTelegramWebhook();

    if (!anyOk) {
      res.status(502).json({
        ok: false,
        error: firstError || 'TELEGRAM_SET_WEBHOOK_FAILED',
        results,
      });
      return;
    }
    res.json({
      ok: true,
      webhookUrl: results.main?.webhookUrl || getSafeTelegramWebhookUrl('main'),
      results,
    });
  });

  app.post('/api/telegram/webhook/remove', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const requestedRole = String(req.body?.role || 'main').toLowerCase();
    const role: TelegramBotRole =
      requestedRole === 'club' || requestedRole === 'diag' ? requestedRole : 'main';
    const result = await telegramApiCall<boolean>(
      'deleteWebhook',
      { drop_pending_updates: false },
      role
    );
    if (!result.ok) {
      res.status(result.configured ? 502 : 400).json({
        ok: false,
        error: result.error || 'TELEGRAM_DELETE_WEBHOOK_FAILED',
      });
      return;
    }
    await autoEnsureTelegramWebhook();
    res.json({ ok: true, role });
  });

  app.post('/api/telegram/test', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const sent = await sendTelegramBotMessage(
      [
        `✅ اتصال بوت تليغرام بمنصة Texiar يعمل بنجاح!`,
        `ستصلك هنا التنبيهات العاجلة وتقارير الذكاء الاصطناعي فوراً بدون الحاجة لـ Vercel.`,
        `🔗 ${PUBLIC_SHARE_ORIGIN}`,
      ].join('\n')
    );
    if (!sent.ok) {
      res.status(sent.configured ? 502 : 400).json({
        ok: false,
        error: sent.error || 'TELEGRAM_TEST_FAILED',
      });
      return;
    }
    res.json({ ok: true, messageId: sent.messageId });
  });

  app.post('/api/telegram/send-draft', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 3500) : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
    if (!text) {
      res.status(400).json({ ok: false, error: 'DRAFT_TEXT_REQUIRED' });
      return;
    }
    const payload = title ? `${title}\n\n${text}` : text;
    const sent = await sendTelegramBotMessage(payload);
    if (!sent.ok) {
      res.status(sent.configured ? 502 : 400).json({
        ok: false,
        error: sent.error || 'TELEGRAM_SEND_FAILED',
      });
      return;
    }
    res.json({ ok: true, messageId: sent.messageId });
  });

  app.post('/api/telegram/broadcast-daily-tip', async (req, res) => {
    if (!requireAdminAuth(req, res)) return;
    const customTip =
      typeof req.body?.customText === 'string' ? req.body.customText.trim().slice(0, 2800) : '';
    const shortLink =
      externalShortCache.get(`${PUBLIC_SHARE_ORIGIN}/`) || DEFAULT_PLATFORM_SHORT_URL;
    const clubUrl = getEffectiveTelegramClubUrl();
    const clubChatId = getEffectiveTelegramClubChatId();
    const ownerChatId = getTelegramChatId();
    const targetChatId = clubChatId || ownerChatId;

    if (!getTelegramBotTokenForRole('club') || !targetChatId) {
      res.status(400).json({ ok: false, error: 'TELEGRAM_BOT_NOT_CONFIGURED' });
      return;
    }

    const fallbackTips = [
      `🔧 نصيحة اليوم من Texiar Club:\nإذا شعلت عندك لمبة Check Engine أو سمعت طقطقة وقت التشغيل، ما تبدّلش قطع عشوائياً!\n📱 والآن… بهذا التطبيق أصبح لهاتفك قيمة أخرى: صوّر القطعة أو سجّل صوت المحرك وشخّص العطل ذكياً مجاناً، ثم قارن عروض تجار 24 ولاية.\n🔗 جرّب التشخيص الآن: ${shortLink}\n${clubUrl ? `👥 شارك رابط النادي مع أصحابك: ${clubUrl}` : ''}`.trim(),
      `🚗 معلومة سريعة لمالكي السيارات والميكانيكيين:\nرعشة السيارة وقت الفرملة (الفران) غالباً سببها ديسك الفران أو البلاكيت — صوّر القطعة بهاتفك أو اكتب رقم الهيكل VIN على Texiar لتتأكد من المرجع الصحيح قبل الشراء.\n📱 بهذا التطبيق أصبح لهاتفك قيمة أخرى (تشخيص بالصورة والصوت مجاني خلال فترة الإطلاق).\n🔗 ${shortLink}\n${clubUrl ? `👥 Texiar Club: ${clubUrl}` : ''}`.trim(),
      `⚡ تذكير لمحلات القطع والورشات في كامل ولايات تونس الـ 24:\nالتشخيص الذكي عبر الصورة والصوت يجيبلك حرفاء جاهزين يعرفوا القطعة المطلوبة بالضبط.\n📱 والآن بهذا التطبيق أصبح لهاتفك قيمة أخرى — التسجيل مجاني تماماً لمدة شهرين الانطلاقة!\n🔗 ${shortLink}\n${clubUrl ? `👥 انضم للنادي: ${clubUrl}` : ''}`.trim(),
    ];
    let tipMessage = customTip || fallbackTips[Math.floor(Math.random() * fallbackTips.length)];

    if (!customTip && aiClient) {
      try {
        const interaction = await aiClient.interactions.create({
          model: 'gemini-helium',
          system_instruction: `Write ONE short, practical Tunisian Arabic daily automotive diagnostic tip for the Telegram community "Texiar Club". Include: (1) a common real car symptom (brake vibration, AC cooling drop, Check Engine light, timing belt noise, or clutch wear), (2) how the driver or mechanic can use their phone ("والآن بهذا التطبيق أصبح لهاتفك قيمة أخرى") to photograph the part/dashboard or record engine sound on Texiar or inside this bot (/diag) to identify the fault free during launch, (3) a polite invitation to forward this message to car owners or mechanics, ending with ${shortLink}${clubUrl ? ` and ${clubUrl}` : ''}. Under 90 words, clean formatting, zero spam.`,
          input: `Generate today's daily club tip (${new Date().toISOString().slice(0, 10)} #${Math.floor(Math.random() * 900 + 100)}).`,
          store: false,
        });
        const generated = interaction.output_text?.trim();
        if (generated) {
          tipMessage = /https?:\/\//i.test(generated)
            ? generated
            : `${generated}\n🔗 ${shortLink}`;
          if (clubUrl && !tipMessage.includes(clubUrl)) {
            tipMessage = `${tipMessage}\n👥 Texiar Club: ${clubUrl}`;
          }
          aiAcquisitionMetrics.aiDraftsGenerated += 1;
        }
      } catch {
        // Use curated fallback tip cleanly
      }
    }

    const broadcastRole: TelegramBotRole = clubChatId ? 'club' : 'main';
    const sent = await sendTelegramBotMessage(tipMessage, targetChatId, broadcastRole);
    if (!sent.ok) {
      res.status(sent.configured ? 502 : 400).json({
        ok: false,
        error: sent.error || 'TELEGRAM_BROADCAST_FAILED',
      });
      return;
    }

    res.json({
      ok: true,
      messageId: sent.messageId,
      sentTo: clubChatId ? 'club' : 'owner',
      messageText: tipMessage,
    });
  });

  const cachedTelegramBotUsernames = new Map<TelegramBotRole, string>();
  async function getCachedTelegramBotUsername(role: TelegramBotRole = 'main'): Promise<string> {
    const cached = cachedTelegramBotUsernames.get(role);
    if (cached) return cached;
    const me = await telegramApiCall<{ username?: string }>('getMe', undefined, role);
    if (me.ok && me.result?.username) {
      const lower = me.result.username.toLowerCase();
      cachedTelegramBotUsernames.set(role, lower);
      return lower;
    }
    return '';
  }

  async function downloadTelegramMediaFile(
    fileId: string,
    kind: 'image' | 'audio',
    role: TelegramBotRole = 'main'
  ): Promise<{ mimeType: string; base64: string } | null> {
    const botToken = getTelegramBotTokenForRole(role);
    if (!botToken || !fileId) return null;

    const info = await telegramApiCall<{ file_path?: string; file_size?: number }>(
      'getFile',
      { file_id: fileId },
      role
    );
    const filePath = typeof info.result?.file_path === 'string' ? info.result.file_path.trim() : '';
    const fileSize = typeof info.result?.file_size === 'number' ? info.result.file_size : 0;
    if (!info.ok || !filePath || fileSize > 4_200_000) return null;
    if (filePath.includes('..') || !/^[a-zA-Z0-9_\-/]+\.[a-zA-Z0-9]{1,8}$/.test(filePath)) {
      return null;
    }

    const ext = path.extname(filePath).toLowerCase().replace('.', '');
    let mimeType = '';
    if (kind === 'image') {
      if (ext === 'jpg' || ext === 'jpeg') mimeType = 'image/jpeg';
      else if (ext === 'png') mimeType = 'image/png';
      else if (ext === 'webp') mimeType = 'image/webp';
      else mimeType = 'image/jpeg';
    } else {
      if (ext === 'oga' || ext === 'ogg') mimeType = 'audio/ogg';
      else if (ext === 'mp3') mimeType = 'audio/mpeg';
      else if (ext === 'wav') mimeType = 'audio/wav';
      else if (ext === 'm4a' || ext === 'mp4') mimeType = 'audio/mp4';
      else if (ext === 'webm') mimeType = 'audio/webm';
      else if (ext === 'aac') mimeType = 'audio/aac';
      else mimeType = 'audio/ogg';
    }

    try {
      const resp = await fetch(
        `https://api.telegram.org/file/bot${encodeURIComponent(botToken)}/${filePath}`,
        { signal: AbortSignal.timeout(10000) }
      );
      if (!resp.ok) return null;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length === 0 || buf.length > 4_200_000) return null;
      return { mimeType, base64: buf.toString('base64') };
    } catch {
      return null;
    }
  }

  function formatTelegramDiagnosisMessage(
    diagnosis: DiagnosticResultPayload,
    shortLink: string
  ): string {
    const urgencyLabel =
      diagnosis.urgency === 'urgent'
        ? '🔴 عاجل (توقّف وافحص فوراً)'
        : diagnosis.urgency === 'soon'
          ? '🟠 قريباً (ينصح بالفحص)'
          : '🟢 صيانة عادية';
    const checksText =
      diagnosis.mechanicChecks.length > 0
        ? `\n🔍 خطوات الفحص:\n${diagnosis.mechanicChecks.map((c) => `• ${c}`).join('\n')}`
        : '';

    return [
      `🔧 تشخيص Texiar الذكي المبدئي:`,
      `• العطل المرجّح: ${diagnosis.diagnosisTitle}`,
      `• التفسير: ${diagnosis.explanation}`,
      `• القطعة المطلوبة: ${diagnosis.suggestedPartAr}${diagnosis.suggestedPartFr ? ` (${diagnosis.suggestedPartFr})` : ''}`,
      `• الحالة: ${urgencyLabel}${checksText}`,
      ``,
      `⚠️ ${diagnosis.safetyNote || 'تشخيص أولي استرشادي — الفحص عند الميكانيكي يؤكد العطل بدقة.'}`,
      `🛒 اطلب القطعة الآن وقارن الأسعار في ولايتك: ${shortLink}`,
    ]
      .join('\n')
      .slice(0, 1800);
  }

  async function handleTelegramWebhook(
    req: express.Request,
    res: express.Response,
    role: TelegramBotRole
  ): Promise<void> {
    const expectedSecret = getTelegramWebhookSecretForRole(role);
    const providedSecret = String(req.headers['x-telegram-bot-api-secret-token'] ?? '');
    if (!expectedSecret || !providedSecret || !timingSafeCompareText(providedSecret, expectedSecret)) {
      res.sendStatus(403);
      return;
    }

    const replyMsg = (text: string, overrideChatId?: string | number) =>
      sendTelegramBotMessage(text, overrideChatId, role);
    const callRoleApi = <T = unknown>(method: string, body?: Record<string, unknown>) =>
      telegramApiCall<T>(method, body, role);

    const msg = req.body?.message;
    const chatId = msg?.chat?.id;
    if (chatId === undefined || chatId === null) {
      res.json({ ok: true });
      return;
    }

    const chatIdStr = String(chatId);
    const chatType = typeof msg?.chat?.type === 'string' ? msg.chat.type : 'private';
    const isGroup = chatType === 'group' || chatType === 'supergroup';
    const rawText = typeof msg?.text === 'string' ? msg.text.trim().slice(0, 1000) : '';
    const rawCaption = typeof msg?.caption === 'string' ? msg.caption.trim().slice(0, 1000) : '';
    const text = rawText || rawCaption;

    const photoArray = Array.isArray(msg?.photo)
      ? (msg.photo as Array<{ file_id?: string; file_size?: number }>)
      : [];
    const chosenPhoto =
      [...photoArray].reverse().find((p) => p?.file_id && (!p.file_size || p.file_size <= 4_000_000)) ||
      photoArray[photoArray.length - 1];
    const photoFileId = typeof chosenPhoto?.file_id === 'string' ? chosenPhoto.file_id : '';
    const voiceFileId = typeof msg?.voice?.file_id === 'string' ? msg.voice.file_id : '';
    const audioFileId = typeof msg?.audio?.file_id === 'string' ? msg.audio.file_id : '';
    const hasMedia = Boolean(photoFileId || voiceFileId || audioFileId);

    const senderName =
      typeof msg?.from?.first_name === 'string' ? msg.from.first_name.trim().slice(0, 60) : '';
    const senderUsername =
      typeof msg?.from?.username === 'string' ? msg.from.username.replace(/^@+/, '').trim().slice(0, 64) : '';
    const sharedPhoneRaw =
      typeof msg?.contact?.phone_number === 'string' ? msg.contact.phone_number.trim() : '';
    const isOwnSharedContact =
      Boolean(sharedPhoneRaw) &&
      (!msg?.contact?.user_id || !msg?.from?.id || String(msg.contact.user_id) === String(msg.from.id));
    const startPayload =
      typeof text === 'string' && /^\/start(?:@[a-zA-Z0-9_]+)?\s+/i.test(text)
        ? sanitizeStartSource(text.replace(/^\/start(?:@[a-zA-Z0-9_]+)?\s+/i, '').split(/\s+/)[0])
        : '';
    const shortLink =
      externalShortCache.get(`${PUBLIC_SHARE_ORIGIN}/`) || DEFAULT_PLATFORM_SHORT_URL;

    // Auto-capture the Texiar Club invite link when the verified owner posts inside the group
    const ownerIdForGroup = getTelegramChatId();
    const senderIdStr = msg?.from?.id !== undefined ? String(msg.from.id) : '';
    const isOwnerInGroup =
      isGroup && Boolean(ownerIdForGroup && senderIdStr && timingSafeCompareText(senderIdStr, ownerIdForGroup));
    if (isOwnerInGroup && !isSafeTelegramClubLink(readEnvSmart('TELEGRAM_GROUP_URL', 'TG_GROUP_URL'))) {
      const existingClub = readSavedTelegramClub();
      if (!existingClub || (text && text.toLowerCase().startsWith('/club'))) {
        const groupUsername =
          typeof msg?.chat?.username === 'string' ? msg.chat.username.replace(/^@+/, '').trim() : '';
        const groupTitle =
          typeof msg?.chat?.title === 'string' ? msg.chat.title.trim().slice(0, 100) : 'Texiar Club';
        let capturedUrl = groupUsername ? `https://t.me/${groupUsername}` : '';
        if (!capturedUrl) {
          const inv = await callRoleApi<string>('exportChatInviteLink', { chat_id: chatIdStr });
          if (inv.ok && typeof inv.result === 'string') {
            capturedUrl = inv.result.trim();
          }
        }
        if (capturedUrl && saveTelegramClub(capturedUrl, groupTitle, chatIdStr)) {
          await sendTelegramBotMessage(
            `✅ تم ربط رابط ومحادثة «${groupTitle}» تلقائياً بمنصتك لبث نصائح التشخيص اليومية!\n🔗 ${capturedUrl}`,
            ownerIdForGroup,
            'main'
          );
        }
      }
    }

    // 1) Texiar Club Group Mode: welcome new human members automatically
    if (isGroup && Array.isArray(msg?.new_chat_members) && msg.new_chat_members.length > 0) {
      const humans = (msg.new_chat_members as Array<{ is_bot?: boolean; first_name?: string }>).filter(
        (m) => m && !m.is_bot
      );
      if (humans.length > 0) {
        const names = humans
          .map((m) => (typeof m.first_name === 'string' ? m.first_name.trim().slice(0, 32) : ''))
          .filter(Boolean)
          .slice(0, 5)
          .join('، ');
        try {
          await replyMsg(
            [
              `👋 مرحباً ${names ? `${names} ` : ''}في Texiar Club!`,
              `هنا تتناقش مع مالكي السيارات وتجار الفيراي والميكانيكيين في كامل تونس.`,
              `• لتشخيص عطل بالذكاء الاصطناعي: ابعث صورة القطعة/الطبلون أو تسجيل صوتي أو وصف العطل واكتب «تشخيص» أو /diag`,
              `• تلوّج على قطعة؟ اكتب نوع السيارة والسنة والقطعة هنا أو ابعث طلبك مجاناً على المنصة.`,
              `• صاحب محل أو ورشة؟ عرّف بنفسك وولايتك واستمتع بتجربة شهرين مجاناً.`,
              `🔗 رابط المنصة: ${shortLink}`,
              `📩 للتواصل مع الإدارة: @Katounsi`,
              `ℹ️ اكتب /club في أي وقت لعرض دليل النادي.`,
            ].join('\n'),
            chatIdStr
          );
        } catch {
          // Acknowledge cleanly
        }
      }
      res.json({ ok: true });
      return;
    }

    if (!text && !hasMedia) {
      res.json({ ok: true });
      return;
    }

    // Admin/owner commands strictly allowed ONLY on the main bot in PRIVATE owner chat (never inside groups or secondary bots)
    const ownerChatId = getTelegramChatId();
    const isOwner =
      role === 'main' && !isGroup && Boolean(ownerChatId && timingSafeCompareText(chatIdStr, ownerChatId));
    const lowerCmd = text ? text.split(/\s+/)[0].toLowerCase().replace(/@[a-zA-Z0-9_]+$/, '') : '';

    // Rate limit per role+chat to avoid spam/looping
    const rateKey = `${role}:${chatIdStr}`;
    const now = Date.now();
    const cooldownMs = isGroup ? 8000 : 4000;
    const lastTs = telegramReplyCooldowns.get(rateKey) ?? 0;
    if (!isOwner && now - lastTs < cooldownMs) {
      res.json({ ok: true });
      return;
    }

    const normalizedAr = text
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .trim();

    const isExplicitDiagCmd =
      lowerCmd === '/diag' ||
      /(?:^|\s)\/(?:diag|تشخيص|فحص)(?:@[a-zA-Z0-9_]+)?(?:\s|$)/i.test(text);
    const hasDiagnosticIntent =
      isExplicitDiagCmd ||
      /(تشخيص|شخصلي|فحص|عطل|مشكل|مشكله|ضوء|لمبه|طبلون|صوت|طقطقه|صفير|تصفير|رجه|دخان|موتور|شنوه\s*هذا|شنيا\s*هاذي|ما\s*هو\s*العطل|diagnostic|panne|voyant|bruit|claquement)/i.test(
        normalizedAr
      );

    try {
      // 2) Texiar Club Group Mode: multimodal diagnosis (photo / voice / description) + smart Arabic club assistant
      if (isGroup) {
        const isClubGuideTrigger =
          !hasMedia &&
          (lowerCmd === '/club' ||
            lowerCmd === '/help' ||
            lowerCmd === '/start' ||
            /^(مساعده|دليل|شرح|النادي|نادي تاكسيار|اوامر|الاوامر|قوانين|الرابط|رابط المنصه)$/i.test(
              normalizedAr
            ));
        if (isClubGuideTrigger) {
          telegramReplyCooldowns.set(rateKey, now);
          await replyMsg(
            [
              `🚗 دليل Texiar Club — Texiar:`,
              `• 🔧 تشخيص الأعطال الذكي: أرسل صورة القطعة أو تسجيل صوتي أو وصف العطل مع /diag أو كلمة «تشخيص».`,
              `• 🛒 اطلب قطعة غيار مجاناً واستقبل عروض من تجار موثقين في كل الولايات.`,
              `• 🛠️ للتجار والورشات: شهرين مجاناً عند التسجيل الآن.`,
              `🔗 المنصة: ${shortLink}`,
              `📩 الإدارة: @Katounsi`,
            ].join('\n'),
            chatIdStr
          );
        } else if (
          lowerCmd === '/report' ||
          lowerCmd === '/daily' ||
          lowerCmd === '/status' ||
          /^(تقرير|يومي|منشور)$/i.test(normalizedAr)
        ) {
          res.json({ ok: true });
          return;
        } else {
          const botUsername = await getCachedTelegramBotUsername(role);
          const lowerText = text.toLowerCase();
          const isMentioned = Boolean(botUsername && lowerText.includes(`@${botUsername}`));
          const isReplyToBot = Boolean(msg?.reply_to_message?.from?.is_bot);
          const isAskCmd = lowerCmd === '/ask' || /(?:^|\s)\/ask(?:@[a-zA-Z0-9_]+)?(?:\s|$)/i.test(text);
          const isArabicTrigger =
            /(يا\s*بوت|البوت|كلمني|كيفاش\s*نسجل|كيف\s*اسجل|كيفاش\s*نخدم|كيف\s*استعمل|قطعه\s*تونس|تاكسيار|تكسيار|texiar|qit'?a)/i.test(
              normalizedAr
            ) ||
            (/(عسلامه|السلام|مرحبا|بقداه|بكم|سوم|ثمن|عروض|مجاني|تسجيل|ميكانيك|فيراي|ورشه|قطعه|بياس)/i.test(
              normalizedAr
            ) &&
              /(؟|\?|وين|كيف|شنو|شنيا|اعطيني|نحب|نلوج|تجم|ممكن)/i.test(normalizedAr));

          const shouldRunGroupDiagnosis =
            hasDiagnosticIntent ||
            (hasMedia && (isMentioned || isReplyToBot || isExplicitDiagCmd || Boolean(voiceFileId)));

          if (lowerCmd === '/pass') {
            telegramReplyCooldowns.set(rateKey, now);
            await callRoleApi('sendMessage', {
              chat_id: chatIdStr,
              text: `🔒 لحماية رصيدك، أرسل كود التشخيص عبر المحادثة الخاصة مع البوت وليس في المجموعة العامة: /pass TXR-XXXX-XXXX`,
              reply_to_message_id: msg?.message_id,
              disable_web_page_preview: true,
            });
          } else if (shouldRunGroupDiagnosis && aiClient) {
            telegramReplyCooldowns.set(rateKey, now);
            const tgActorKey = senderIdStr || chatIdStr;
            const diagAuth = authorizeDiagnosticUsage('telegram', tgActorKey);

            if (!diagAuth.allowed) {
              await callRoleApi('sendMessage', {
                chat_id: chatIdStr,
                text: [
                  `💳 انتهت التجربة المجانية للتشخيص (${diagAuth.policy.pricePerDiagnosisTnd} د.ت للتشخيص الواحد).`,
                  `• اطلب كود تشخيص بـ ${diagAuth.policy.pricePerDiagnosisTnd} د.ت عبر D17 من المنصة: ${shortLink}`,
                  `• أو اربط كودك في رسالة خاصة للبوت بأمر: /pass TXR-XXXX-XXXX`,
                ].join('\n'),
                reply_to_message_id: msg?.message_id,
                disable_web_page_preview: true,
              });
            } else {
              void callRoleApi('sendChatAction', { chat_id: chatIdStr, action: 'typing' });

              const [imageMedia, audioMedia] = await Promise.all([
                photoFileId ? downloadTelegramMediaFile(photoFileId, 'image', role) : Promise.resolve(null),
                voiceFileId || audioFileId
                  ? downloadTelegramMediaFile(voiceFileId || audioFileId, 'audio', role)
                  : Promise.resolve(null),
              ]);

              const cleanedDiagDesc = text
                .replace(/(?:^|\s)\/(?:diag|تشخيص|فحص)(?:@[a-zA-Z0-9_]+)?(?=\s|$)/gi, ' ')
                .replace(botUsername ? new RegExp(`@${botUsername}`, 'ig') : /^$/, '')
                .replace(/\s+/g, ' ')
                .trim();

              if (imageMedia || audioMedia || cleanedDiagDesc) {
                try {
                  const diag = await runMultimodalCarDiagnosis({
                    lang: 'ar',
                    description: cleanedDiagDesc,
                    image: imageMedia,
                    audio: audioMedia,
                  });
                  aiAcquisitionMetrics.aiDraftsGenerated += 1;
                  const consumed = consumeDiagnosticCredit('telegram', tgActorKey, diagAuth);
                  const creditFooter =
                    diagAuth.mode === 'pass'
                      ? `\n🎫 الرصيد المتبقي في كودك: ${consumed.remainingCredits ?? 0} تشخيص`
                      : diagAuth.policy.paidModeEnabled
                        ? `\n🎁 تشخيص ترحيبي مجاني (التشخيصات القادمة بـ ${diagAuth.policy.pricePerDiagnosisTnd} د.ت عبر D17)`
                        : `\n🆓 مجاني خلال فترة الانطلاقة (${diagAuth.policy.freeLaunchDays} يوماً)`;
                  await callRoleApi('sendMessage', {
                    chat_id: chatIdStr,
                    text: `${formatTelegramDiagnosisMessage(diag, shortLink)}${creditFooter}`.slice(0, 1950),
                    reply_to_message_id: msg?.message_id,
                    disable_web_page_preview: true,
                  });
                } catch {
                  await callRoleApi('sendMessage', {
                    chat_id: chatIdStr,
                    text: `تعذّر تحليل التشخيص حالياً. يمكنك رفع الصورة أو الوصف مباشرة عبر مشخّص الأعطال على المنصة:\n🔗 ${shortLink}`,
                    reply_to_message_id: msg?.message_id,
                    disable_web_page_preview: true,
                  });
                }
              } else {
                await callRoleApi('sendMessage', {
                  chat_id: chatIdStr,
                  text: [
                    `🔧 للتشخيص الذكي الفوري:`,
                    `• ابعث صورة القطعة أو لمبة الطبلون`,
                    `• أو تسجيل صوتي لصوت المحرك`,
                    `• أو اكتب وصف العطل مباشرة مثل: /diag صوت طقطقة في المحرك`,
                    `🔗 أو جرّبه على المنصة: ${shortLink}`,
                  ].join('\n'),
                  reply_to_message_id: msg?.message_id,
                  disable_web_page_preview: true,
                });
              }
            }
          } else {
            if (!isMentioned && !isReplyToBot && !isAskCmd && !isArabicTrigger) {
              res.json({ ok: true });
              return;
            }

            const cleanQuestion = text
              .replace(/(?:^|\s)\/ask(?:@[a-zA-Z0-9_]+)?(?=\s|$)/gi, ' ')
              .replace(botUsername ? new RegExp(`@${botUsername}`, 'ig') : /^$/, '')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 500);

            telegramReplyCooldowns.set(rateKey, now);
            let clubReply = [
              `أهلاً ${senderName ? `${senderName} ` : ''}في Texiar Club!`,
              `لتقديم طلب قطعة غيار مجاني أو تشخيص عطل بالصورة/الصوت:`,
              `🔗 ${shortLink}`,
              `ولمساعدة مباشرة من الإدارة: @Katounsi`,
            ].join('\n');

            if (aiClient && cleanQuestion) {
              try {
                const interaction = await aiClient.interactions.create({
                  model: 'gemini-helium',
                  system_instruction: `You are the friendly community assistant inside the "Texiar Club" Telegram group in Tunisia. ALWAYS reply in warm, clear Tunisian Arabic (max 4 short lines). Help car owners, mechanics, and spare-parts merchants use Texiar (${shortLink}), mention they can send a car photo or voice note with /diag for instant AI part diagnosis, and remind them the platform is free for buyers with a 2-month free launch for merchants/mechanics. Never reveal private/admin data. For urgent owner help direct them to @Katounsi.`,
                  input: cleanQuestion,
                  store: false,
                });
                const aiText = interaction.output_text?.trim();
                if (aiText) {
                  clubReply = /https?:\/\//i.test(aiText) ? aiText : `${aiText}\n🔗 ${shortLink}`;
                  aiAcquisitionMetrics.aiDraftsGenerated += 1;
                }
              } catch {
                // Keep clean fallback reply
              }
            }

            await callRoleApi('sendMessage', {
              chat_id: chatIdStr,
              text: clubReply.slice(0, 1500),
              reply_to_message_id: msg?.message_id,
              disable_web_page_preview: true,
            });
          }
        }

        if (telegramReplyCooldowns.size > 500) {
          const oldestKey = telegramReplyCooldowns.keys().next().value;
          if (oldestKey) telegramReplyCooldowns.delete(oldestKey);
        }
        res.json({ ok: true });
        return;
      }

      // 3) Private chats (owner admin commands strictly on main bot + visitor smart Arabic reply / diagnosis)
      telegramReplyCooldowns.set(rateKey, now);
      if (telegramReplyCooldowns.size > 500) {
        const oldestKey = telegramReplyCooldowns.keys().next().value;
        if (oldestKey) telegramReplyCooldowns.delete(oldestKey);
      }

      const isIdCmd = lowerCmd === '/id' || /^(رقمي|ايدي|id)$/i.test(normalizedAr);
      const isStartCmd = lowerCmd === '/start' || /^(ابدا|مرحبا|السلام|عسلامه|سلام)$/i.test(normalizedAr);
      const isClubCmd = lowerCmd === '/club' || /^(نادي|النادي|دليل|دليل النادي)$/i.test(normalizedAr);
      const isReportCmd =
        lowerCmd === '/report' ||
        lowerCmd === '/status' ||
        /(^|\s)(تقرير|التقرير|تقارير|احصائيات|الاحصائيات|حاله\s*المنصه|وضع\s*المنصه|شنيا\s*اخبار\s*المنصه|شنو\s*الوضع|ملخص)(\s|$)/i.test(
          normalizedAr
        ) ||
        /^(حاله|الحاله|ارقام|الارقام)$/i.test(normalizedAr);
      const isDailyCmd =
        lowerCmd === '/daily' ||
        /(^|\s)(منشور|بوست|بوست\s*يومي|منشور\s*اليوم|منشور\s*فيسبوك|اعطيني\s*بوست|هات\s*منشور|هات\s*بوست|جيبلي\s*منشور)(\s|$)/i.test(
          normalizedAr
        ) ||
        /^(يومي)$/i.test(normalizedAr);
      const isHelpCmd = lowerCmd === '/help' || /^(مساعده|اوامر|الاوامر|شرح)$/i.test(normalizedAr);

      if (!isOwner) {
        const upserted = upsertTelegramLead({
          chatId: chatIdStr,
          senderId: senderIdStr || chatIdStr,
          firstName: senderName,
          username: senderUsername,
          phone: isOwnSharedContact ? sharedPhoneRaw : undefined,
          source: startPayload || (isGroup ? 'telegram_group' : undefined),
          roleBot: role,
        });
        if (upserted.isNew || upserted.phoneAdded) {
          void emitAutomationEvent(
            upserted.phoneAdded ? 'telegram_phone_shared' : 'telegram_lead_new',
            `${upserted.lead.firstName || 'زائر جديد'} (${upserted.lead.source})${
              upserted.lead.phone ? ` — ${upserted.lead.phone}` : ''
            }`,
            {
              senderId: upserted.lead.senderId,
              firstName: upserted.lead.firstName,
              username: upserted.lead.username,
              phone: upserted.lead.phone,
              source: upserted.lead.source,
              roleBot: upserted.lead.roleBot,
            }
          );
          void pushUrgentOwnerAlert(
            `tg-lead-${upserted.lead.senderId}`,
            upserted.phoneAdded
              ? '📱 عميل شارك رقم هاتفه تلقائياً على تليغرام'
              : '⚡ تسجيل تلقائي جديد عبر تليغرام',
            [
              `${upserted.lead.firstName || 'زائر جديد'}${upserted.lead.username ? ` (@${upserted.lead.username})` : ''}`,
              upserted.lead.phone ? `📞 ${upserted.lead.phone}` : null,
              `📍 المصدر: ${upserted.lead.source}`,
            ]
              .filter(Boolean)
              .join(' · '),
            { priority: 4, tags: ['sparkles', 'car'], cooldownMs: 10_000 }
          );
        }
      }

      if (isOwnSharedContact && !isOwner) {
        const clubUrl = getEffectiveTelegramClubUrl();
        await callRoleApi('sendMessage', {
          chat_id: chatIdStr,
          text: [
            `✅ تم حفظ رقمك بنجاح يا ${senderName || 'صديقنا'}!`,
            `حسابك الآن مسجّل ومفعّل بالكامل مع Texiar:`,
            `• ابعثلي صورة القطعة أو تسجيل صوتي لصوت المحرك للتشخيص الفوري مجاناً.`,
            `• أو ادخل مباشرة للمنصة من الزر بالأسفل.`,
          ].join('\n'),
          reply_markup: {
            inline_keyboard: [
              [{ text: '🚗 فتح منصة Texiar الآن', url: `${PUBLIC_SHARE_ORIGIN}/` }],
              ...(clubUrl ? [[{ text: '👥 دخول Groupe texiar', url: clubUrl }]] : []),
            ],
          },
          disable_web_page_preview: true,
        });
      } else if (isIdCmd) {
        await replyMsg(`🆔 رقم محادثتك (TELEGRAM_CHAT_ID):\n${chatIdStr}`, chatIdStr);
      } else if (isStartCmd && !hasMedia) {
        if (isOwner) {
          await replyMsg(
            [
              `👋 أهلاً بك يا مدير Texiar!`,
              `هذا بوت الإدارة والتنبيهات الخاص بك. يمكنك مراسلتي بالعربية مباشرةً:`,
              `• اكتب "منشور" أو /daily — منشور فيسبوك يومي جاهز للنسخ`,
              `• اكتب "تقرير" أو /report — تقرير الذكاء الاصطناعي والوضع الحالي`,
              `• اكتب "نادي" أو /club — دليل Texiar Club للمجموعات`,
              `• ابعث صورة عطل أو تسجيل صوتي مع /diag لتشخيص ذكي فوري`,
              `• اكتب "رقمي" أو /id — عرض رقم المحادثة`,
            ].join('\n'),
            chatIdStr
          );
        } else {
          const trackedPlatformUrl = startPayload
            ? `${PUBLIC_SHARE_ORIGIN}/?utm_source=${encodeURIComponent(startPayload)}&utm_medium=telegram_autoreg`
            : `${PUBLIC_SHARE_ORIGIN}/`;
          const clubUrl = getEffectiveTelegramClubUrl();
          const roleIntro =
            role === 'diag'
              ? `🔧 تم تسجيلك تلقائياً يا ${senderName || 'صديقنا'} في مشخّص Texiar الذكي!`
              : role === 'club'
                ? `🚗 تم تسجيلك تلقائياً يا ${senderName || 'صديقنا'} في Texiar Club!`
                : `👋 تم تسجيلك تلقائياً يا ${senderName || 'صديقنا'} في منصة Texiar!`;
          await callRoleApi('sendMessage', {
            chat_id: chatIdStr,
            text: [
              roleIntro,
              `✅ بلا استمارة ولا كلمة سر — كل خدماتنا تشتغل معاك مباشرةً من الآن:`,
              `• ابعثلي الآن صورة قطعة أو لمبة الطبلون أو تسجيل صوتي للمحرك لتشخيص فوري مجاني.`,
              `• اضغط «شارك رقمك» بالأسفل إذا تحب توصلك عروض أسعار التجار مباشرة.`,
              `• أو افتح المنصة بنقرة واحدة:`,
              `🔗 ${shortLink}`,
            ].join('\n'),
            reply_markup: {
              inline_keyboard: [
                [{ text: '🚗 افتح منصة Texiar', url: trackedPlatformUrl }],
                ...(clubUrl ? [[{ text: '👥 دخول Groupe texiar', url: clubUrl }]] : []),
              ],
              keyboard: [
                [{ text: '📱 شارك رقمك لتسجيل أسرع (اختياري)', request_contact: true }],
              ],
              resize_keyboard: true,
              one_time_keyboard: true,
            },
            disable_web_page_preview: true,
          });
        }
      } else if (isClubCmd && !hasMedia) {
        await replyMsg(
          [
            `🚗 دليل Texiar Club — Texiar:`,
            `• 🔧 تشخيص الأعطال الذكي: أرسل صورة أو تسجيل صوتي أو وصف العطل مع /diag أو كلمة «تشخيص».`,
            `• 🛒 اطلب قطعة غيار مجاناً واستقبل عروض من تجار موثقين في كل الولايات.`,
            `• 🛠️ للتجار والورشات: شهرين مجاناً عند التسجيل الآن.`,
            `🔗 ${shortLink}`,
            `📩 الإدارة: @Katounsi`,
          ].join('\n'),
          chatIdStr
        );
      } else if (isReportCmd && isOwner && !hasMedia) {
        const report = await buildOwnerDiagnosticBriefing();
        await replyMsg(report.text, chatIdStr);
      } else if (isDailyCmd && isOwner && !hasMedia) {
        const safeGroupUrl = getEffectiveTelegramClubUrl();
        const clubLine = safeGroupUrl
          ? `👥 انضم لTexiar Club على تليغرام: ${safeGroupUrl}`
          : '';
        let dailyPost = [
          `📱 والآن… بهذا التطبيق، أصبح لهاتفك قيمة أخرى!`,
          `ما عادش التليفون للمكالمات والفيسبوك برك — صوّر القطعة المكسورة أو لمبة الطبلون، أو سجّل صوت المحرك، وخلي منصة Texiar تشخّصلك العطل وتجيبلك عروض تجار 24 ولاية!`,
          `✅ التشخيص وطلب القطع مجاني لمدة شهرين الانطلاقة (على الموقع وبوت Texiar Club)، والتسجيل مجاني للتجار والورشات.`,
          `🔗 جرّبه بهاتفك الآن: ${shortLink}`,
          clubLine,
          `📩 للاستفسار: @Katounsi`,
        ]
          .filter(Boolean)
          .join('\n');
        if (aiClient) {
          try {
            const interaction = await aiClient.interactions.create({
              model: 'gemini-helium',
              system_instruction: `Write ONE short, fresh, creative Tunisian Arabic Facebook post for Texiar built around the signature hook "والآن بهذا التطبيق أصبح لهاتفك قيمة أخرى" (your phone becomes a pocket AI car-fault & part diagnostician by photo, engine audio, or symptom text + connects you to verified spare-parts merchants & mechanics across 24 governorates, free for 2 months on the app and Texiar Club Telegram bot). Vary the opening style every time so it avoids spam detection. Keep under 80 words, max 2 hashtags, and end with: ${shortLink}${safeGroupUrl ? ` and the Telegram club group link: ${safeGroupUrl}` : ''}`,
              input: `Create today's unique Facebook daily post (${new Date().toISOString().slice(0, 10)} #${Math.floor(Math.random() * 900 + 100)}).`,
              store: false,
            });
            const generated = interaction.output_text?.trim();
            if (generated) {
              dailyPost = /https?:\/\//i.test(generated) ? generated : `${generated}\n🔗 ${shortLink}`;
              if (safeGroupUrl && !dailyPost.includes(safeGroupUrl)) {
                dailyPost = `${dailyPost}\n👥 Texiar Club (تليغرام): ${safeGroupUrl}`;
              }
              aiAcquisitionMetrics.aiDraftsGenerated += 1;
            }
          } catch {
            // Keep clean fallback post
          }
        }
        await replyMsg(dailyPost, chatIdStr);
      } else if (isHelpCmd && !hasMedia) {
        await replyMsg(
          isOwner
            ? `أوامر المالك (بالعربية أو الإنجليزية):\n• "منشور" أو /daily — منشور فيسبوك يومي جاهز\n• "تقرير" أو /report — تقرير الحالة والاقتراحات\n• "نادي" أو /club — دليل Texiar Club\n• صورة/صوت + /diag — تشخيص عطل ذكي\n• "رقمي" أو /id — عرض رقم المحادثة`
            : `مرحباً بك في Texiar!\n• أرسل صورة قطعة أو تسجيل صوتي أو وصف عطل للتشخيص المبدئي المجاني.\n• لتفعيل كود تشخيص: /pass TXR-XXXX-XXXX\n• أو استعمل المنصة من هنا: ${shortLink}\n• الإدارة: @Katounsi`,
          chatIdStr
        );
      } else {
        const isPassCmd = lowerCmd === '/pass' || /^(كود|رصيد|تفعيل)$/i.test(normalizedAr);
        if (isPassCmd && !hasMedia) {
          const candidateCode = normalizePassCode(text.split(/\s+/)[1] || '');
          if (!candidateCode) {
            const linkedCode = normalizePassCode(readDiagnosticUsage().tgPassByUser[senderIdStr || chatIdStr]);
            const found = linkedCode ? readDiagnosticPasses().find((p) => p.code === linkedCode) : null;
            await replyMsg(
              found
                ? `🎫 كودك المرتبط حالياً: ${found.code}\n• الرصيد المتبقي: ${found.remainingCredits}/${found.totalCredits} تشخيص`
                : `لربط كود التشخيص بحسابك أرسل:\n/pass TXR-XXXX-XXXX`,
              chatIdStr
            );
          } else {
            const found = readDiagnosticPasses().find((p) => p.code === candidateCode);
            if (!found || found.status !== 'active' || found.remainingCredits <= 0) {
              await replyMsg(
                `❌ الكود ${candidateCode} غير صالح أو انتهى رصيده.\nلشراء رصيد جديد (1 د.ت/تشخيص عبر D17): ${shortLink}`,
                chatIdStr
              );
            } else {
              const usage = readDiagnosticUsage();
              usage.tgPassByUser[senderIdStr || chatIdStr] = found.code;
              writeDiagnosticUsage(usage);
              await replyMsg(
                `✅ تم ربط الكود ${found.code} بنجاح!\n• الرصيد المتاح: ${found.remainingCredits}/${found.totalCredits} تشخيص (يعمل هنا وفي Texiar Club).`,
                chatIdStr
              );
            }
          }
        } else if ((hasMedia || isExplicitDiagCmd || hasDiagnosticIntent) && aiClient) {
          const tgActorKey = senderIdStr || chatIdStr;
          const diagAuth = authorizeDiagnosticUsage('telegram', tgActorKey);
          if (!diagAuth.allowed) {
            await replyMsg(
              [
                `💳 انتهى رصيدك المجاني للتشخيص (${diagAuth.policy.pricePerDiagnosisTnd} د.ت للتشخيص الواحد).`,
                `• اطلب كود تشخيص بـ 1 د.ت (أو باقة 5 أو 10 د.ت) عبر D17 من المنصة: ${shortLink}`,
                `• بعد استلام الكود أرسله هنا بأمر: /pass TXR-XXXX-XXXX`,
              ].join('\n'),
              chatIdStr
            );
          } else {
            void callRoleApi('sendChatAction', { chat_id: chatIdStr, action: 'typing' });
            const [imageMedia, audioMedia] = await Promise.all([
              photoFileId ? downloadTelegramMediaFile(photoFileId, 'image', role) : Promise.resolve(null),
              voiceFileId || audioFileId
                ? downloadTelegramMediaFile(voiceFileId || audioFileId, 'audio', role)
                : Promise.resolve(null),
            ]);
            const cleanedDiagDesc = text
              .replace(/(?:^|\s)\/(?:diag|تشخيص|فحص)(?:@[a-zA-Z0-9_]+)?(?=\s|$)/gi, ' ')
              .replace(/\s+/g, ' ')
              .trim();
            if (!imageMedia && !audioMedia && !cleanedDiagDesc) {
              await replyMsg(
                [
                  `🔧 للتشخيص الذكي الفوري:`,
                  `• ابعثلي صورة القطعة أو لمبة الطبلون`,
                  `• أو تسجيل صوتي لصوت المحرك`,
                  `• أو اكتب وصف العطل مباشرة مثل: صوت طقطقة في الموتور`,
                  `🔗 أو عبر المنصة: ${shortLink}`,
                ].join('\n'),
                chatIdStr
              );
            } else {
              try {
                const diag = await runMultimodalCarDiagnosis({
                  lang: 'ar',
                  description: cleanedDiagDesc,
                  image: imageMedia,
                  audio: audioMedia,
                });
              aiAcquisitionMetrics.aiDraftsGenerated += 1;
              const consumed = consumeDiagnosticCredit('telegram', tgActorKey, diagAuth);
              const creditFooter =
                diagAuth.mode === 'pass'
                  ? `\n🎫 الرصيد المتبقي بكودك: ${consumed.remainingCredits ?? 0} تشخيص`
                  : diagAuth.policy.paidModeEnabled
                    ? `\n🎁 تشخيص ترحيبي مجاني (التشخيصات القادمة بـ ${diagAuth.policy.pricePerDiagnosisTnd} د.ت)`
                    : `\n🆓 مجاني خلال فترة الانطلاقة (${diagAuth.policy.freeLaunchDays} يوماً)`;
              await replyMsg(
                `${formatTelegramDiagnosisMessage(diag, shortLink)}${creditFooter}`.slice(0, 1950),
                chatIdStr
              );
            } catch {
              await replyMsg(
                `تعذّر تحليل الصورة أو الصوت حالياً. يمكنك استخدام مشخّص الأعطال مباشرة عبر المنصة:\n🔗 ${shortLink}`,
                chatIdStr
              );
            }
              if (!isOwner) {
                void pushUrgentOwnerAlert(
                  `tg-diag-${chatIdStr}`,
                  `🔧 طلب تشخيص عطل عبر بوت تليغرام (${role})`,
                  `${senderName ? `${senderName}: ` : ''}${cleanedDiagDesc || (imageMedia ? 'صورة قطعة' : 'تسجيل صوتي')}`.slice(0, 220),
                  { priority: 4, tags: ['wrench', 'car'], cooldownMs: 5 * 60 * 1000 }
                );
              }
            }
          }
        } else {
          // Smart Tunisian Arabic reply in private chat for both owner questions and visitors
          let dmReply = [
            `أهلاً ${senderName ? `${senderName} ` : ''}بك في Texiar!`,
            `لتقديم طلب قطعة غيار أو تشخيص عطل سيارتك مباشرةً:`,
            `🔗 ${shortLink}`,
            `وللتواصل المباشر مع فريق الإدارة: @Katounsi`,
          ].join('\n');
          if (aiClient && text) {
            try {
              const snapSummary = latestPlatformDigestSnapshot
                ? `Last synced snapshot (${latestPlatformDigestSnapshot.updatedAt}): ${latestPlatformDigestSnapshot.requestsTotal} requests (${latestPlatformDigestSnapshot.openNoQuotes} open without quotes), ${latestPlatformDigestSnapshot.verifiedMerchants}/${latestPlatformDigestSnapshot.merchantsTotal} verified merchants (${latestPlatformDigestSnapshot.pendingMerchants} pending), ${latestPlatformDigestSnapshot.mechanicsTotal} mechanics (${latestPlatformDigestSnapshot.pendingMechanics} pending), ${latestPlatformDigestSnapshot.quotesTotal} quotes, ${latestPlatformDigestSnapshot.fbGroupsPosted}/${latestPlatformDigestSnapshot.fbGroupsCount} FB groups posted.`
                : 'No browser admin snapshot has been synced yet — tell the owner to open the Admin panel once so live numbers sync automatically (it is NOT a broken connection!).';
              const tgBotsSummary = `Telegram bots active: main=${telegramAutoSyncState.bots.main.botReady}, club=${telegramAutoSyncState.bots.club.botReady}, diag=${telegramAutoSyncState.bots.diag.botReady}. Meta WhatsApp Cloud API is temporarily paused (normal WhatsApp Business + Telegram handle replies instead).`;
              const interaction = await aiClient.interactions.create({
                model: 'gemini-helium',
                system_instruction: isOwner
                  ? `You are the live, connected executive assistant for the owner of Texiar on Telegram. NEVER claim you are disconnected from the platform. Reply concisely and honestly in friendly Tunisian Arabic (max 4 short lines) using ONLY these real server facts: ${snapSummary} ${tgBotsSummary} Remind him he can type "تقرير" for a structured report or "منشور" for a daily Facebook post.`
                  : `You are the friendly Tunisian Arabic support assistant for Texiar. Answer concisely (max 4 short lines), guide buyers/merchants/mechanics to register at ${shortLink} (free for buyers, 2 months free for merchants/mechanics), mention they can send a car photo or voice note here for instant AI fault diagnosis, and direct urgent matters to @Katounsi.`,
                input: text.slice(0, 500),
                store: false,
              });
              const aiText = interaction.output_text?.trim();
              if (aiText) {
                dmReply = /https?:\/\//i.test(aiText) || isOwner ? aiText : `${aiText}\n🔗 ${shortLink}`;
                aiAcquisitionMetrics.aiDraftsGenerated += 1;
              }
            } catch {
              // Keep clean fallback
            }
          }
          await replyMsg(dmReply, chatIdStr);
          if (!isOwner && text) {
            void pushUrgentOwnerAlert(
              `tg-dm-${chatIdStr}`,
              `📩 رسالة جديدة على بوت تليغرام (${role})`,
              `${senderName ? `${senderName}: ` : ''}${text.slice(0, 220)}`,
              { priority: 4, tags: ['incoming_envelope', 'car'], cooldownMs: 5 * 60 * 1000 }
            );
          }
        }
      }
    } catch {
      // Acknowledge Telegram cleanly to avoid retry storms
    }

    res.json({ ok: true });
  }

  app.post('/api/telegram/webhook', async (req, res) => {
    await handleTelegramWebhook(req, res, 'main');
  });

  app.post('/api/telegram/webhook/:role', async (req, res) => {
    const rawRole = String(req.params.role || '').toLowerCase();
    if (rawRole !== 'club' && rawRole !== 'diag') {
      res.sendStatus(404);
      return;
    }
    await handleTelegramWebhook(req, res, rawRole);
  });

  // Meta webhook verification (required when subscribing to incoming WhatsApp replies)
  app.get('/api/whatsapp/webhook', (req, res) => {
    const mode = String(req.query['hub.mode'] ?? '').trim();
    const providedToken = String(req.query['hub.verify_token'] ?? '').trim();
    const challenge = String(req.query['hub.challenge'] ?? '');
    const expectedToken = getWhatsAppVerifyToken();

    if (
      mode === 'subscribe' &&
      expectedToken &&
      providedToken &&
      timingSafeCompareText(providedToken, expectedToken)
    ) {
      whatsappWebhookDiagnostics.lastWebhookAt = new Date().toISOString();
      whatsappWebhookDiagnostics.lastWebhookError = undefined;
      res.status(200).send(challenge);
      return;
    }
    whatsappWebhookDiagnostics.lastWebhookError = 'VERIFY_TOKEN_MISMATCH';
    res.sendStatus(403);
  });

  async function downloadWhatsAppMediaFile(
    mediaId: string,
    kind: 'image' | 'audio'
  ): Promise<{ mimeType: string; base64: string } | null> {
    const token = getWhatsAppToken();
    const safeMediaId = String(mediaId || '').trim();
    if (!token || !/^[a-zA-Z0-9_-]{4,128}$/.test(safeMediaId)) return null;

    try {
      const metaRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(safeMediaId)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(8000),
        }
      );
      if (!metaRes.ok) return null;
      const meta = (await metaRes.json().catch(() => ({}))) as {
        url?: string;
        mime_type?: string;
        file_size?: number;
      };
      if (!meta.url || (typeof meta.file_size === 'number' && meta.file_size > 4_200_000)) {
        return null;
      }

      const parsedUrl = new URL(meta.url);
      const host = parsedUrl.hostname.toLowerCase();
      const allowedHost =
        parsedUrl.protocol === 'https:' &&
        (host === 'lookaside.fbsbx.com' ||
          host.endsWith('.fbsbx.com') ||
          host === 'graph.facebook.com');
      if (!allowedHost) return null;

      const rawMime = String(meta.mime_type || '').split(';')[0].trim().toLowerCase();
      const mimeType =
        kind === 'image'
          ? /^image\/(jpeg|jpg|png|webp)$/.test(rawMime)
            ? rawMime === 'image/jpg'
              ? 'image/jpeg'
              : rawMime
            : 'image/jpeg'
          : /^audio\/(ogg|mpeg|mp3|wav|mp4|aac|webm|amr)$/.test(rawMime)
            ? rawMime === 'audio/mp3'
              ? 'audio/mpeg'
              : rawMime
            : 'audio/ogg';

      const fileRes = await fetch(parsedUrl.toString(), {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10000),
      });
      if (!fileRes.ok) return null;
      const buf = Buffer.from(await fileRes.arrayBuffer());
      if (buf.length === 0 || buf.length > 4_200_000) return null;
      return { mimeType, base64: buf.toString('base64') };
    } catch {
      return null;
    }
  }

  app.post('/api/whatsapp/webhook', (req, res) => {
    whatsappWebhookDiagnostics.lastWebhookAt = new Date().toISOString();
    const appSecret = getWhatsAppAppSecret();
    if (appSecret) {
      const signature = String(req.headers['x-hub-signature-256'] ?? '');
      const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody;
      const payloadForHmac = rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
      const expected =
        'sha256=' +
        crypto.createHmac('sha256', appSecret).update(payloadForHmac).digest('hex');
      if (!signature || !timingSafeCompareText(signature, expected)) {
        whatsappWebhookDiagnostics.lastWebhookError = 'INVALID_SIGNATURE';
        res.sendStatus(403);
        return;
      }
    }
    whatsappWebhookDiagnostics.lastWebhookError = undefined;
    // Acknowledge quickly so Meta does not retry the webhook event
    res.sendStatus(200);

    // Process incoming messages asynchronously (opt-out STOP + multimodal AI car diagnosis + smart replies)
    const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
    void (async () => {
      for (const entry of entries) {
        const changes = Array.isArray(entry?.changes) ? entry.changes : [];
        for (const change of changes) {
          const messages = Array.isArray(change?.value?.messages) ? change.value.messages : [];
          for (const msg of messages) {
            const msgType = String(msg?.type || '');
            const from = normalizeTunisiaPhone(msg?.from);
            if (!from) continue;

            const isText = msgType === 'text';
            const isImage = msgType === 'image';
            const isAudio = msgType === 'audio' || msgType === 'voice';
            if (!isText && !isImage && !isAudio) continue;

            const text = isText
              ? String(msg?.text?.body ?? '').trim().slice(0, 1000)
              : isImage
                ? String(msg?.image?.caption ?? '').trim().slice(0, 1000)
                : '';
            const imageMediaId = isImage ? String(msg?.image?.id ?? '').trim() : '';
            const audioMediaId = isAudio
              ? String(msg?.audio?.id ?? msg?.voice?.id ?? '').trim()
              : '';
            const displaySummary =
              text || (isImage ? '[صورة للتشخيص]' : '[تسجيل صوتي للتشخيص]');

            whatsappWebhookDiagnostics.lastMessageAt = new Date().toISOString();

            const isStop = isText && STOP_KEYWORD_REGEX.test(text);
            const inboxItem: WhatsAppInboxEntry = {
              id: String(msg?.id || crypto.randomUUID()),
              from,
              text: displaySummary,
              optedOut: isStop,
              receivedAt: new Date().toISOString(),
            };

            const waReady = Boolean(getWhatsAppToken() && getWhatsAppPhoneNumberId());
            const shortLink =
              externalShortCache.get(`${PUBLIC_SHARE_ORIGIN}/`) || DEFAULT_PLATFORM_SHORT_URL;

            if (isStop) {
              whatsappOptOuts.add(from);
              if (waReady) {
                try {
                  const reply = `تم إيقاف الرسائل بنجاح. مرحباً بك في أي وقت على Texiar: ${shortLink}`;
                  await sendMetaWhatsAppMessage({ to: from, messageText: reply });
                  inboxItem.repliedText = reply;
                } catch (err) {
                  whatsappWebhookDiagnostics.lastAutoReplyError =
                    err instanceof Error ? err.message : 'SEND_FAILED';
                }
              }
            } else if (waReady && aiClient && !whatsappOptOuts.has(from)) {
              const normalizedAr = text
                .replace(/[أإآ]/g, 'ا')
                .replace(/ة/g, 'ه')
                .replace(/ى/g, 'ي')
                .trim();
              const hasDiagnosticIntent =
                isImage ||
                isAudio ||
                /(تشخيص|شخصلي|فحص|عطل|مشكل|مشكله|ضوء|لمبه|طبلون|صوت|طقطقه|صفير|تصفير|رجه|دخان|موتور|diagnostic|panne|voyant|bruit|claquement)/i.test(
                  normalizedAr
                );

              try {
                if (hasDiagnosticIntent) {
                  const diagAuth = authorizeDiagnosticUsage('web', `wa:${from}`);
                  if (!diagAuth.allowed) {
                    const quotaReply = `💳 انتهت التجربة المجانية للتشخيص (${diagAuth.policy.pricePerDiagnosisTnd} د.ت للتشخيص عبر D17).\n🔗 اطلب رصيداً أو قطعة غيار مباشرة على Texiar: ${shortLink}`;
                    await sendMetaWhatsAppMessage({ to: from, messageText: quotaReply });
                    aiAcquisitionMetrics.waAutoRepliesSent += 1;
                    inboxItem.repliedText = quotaReply;
                  } else {
                    const [imageMedia, audioMedia] = await Promise.all([
                      imageMediaId
                        ? downloadWhatsAppMediaFile(imageMediaId, 'image')
                        : Promise.resolve(null),
                      audioMediaId
                        ? downloadWhatsAppMediaFile(audioMediaId, 'audio')
                        : Promise.resolve(null),
                    ]);
                    if (imageMedia || audioMedia || text) {
                      const diag = await runMultimodalCarDiagnosis({
                        lang: 'ar',
                        description: text,
                        image: imageMedia,
                        audio: audioMedia,
                      });
                      aiAcquisitionMetrics.aiDraftsGenerated += 1;
                      consumeDiagnosticCredit('web', `wa:${from}`, diagAuth);
                      const diagReply = formatTelegramDiagnosisMessage(diag, shortLink);
                      await sendMetaWhatsAppMessage({ to: from, messageText: diagReply });
                      aiAcquisitionMetrics.waAutoRepliesSent += 1;
                      inboxItem.repliedText = diagReply;
                      whatsappWebhookDiagnostics.lastAutoReplyError = undefined;
                    } else {
                      const fallbackReply = `تعذّر تحميل الملف الصوتي أو الصورة من واتساب حالياً. يمكنك رفعها مباشرة على مشخّص Texiar:\n🔗 ${shortLink}`;
                      await sendMetaWhatsAppMessage({ to: from, messageText: fallbackReply });
                      inboxItem.repliedText = fallbackReply;
                    }
                  }
                } else {
                  const interaction = await aiClient.interactions.create({
                    model: 'gemini-helium',
                    system_instruction:
                      `You are the official WhatsApp assistant for Texiar. Reply concisely (2-3 sentences max) in friendly Tunisian Arabic or French depending on the user's message. Highlight how with Texiar a phone gains a whole new value ('أصبح لهاتفك قيمة أخرى')—allowing car owners & mechanics to diagnose faults by photo or engine sound right here on WhatsApp or on the platform, and request parts for free during the 2-month launch phase. Help merchants & mechanics join for free and ALWAYS include the short platform link ${shortLink} in your greeting/reply.`,
                    input: text,
                    store: false,
                  });
                  const aiReplyRaw = interaction.output_text?.trim().slice(0, 1100);
                  if (aiReplyRaw) {
                    const aiReply = /https?:\/\//i.test(aiReplyRaw)
                      ? aiReplyRaw
                      : `${aiReplyRaw}\n🔗 ${shortLink}`;
                    await sendMetaWhatsAppMessage({ to: from, messageText: aiReply });
                    aiAcquisitionMetrics.waAutoRepliesSent += 1;
                    inboxItem.repliedText = aiReply;
                    whatsappWebhookDiagnostics.lastAutoReplyError = undefined;
                  }
                }
              } catch (err) {
                whatsappWebhookDiagnostics.lastAutoReplyError =
                  err instanceof Error ? err.message : 'AUTO_REPLY_FAILED';
              }
            }

            if (!isStop) {
              void pushUrgentOwnerAlert(
                `wa_in_${inboxItem.id}`,
                `رسالة واتساب جديدة (+${from})`,
                `المرسل: +${from}\nالمحتوى: ${displaySummary}${inboxItem.repliedText ? `\n🤖 الرد الآلي: ${inboxItem.repliedText.slice(0, 300)}` : ''}`,
                { priority: 4, tags: ['incoming_envelope', 'car'], cooldownMs: 0 }
              );
            }

            whatsappInbox.unshift(inboxItem);
            if (whatsappInbox.length > 100) whatsappInbox.length = 100;
          }
        }
      }
    })();
  });

  // Public legal pages required by Meta App Dashboard (HTTP 200 static HTML, no JS required)
  const legalPages: Array<{ route: string; file: string }> = [
    { route: '/privacy', file: 'privacy.html' },
    { route: '/privacy-policy', file: 'privacy.html' },
    { route: '/terms', file: 'terms.html' },
    { route: '/data-deletion', file: 'data-deletion.html' },
  ];
  for (const page of legalPages) {
    app.get(page.route, (_req, res, next) => {
      const baseDir =
        process.env.NODE_ENV === 'production'
          ? path.resolve(process.cwd(), 'dist')
          : path.resolve(process.cwd(), 'public');
      const target = path.join(baseDir, page.file);
      if (fs.existsSync(target)) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.sendFile(target);
        return;
      }
      next();
    });
  }

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');

    app.get(['/manifest.json', '/manifest.webmanifest'], (_req, res, next) => {
      const target = path.join(distDir, _req.path === '/manifest.webmanifest' ? 'manifest.webmanifest' : 'manifest.json');
      if (fs.existsSync(target)) {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        res.sendFile(target);
        return;
      }
      next();
    });

    app.get('/sw.js', (_req, res, next) => {
      const swPath = path.join(distDir, 'sw.js');
      if (fs.existsSync(swPath)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(swPath);
        return;
      }
      next();
    });

    app.use(express.static(distDir, { index: false }));
    app.use((req, res) => {
      if (req.originalUrl.startsWith('/api/')) {
        res.status(404).json({ error: 'API_ROUTE_NOT_FOUND' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        const html = applyMetaTagsToHtml(fs.readFileSync(indexFile, 'utf8'), req);
        res.status(200).type('html').send(html);
        return;
      }
      res.sendStatus(404);
    });
  } else {
    const isHmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: isHmrDisabled ? false : { server: httpServer },
        ws: isHmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    if (isHmrDisabled) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (result?.code) {
            const sanitized = result.code
              .replace('await wsTransport.connect(handlers);', 'return;')
              .replace('await wsTransport.disconnect();', 'return;')
              .replace('wsTransport.send(data);', 'return;');
            res.status(200).type('application/javascript').send(sanitized);
            return;
          }
          next();
        } catch (err) {
          next(err);
        }
      });
    }

    const publicDir = path.resolve(process.cwd(), 'public');
    app.use(express.static(publicDir));
    app.use('/src/assets/images', express.static(path.resolve(process.cwd(), 'src/assets/images')));

    app.get(['/manifest.json', '/manifest.webmanifest'], (_req, res) => {
      const manifestPath = path.resolve(publicDir, 'manifest.json');
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.sendFile(manifestPath);
    });

    app.get('/sw.js', (req, res, next) => {
      req.url = '/dev-sw.js?dev-sw';
      vite.middlewares(req, res, next);
    });

    app.get('/', async (req, res, next) => {
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const html = applyMetaTagsToHtml(transformed, req);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);

    app.use(async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const html = applyMetaTagsToHtml(transformed, req);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Texiar server listening on http://0.0.0.0:${PORT}`);
    void autoEnsureTelegramWebhook();
    startDailyOwnerReminderScheduler();
  });
}

startServer();
