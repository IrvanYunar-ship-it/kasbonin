import type { Context } from '@netlify/functions';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SESSION_COOKIE_NAME,
  generateRecoveryCode,
  hashSecret,
  isValidRecoveryCode,
  parseCookies,
  signSessionToken,
  verifySecret,
  verifySessionToken,
} from './auth';
import { authRegisterSchema, syncPushSchema } from './validation';

interface MemoryDoc {
  data: Record<string, unknown>;
  subcollections: Map<string, Map<string, MemoryDoc>>;
}

const memoryStore = new Map<string, MemoryDoc>();
const warungNamesStore = new Map<string, MemoryDoc>();

function getCollectionMap(name: string): Map<string, MemoryDoc> {
  if (name === 'warung') return memoryStore;
  if (name === 'warung_names') return warungNamesStore;
  throw new Error(`Unexpected root collection: ${name}`);
}

function getOrCreateCollection(
  parentMap: Map<string, MemoryDoc>,
  docId: string,
  subName: string,
): Map<string, MemoryDoc> {
  let parent = parentMap.get(docId);
  if (!parent) {
    parent = { data: {}, subcollections: new Map() };
    parentMap.set(docId, parent);
  }
  let sub = parent.subcollections.get(subName);
  if (!sub) {
    sub = new Map();
    parent.subcollections.set(subName, sub);
  }
  return sub;
}

function makeDocRef(collectionMap: Map<string, MemoryDoc>, docId: string) {
  return {
    id: docId,
    async get() {
      const entry = collectionMap.get(docId);
      return {
        id: docId,
        exists: Boolean(entry),
        ref: makeDocRef(collectionMap, docId),
        data: () => (entry ? { ...entry.data } : undefined),
      };
    },
    async set(data: Record<string, unknown>, options?: { merge?: boolean }) {
      const existing = collectionMap.get(docId);
      const nextData =
        options?.merge && existing ? { ...existing.data, ...data } : { ...data };
      collectionMap.set(docId, {
        data: nextData,
        subcollections: existing?.subcollections ?? new Map(),
      });
    },
    async update(data: Record<string, unknown>) {
      const existing = collectionMap.get(docId);
      if (!existing) {
        throw new Error(`Document ${docId} does not exist`);
      }
      existing.data = { ...existing.data, ...data };
    },
    async delete() {
      collectionMap.delete(docId);
    },
    collection(subName: string) {
      const subMap = getOrCreateCollection(collectionMap, docId, subName);
      return makeCollectionRef(subMap);
    },
  };
}

function makeCollectionRef(collectionMap: Map<string, MemoryDoc>) {
  return {
    doc(docId: string) {
      return makeDocRef(collectionMap, docId);
    },
    async get() {
      const docs = Array.from(collectionMap.entries()).map(([id, entry]) => ({
        id,
        exists: true,
        ref: makeDocRef(collectionMap, id),
        data: () => ({ ...entry.data }),
      }));
      return {
        empty: docs.length === 0,
        docs,
      };
    },
    where(field: string, _op: string, value: unknown) {
      let maxResults = Number.POSITIVE_INFINITY;
      const query = {
        limit(count: number) {
          maxResults = count;
          return query;
        },
        async get() {
          const matched = Array.from(collectionMap.entries())
            .filter(([, entry]) => entry.data[field] === value)
            .slice(0, maxResults)
            .map(([id, entry]) => ({
              id,
              exists: true,
              ref: makeDocRef(collectionMap, id),
              data: () => ({ ...entry.data }),
            }));
          return {
            empty: matched.length === 0,
            docs: matched,
          };
        },
      };
      return query;
    },
  };
}

