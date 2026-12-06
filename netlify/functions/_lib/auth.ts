import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';

export const SESSION_COOKIE_NAME = 'kasbonin_session';
export const DEFAULT_SESSION_VERSION = 1;
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 hari
const RECOVERY_ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface SessionPayload extends JWTPayload {
  idWarung: string;
  namaWarung: string;
  sessionVersion?: number;
}

export function resolveSessionVersion(value: unknown): number {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1) {
    return value;
  }
  return DEFAULT_SESSION_VERSION;
}

export function isSessionVersionValid(
  session: SessionPayload,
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

export function normalizeRecoveryCode(code: string): string {
  return code.trim().toUpperCase();
}

/**
 * Menghasilkan kode pemulihan 3 blok format WRG-XXXX-XXXX
 * (4 digit angka acak + 4 karakter alfanumerik non-ambigu).
 */
export function generateRecoveryCode(): string {
  let digits = '';
  for (let i = 0; i < 4; i += 1) {
    digits += randomInt(0, 10).toString();
  }

  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += RECOVERY_ALPHA[randomInt(0, RECOVERY_ALPHA.length)];
  }

  return `WRG-${digits}-${suffix}`;
}

export function isValidRecoveryCode(code: string): boolean {
  return /^WRG-\d{4}-[A-Z0-9]{4}$/.test(normalizeRecoveryCode(code));
}

export async function hashSecret(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifySecret(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export async function signSessionToken(payload: {
  idWarung: string;
  namaWarung: string;
  sessionVersion?: number;
}): Promise<string> {
  return new SignJWT({
    idWarung: payload.idWarung,
    namaWarung: payload.namaWarung,
    sessionVersion: resolveSessionVersion(payload.sessionVersion),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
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
    if (typeof payload.idWarung !== 'string' || typeof payload.namaWarung !== 'string') {
      return null;
    }
    return payload as SessionPayload;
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
      return (
        process.env.CONTEXT === 'production' ||
        process.env.CONTEXT === 'deploy-preview' ||
        process.env.CONTEXT === 'branch-deploy'
      );
    }
  }
  return (
    process.env.CONTEXT === 'production' ||
    process.env.CONTEXT === 'deploy-preview' ||
    process.env.CONTEXT === 'branch-deploy' ||
    process.env.NODE_ENV === 'production'
  );
}

export function buildSessionCookie(token: string, req?: Request): string {
  const securePart = isSecureRequest(req) ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SECONDS}${securePart}`;
}

export function buildClearSessionCookie(req?: Request): string {
  const securePart = isSecureRequest(req) ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${securePart}`;
}
