import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const SCRYPT_KEY_LEN = 64;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// In-memory signing secret fallback (never persisted to disk or .env.example)
let ephemeralSigningKey: Buffer | null = null;

function getSessionSecret(): Buffer {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return Buffer.from(configured, 'utf8');
  }
  if (!ephemeralSigningKey) {
    ephemeralSigningKey = crypto.randomBytes(32);
  }
  return ephemeralSigningKey;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEY_LEN).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  try {
    const expected = Buffer.from(hexDigest, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function createSessionToken(role = 'admin', now = Date.now()): string {
  const payload = Buffer.from(
    JSON.stringify({
      role,
      iat: now,
      exp: now + SESSION_TTL_MS,
      nonce: crypto.randomBytes(8).toString('hex'),
    }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined,
  now = Date.now(),
): { valid: boolean; role?: string } {
  if (!token || typeof token !== 'string') return { valid: false };
  const dot = token.indexOf('.');
  if (dot <= 0 || dot !== token.lastIndexOf('.')) return { valid: false };
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payload || !sig) return { valid: false };

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= now) {
      return { valid: false };
    }
    return { valid: true, role: typeof parsed.role === 'string' ? parsed.role : 'admin' };
  } catch {
    return { valid: false };
  }
}

export function extractBearerToken(headerValue: string | undefined): string | undefined {
  if (!headerValue) return undefined;
  const match = headerValue.match(/^Bearer\s+([^\s]+)$/i);
  return match ? match[1] : undefined;
}

export function isAllowedOrigin(
  originHeader: string | undefined,
  requestHost: string | undefined,
  appUrl: string | undefined,
): boolean {
  // Non-browser / same-origin requests without Origin header are allowed at this layer
  if (!originHeader) return true;
  if (originHeader === 'null') return false;

  let originUrl: URL;
  try {
    originUrl = new URL(originHeader);
  } catch {
    return false;
  }
  if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') {
    return false;
  }

  const originHost = originUrl.host.toLowerCase();
  if (requestHost && originHost === requestHost.trim().toLowerCase()) {
    return true;
  }

  if (appUrl) {
    try {
      const configuredUrl = new URL(appUrl);
      if (originHost === configuredUrl.host.toLowerCase()) {
        return true;
      }
    } catch {
      // Ignore invalid APP_URL
    }
  }

  return false;
}

export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  message?: string;
}) {
  const hits = new Map<string, number[]>();
  let lastCleanup = Date.now();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const cutoff = now - options.windowMs;

    if (now - lastCleanup > options.windowMs) {
      lastCleanup = now;
      for (const [key, timestamps] of hits) {
        const fresh = timestamps.filter((t) => t > cutoff);
        if (fresh.length === 0) hits.delete(key);
        else hits.set(key, fresh);
      }
    }

    const clientKey = req.ip || req.socket.remoteAddress || 'unknown';
    const existing = (hits.get(clientKey) || []).filter((t) => t > cutoff);
    if (existing.length >= options.max) {
      res.setHeader('Retry-After', String(Math.ceil(options.windowMs / 1000)));
      res.status(429).json({
        error: options.message || 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد تلاش کنید.',
      });
      return;
    }

    existing.push(now);
    hits.set(clientKey, existing);
    next();
  };
}

export function safeSqlNumber(value: unknown, integer = false): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  const clamped = Math.max(0, num);
  return integer ? String(Math.round(clamped)) : String(Number(clamped.toFixed(4)));
}

export function sanitizeId(raw: string): string | null {
  return /^[a-zA-Z0-9_-]{1,64}$/.test(raw) ? raw : null;
}