const mockFirestore = {
  collection(name: string) {
    return makeCollectionRef(getCollectionMap(name));
  },
  async runTransaction<T>(
    fn: (tx: {
      get: (refOrQuery: { get: () => Promise<unknown> }) => Promise<unknown>;
      set: (
        ref: { set: (data: Record<string, unknown>, options?: { merge?: boolean }) => Promise<void> },
        data: Record<string, unknown>,
        options?: { merge?: boolean },
      ) => void;
      update: (
        ref: { update: (data: Record<string, unknown>) => Promise<void> },
        data: Record<string, unknown>,
      ) => void;
      delete: (ref: { delete: () => Promise<void> }) => void;
    }) => Promise<T>,
  ): Promise<T> {
    const writes: Array<() => Promise<void>> = [];
    const tx = {
      get: (refOrQuery: { get: () => Promise<unknown> }) => refOrQuery.get(),
      set: (
        ref: { set: (data: Record<string, unknown>, options?: { merge?: boolean }) => Promise<void> },
        data: Record<string, unknown>,
        options?: { merge?: boolean },
      ) => {
        writes.push(() => ref.set(data, options));
      },
      update: (
        ref: { update: (data: Record<string, unknown>) => Promise<void> },
        data: Record<string, unknown>,
      ) => {
        writes.push(() => ref.update(data));
      },
      delete: (ref: { delete: () => Promise<void> }) => {
        writes.push(() => ref.delete());
      },
    };
    const result = await fn(tx);
    for (const write of writes) {
      await write();
    }
    return result;
  },
  batch() {
    const ops: Array<() => Promise<void>> = [];
    return {
      set(
        ref: { set: (data: Record<string, unknown>, options?: { merge?: boolean }) => Promise<void> },
        data: Record<string, unknown>,
        options?: { merge?: boolean },
      ) {
        ops.push(() => ref.set(data, options));
      },
      delete(ref: { delete: () => Promise<void> }) {
        ops.push(() => ref.delete());
      },
      async commit() {
        for (const op of ops) {
          await op();
        }
      },
    };
  },
};

vi.mock('./firebase', () => ({
  getFirestoreDb: () => mockFirestore,
}));

import authLoginHandler from '../auth-login';
import authLogoutHandler from '../auth-logout';
import authMeHandler from '../auth-me';
import authPasswordHandler from '../auth-password';
import authRecoveryCodeHandler from '../auth-recovery-code';
import authRegisterHandler from '../auth-register';
import authResetHandler from '../auth-reset';
import syncHandler from '../sync';

const dummyContext = {} as Context;

function extractSessionCookieHeader(res: Response): string {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return '';
  return setCookie.split(';')[0] ?? '';
}

