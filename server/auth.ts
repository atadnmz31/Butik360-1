import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const AUTHORIZED_ADMIN_USERNAME = (
  process.env.ADMIN_USERNAME?.trim().toLowerCase() || 'atadnmz'
);
export const SESSION_COOKIE_NAME = 'butik360_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

// In-memory fallback secret when SESSION_SECRET env var is not configured
const RUNTIME_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

interface StoredAdminCredential {
  username: string;
  passwordHash: string;
  createdAt: string;
}

export interface SessionPayload {
  sub: string;
  role: 'admin' | 'customer';
  memberId?: string;
  fullName?: string;
  jti: string;
  iat: number;
  exp: number;
}

const revokedTokenIds = new Set<string>();
const rateLimitMap = new Map<string, { failures: number; resetAt: number }>();

function getDataDir(): string {
  return path.resolve(process.cwd(), '.butik360-data');
}

function getCredentialFilePath(): string {
  return path.join(getDataDir(), 'admin-auth.json');
}

export function isWritableEnv(): boolean {
  // Serverless runtimes (Vercel, Netlify, AWS Lambda) have read-only project root
  if (
    process.env.VERCEL === '1' ||
    Boolean(process.env.VERCEL_ENV) ||
    process.env.NETLIFY === 'true' ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME)
  ) {
    return false;
  }
  return true;
}

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : RUNTIME_SESSION_SECRET;
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyScryptHash(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const expected = Buffer.from(hexHash, 'hex');
    const actual = crypto.scryptSync(password, salt, 64);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function verifyConstantTimePlain(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function readStoredCredential(): StoredAdminCredential | null {
  if (!isWritableEnv()) return null;
  try {
    const filePath = getCredentialFilePath();
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminCredential>;
    if (
      parsed.username === AUTHORIZED_ADMIN_USERNAME &&
      typeof parsed.passwordHash === 'string' &&
      parsed.passwordHash.startsWith('scrypt$')
    ) {
      return parsed as StoredAdminCredential;
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredCredential(passwordHash: string): boolean {
  if (!isWritableEnv()) return false;
  try {
    const dir = getDataDir();
    fs.mkdirSync(dir, { recursive: true });
    const payload: StoredAdminCredential = {
      username: AUTHORIZED_ADMIN_USERNAME,
      passwordHash,
      createdAt: new Date().toISOString(),
    };
    fs.writeFileSync(getCredentialFilePath(), JSON.stringify(payload, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    return true;
  } catch {
    return false;
  }
}

export function getAuthConfigurationState(): {
  hasEnvPassword: boolean;
  hasClaimedPassword: boolean;
  canSetupFirstRun: boolean;
  envMissing: boolean;
} {
  const envHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  const envPlain = process.env.ADMIN_PASSWORD?.trim();
  const hasEnvPassword = Boolean(envHash || envPlain);
  const stored = readStoredCredential();
  const hasClaimedPassword = Boolean(stored);

  if (hasEnvPassword || hasClaimedPassword) {
    return {
      hasEnvPassword,
      hasClaimedPassword,
      canSetupFirstRun: false,
      envMissing: false,
    };
  }

  const writable = isWritableEnv();
  return {
    hasEnvPassword: false,
    hasClaimedPassword: false,
    canSetupFirstRun: writable,
    envMissing: !writable,
  };
}

export function verifyAdminCredentials(username: string, password: string): {
  ok: boolean;
  status: number;
  error?: string;
} {
  const normalizedUsername = username.trim().toLowerCase();
  if (normalizedUsername !== AUTHORIZED_ADMIN_USERNAME) {
    return {
      ok: false,
      status: 403,
      error: 'Bu kullanıcı adı yönetici yetkisine sahip değildir.',
    };
  }

  if (!password) {
    return { ok: false, status: 400, error: 'Lütfen parolanızı girin.' };
  }

  const envHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  const envPlain = process.env.ADMIN_PASSWORD?.trim();

  if (envHash) {
    if (verifyScryptHash(password, envHash)) {
      return { ok: true, status: 200 };
    }
    return { ok: false, status: 401, error: 'Kullanıcı adı veya parola hatalı.' };
  }

  if (envPlain) {
    if (verifyConstantTimePlain(password, envPlain)) {
      return { ok: true, status: 200 };
    }
    return { ok: false, status: 401, error: 'Kullanıcı adı veya parola hatalı.' };
  }

  const stored = readStoredCredential();
  if (!stored) {
    return {
      ok: false,
      status: 503,
      error: isWritableEnv()
        ? 'Yönetici parolası henüz oluşturulmamış. İlk Kurulum alanından yönetici parolasını belirleyin.'
        : 'Sunucuda ADMIN_PASSWORD ortam değişkeni henüz tanımlanmamış.',
    };
  }

  if (verifyScryptHash(password, stored.passwordHash)) {
    return { ok: true, status: 200 };
  }

  return { ok: false, status: 401, error: 'Kullanıcı adı veya parola hatalı.' };
}

export function claimFirstRunAdminPassword(username: string, password: string): {
  ok: boolean;
  status: number;
  error?: string;
} {
  const state = getAuthConfigurationState();
  if (!state.canSetupFirstRun) {
    return {
      ok: false,
      status: 403,
      error: 'İlk kurulum kilitlidir. Yönetici parolası zaten tanımlanmıştır.',
    };
  }

  const normalizedUsername = username.trim().toLowerCase();
  if (normalizedUsername !== AUTHORIZED_ADMIN_USERNAME) {
    return {
      ok: false,
      status: 403,
      error: `İlk kurulum yalnızca yetkili yönetici kullanıcı adı (${AUTHORIZED_ADMIN_USERNAME}) için yapılabilir.`,
    };
  }

  if (password.length < 8) {
    return {
      ok: false,
      status: 400,
      error: 'Yönetici parolası en az 8 karakter olmalıdır.',
    };
  }

  const hashed = hashPasswordScrypt(password);
  const saved = writeStoredCredential(hashed);
  if (!saved) {
    return {
      ok: false,
      status: 500,
      error: 'Parola kaydedilemedi. Lütfen ortam değişkenlerini kullanın.',
    };
  }

  return { ok: true, status: 200 };
}

export function createSessionToken(options: {
  username: string;
  role: 'admin' | 'customer';
  memberId?: string;
  fullName?: string;
}): string {
  const now = Date.now();
  const payload: SessionPayload = {
    sub: options.username,
    role: options.role,
    memberId: options.memberId,
    fullName: options.fullName,
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const decoded = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<SessionPayload>;

    if (
      typeof decoded.sub !== 'string' ||
      !decoded.sub ||
      (decoded.role !== 'admin' && decoded.role !== 'customer') ||
      typeof decoded.jti !== 'string' ||
      typeof decoded.exp !== 'number'
    ) {
      return null;
    }

    if (decoded.role === 'admin' && decoded.sub !== AUTHORIZED_ADMIN_USERNAME) {
      return null;
    }

    if (decoded.role === 'customer' && typeof decoded.memberId !== 'string') {
      return null;
    }

    if (decoded.exp <= Date.now()) return null;
    if (revokedTokenIds.has(decoded.jti)) return null;

    return decoded as SessionPayload;
  } catch {
    return null;
  }
}

export function revokeSessionToken(token: string | undefined): void {
  const verified = verifySessionToken(token);
  if (verified) {
    revokedTokenIds.add(verified.jti);
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const key = pair.slice(0, eq).trim();
    const val = pair.slice(eq + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function buildSessionCookieHeader(token: string, isHttps: boolean): string {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const encoded = encodeURIComponent(token);
  if (isHttps) {
    return `${SESSION_COOKIE_NAME}=${encoded}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`;
  }
  return `${SESSION_COOKIE_NAME}=${encoded}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

export function buildClearSessionCookieHeader(isHttps: boolean): string {
  if (isHttps) {
    return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`;
  }
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function checkLoginRateLimit(clientKey: string): { allowed: boolean } {
  const now = Date.now();
  const entry = rateLimitMap.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true };
  }
  return { allowed: entry.failures < 8 };
}

export function recordLoginFailure(clientKey: string): void {
  const now = Date.now();
  const existing = rateLimitMap.get(clientKey);
  if (!existing || existing.resetAt <= now) {
    rateLimitMap.set(clientKey, { failures: 1, resetAt: now + 10 * 60 * 1000 });
  } else {
    existing.failures += 1;
  }
}

export function clearLoginFailures(clientKey: string): void {
  rateLimitMap.delete(clientKey);
}

export function generateTenantWebhookToken(memberId: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`webhook:${memberId}`)
    .digest('hex')
    .slice(0, 32);
}

export function verifyTenantWebhookToken(
  memberId: string,
  providedToken: string | undefined
): boolean {
  if (!providedToken || typeof providedToken !== 'string') return false;
  const expected = generateTenantWebhookToken(memberId);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(providedToken.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
