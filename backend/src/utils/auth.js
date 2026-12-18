import crypto from 'node:crypto';

const DEV_FALLBACK_SECRET = 'vaultflow-dev-secret-change-in-production';
const INSECURE_PLACEHOLDERS = new Set([
  DEV_FALLBACK_SECRET,
  'change-me-in-production',
  'vaultflow-dev-secret',
  'secret',
]);

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function getTokenSecret() {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (!envSecret || envSecret.length < 16 || INSECURE_PLACEHOLDERS.has(envSecret)) {
      throw new Error(
        'FATAL: JWT_SECRET must be set to a strong secret (at least 16 characters) when NODE_ENV=production.',
      );
    }
    return envSecret;
  }
  return envSecret || DEV_FALLBACK_SECRET;
}

export function validateAuthConfig() {
  getTokenSecret();
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) {
    return false;
  }
  const [salt, originalHex] = storedHash.split(':');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derivedBuf.length !== originalBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

export function signToken(payload, ttlMs = TOKEN_TTL_MS) {
  const secret = getTokenSecret();
  const body = {
    ...payload,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyToken(token) {
  if (!token || !token.includes('.')) {
    return null;
  }
  const secret = getTokenSecret();
  const [encoded, signature] = token.split('.');
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
