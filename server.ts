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
  method: 'pin' | 'email';
  email: string;
  jti: string;
  exp: number;
}

function signAdminToken(method: 'pin' | 'email', email: string): string {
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
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        if (req.url?.startsWith('/api/whatsapp/webhook')) {
          (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
        }
      },
    })
  );

  // Admin auth status (no secrets exposed)
  app.get('/api/admin/status', (_req, res) => {
    const envPinSet = Boolean(process.env.ADMIN_PIN && process.env.ADMIN_PIN.trim().length > 0);
    const pinConfigured = envPinSet || claimedPin !== null;
    const supabaseConfigured = Boolean(
      process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_ANON_KEY
    );
    const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const firebaseConfigured = fs.existsSync(firebaseConfigPath);
    const email = getEffectiveAdminEmail();
    res.json({
      pinConfigured,
      setupRequired: !pinConfigured,
      supabaseConfigured,
      firebaseConfigured,
      adminEmailHint: email ? maskEmail(email) : null,
    });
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

  // Server-side AI FAQ Assistant for Qit'a TN Outreach (uses gemini-helium via Interactions API)
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
  const aiClient = geminiApiKey
    ? new GoogleGenAI({
        apiKey: geminiApiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      })
    : null;

  app.post('/api/outreach-ai', async (req, res) => {
    const question =
      typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 1200) : '';
    const systemPrompt =
      typeof req.body?.systemPrompt === 'string'
        ? req.body.systemPrompt.trim().slice(0, 4000)
        : "You are the official AI assistant for Qit'a TN (قطعة تونس), speaking friendly Tunisian Arabic and French. Help auto parts & ferraille merchants register for the 2-month free trial, explain how D17 payments and safe Escrow work, and always guide them to register on the platform or contact @Katounsi on Telegram.";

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
      res.json({ ok: true, reply, model: 'gemini-helium' });
    } catch (err) {
      res.json({
        ok: false,
        fallback: true,
        error: err instanceof Error ? err.message : String(err),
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
      title: 'قطعة تونس (Texiar) — دعوة لمحلات قطع الغيار (تسجيل مجاني)',
      description:
        'استقبل طلبات الحرفاء والميكانيكيين مصفّاة حسب الماركة ورقم الهيكل (VIN) في كامل ولايات تونس الـ 24 — اشتراك مجاني في فترة الإطلاق.',
    },
    ferraille_network: {
      imagePath: '/src/assets/images/promo_ferraille_network_1797814345987.jpg',
      width: '1200',
      height: '896',
      title: 'قطعة تونس (Texiar) — شبكة محلات الفيراي والقطع الأصلية',
      description:
        'وصّل قطعك المستعملة الأصلية لحرفاء من كامل تونس في دقائق وبأسلوب منظم وبدون وسطاء.',
    },
    mechanic_diag: {
      imagePath: '/src/assets/images/promo_mechanic_diag_1797814347101.jpg',
      width: '1200',
      height: '896',
      title: 'قطعة تونس (Texiar) — دليل ورشات الميكانيك والتشخيص الإلكتروني',
      description:
        'سجّل ورشتك مجاناً لاستقبال زبائن جدد للتركيب والتشخيص وطلب القطع برقم الهيكل VIN في ولايتك.',
    },
    mechanic_sync_3d: {
      imagePath: '/src/assets/images/promo_mechanic_sync_3d_1797814353875.jpg',
      width: '1024',
      height: '1024',
      title: 'قطعة تونس (Texiar) — ربط مباشر بين الورشة ومحلات القطع',
      description:
        'من التشخيص في الورشة إلى وصول القطعة المناسبة بأسرع وقت عبر 24 ولاية تونسية.',
    },
    vin_precision_banner: {
      imagePath: '/src/assets/images/promo_vin_precision_banner_1797814358501.jpg',
      width: '1280',
      height: '720',
      title: 'قطعة تونس (Texiar) — مطابقة دقيقة للقطع برقم الهيكل (VIN)',
      description:
        'تجنّب أخطاء المراجع واستلم طلبات واضحة برقم الهيكل وصورة القطعة في 24 ولاية تونسية.',
    },
    tunisia_b2b_glass: {
      imagePath: '/src/assets/images/promo_tunisia_b2b_glass_1797814347858.jpg',
      width: '1024',
      height: '1024',
      title: 'قطعة تونس (Texiar) — شبكة تونس المهنية للقطع والورشات',
      description:
        'انضم مجاناً (0 د.ت) إلى منصة قطع غيار السيارات والورشات المعتمدة في كامل الجمهورية التونسية.',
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
          platform: "Qit'a TN",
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
    readEnvSmart('WHATSAPP_VERIFY_TOKEN', 'VERIFY_TOKEN', 'META_VERIFY_TOKEN', 'WEBHOOK_VERIFY_TOKEN', 'WA_VERIFY_TOKEN');
  const getWhatsAppAppSecret = () =>
    readEnvSmart('WHATSAPP_APP_SECRET', 'APP_SECRET', 'META_APP_SECRET', 'FB_APP_SECRET', 'WA_APP_SECRET');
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
      optOutCount: whatsappOptOuts.size,
      inboxCount: whatsappInbox.length,
      templateName,
      templateLang,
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
        : `عسلامة! اختبار ربط WhatsApp Cloud API لمنصة قطعة تونس (Qit'a TN) — الربط يعمل بنجاح!\n🔗 ${defaultShort}`;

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

  // Meta webhook verification (required when subscribing to incoming WhatsApp replies)
  app.get('/api/whatsapp/webhook', (req, res) => {
    const mode = String(req.query['hub.mode'] ?? '');
    const providedToken = String(req.query['hub.verify_token'] ?? '');
    const challenge = String(req.query['hub.challenge'] ?? '');
    const expectedToken = getWhatsAppVerifyToken();

    if (
      mode === 'subscribe' &&
      expectedToken &&
      providedToken &&
      timingSafeCompareText(providedToken, expectedToken)
    ) {
      res.status(200).send(challenge);
      return;
    }
    res.sendStatus(403);
  });

  app.post('/api/whatsapp/webhook', (req, res) => {
    const appSecret = getWhatsAppAppSecret();
    if (appSecret) {
      const signature = String(req.headers['x-hub-signature-256'] ?? '');
      const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody;
      const payloadForHmac = rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
      const expected =
        'sha256=' +
        crypto.createHmac('sha256', appSecret).update(payloadForHmac).digest('hex');
      if (!signature || !timingSafeCompareText(signature, expected)) {
        res.sendStatus(403);
        return;
      }
    }
    // Acknowledge quickly so Meta does not retry the webhook event
    res.sendStatus(200);

    // Process incoming messages asynchronously (opt-out STOP handling + optional AI auto-reply)
    const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
    void (async () => {
      for (const entry of entries) {
        const changes = Array.isArray(entry?.changes) ? entry.changes : [];
        for (const change of changes) {
          const messages = Array.isArray(change?.value?.messages) ? change.value.messages : [];
          for (const msg of messages) {
            if (msg?.type !== 'text') continue;
            const from = normalizeTunisiaPhone(msg?.from);
            const text = String(msg?.text?.body ?? '').trim().slice(0, 1000);
            if (!from || !text) continue;

            const isStop = STOP_KEYWORD_REGEX.test(text);
            const inboxItem: WhatsAppInboxEntry = {
              id: String(msg?.id || crypto.randomUUID()),
              from,
              text,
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
                  const reply = `تم إيقاف الرسائل بنجاح. مرحباً بك في أي وقت على قطعة تونس (Qit'a TN): ${shortLink}`;
                  await sendMetaWhatsAppMessage({ to: from, messageText: reply });
                  inboxItem.repliedText = reply;
                } catch {
                  // Ignore delivery failure on opt-out ack
                }
              }
            } else if (waReady && aiClient && !whatsappOptOuts.has(from)) {
              try {
                const interaction = await aiClient.interactions.create({
                  model: 'gemini-helium',
                  system_instruction:
                    `You are the official WhatsApp assistant for Qit'a TN (قطعة تونس). Reply concisely (2-3 sentences max) in friendly Tunisian Arabic or French depending on the user's message. IMPORTANT: The platform is 100% free right now during the 2-month launch phase — do NOT mention paid subscriptions, D17 fees, or commissions. Help merchants join for free and buyers post spare-part requests, and ALWAYS include the short platform link ${shortLink} in your greeting/reply.`,
                  input: text,
                  store: false,
                });
                const aiReplyRaw = interaction.output_text?.trim().slice(0, 1100);
                if (aiReplyRaw) {
                  const aiReply = /https?:\/\//i.test(aiReplyRaw)
                    ? aiReplyRaw
                    : `${aiReplyRaw}\n🔗 ${shortLink}`;
                  await sendMetaWhatsAppMessage({ to: from, messageText: aiReply });
                  inboxItem.repliedText = aiReply;
                }
              } catch {
                // Keep webhook silent on transient AI or Graph API errors
              }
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
  });
}

startServer();