function makeJsonRequest(
  url: string,
  method: string,
  body?: unknown,
  cookie?: string,
): Request {
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (cookie) {
    headers.Cookie = cookie;
  }
  return new Request(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('Backend edge cases', () => {
  beforeEach(() => {
    process.env.JWT_SECRET = 'test-secret-kasbonin-minimum-32-chars';
  });

  it('handles empty/malformed cookie headers and normalizes recovery codes', () => {
    expect(parseCookies(null)).toEqual({});
    expect(parseCookies('')).toEqual({});
    expect(parseCookies('a=1; b=hello%20world').b).toBe('hello world');
    expect(isValidRecoveryCode('')).toBe(false);
    expect(isValidRecoveryCode('WRG-12-ABCD')).toBe(false);
  });

  it('rejects tampered session tokens and empty register names', async () => {
    const token = await signSessionToken({ idWarung: 'w-1', namaWarung: 'Warung' });
    expect(await verifySessionToken(token.slice(0, -3) + 'xyz')).toBeNull();
    expect(await verifySessionToken('')).toBeNull();
    expect(authRegisterSchema.safeParse({ namaWarung: '', password: '1234' }).success).toBe(false);
  });

  it('rejects unauthenticated sync and me requests', async () => {
    const syncRes = await syncHandler(
      makeJsonRequest('http://localhost/api/sync', 'GET'),
      dummyContext,
    );
    expect(syncRes.status).toBe(401);
    const meRes = await authMeHandler(
      makeJsonRequest('http://localhost/api/auth-me', 'GET'),
      dummyContext,
    );
    expect(meRes.status).toBe(401);
  });
});
describe('Backend Helpers & Schemas', () => {
  beforeEach(() => {
    process.env.JWT_SECRET = 'test-secret-kasbonin-minimum-32-chars';
  });

  it('generates valid WRG-XXXX-XXXX recovery codes', () => {
    for (let i = 0; i < 15; i += 1) {
      const code = generateRecoveryCode();
      expect(isValidRecoveryCode(code)).toBe(true);
      expect(code).toMatch(/^WRG-\d{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
    }
    expect(isValidRecoveryCode('wrg-1234-abcd')).toBe(true);
    expect(isValidRecoveryCode('BAD-1234-ABCD')).toBe(false);
  });

  it('parses cookies and signs/verifies session JWT tokens', async () => {
    const token = await signSessionToken({
      idWarung: 'warung-123',
      namaWarung: 'Warung Maju',
    });
    const parsed = parseCookies(`foo=bar; ${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`);
    expect(parsed[SESSION_COOKIE_NAME]).toBe(token);

    const payload = await verifySessionToken(token);
    expect(payload?.idWarung).toBe('warung-123');
    expect(payload?.namaWarung).toBe('Warung Maju');
    expect(await verifySessionToken('invalid.jwt.token')).toBeNull();
  });

  it('validates minimum password length (4 chars) and hashes secrets securely', async () => {
    expect(
      authRegisterSchema.safeParse({ namaWarung: 'Warung 1', password: '123' }).success,
    ).toBe(false);
    expect(
      authRegisterSchema.safeParse({ namaWarung: 'Warung 1', password: '1234' }).success,
    ).toBe(true);

    const hash = await hashSecret('rahasia123');
    expect(await verifySecret('rahasia123', hash)).toBe(true);
    expect(await verifySecret('salah', hash)).toBe(false);

    const validSync = syncPushSchema.safeParse({
      items: [
        {
          id: 1,
          entityType: 'pelanggan',
          entityId: 'p-1',
          action: 'upsert',
          payload: { nama: 'Pelanggan 1' },
          createdAt: '2026-12-05T08:00:00.000Z',
          attempts: 0,
        },
      ],
    });
    expect(validSync.success).toBe(true);
  });
});

describe('Netlify Auth & Sync Endpoints', () => {
  beforeEach(() => {
    process.env.JWT_SECRET = 'test-secret-kasbonin-minimum-32-chars';
    memoryStore.clear();
    warungNamesStore.clear();
  });

  it('supports register, duplicate rejection, login, me GET/PATCH, and logout without exposing hashes', async () => {
    const wrongMethodRes = await authRegisterHandler(
      new Request('http://localhost/api/auth-register', { method: 'GET' }),
      dummyContext,
    );
    expect(wrongMethodRes.status).toBe(405);

    const registerRes = await authRegisterHandler(
      makeJsonRequest('http://localhost/api/auth-register', 'POST', {
        namaWarung: 'Warung Nusantara',
        password: 'abcd',
      }),
      dummyContext,
    );
    expect(registerRes.status).toBe(201);
    const registerBody = (await registerRes.json()) as {
      warung: { idWarung: string; namaWarung: string };
      recoveryCode: string;
    };
    expect(registerBody.warung.namaWarung).toBe('Warung Nusantara');
    expect(isValidRecoveryCode(registerBody.recoveryCode)).toBe(true);
    expect(JSON.stringify(registerBody)).not.toContain('passwordHash');
    expect(JSON.stringify(registerBody)).not.toContain('recoveryCodeHash');

    const dupRes = await authRegisterHandler(
      makeJsonRequest('http://localhost/api/auth-register', 'POST', {
        namaWarung: '  warung nusantara ',
        password: 'abcd',
      }),
      dummyContext,
    );
    expect(dupRes.status).toBe(409);

    const badLoginRes = await authLoginHandler(
      makeJsonRequest('http://localhost/api/auth-login', 'POST', {
        namaWarung: 'Warung Nusantara',
        password: 'wrong',
      }),
      dummyContext,
    );
    expect(badLoginRes.status).toBe(401);

    const loginRes = await authLoginHandler(
      makeJsonRequest('http://localhost/api/auth-login', 'POST', {
        namaWarung: 'warung nusantara',
        password: 'abcd',
      }),
      dummyContext,
    );
    expect(loginRes.status).toBe(200);
    const cookie = extractSessionCookieHeader(loginRes);
    expect(cookie).toContain(`${SESSION_COOKIE_NAME}=`);

    const unauthMeRes = await authMeHandler(
      new Request('http://localhost/api/auth-me', { method: 'GET' }),
      dummyContext,
    );
    expect(unauthMeRes.status).toBe(401);

    const meGetRes = await authMeHandler(
      makeJsonRequest('http://localhost/api/auth-me', 'GET', undefined, cookie),
      dummyContext,
    );
    expect(meGetRes.status).toBe(200);
    const meGetBody = (await meGetRes.json()) as { warung: { namaWarung: string } };
    expect(meGetBody.warung.namaWarung).toBe('Warung Nusantara');

    const mePatchRes = await authMeHandler(
      makeJsonRequest(
        'http://localhost/api/auth-me',
        'PATCH',
        { namaWarung: 'Warung Sejahtera' },
        cookie,
      ),
      dummyContext,
    );
    expect(mePatchRes.status).toBe(200);
    const mePatchBody = (await mePatchRes.json()) as { warung: { namaWarung: string } };
    expect(mePatchBody.warung.namaWarung).toBe('Warung Sejahtera');

    const logoutRes = await authLogoutHandler(
      makeJsonRequest('http://localhost/api/auth-logout', 'POST', undefined, cookie),
      dummyContext,
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('supports password change, recovery code regeneration (invalidating old code), and password reset', async () => {
    const regRes = await authRegisterHandler(
      makeJsonRequest('http://localhost/api/auth-register', 'POST', {
        namaWarung: 'Warung Harapan',
        password: 'pass1',
      }),
      dummyContext,
    );
    const regBody = (await regRes.json()) as { recoveryCode: string };
    const cookie = extractSessionCookieHeader(regRes);

    const badPassRes = await authPasswordHandler(
      makeJsonRequest(
        'http://localhost/api/auth-password',
        'POST',
        { passwordLama: 'salah', passwordBaru: 'pass2' },
        cookie,
      ),
      dummyContext,
    );
    expect(badPassRes.status).toBe(400);

    const passRes = await authPasswordHandler(
      makeJsonRequest(
        'http://localhost/api/auth-password',
        'POST',
        { passwordLama: 'pass1', passwordBaru: 'pass2' },
        cookie,
      ),
      dummyContext,
    );
    expect(passRes.status).toBe(200);
    const refreshedCookie = extractSessionCookieHeader(passRes);
    expect(refreshedCookie).toContain(`${SESSION_COOKIE_NAME}=`);

    // Cookie lama sebelum ganti password harus ditolak (sessionVersion invalid)
    const staleMeRes = await authMeHandler(
      makeJsonRequest('http://localhost/api/auth-me', 'GET', undefined, cookie),
      dummyContext,
    );
    expect(staleMeRes.status).toBe(401);

    // Cookie baru dari respons ganti password harus tetap aktif
    const freshMeRes = await authMeHandler(
      makeJsonRequest('http://localhost/api/auth-me', 'GET', undefined, refreshedCookie),
      dummyContext,
    );
    expect(freshMeRes.status).toBe(200);

    const regenRes = await authRecoveryCodeHandler(
      makeJsonRequest(
        'http://localhost/api/auth-recovery-code',
        'POST',
        { password: 'pass2' },
        refreshedCookie,
      ),
      dummyContext,
    );
    expect(regenRes.status).toBe(200);
    const regenBody = (await regenRes.json()) as { recoveryCode: string };
    expect(isValidRecoveryCode(regenBody.recoveryCode)).toBe(true);

    // Kode lama tidak boleh berlaku lagi (jika kebetulan sama, lewati cek kode lama)
    if (regenBody.recoveryCode !== regBody.recoveryCode) {
      const oldCodeReset = await authResetHandler(
        makeJsonRequest('http://localhost/api/auth-reset', 'POST', {
          namaWarung: 'Warung Harapan',
          recoveryCode: regBody.recoveryCode,
          passwordBaru: 'pass3',
        }),
        dummyContext,
      );
      expect(oldCodeReset.status).toBe(400);
    }

    const resetRes = await authResetHandler(
      makeJsonRequest('http://localhost/api/auth-reset', 'POST', {
        namaWarung: 'Warung Harapan',
        recoveryCode: regenBody.recoveryCode.toLowerCase(),
        passwordBaru: 'pass3',
      }),
      dummyContext,
    );
    expect(resetRes.status).toBe(200);

    // Cookie sebelum reset password harus ikut invalid
    const staleSyncAfterReset = await syncHandler(
      makeJsonRequest('http://localhost/api/sync', 'GET', undefined, refreshedCookie),
      dummyContext,
    );
    expect(staleSyncAfterReset.status).toBe(401);

    const loginAfterReset = await authLoginHandler(
      makeJsonRequest('http://localhost/api/auth-login', 'POST', {
        namaWarung: 'Warung Harapan',
        password: 'pass3',
      }),
      dummyContext,
    );
    expect(loginAfterReset.status).toBe(200);
  });

  it('supports idempotent POST /api/sync and GET /api/sync scoped to active warung', async () => {
    const regRes = await authRegisterHandler(
      makeJsonRequest('http://localhost/api/auth-register', 'POST', {
        namaWarung: 'Warung Sync',
        password: 'pass1',
      }),
      dummyContext,
    );
    const regBody = (await regRes.json()) as {
      warung: { idWarung: string; namaWarung: string };
    };
    const cookie = extractSessionCookieHeader(regRes);
    const idWarung = regBody.warung.idWarung;

    const pushRes = await syncHandler(
      makeJsonRequest(
        'http://localhost/api/sync',
        'POST',
        {
          items: [
            {
              id: 1,
              entityType: 'pelanggan',
              entityId: 'pel-1',
              action: 'upsert',
              payload: {
                idPelanggan: 'pel-1',
                nama: 'Pelanggan 1',
                catatan: '',
                totalUtang: 50_000,
                totalBayar: 0,
                sisaUtang: 50_000,
                status: 'belum_lunas',
                lastDate: '2026-12-05T08:00:00.000Z',
                createdAt: '2026-12-05T08:00:00.000Z',
                updatedAt: '2026-12-05T08:00:00.000Z',
              },
              createdAt: '2026-12-05T08:00:00.000Z',
              attempts: 0,
            },
            {
              id: 2,
              entityType: 'transaksi',
              entityId: 'tx-1',
              action: 'upsert',
              payload: {
                idTransaksi: 'tx-1',
                idPelanggan: 'pel-1',
                tipe: 'utang',
                nominal: 50_000,
                catatanBarang: 'Barang A',
                tanggal: '2026-12-05T08:00:00.000Z',
                createdAt: '2026-12-05T08:00:00.000Z',
                updatedAt: '2026-12-05T08:00:00.000Z',
              },
              createdAt: '2026-12-05T08:00:01.000Z',
              attempts: 0,
            },
            {
              id: 3,
              entityType: 'warung',
              entityId: idWarung,
              action: 'upsert',
              payload: {
                namaWarung: 'Warung Sync Baru',
                updatedAt: '2026-12-05T08:05:00.000Z',
              },
              createdAt: '2026-12-05T08:05:00.000Z',
              attempts: 0,
            },
          ],
        },
        cookie,
      ),
      dummyContext,
    );
    expect(pushRes.status).toBe(200);
    const pushBody = (await pushRes.json()) as {
      syncedIds: number[];
      failedIds?: number[];
      syncedAt: string;
    };
    expect(pushBody.syncedIds).toEqual([1, 2, 3]);
    expect(pushBody.failedIds).toBeUndefined();
    expect(pushRes.headers.get('set-cookie')).toContain(`${SESSION_COOKIE_NAME}=`);

    const pullRes = await syncHandler(
      makeJsonRequest('http://localhost/api/sync', 'GET', undefined, cookie),
      dummyContext,
    );
    expect(pullRes.status).toBe(200);
    const pullBody = (await pullRes.json()) as {
      warung: { idWarung: string; namaWarung: string };
      pelanggan: Array<{ idPelanggan: string; idWarung: string; nama: string }>;
      transaksi: Array<{ idTransaksi: string; idWarung: string; nominal: number }>;
    };
    expect(pullBody.warung.namaWarung).toBe('Warung Sync Baru');
    expect(pullBody.pelanggan).toHaveLength(1);
    expect(pullBody.pelanggan[0].idWarung).toBe(idWarung);
    expect(pullBody.transaksi).toHaveLength(1);
    expect(pullBody.transaksi[0].nominal).toBe(50_000);

    // Delete transaksi & idempotent re-delete
    const deleteRes = await syncHandler(
      makeJsonRequest(
        'http://localhost/api/sync',
        'POST',
        {
          items: [
            {
              id: 4,
              entityType: 'transaksi',
              entityId: 'tx-1',
              action: 'delete',
              payload: { idTransaksi: 'tx-1' },
              createdAt: '2026-12-05T08:10:00.000Z',
              attempts: 0,
            },
            {
              id: 5,
              entityType: 'transaksi',
              entityId: 'tx-1',
              action: 'delete',
              payload: { idTransaksi: 'tx-1' },
              createdAt: '2026-12-05T08:10:01.000Z',
              attempts: 0,
            },
          ],
        },
        cookie,
      ),
      dummyContext,
    );
    expect(deleteRes.status).toBe(200);
    const deleteBody = (await deleteRes.json()) as { syncedIds: number[] };
    expect(deleteBody.syncedIds).toEqual([4, 5]);

    const pullAfterDelete = await syncHandler(
      makeJsonRequest('http://localhost/api/sync', 'GET', undefined, cookie),
      dummyContext,
    );
    const pullAfterBody = (await pullAfterDelete.json()) as { transaksi: unknown[] };
    expect(pullAfterBody.transaksi).toHaveLength(0);

    // Path injection on entityId must be rejected with HTTP 400
    const pathInjectionRes = await syncHandler(
      makeJsonRequest(
        'http://localhost/api/sync',
        'POST',
        {
          items: [
            {
              id: 6,
              entityType: 'pelanggan',
              entityId: 'a/sub/b',
              action: 'delete',
              payload: {},
              createdAt: '2026-12-05T08:11:00.000Z',
              attempts: 0,
            },
          ],
        },
        cookie,
      ),
      dummyContext,
    );
    expect(pathInjectionRes.status).toBe(400);
  });

  it('preserves itemized transaksi on sync round-trip, clears items on direct overwrite, and rejects malformed items', async () => {
    const regRes = await authRegisterHandler(
      makeJsonRequest('http://localhost/api/auth-register', 'POST', {
        namaWarung: 'Warung Barang Sync',
        password: 'pass1',
      }),
      dummyContext,
    );
    const cookie = extractSessionCookieHeader(regRes);

    const pushItemizedRes = await syncHandler(
      makeJsonRequest(
        'http://localhost/api/sync',
        'POST',
        {
          items: [
            {
              id: 10,
              entityType: 'transaksi',
              entityId: 'tx-items-1',
              action: 'upsert',
              payload: {
                idTransaksi: 'tx-items-1',
                idPelanggan: 'pel-1',
                tipe: 'utang',
                nominal: 25_000,
                catatanBarang: 'Barang A ×2, Barang B',
                items: [
                  { nama: 'Barang A', qty: 2, harga: 5_000 },
                  { nama: 'Barang B', qty: 1, harga: 15_000 },
                ],
                tanggal: '2026-12-05T08:00:00.000Z',
                createdAt: '2026-12-05T08:00:00.000Z',
                updatedAt: '2026-12-05T08:00:00.000Z',
              },
              createdAt: '2026-12-05T08:00:00.000Z',
              attempts: 0,
            },
            {
              id: 11,
              entityType: 'transaksi',
              entityId: 'tx-items-bad',
              action: 'upsert',
              payload: {
                idTransaksi: 'tx-items-bad',
                idPelanggan: 'pel-1',
                tipe: 'utang',
                nominal: 10_000,
                catatanBarang: 'Rusak',
                items: [{ nama: '', qty: 0, harga: -500 }],
                tanggal: '2026-12-05T08:00:00.000Z',
                createdAt: '2026-12-05T08:00:00.000Z',
                updatedAt: '2026-12-05T08:00:00.000Z',
              },
              createdAt: '2026-12-05T08:00:01.000Z',
              attempts: 0,
            },
          ],
        },
        cookie,
      ),
      dummyContext,
    );
    expect(pushItemizedRes.status).toBe(200);
    const pushItemizedBody = (await pushItemizedRes.json()) as {
      syncedIds: number[];
      failedIds?: number[];
      failedItems?: Array<{ id: number; reason: string; permanent: boolean }>;
    };
    expect(pushItemizedBody.syncedIds).toEqual([10]);
    expect(pushItemizedBody.failedIds).toEqual([11]);
    expect(pushItemizedBody.failedItems).toEqual([
      expect.objectContaining({
        id: 11,
        reason: 'invalid_payload',
        permanent: true,
      }),
    ]);

    const pull1 = await syncHandler(
      makeJsonRequest('http://localhost/api/sync', 'GET', undefined, cookie),
      dummyContext,
    );
    const pull1Body = (await pull1.json()) as {
      transaksi: Array<{
        idTransaksi: string;
        items?: Array<{ nama: string; qty: number; harga: number }>;
      }>;
    };
    expect(pull1Body.transaksi).toHaveLength(1);
    expect(pull1Body.transaksi[0].items).toEqual([
      { nama: 'Barang A', qty: 2, harga: 5_000 },
      { nama: 'Barang B', qty: 1, harga: 15_000 },
    ]);

    // Overwrite same transaction without items (direct total mode) must remove old items in Firestore
    const pushDirectRes = await syncHandler(
      makeJsonRequest(
        'http://localhost/api/sync',
        'POST',
        {
          items: [
            {
              id: 12,
              entityType: 'transaksi',
              entityId: 'tx-items-1',
              action: 'upsert',
              payload: {
                idTransaksi: 'tx-items-1',
                idPelanggan: 'pel-1',
                tipe: 'utang',
                nominal: 30_000,
                catatanBarang: 'Kasbon langsung',
                tanggal: '2026-12-05T08:00:00.000Z',
                createdAt: '2026-12-05T08:00:00.000Z',
                updatedAt: '2026-12-05T08:05:00.000Z',
              },
              createdAt: '2026-12-05T08:05:00.000Z',
              attempts: 0,
            },
          ],
        },
        cookie,
      ),
      dummyContext,
    );
    expect(pushDirectRes.status).toBe(200);

    const pull2 = await syncHandler(
      makeJsonRequest('http://localhost/api/sync', 'GET', undefined, cookie),
      dummyContext,
    );
    const pull2Body = (await pull2.json()) as {
      transaksi: Array<{
        idTransaksi: string;
        nominal: number;
        items?: Array<{ nama: string; qty: number; harga: number }>;
      }>;
    };
    expect(pull2Body.transaksi[0].nominal).toBe(30_000);
    expect(pull2Body.transaksi[0].items).toBeUndefined();
  });

  it('maintains transactional namaWarungKey uniqueness, releases old name on rename, and supports legacy accounts without sessionVersion', async () => {
    const regA = await authRegisterHandler(
      makeJsonRequest('http://localhost/api/auth-register', 'POST', {
        namaWarung: 'Warung Pertama',
        password: 'pass1',
      }),
      dummyContext,
    );
    expect(regA.status).toBe(201);
    const cookieA = extractSessionCookieHeader(regA);

    const regB = await authRegisterHandler(
      makeJsonRequest('http://localhost/api/auth-register', 'POST', {
        namaWarung: 'Warung Kedua',
        password: 'pass1',
      }),
      dummyContext,
    );
    expect(regB.status).toBe(201);
    const bodyB = (await regB.json()) as { warung: { idWarung: string } };
    const cookieB = extractSessionCookieHeader(regB);

    // Sync rename Warung B ke nama Warung Pertama harus mengembalikan failedItems warung_name_conflict
    const conflictSyncRes = await syncHandler(
      makeJsonRequest(
        'http://localhost/api/sync',
        'POST',
        {
          items: [
            {
              id: 21,
              entityType: 'warung',
              entityId: bodyB.warung.idWarung,
              action: 'upsert',
              payload: { namaWarung: 'warung pertama' },
              createdAt: '2026-12-06T08:00:00.000Z',
              attempts: 0,
            },
          ],
        },
        cookieB,
      ),
      dummyContext,
    );
    expect(conflictSyncRes.status).toBe(200);
    const conflictSyncBody = (await conflictSyncRes.json()) as {
      syncedIds: number[];
      failedIds?: number[];
      failedItems?: Array<{ id: number; reason: string; permanent: boolean }>;
    };
    expect(conflictSyncBody.syncedIds).toEqual([]);
    expect(conflictSyncBody.failedIds).toEqual([21]);
    expect(conflictSyncBody.failedItems?.[0]).toMatchObject({
      id: 21,
      reason: 'warung_name_conflict',
      permanent: true,
    });

    // Rename Warung A ke nama baru melepaskan nama "Warung Pertama" agar bisa dipakai akun lain
    const renameA = await authMeHandler(
      makeJsonRequest(
        'http://localhost/api/auth-me',
        'PATCH',
        { namaWarung: 'Warung Pertama Baru' },
        cookieA,
      ),
      dummyContext,
    );
    expect(renameA.status).toBe(200);

    const regC = await authRegisterHandler(
      makeJsonRequest('http://localhost/api/auth-register', 'POST', {
        namaWarung: 'Warung Pertama',
        password: 'pass1',
      }),
      dummyContext,
    );
    expect(regC.status).toBe(201);

    // Simulasi akun legacy tanpa field sessionVersion dan tanpa doc warung_names
    memoryStore.set('legacy-warung', {
      data: {
        namaWarung: 'Warung Lama',
        namaWarungKey: 'warung lama',
        passwordHash: await hashSecret('pass1'),
        recoveryCodeHash: await hashSecret('WRG-1234-ABCD'),
      },
      subcollections: new Map(),
    });
    const legacyToken = await signSessionToken({
      idWarung: 'legacy-warung',
      namaWarung: 'Warung Lama',
    });
    const legacyCookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(legacyToken)}`;
    const legacyMe = await authMeHandler(
      makeJsonRequest('http://localhost/api/auth-me', 'GET', undefined, legacyCookie),
      dummyContext,
    );
    expect(legacyMe.status).toBe(200);
  });
});

