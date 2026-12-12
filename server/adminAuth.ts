import crypto from 'crypto';
import type { Express, NextFunction, Request, Response } from 'express';

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_RATE_LIMIT_KEYS = 5000;
const ADMIN_HASH_SETTING_KEY = 'admin_auth_hash';

const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

let claimedPasswordHash: string | null = null;
let loadedFromStorage = false;
const revokedTokens = new Map<string, number>();

interface TokenPayload {
  role: 'admin';
  iat: number;
  exp: number;
  jti: string;
}

function getEnvAdminPassword(): string | null {
  const value = process.env.ADMIN_PASSWORD?.trim();
  return value ? value : null;
}

function getPrivilegedSupabaseConfig(): { url: string; serviceKey: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !serviceKey) return null;
  return { url, serviceKey };
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash || hexHash.length !== 128) return false;

  try {
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(password, salt, 64);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function signToken(): { token: string; expiresAt: number } {
  const now = Date.now();
  const payload: TokenPayload = {
    role: 'admin',
    iat: now,
    exp: now + TOKEN_TTL_MS,
    jti: crypto.randomBytes(16).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return {
    token: `${encoded}.${signature}`,
    expiresAt: payload.exp,
  };
}

function pruneRevokedTokens(now: number): void {
  for (const [jti, exp] of revokedTokens.entries()) {
    if (exp <= now) {
      revokedTokens.delete(jti);
    }
  }
}

export function verifyAdminToken(token: string): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(encoded)
      .digest();
    const actualSig = Buffer.from(signature, 'base64url');
    if (expectedSig.length !== actualSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;

    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    const now = Date.now();
    pruneRevokedTokens(now);

    if (
      payload.role !== 'admin' ||
      typeof payload.exp !== 'number' ||
      typeof payload.jti !== 'string' ||
      payload.exp <= now ||
      revokedTokens.has(payload.jti)
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

async function ensureClaimedHashLoaded(): Promise<void> {
  if (loadedFromStorage || claimedPasswordHash || getEnvAdminPassword()) return;
  loadedFromStorage = true;

  const config = getPrivilegedSupabaseConfig();
  if (!config) return;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(
      `${config.url}/rest/v1/site_settings?key=eq.${encodeURIComponent(ADMIN_HASH_SETTING_KEY)}&select=value&limit=1`,
      {
        headers: {
          apikey: config.serviceKey,
          Authorization: `Bearer ${config.serviceKey}`,
        },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);
    if (!res.ok) return;
    const rows = (await res.json()) as Array<{ value?: unknown }>;
    const rawValue = rows?.[0]?.value;
    if (typeof rawValue === 'string' && rawValue.startsWith('scrypt:')) {
      claimedPasswordHash = rawValue;
    } else if (
      rawValue &&
      typeof rawValue === 'object' &&
      'hash' in rawValue &&
      typeof (rawValue as { hash?: unknown }).hash === 'string' &&
      (rawValue as { hash: string }).hash.startsWith('scrypt:')
    ) {
      claimedPasswordHash = (rawValue as { hash: string }).hash;
    }
  } catch {
    // Non-fatal: continue with in-memory admin auth state
  }
}

async function persistClaimedHash(hash: string): Promise<boolean> {
  const config = getPrivilegedSupabaseConfig();
  if (!config) return false;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${config.url}/rest/v1/site_settings`, {
      method: 'POST',
      headers: {
        apikey: config.serviceKey,
        Authorization: `Bearer ${config.serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        key: ADMIN_HASH_SETTING_KEY,
        value: { hash },
        updated_at: new Date().toISOString(),
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    return res.ok;
  } catch {
    return false;
  }
}

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  message: string;
}

export function createRateLimiter(options: RateLimiterOptions) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const windowStart = now - options.windowMs;
    const ip =
      (req.headers['x-forwarded-for']?.toString().split(',')[0] || '').trim() ||
      req.socket.remoteAddress ||
      'unknown';

    if (hits.size > MAX_RATE_LIMIT_KEYS) {
      for (const [key, timestamps] of hits.entries()) {
        const active = timestamps.filter((t) => t > windowStart);
        if (active.length === 0) {
          hits.delete(key);
        } else {
          hits.set(key, active);
        }
      }
    }

    const recent = (hits.get(ip) || []).filter((t) => t > windowStart);
    if (recent.length >= options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: options.message });
      return;
    }

    recent.push(now);
    hits.set(ip, recent);
    next();
  };
}

export function registerAdminAuthRoutes(app: Express): void {
  const authRateLimit = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 12,
    message: 'Too many authentication attempts. Please wait a few minutes and try again.',
  });

  app.get('/api/admin/auth/status', async (_req, res) => {
    await ensureClaimedHashLoaded();
    res.setHeader('Cache-Control', 'no-store');

    const envPassword = getEnvAdminPassword();
    if (envPassword) {
      res.json({ configured: true, setupRequired: false, mode: 'env', persistent: true });
      return;
    }

    if (claimedPasswordHash) {
      res.json({
        configured: true,
        setupRequired: false,
        mode: 'claimed',
        persistent: Boolean(getPrivilegedSupabaseConfig()),
      });
      return;
    }

    res.json({
      configured: false,
      setupRequired: true,
      mode: 'unconfigured',
      persistent: Boolean(getPrivilegedSupabaseConfig()),
    });
  });

  app.post('/api/admin/auth/setup', authRateLimit, async (req, res) => {
    await ensureClaimedHashLoaded();
    res.setHeader('Cache-Control', 'no-store');

    if (getEnvAdminPassword() || claimedPasswordHash) {
      res.status(409).json({ error: 'An admin password has already been configured.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < MIN_PASSWORD_LENGTH) {
      res.status(400).json({
        error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      });
      return;
    }
    if (password.length > MAX_PASSWORD_LENGTH) {
      res.status(400).json({
        error: `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`,
      });
      return;
    }

    const hash = hashPassword(password);
    claimedPasswordHash = hash;
    const persistent = await persistClaimedHash(hash);
    const session = signToken();

    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      mode: 'claimed',
      persistent,
    });
  });

  app.post('/api/admin/auth/login', authRateLimit, async (req, res) => {
    await ensureClaimedHashLoaded();
    res.setHeader('Cache-Control', 'no-store');

    const envPassword = getEnvAdminPassword();
    if (!envPassword && !claimedPasswordHash) {
      res.status(403).json({
        error: 'Admin access has not been set up yet. Create an admin password first.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password || password.length > MAX_PASSWORD_LENGTH) {
      res.status(401).json({ error: 'Invalid password.' });
      return;
    }

    const valid = envPassword
      ? crypto.timingSafeEqual(sha256Buffer(password), sha256Buffer(envPassword))
      : verifyPasswordHash(password, claimedPasswordHash as string);

    if (!valid) {
      res.status(401).json({ error: 'Invalid password.' });
      return;
    }

    const session = signToken();
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      mode: envPassword ? 'env' : 'claimed',
    });
  });

  app.get('/api/admin/auth/verify', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = extractBearerToken(req);
    const payload = token ? verifyAdminToken(token) : null;
    if (!payload) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, expiresAt: payload.exp });
  });

  app.post('/api/admin/auth/logout', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = extractBearerToken(req);
    const payload = token ? verifyAdminToken(token) : null;
    if (payload) {
      revokedTokens.set(payload.jti, payload.exp);
    }
    res.json({ ok: true });
  });
}
