import { createHash, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';

export const SESSION_COOKIE_NAME = 'kasbonin_session';
export const DEFAULT_SESSION_VERSION = 1;
export const WARUNG_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 hari (sliding session)
export const ADMIN_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24; // 24 jam ketat (non-sliding)

export interface WarungSessionPayload extends JWTPayload {
  role: 'warung';
  idWarung: string;
  namaWarung: string;
  email: string;
  sessionVersion: number;
}

export interface AdminSessionPayload extends JWTPayload {
  role: 'admin';
  email: string;
  adminFingerprint: string;
}

export type SessionPayload = WarungSessionPayload | AdminSessionPayload;

export function resolveSessionVersion(value: unknown): number {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1) {
    return value;
  }
  return DEFAULT_SESSION_VERSION;
}

export function isSessionVersionValid(
  session: WarungSessionPayload,
  warungData: { sessionVersion?: unknown },
): boolean {
  return (
    resolveSessionVersion(session.sessionVersion) ===
    resolveSessionVersion(warungData.sessionVersion)
  );
}

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('JWT_SECRET environment variable must be set (minimum 16 characters).');
  }
  return new TextEncoder().encode(secret);
}

export function normalizeNamaWarung(nama: string): string {
  return nama.trim();
}

export function toNamaWarungKey(nama: string): string {
  return nama.trim().toLowerCase();
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function toEmailKey(email: string): string {
  return normalizeEmail(email);
}

function sha256Buffer(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function timingSafeStringEqual(a: string, b: string): boolean {
  return timingSafeEqual(sha256Buffer(a), sha256Buffer(b));
}

export function getAdminCredentials(): {
  email: string;
  password: string;
  fingerprint: string;
} | null {
  const rawEmail = process.env.ADMIN_EMAIL;
  const rawPassword = process.env.ADMIN_PASSWORD;
  if (!rawEmail || !rawPassword) {
    return null;
  }

  const email = normalizeEmail(rawEmail);
  if (!email || rawPassword.length < 8) {
    return null;
  }

  const fingerprint = createHash('sha256')
    .update(`${email}:${rawPassword}`, 'utf8')
    .digest('hex')
    .slice(0, 16);

  return { email, password: rawPassword, fingerprint };
}

export function verifyAdminCredentials(
  email: string,
  password: string,
): { email: string; fingerprint: string } | null {
  const configured = getAdminCredentials();
  if (!configured) {
    return null;
  }

  const normalizedInputEmail = normalizeEmail(email);
  const emailMatches = timingSafeStringEqual(normalizedInputEmail, configured.email);
  const passwordMatches = timingSafeStringEqual(password, configured.password);

  if (!emailMatches || !passwordMatches) {
    return null;
  }

  return {
    email: configured.email,
    fingerprint: configured.fingerprint,
  };
}

export function isAdminFingerprintValid(fingerprint: string): boolean {
  const configured = getAdminCredentials();
  if (!configured || !fingerprint) {
    return false;
  }
  return timingSafeStringEqual(fingerprint, configured.fingerprint);
}

export async function hashSecret(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifySecret(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export async function signWarungSessionToken(payload: {
  idWarung: string;
  namaWarung: string;
  email: string;
  sessionVersion?: number;
}): Promise<string> {
  return new SignJWT({
    role: 'warung',
    idWarung: payload.idWarung,
    namaWarung: payload.namaWarung,
    email: normalizeEmail(payload.email),
    sessionVersion: resolveSessionVersion(payload.sessionVersion),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${WARUNG_SESSION_MAX_AGE_SECONDS}s`)
    .sign(getJwtSecret());
}

export async function signAdminSessionToken(payload: {
  email: string;
  adminFingerprint: string;
}): Promise<string> {
  return new SignJWT({
    role: 'admin',
    email: normalizeEmail(payload.email),
    adminFingerprint: payload.adminFingerprint,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${ADMIN_SESSION_MAX_AGE_SECONDS}s`)
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  let secret: Uint8Array;
  try {
    secret = getJwtSecret();
  } catch (configError) {
    console.error('[kasbonin-auth] JWT configuration error:', configError);
    return null;
  }

  try {
    const { payload } = await jwtVerify(token, secret);

    if (payload.role === 'admin') {
      if (
        typeof payload.email !== 'string' ||
        typeof payload.adminFingerprint !== 'string' ||
        !isAdminFingerprintValid(payload.adminFingerprint)
      ) {
        return null;
      }
      return payload as AdminSessionPayload;
    }

    if (
      (payload.role === 'warung' || payload.role === undefined) &&
      typeof payload.idWarung === 'string' &&
      typeof payload.namaWarung === 'string'
    ) {
      return {
        ...payload,
        role: 'warung',
        idWarung: payload.idWarung,
        namaWarung: payload.namaWarung,
        email: typeof payload.email === 'string' ? payload.email : '',
        sessionVersion: resolveSessionVersion(payload.sessionVersion),
      } as WarungSessionPayload;
    }

    return null;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) {
    return {};
  }

  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!key) {
      continue;
    }
    try {
      result[key] = decodeURIComponent(rawValue);
    } catch {
      result[key] = rawValue;
    }
  }
  return result;
}

export function getSessionTokenFromRequest(req: Request): string | null {
  const cookies = parseCookies(req.headers.get('cookie'));
  const token = cookies[SESSION_COOKIE_NAME];
  return token && token.length > 0 ? token : null;
}

export async function requireSession(req: Request): Promise<SessionPayload | null> {
  const token = getSessionTokenFromRequest(req);
  if (!token) {
    return null;
  }
  return verifySessionToken(token);
}

export async function requireAdminSession(req: Request): Promise<AdminSessionPayload | null> {
  const session = await requireSession(req);
  if (!session || session.role !== 'admin') {
    return null;
  }
  return session;
}

export async function requireWarungSession(req: Request): Promise<WarungSessionPayload | null> {
  const session = await requireSession(req);
  if (!session || session.role !== 'warung') {
    return null;
  }
  return session;
}

function isHostedVercelEnv(): boolean {
  return (
    process.env.VERCEL_ENV === 'production' ||
    process.env.VERCEL_ENV === 'preview' ||
    process.env.VERCEL === '1'
  );
}

function isSecureRequest(req?: Request): boolean {
  const forwardedProto = req?.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto) {
    return forwardedProto === 'https';
  }
  if (req?.url) {
    if (req.url.startsWith('https://')) return true;
    if (req.url.startsWith('http://')) {
      return isHostedVercelEnv();
    }
  }
  return isHostedVercelEnv() || process.env.NODE_ENV === 'production';
}

export function buildSessionCookie(
  token: string,
  req?: Request,
  maxAgeSeconds = WARUNG_SESSION_MAX_AGE_SECONDS,
): string {
  const securePart = isSecureRequest(req) ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}${securePart}`;
}

export function buildClearSessionCookie(req?: Request): string {
  const securePart = isSecureRequest(req) ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${securePart}`;
}
