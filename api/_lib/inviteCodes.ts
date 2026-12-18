import { randomInt } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';

export const INVITE_CODES_COLLECTION = 'invite_codes';
export const INVITE_CODE_TTL_MS = 24 * 60 * 60 * 1000; // 24 jam
export const MAX_ACTIVE_INVITE_CODES = 50;

export type InviteCodeStatus = 'active' | 'used' | 'revoked';

export interface InviteCodeDoc {
  code: string;
  label?: string;
  status: InviteCodeStatus;
  createdAt: string;
  expiresAt: string;
  usedAt?: string;
  usedByWarungId?: string;
  usedByNamaWarung?: string;
  usedByNomorWa?: string;
  revokedAt?: string;
}

export interface AdminInvitesCounts {
  total: number;
  active: number;
  used: number;
  revoked: number;
}

const TRIVIAL_CODES = new Set([
  '0000',
  '1111',
  '2222',
  '3333',
  '4444',
  '5555',
  '6666',
  '7777',
  '8888',
  '9999',
  '1234',
  '2345',
  '3456',
  '4567',
  '5678',
  '6789',
  '9876',
  '8765',
  '7654',
  '6543',
  '5432',
  '4321',
]);

function isTrivialInviteCode(code: string): boolean {
  if (TRIVIAL_CODES.has(code)) return true;
  if (/^(\d)\1{3}$/.test(code)) return true;
  return false;
}

function mapDocToInviteCode(docId: string, raw: Record<string, unknown>): InviteCodeDoc {
  const status: InviteCodeStatus =
    raw.status === 'used' || raw.status === 'revoked' ? raw.status : 'active';

  return {
    code: typeof raw.code === 'string' && raw.code ? raw.code : docId,
    ...(typeof raw.label === 'string' && raw.label.trim().length > 0
      ? { label: raw.label.trim() }
      : {}),
    status,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    expiresAt: typeof raw.expiresAt === 'string' ? raw.expiresAt : '',
    ...(typeof raw.usedAt === 'string' ? { usedAt: raw.usedAt } : {}),
    ...(typeof raw.usedByWarungId === 'string' ? { usedByWarungId: raw.usedByWarungId } : {}),
    ...(typeof raw.usedByNamaWarung === 'string' ? { usedByNamaWarung: raw.usedByNamaWarung } : {}),
    ...(typeof raw.usedByNomorWa === 'string' ? { usedByNomorWa: raw.usedByNomorWa } : {}),
    ...(typeof raw.revokedAt === 'string' ? { revokedAt: raw.revokedAt } : {}),
  };
}

export function isInviteCodeExpired(doc: Pick<InviteCodeDoc, 'status' | 'expiresAt'>, nowMs = Date.now()): boolean {
  if (doc.status !== 'active') return false;
  const expiresMs = Date.parse(doc.expiresAt);
  return !Number.isFinite(expiresMs) || expiresMs <= nowMs;
}

/**
 * Lazy auto-delete untuk seluruh kode undangan `active` yang sudah melewati masa berlaku 24 jam.
 */
export async function cleanupExpiredInviteCodes(
  db: Firestore,
  nowMs = Date.now(),
): Promise<InviteCodeDoc[]> {
  const snap = await db.collection(INVITE_CODES_COLLECTION).get();
  const kept: InviteCodeDoc[] = [];

  for (const doc of snap.docs) {
    const mapped = mapDocToInviteCode(doc.id, doc.data() as Record<string, unknown>);
    if (isInviteCodeExpired(mapped, nowMs)) {
      await doc.ref.delete();
      continue;
    }
    kept.push(mapped);
  }

  return kept;
}

export async function listInviteCodes(
  db: Firestore,
  nowMs = Date.now(),
): Promise<{ invites: InviteCodeDoc[]; counts: AdminInvitesCounts }> {
  const invites = await cleanupExpiredInviteCodes(db, nowMs);
  invites.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));

  let active = 0;
  let used = 0;
  let revoked = 0;
  for (const item of invites) {
    if (item.status === 'active') active += 1;
    else if (item.status === 'used') used += 1;
    else revoked += 1;
  }

  return {
    invites,
    counts: {
      total: invites.length,
      active,
      used,
      revoked,
    },
  };
}

export async function generateUniqueInviteCode(
  db: Firestore,
  params?: { label?: string; nowMs?: number },
): Promise<InviteCodeDoc> {
  const nowMs = params?.nowMs ?? Date.now();
  const existing = await cleanupExpiredInviteCodes(db, nowMs);
  const activeCount = existing.filter((item) => item.status === 'active').length;
  if (activeCount >= MAX_ACTIVE_INVITE_CODES) {
    throw new Error(`Maksimal ${MAX_ACTIVE_INVITE_CODES} kode undangan aktif sekaligus.`);
  }

  const existingCodes = new Set(existing.map((item) => item.code));
  let chosenCode: string | null = null;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const candidate = String(randomInt(1000, 10000));
    if (isTrivialInviteCode(candidate) || existingCodes.has(candidate)) {
      continue;
    }
    chosenCode = candidate;
    break;
  }

  if (!chosenCode) {
    throw new Error('Gagal menghasilkan kode undangan 4 angka unik. Coba lagi.');
  }

  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + INVITE_CODE_TTL_MS).toISOString();
  const cleanLabel = params?.label?.trim();

  const docData: InviteCodeDoc = {
    code: chosenCode,
    ...(cleanLabel ? { label: cleanLabel } : {}),
    status: 'active',
    createdAt,
    expiresAt,
  };

  await db.collection(INVITE_CODES_COLLECTION).doc(chosenCode).set(docData);
  return docData;
}

export async function revokeInviteCode(
  db: Firestore,
  code: string,
  nowMs = Date.now(),
): Promise<'revoked' | 'deleted' | 'not_found'> {
  const ref = db.collection(INVITE_CODES_COLLECTION).doc(code);
  const snap = await ref.get();
  if (!snap.exists) {
    return 'not_found';
  }

  const mapped = mapDocToInviteCode(snap.id, snap.data() as Record<string, unknown>);
  if (isInviteCodeExpired(mapped, nowMs)) {
    await ref.delete();
    return 'deleted';
  }

  if (mapped.status !== 'active') {
    await ref.delete();
    return 'deleted';
  }

  await ref.update({
    status: 'revoked',
    revokedAt: new Date(nowMs).toISOString(),
  });
  return 'revoked';
}

export async function purgeInviteHistory(
  db: Firestore,
  nowMs = Date.now(),
): Promise<number> {
  const snap = await db.collection(INVITE_CODES_COLLECTION).get();
  let deletedCount = 0;

  for (const doc of snap.docs) {
    const mapped = mapDocToInviteCode(doc.id, doc.data() as Record<string, unknown>);
    if (mapped.status !== 'active' || isInviteCodeExpired(mapped, nowMs)) {
      await doc.ref.delete();
      deletedCount += 1;
    }
  }

  return deletedCount;
}
