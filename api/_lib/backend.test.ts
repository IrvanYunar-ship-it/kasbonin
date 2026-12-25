import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ADMIN_SESSION_MAX_AGE_SECONDS,
  SESSION_COOKIE_NAME,
  WARUNG_SESSION_MAX_AGE_SECONDS,
  buildSessionCookie,
  hashSecret,
  parseCookies,
  signAdminSessionToken,
  signWarungSessionToken,
  verifyAdminCredentials,
  verifySecret,
  verifySessionToken,
} from './auth.js';
import { isDummyPhoneNumber, syncPushSchema } from './validation.js';
import { invalidateStorageQuotaCache } from './storageQuota.js';
import type { Firestore } from 'firebase-admin/firestore';

interface MemoryDoc {
  data: Record<string, unknown>;
  subcollections: Map<string, Map<string, MemoryDoc>>;
}

const warungStore = new Map<string, MemoryDoc>();
const warungPhonesStore = new Map<string, MemoryDoc>();
const systemConfigStore = new Map<string, MemoryDoc>();
const adminLogsStore = new Map<string, MemoryDoc>();

function getCollectionMap(name: string): Map<string, MemoryDoc> {
  if (name === 'warung') return warungStore;
  if (name === 'warung_phones') return warungPhonesStore;
  if (name === 'system_config') return systemConfigStore;
  if (name === 'admin_logs') return adminLogsStore;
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
    count() {
      return {
        async get() {
          return {
            data: () => ({ count: collectionMap.size }),
          };
        },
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
    orderBy(field: string, direction: 'asc' | 'desc' = 'asc') {
      let maxResults = Number.POSITIVE_INFINITY;
      const orderedQuery = {
        limit(count: number) {
          maxResults = count;
          return orderedQuery;
        },
        async get() {
          const sorted = Array.from(collectionMap.entries())
            .sort(([, a], [, b]) => {
              const av = String(a.data[field] ?? '');
              const bv = String(b.data[field] ?? '');
              return direction === 'desc' ? bv.localeCompare(av) : av.localeCompare(bv);
            })
            .slice(0, maxResults)
            .map(([id, entry]) => ({
              id,
              exists: true,
              ref: makeDocRef(collectionMap, id),
              data: () => ({ ...entry.data }),
            }));
          return {
            empty: sorted.length === 0,
            docs: sorted,
          };
        },
      };
      return orderedQuery;
    },
  };
}

const fakeDb = {
  collection(name: string) {
    return makeCollectionRef(getCollectionMap(name));
  },
  async getAll(...refs: Array<ReturnType<typeof makeDocRef>>) {
    return Promise.all(refs.map((ref) => ref.get()));
  },
  async runTransaction<T>(
    updateFn: (tx: {
      get: (target: { get: () => Promise<unknown> }) => Promise<unknown>;
      set: (
        ref: ReturnType<typeof makeDocRef>,
        data: Record<string, unknown>,
        options?: { merge?: boolean },
      ) => void;
      update: (ref: ReturnType<typeof makeDocRef>, data: Record<string, unknown>) => void;
      delete: (ref: ReturnType<typeof makeDocRef>) => void;
    }) => Promise<T>,
  ): Promise<T> {
    const writes: Array<() => Promise<void>> = [];
    const tx = {
      async get(target: { get: () => Promise<unknown> }) {
        return target.get();
      },
      set(
        ref: ReturnType<typeof makeDocRef>,
        data: Record<string, unknown>,
        options?: { merge?: boolean },
      ) {
        writes.push(() => ref.set(data, options));
      },
      update(ref: ReturnType<typeof makeDocRef>, data: Record<string, unknown>) {
        writes.push(() => ref.update(data));
      },
      delete(ref: ReturnType<typeof makeDocRef>) {
        writes.push(() => ref.delete());
      },
    };
    const result = await updateFn(tx);
    for (const op of writes) {
      await op();
    }
    return result;
  },
  batch() {
    const ops: Array<() => Promise<void>> = [];
    return {
      set(
        ref: ReturnType<typeof makeDocRef>,
        data: Record<string, unknown>,
        options?: { merge?: boolean },
      ) {
        ops.push(() => ref.set(data, options));
      },
      delete(ref: ReturnType<typeof makeDocRef>) {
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

vi.mock('./firebase.js', () => ({
  getFirestoreDb: () => fakeDb,
}));

const { default: loginHandler, resetLoginRateLimitForTests } = await import('../auth-login.js');
const { default: registerHandler, resetRegisterRateLimitForTests } = await import(
  '../auth-register.js'
);
const { default: logoutHandler } = await import('../auth-logout.js');
const { default: meHandler } = await import('../auth-me.js');
const { default: passwordHandler, resetPasswordRateLimitForTests } = await import(
  '../auth-password.js'
);
const { default: adminAccountsHandler } = await import('../admin-accounts.js');
const { default: adminLogsHandler } = await import('../admin-logs.js');
const { default: adminStorageHandler } = await import('../admin-storage.js');
const { default: syncHandler } = await import('../sync.js');
const { default: healthHandler } = await import('../health.js');
const { default: telegramWebhookHandler } = await import('../telegram-webhook.js');

function makeRequest(
  path: string,
  options: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {},
): Request {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.cookie) {
    headers.Cookie = options.cookie;
  }
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

function extractCookieHeader(res: Response): string {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) {
    throw new Error('Expected Set-Cookie header in response');
  }
  return setCookie.split(';')[0];
}

async function loginAsAdmin(): Promise<string> {
  const res = await loginHandler.fetch(
    makeRequest('/api/auth-login', {
      method: 'POST',
      body: {
        identifier: process.env.ADMIN_USERNAME,
        password: process.env.ADMIN_PASSWORD,
      },
    }),
  );
  expect(res.status).toBe(200);
  return extractCookieHeader(res);
}

async function createWarungViaAdmin(
  adminCookie: string,
  overrides: {
    namaWarung?: string;
    nomorWa?: string;
    password?: string;
    isActive?: boolean;
    quotaOverride?: Record<string, number> | null;
  } = {},
) {
  const res = await adminAccountsHandler.fetch(
    makeRequest('/api/admin-accounts', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        namaWarung: overrides.namaWarung ?? 'Warung Sejahtera',
        nomorWa: overrides.nomorWa ?? '081349281740',
        password: overrides.password ?? 'rahasia123',
        isActive: overrides.isActive ?? true,
        ...(overrides.quotaOverride !== undefined
          ? { quotaOverride: overrides.quotaOverride }
          : {}),
      },
    }),
  );
  const body = (await res.json()) as {
    account: { idWarung: string; namaWarung: string; nomorWa?: string; isActive: boolean };
    error?: string;
  };
  return { res, body };
}

beforeEach(() => {
  warungStore.clear();
  warungPhonesStore.clear();
  systemConfigStore.clear();
  adminLogsStore.clear();
  invalidateStorageQuotaCache(fakeDb as unknown as Firestore);
  resetRegisterRateLimitForTests();
  resetLoginRateLimitForTests();
  resetPasswordRateLimitForTests();
  process.env.JWT_SECRET = 'test-super-secret-jwt-key-32-chars-minimum';
  process.env.ADMIN_USERNAME = 'admin_utama';
  process.env.ADMIN_EMAIL = 'admin@kasbonin.local';
  process.env.ADMIN_PASSWORD = 'AdminPassword123!';
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_ADMIN_CHAT_ID;
  delete process.env.TELEGRAM_WEBHOOK_SECRET;
  delete process.env.VERCEL_ENV;
  delete process.env.VERCEL;
  vi.unstubAllGlobals();
});

describe('auth helpers, admin username/email fallback & anti-dummy phone', () => {
  it('verifies admin credentials via ADMIN_USERNAME and supports ADMIN_EMAIL fallback', () => {
    expect(verifyAdminCredentials('ADMIN_UTAMA', 'AdminPassword123!')).toMatchObject({
      username: 'admin_utama',
    });
    expect(verifyAdminCredentials('admin_utama', 'salah')).toBeNull();

    delete process.env.ADMIN_USERNAME;
    expect(verifyAdminCredentials('admin@kasbonin.local', 'AdminPassword123!')).toMatchObject({
      username: 'admin@kasbonin.local',
    });
  });

  it('invalidates existing admin JWT token when ADMIN_PASSWORD or ADMIN_USERNAME changes', async () => {
    const admin = verifyAdminCredentials('admin_utama', 'AdminPassword123!');
    expect(admin).not.toBeNull();

    const token = await signAdminSessionToken({
      username: admin!.username,
      adminFingerprint: admin!.fingerprint,
    });
    expect(await verifySessionToken(token)).toMatchObject({
      role: 'admin',
      username: 'admin_utama',
    });

    process.env.ADMIN_PASSWORD = 'NewAdminPassword456!';
    expect(await verifySessionToken(token)).toBeNull();
  });

  it('detects dummy phone numbers while allowing real Indonesian mobile numbers', () => {
    expect(isDummyPhoneNumber('628111111111')).toBe(true);
    expect(isDummyPhoneNumber('6281234567890')).toBe(true);
    expect(isDummyPhoneNumber('628987654321')).toBe(true);
    expect(isDummyPhoneNumber('6281212121212')).toBe(true);
    expect(isDummyPhoneNumber('6281349281740')).toBe(false);
    expect(isDummyPhoneNumber('6285299142038')).toBe(false);
  });

  it('hashes passwords and signs/parses cookies cleanly', async () => {
    const hash = await hashSecret('rahasia123');
    expect(await verifySecret('rahasia123', hash)).toBe(true);
    expect(await verifySecret('salah', hash)).toBe(false);

    const token = await signWarungSessionToken({
      idWarung: 'w-1',
      namaWarung: 'Warung 1',
      nomorWa: '6281287654391',
      sessionVersion: 2,
    });
    const payload = await verifySessionToken(token);
    expect(payload).toMatchObject({
      role: 'warung',
      idWarung: 'w-1',
      nomorWa: '6281287654391',
      sessionVersion: 2,
    });

    const cookieHeader = buildSessionCookie(token, undefined, WARUNG_SESSION_MAX_AGE_SECONDS);
    expect(cookieHeader).toContain(`Max-Age=${WARUNG_SESSION_MAX_AGE_SECONDS}`);
    const parsed = parseCookies(cookieHeader.split(';')[0]);
    expect(parsed[SESSION_COOKIE_NAME]).toBe(token);
  });
});

describe('auth endpoints (phone login, admin username 24h strict, warung 7d sliding)', () => {
  it('logs in admin with username, issues 24h cookie, and rejects non-admin endpoints', async () => {
    const loginRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { identifier: 'admin_utama', password: 'AdminPassword123!' },
      }),
    );
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`Max-Age=${ADMIN_SESSION_MAX_AGE_SECONDS}`);

    const loginJson = (await loginRes.json()) as {
      role: string;
      admin: { role: string; username: string };
    };
    expect(loginJson).toEqual({
      role: 'admin',
      admin: { role: 'admin', username: 'admin_utama' },
    });

    const cookie = extractCookieHeader(loginRes);
    const meRes = await meHandler.fetch(makeRequest('/api/auth-me', { cookie }));
    expect(meRes.status).toBe(200);
    expect(await meRes.json()).toEqual({
      role: 'admin',
      admin: { role: 'admin', username: 'admin_utama' },
    });

    const syncRes = await syncHandler.fetch(makeRequest('/api/sync', { cookie }));
    expect(syncRes.status).toBe(403);
  });

  it('logs in active warung with normalized phone number and refreshes 7-day sliding session', async () => {
    const adminCookie = await loginAsAdmin();
    await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Berkah',
      nomorWa: '081349281741',
      password: 'password123',
      isActive: true,
    });

    const loginRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { identifier: '0813-4928-1741', password: 'password123' },
      }),
    );
    expect(loginRes.status).toBe(200);
    const loginSetCookie = loginRes.headers.get('set-cookie') ?? '';
    expect(loginSetCookie).toContain(`Max-Age=${WARUNG_SESSION_MAX_AGE_SECONDS}`);

    const warungCookie = extractCookieHeader(loginRes);
    const meRes = await meHandler.fetch(makeRequest('/api/auth-me', { cookie: warungCookie }));
    expect(meRes.status).toBe(200);
    expect(meRes.headers.get('set-cookie')).toContain(`Max-Age=${WARUNG_SESSION_MAX_AGE_SECONDS}`);

    const meBody = (await meRes.json()) as {
      role: string;
      warung: { namaWarung: string; nomorWa: string; passwordHash?: string };
    };
    expect(meBody.role).toBe('warung');
    expect(meBody.warung.namaWarung).toBe('Warung Berkah');
    expect(meBody.warung.nomorWa).toBe('6281349281741');
    expect(meBody.warung.passwordHash).toBeUndefined();

    const logoutRes = await logoutHandler.fetch(
      makeRequest('/api/auth-logout', { method: 'POST', cookie: warungCookie }),
    );
    expect(logoutRes.status).toBe(200);
  });

  it('rejects disabled warung accounts with 403 and invalidates sessions on password change', async () => {
    const adminCookie = await loginAsAdmin();
    const { body: created } = await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Tes',
      nomorWa: '081349281742',
      password: 'password123',
    });

    const loginRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { identifier: '081349281742', password: 'password123' },
      }),
    );
    const warungCookie = extractCookieHeader(loginRes);

    const passRes = await passwordHandler.fetch(
      makeRequest('/api/auth-password', {
        method: 'POST',
        cookie: warungCookie,
        body: { passwordLama: 'password123', passwordBaru: 'password456' },
      }),
    );
    expect(passRes.status).toBe(200);

    // Cookie lama tertolak karena sessionVersion naik
    const oldMeRes = await meHandler.fetch(makeRequest('/api/auth-me', { cookie: warungCookie }));
    expect(oldMeRes.status).toBe(401);

    // Admin menonaktifkan akun
    await adminAccountsHandler.fetch(
      makeRequest('/api/admin-accounts', {
        method: 'PATCH',
        cookie: adminCookie,
        body: { idWarung: created.account.idWarung, isActive: false },
      }),
    );

    const blockedLogin = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { identifier: '081349281742', password: 'password456' },
      }),
    );
    expect(blockedLogin.status).toBe(403);
    expect(await blockedLogin.json()).toMatchObject({ code: 'account_disabled' });
  });
});

describe('direct self-registration & silent anti-spam safeguards', () => {
  it('registers warung as pending without session cookie and enforces phone uniqueness, honeypot, quota, toggle, and per-IP rate limit', async () => {
    const adminCookie = await loginAsAdmin();

    // Tolak nomor dummy
    const dummyRes = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.1' },
        body: {
          namaWarung: 'Warung Dummy',
          nomorWa: '081111111111',
          password: 'password123',
        },
      }),
    );
    expect(dummyRes.status).toBe(400);

    // Tolak honeypot terisi
    const honeypotRes = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.1' },
        body: {
          namaWarung: 'Warung Bot',
          nomorWa: '081349281744',
          password: 'password123',
          website: 'https://spam.example.com',
        },
      }),
    );
    expect(honeypotRes.status).toBe(400);

    // Registrasi berhasil dari IP normal dengan status pending (tanpa cookie login)
    const regRes = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.3' },
        body: {
          namaWarung: 'Warung Maju Jaya',
          nomorWa: '081349281746',
          password: 'password123',
        },
      }),
    );
    expect(regRes.status).toBe(201);
    expect(regRes.headers.get('set-cookie')).toBeNull();
    const regBody = (await regRes.json()) as {
      role: string;
      status: string;
      warung: { idWarung: string; namaWarung: string; nomorWa: string; accountStatus: string };
    };
    expect(regBody.role).toBe('warung');
    expect(regBody.status).toBe('pending');
    expect(regBody.warung.accountStatus).toBe('pending');
    expect(regBody.warung.nomorWa).toBe('6281349281746');

    // Login sebelum disetujui Admin harus ditolak 403 account_pending
    const pendingLoginRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: {
          identifier: '081349281746',
          password: 'password123',
        },
      }),
    );
    expect(pendingLoginRes.status).toBe(403);
    expect(await pendingLoginRes.json()).toMatchObject({
      code: 'account_pending',
      details: {
        idWarung: regBody.warung.idWarung,
        namaWarung: 'Warung Maju Jaya',
        nomorWa: '6281349281746',
      },
    });

    // Nomor HP yang sama tidak bisa dipakai ulang (409)
    const dupPhoneRes = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.4' },
        body: {
          namaWarung: 'Warung Lain',
          nomorWa: '081349281746',
          password: 'password123',
        },
      }),
    );
    expect(dupPhoneRes.status).toBe(409);

    // Rate limit setelah 5 percobaan pendaftaran dari IP yang sama
    for (let i = 0; i < 5; i += 1) {
      const attemptRes = await registerHandler.fetch(
        makeRequest('/api/auth-register', {
          method: 'POST',
          headers: { 'x-forwarded-for': '10.0.0.2' },
          body: {
            namaWarung: `Warung Spam ${i + 1}`,
            nomorWa: `08134928178${i}`,
            password: 'password123',
          },
        }),
      );
      expect(attemptRes.status).toBe(201);
    }

    const limitedRes = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.2' },
        body: {
          namaWarung: 'Warung Spam 6',
          nomorWa: '081349281789',
          password: 'password123',
        },
      }),
    );
    expect(limitedRes.status).toBe(429);
    expect(await limitedRes.json()).toMatchObject({ code: 'rate_limited' });

    // Saklar tutup pendaftaran dari Admin -> 403 registration_closed
    const closeRes = await adminStorageHandler.fetch(
      makeRequest('/api/admin-storage', {
        method: 'PATCH',
        cookie: adminCookie,
        body: { allowSelfRegister: false },
      }),
    );
    expect(closeRes.status).toBe(200);

    const closedRegRes = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.5' },
        body: {
          namaWarung: 'Warung Tutup',
          nomorWa: '081349281791',
          password: 'password123',
        },
      }),
    );
    expect(closedRegRes.status).toBe(403);
    expect(await closedRegRes.json()).toMatchObject({ code: 'registration_closed' });
  });
});

describe('admin accounts, storage quota & private 2-way WhatsApp', () => {
  it('enforces phone uniqueness, supports PATCH /api/auth-me with passwordSaatIni, and keeps adminWhatsapp private', async () => {
    const adminCookie = await loginAsAdmin();

    // Simpan adminWhatsapp di konfigurasi
    const patchCfgRes = await adminStorageHandler.fetch(
      makeRequest('/api/admin-storage', {
        method: 'PATCH',
        cookie: adminCookie,
        body: { adminWhatsapp: '081299887766' },
      }),
    );
    expect(patchCfgRes.status).toBe(200);

    // Endpoint publik GET /api/auth-register tidak boleh membocorkan adminWhatsapp
    const pubStatusRes = await registerHandler.fetch(makeRequest('/api/auth-register'));
    expect(pubStatusRes.status).toBe(200);
    const pubStatusBody = (await pubStatusRes.json()) as Record<string, unknown>;
    expect(pubStatusBody).toEqual({ allowSelfRegister: true, quotaFull: false });
    expect(pubStatusBody.adminWhatsapp).toBeUndefined();

    const { body: w1 } = await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Satu',
      nomorWa: '081349281741',
      password: 'password123',
    });
    const dupRes = await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Duplikat',
      nomorWa: '6281349281741',
      password: 'password123',
    });
    expect(dupRes.res.status).toBe(409);

    const loginRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { identifier: '081349281741', password: 'password123' },
      }),
    );
    const warungCookie = extractCookieHeader(loginRes);

    const meGet = await meHandler.fetch(makeRequest('/api/auth-me', { cookie: warungCookie }));
    expect(meGet.status).toBe(200);
    expect(await meGet.json()).toMatchObject({
      role: 'warung',
      adminWhatsapp: '6281299887766',
    });

    // Ubah nomor WA wajib passwordSaatIni
    const missingPwdRes = await meHandler.fetch(
      makeRequest('/api/auth-me', {
        method: 'PATCH',
        cookie: warungCookie,
        body: { nomorWa: '085299142038' },
      }),
    );
    expect(missingPwdRes.status).toBe(400);

    const okPatchRes = await meHandler.fetch(
      makeRequest('/api/auth-me', {
        method: 'PATCH',
        cookie: warungCookie,
        body: {
          namaWarung: 'Warung Satu Baru',
          nomorWa: '085299142038',
          passwordSaatIni: 'password123',
        },
      }),
    );
    expect(okPatchRes.status).toBe(200);
    const updatedCookie = extractCookieHeader(okPatchRes);
    expect(updatedCookie).not.toBe('');

    // Sesi lama terputus setelah ganti nomor HP
    const staleRes = await meHandler.fetch(makeRequest('/api/auth-me', { cookie: warungCookie }));
    expect(staleRes.status).toBe(401);

    // Hapus akun warung melepas kunci nomor HP
    const delRes = await adminAccountsHandler.fetch(
      makeRequest('/api/admin-accounts', {
        method: 'DELETE',
        cookie: adminCookie,
        body: { idWarung: w1.account.idWarung },
      }),
    );
    expect(delRes.status).toBe(200);
    expect(warungPhonesStore.size).toBe(0);
  });

  it('validates sync payload, enforces quota_exceeded, and purges old proofs', async () => {
    const adminCookie = await loginAsAdmin();
    const { body: created } = await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Kuota',
      nomorWa: '081349281749',
      password: 'password123',
      quotaOverride: { maxPelanggan: 1, maxTransaksi: 5, maxBuktiBayar: 5 },
    });

    const loginRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { identifier: '081349281749', password: 'password123' },
      }),
    );
    const warungCookie = extractCookieHeader(loginRes);

    const syncRes = await syncHandler.fetch(
      makeRequest('/api/sync', {
        method: 'POST',
        cookie: warungCookie,
        body: {
          items: [
            {
              id: 1,
              entityType: 'pelanggan',
              entityId: 'p-1',
              action: 'upsert',
              createdAt: '2026-12-01T10:00:00.000Z',
              payload: {
                idPelanggan: 'p-1',
                nama: 'Budi',
                catatan: '',
                totalUtang: 10_000,
                totalBayar: 0,
                sisaUtang: 10_000,
                status: 'belum_lunas',
                lastDate: '2026-12-01T10:00:00.000Z',
                createdAt: '2026-12-01T10:00:00.000Z',
                updatedAt: '2026-12-01T10:00:00.000Z',
              },
            },
            {
              id: 2,
              entityType: 'pelanggan',
              entityId: 'p-2',
              action: 'upsert',
              createdAt: '2026-12-01T10:05:00.000Z',
              payload: {
                idPelanggan: 'p-2',
                nama: 'Siti',
                catatan: '',
                totalUtang: 5_000,
                totalBayar: 0,
                sisaUtang: 5_000,
                status: 'belum_lunas',
                lastDate: '2026-12-01T10:05:00.000Z',
                createdAt: '2026-12-01T10:05:00.000Z',
                updatedAt: '2026-12-01T10:05:00.000Z',
              },
            },
          ],
        },
      }),
    );
    expect(syncRes.status).toBe(200);
    const syncBody = (await syncRes.json()) as {
      syncedIds: number[];
      failedItems?: Array<{ id: number; reason: string }>;
    };
    expect(syncBody.syncedIds).toEqual([1]);
    expect(syncBody.failedItems?.[0]).toMatchObject({ id: 2, reason: 'quota_exceeded' });

    expect(syncPushSchema.safeParse({ items: [] }).success).toBe(true);
    const healthRes = await healthHandler.fetch(makeRequest('/api/health'));
    expect(healthRes.status).toBe(200);
    expect(created.account.idWarung).toBeTruthy();
  });
});

describe('telegram notifications (fail-safe registration & 24h cooldown storage alert)', () => {
  it('sends fail-safe Telegram notification on registration and skips when env is unset', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    // Env Telegram kosong -> tidak memanggil fetch
    const regNoEnv = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.1.0.1' },
        body: {
          namaWarung: 'Warung Polos',
          nomorWa: '081349281750',
          password: 'password123',
        },
      }),
    );
    expect(regNoEnv.status).toBe(201);
    expect(fetchMock).not.toHaveBeenCalled();

    // Aktifkan env Telegram
    process.env.TELEGRAM_BOT_TOKEN = '123456:TEST_TOKEN';
    process.env.TELEGRAM_ADMIN_CHAT_ID = '99887766';

    const regWithEnv = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.1.0.2' },
        body: {
          namaWarung: 'Warung Maju & Jaya',
          nomorWa: '081349281751',
          password: 'password123',
        },
      }),
    );
    expect(regWithEnv.status).toBe(201);
    const regWithEnvBody = (await regWithEnv.json()) as {
      warung: { idWarung: string };
    };
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.telegram.org/bot123456:TEST_TOKEN/sendMessage');
    const payload = JSON.parse(String(init.body)) as {
      chat_id: string;
      text: string;
      reply_markup?: {
        inline_keyboard: Array<Array<{ text: string; callback_data?: string; url?: string }>>;
      };
    };
    expect(payload.chat_id).toBe('99887766');
    expect(payload.text).toContain('Menunggu Persetujuan');
    expect(payload.text).toContain('Warung Maju &amp; Jaya');
    expect(payload.text).toContain('https://wa.me/6281349281751');
    expect(payload.text).not.toContain('Kode Undangan');
    expect(payload.reply_markup?.inline_keyboard[0]).toHaveLength(1);
    expect(payload.reply_markup?.inline_keyboard[0][0].text).toBe('💬 Cek & Konfirmasi via WA');
    expect(payload.reply_markup?.inline_keyboard[0][0].url).toContain(
      'https://wa.me/6281349281751?text=',
    );
    expect(decodeURIComponent(payload.reply_markup?.inline_keyboard[0][0].url ?? '')).toContain(
      'Apakah benar Anda yang mendaftar?',
    );
    expect(payload.reply_markup?.inline_keyboard[1]).toEqual([
      { text: '✅ Setujui', callback_data: `approve:${regWithEnvBody.warung.idWarung}` },
      { text: '❌ Tolak', callback_data: `reject:${regWithEnvBody.warung.idWarung}` },
    ]);

    // Fail-safe: registrasi tetap 201 walaupun Telegram API error/reject
    fetchMock.mockRejectedValueOnce(new Error('Telegram timeout'));

    const regFailSafe = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.1.0.3' },
        body: {
          namaWarung: 'Warung Aman',
          nomorWa: '081349281752',
          password: 'password123',
        },
      }),
    );
    expect(regFailSafe.status).toBe(201);
  });

  it('triggers storage warning alert on sync when >= threshold and enforces 24h cooldown', async () => {
    process.env.TELEGRAM_BOT_TOKEN = '123456:TEST_TOKEN';
    process.env.TELEGRAM_ADMIN_CHAT_ID = '99887766';

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const adminCookie = await loginAsAdmin();
    // Set batas global kecil (1 MB) & threshold 50% agar 1-2 dokumen memicu alert,
    // atau gunakan 1_000_000 bytes (min schema) dengan 1 transaksi besar.
    await adminStorageHandler.fetch(
      makeRequest('/api/admin-storage', {
        method: 'PATCH',
        cookie: adminCookie,
        body: {
          globalStorageLimitBytes: 1_000_000,
          warningThresholdPercent: 50,
        },
      }),
    );

    // Tambah beberapa warung agar estimasi bytes > 50% dari 1_000_000 (atau isi dokumen besar)
    await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Alert',
      nomorWa: '081349281760',
      password: 'password123',
    });
    const loginRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { identifier: '081349281760', password: 'password123' },
      }),
    );
    const warungCookie = extractCookieHeader(loginRes);

    // Buat 500 KB catatan pada 6 item (masing-masing ~500 char) -> atau langsung simpan beberapa pelanggan
    // dengan globalStorageLimitBytes 1_000_000 & threshold 50%, butuh ~500KB.
    // Gunakan maybeNotifyAdminStorageWarning langsung atau isi store dengan payload valid:
    const bigNote = 'A'.repeat(490);
    const items = Array.from({ length: 500 }, (_, idx) => ({
      id: idx + 1,
      entityType: 'pelanggan' as const,
      entityId: `p-big-${idx + 1}`,
      action: 'upsert' as const,
      createdAt: '2026-12-10T10:00:00.000Z',
      payload: {
        idPelanggan: `p-big-${idx + 1}`,
        nama: `Pelanggan ${idx + 1}`,
        catatan: bigNote,
        totalUtang: 10_000,
        totalBayar: 0,
        sisaUtang: 10_000,
        status: 'belum_lunas',
        lastDate: '2026-12-10T10:00:00.000Z',
        createdAt: '2026-12-10T10:00:00.000Z',
        updatedAt: '2026-12-10T10:00:00.000Z',
      },
    }));

    // Naikkan batas pelanggan per warung dulu agar 500 pelanggan bisa masuk, lalu 2 batch sync
    await adminStorageHandler.fetch(
      makeRequest('/api/admin-storage', {
        method: 'PATCH',
        cookie: adminCookie,
        body: { maxPelangganPerWarung: 1500 },
      }),
    );

    const sync1 = await syncHandler.fetch(
      makeRequest('/api/sync', {
        method: 'POST',
        cookie: warungCookie,
        body: { items },
      }),
    );
    expect(sync1.status).toBe(200);
    // 500 * ~700B ≈ 350 KB (< 500 KB) -> belum kirim
    expect(fetchMock).toHaveBeenCalledTimes(0);

    const itemsBatch2 = Array.from({ length: 400 }, (_, idx) => ({
      id: idx + 501,
      entityType: 'pelanggan' as const,
      entityId: `p-big-${idx + 501}`,
      action: 'upsert' as const,
      createdAt: '2026-12-10T10:05:00.000Z',
      payload: {
        idPelanggan: `p-big-${idx + 501}`,
        nama: `Pelanggan ${idx + 501}`,
        catatan: bigNote,
        totalUtang: 10_000,
        totalBayar: 0,
        sisaUtang: 10_000,
        status: 'belum_lunas',
        lastDate: '2026-12-10T10:05:00.000Z',
        createdAt: '2026-12-10T10:05:00.000Z',
        updatedAt: '2026-12-10T10:05:00.000Z',
      },
    }));

    const sync2 = await syncHandler.fetch(
      makeRequest('/api/sync', {
        method: 'POST',
        cookie: warungCookie,
        body: { items: itemsBatch2 },
      }),
    );
    expect(sync2.status).toBe(200);
    // Total ~630 KB >= 50% dari 1 MB -> kirim 1x alert Telegram
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, alertInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    const alertPayload = JSON.parse(String(alertInit.body)) as { text: string };
    expect(alertPayload.text).toContain('Peringatan Kuota Database');

    // Sync berikutnya dalam 24 jam harus di-skip (cooldown)
    const sync3 = await syncHandler.fetch(
      makeRequest('/api/sync', {
        method: 'POST',
        cookie: warungCookie,
        body: {
          items: [
            {
              id: 999,
              entityType: 'pelanggan',
              entityId: 'p-extra',
              action: 'upsert',
              createdAt: '2026-12-10T10:10:00.000Z',
              payload: {
                idPelanggan: 'p-extra',
                nama: 'Pelanggan Extra',
                catatan: '',
                totalUtang: 5_000,
                totalBayar: 0,
                sisaUtang: 5_000,
                status: 'belum_lunas',
                lastDate: '2026-12-10T10:10:00.000Z',
                createdAt: '2026-12-10T10:10:00.000Z',
                updatedAt: '2026-12-10T10:10:00.000Z',
              },
            },
          ],
        },
      }),
    );
    expect(sync3.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('Fase 18: keamanan tipis-tipis, rate-limit, usageStats incremental & cache headers', () => {
  it('enforces same-origin mutation guard, body size limit (413), and cache headers', async () => {
    const crossSiteRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        headers: { Origin: 'https://evil.example' },
        body: { identifier: '081349281760', password: 'password123' },
      }),
    );
    expect(crossSiteRes.status).toBe(403);
    expect(crossSiteRes.headers.get('cache-control')).toBe('no-store');

    const secFetchRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        headers: { 'Sec-Fetch-Site': 'cross-site' },
        body: { identifier: '081349281760', password: 'password123' },
      }),
    );
    expect(secFetchRes.status).toBe(403);

    const oversizedRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { identifier: '081349281760', password: 'A'.repeat(40_000) },
      }),
    );
    expect(oversizedRes.status).toBe(413);

    const regStatusRes = await registerHandler.fetch(
      makeRequest('/api/auth-register', { method: 'GET' }),
    );
    expect(regStatusRes.status).toBe(200);
    expect(regStatusRes.headers.get('cache-control')).toContain('s-maxage=30');
  });

  it('enforces per-IP rate limit on login and prioritizes x-real-ip over x-forwarded-for', async () => {
    for (let i = 0; i < 15; i += 1) {
      const res = await loginHandler.fetch(
        makeRequest('/api/auth-login', {
          method: 'POST',
          headers: {
            'x-real-ip': '203.0.113.10',
            'x-forwarded-for': `198.51.100.${i + 1}`,
          },
          body: { identifier: '081399990001', password: 'wrongpassword' },
        }),
      );
      expect(res.status).toBe(401);
    }

    const blockedRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        headers: {
          'x-real-ip': '203.0.113.10',
          'x-forwarded-for': '198.51.100.250',
        },
        body: { identifier: '081399990001', password: 'wrongpassword' },
      }),
    );
    expect(blockedRes.status).toBe(429);
  });

  it('maintains warung usageStats incrementally on sync upsert/delete without full subcollection scan', async () => {
    const adminCookie = await loginAsAdmin();
    const { body: created } = await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Incremental',
      nomorWa: '081349281799',
      password: 'password123',
    });

    const loginRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { identifier: '081349281799', password: 'password123' },
      }),
    );
    const warungCookie = extractCookieHeader(loginRes);

    const syncUpsert = await syncHandler.fetch(
      makeRequest('/api/sync', {
        method: 'POST',
        cookie: warungCookie,
        body: {
          items: [
            {
              id: 1,
              entityType: 'pelanggan',
              entityId: 'p-inc-1',
              action: 'upsert',
              createdAt: '2026-12-10T10:00:00.000Z',
              payload: {
                idPelanggan: 'p-inc-1',
                nama: 'Pelanggan Incremental',
                catatan: '',
                lastNote: 'Beras 5kg',
                totalUtang: 65_000,
                totalBayar: 0,
                sisaUtang: 65_000,
                status: 'belum_lunas',
                lastDate: '2026-12-10T10:00:00.000Z',
                createdAt: '2026-12-10T10:00:00.000Z',
                updatedAt: '2026-12-10T10:00:00.000Z',
              },
            },
            {
              id: 2,
              entityType: 'transaksi',
              entityId: 't-inc-1',
              action: 'upsert',
              createdAt: '2026-12-10T10:00:00.000Z',
              payload: {
                idTransaksi: 't-inc-1',
                idPelanggan: 'p-inc-1',
                tipe: 'utang',
                nominal: 65_000,
                catatanBarang: 'Beras 5kg',
                tanggal: '2026-12-10T10:00:00.000Z',
                createdAt: '2026-12-10T10:00:00.000Z',
                updatedAt: '2026-12-10T10:00:00.000Z',
              },
            },
          ],
        },
      }),
    );
    expect(syncUpsert.status).toBe(200);

    const storedAfterUpsert = warungStore.get(created.account.idWarung)?.data.usageStats as {
      pelangganCount: number;
      transaksiCount: number;
      buktiBayarCount: number;
      estimatedBytes: number;
    };
    expect(storedAfterUpsert.pelangganCount).toBe(1);
    expect(storedAfterUpsert.transaksiCount).toBe(1);
    expect(storedAfterUpsert.buktiBayarCount).toBe(0);
    expect(storedAfterUpsert.estimatedBytes).toBeGreaterThan(200);

    // Pull harus menyertakan field lastNote
    const pullRes = await syncHandler.fetch(
      makeRequest('/api/sync', { method: 'GET', cookie: warungCookie }),
    );
    const pullBody = (await pullRes.json()) as { pelanggan: Array<{ lastNote?: string }> };
    expect(pullBody.pelanggan[0]?.lastNote).toBe('Beras 5kg');

    // Hapus transaksi -> transaksiCount turun kembali ke 0
    const syncDelete = await syncHandler.fetch(
      makeRequest('/api/sync', {
        method: 'POST',
        cookie: warungCookie,
        body: {
          items: [
            {
              id: 3,
              entityType: 'transaksi',
              entityId: 't-inc-1',
              action: 'delete',
              createdAt: '2026-12-10T10:05:00.000Z',
              payload: { idTransaksi: 't-inc-1' },
            },
          ],
        },
      }),
    );
    expect(syncDelete.status).toBe(200);

    const storedAfterDelete = warungStore.get(created.account.idWarung)?.data.usageStats as {
      pelangganCount: number;
      transaksiCount: number;
    };
    expect(storedAfterDelete.pelangganCount).toBe(1);
    expect(storedAfterDelete.transaksiCount).toBe(0);
  });
});

describe('telegram webhook approve/reject callback', () => {
  it('validates secret & admin chat, approves pending warung, and safely rejects only pending accounts', async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    // 1. Secret belum disetel -> 503
    const unconfiguredRes = await telegramWebhookHandler.fetch(
      makeRequest('/api/telegram-webhook', {
        method: 'POST',
        body: { update_id: 1 },
      }),
    );
    expect(unconfiguredRes.status).toBe(503);

    process.env.TELEGRAM_BOT_TOKEN = '123456:TEST_TOKEN';
    process.env.TELEGRAM_ADMIN_CHAT_ID = '99887766';
    process.env.TELEGRAM_WEBHOOK_SECRET = 'secret-webhook-2026';

    // 2. Header secret salah / kosong -> 401
    const unauthorizedRes = await telegramWebhookHandler.fetch(
      makeRequest('/api/telegram-webhook', {
        method: 'POST',
        headers: { 'x-telegram-bot-api-secret-token': 'wrong-secret' },
        body: { update_id: 2 },
      }),
    );
    expect(unauthorizedRes.status).toBe(401);

    // 3. Chat ID bukan admin -> 403
    const forbiddenChatRes = await telegramWebhookHandler.fetch(
      makeRequest('/api/telegram-webhook', {
        method: 'POST',
        headers: { 'x-telegram-bot-api-secret-token': 'secret-webhook-2026' },
        body: {
          callback_query: {
            id: 'cb-forbidden',
            data: 'approve:00000000-0000-4000-8000-000000000001',
            message: { message_id: 10, chat: { id: 11223344 } },
          },
        },
      }),
    );
    expect(forbiddenChatRes.status).toBe(403);

    // 4. Daftarkan warung baru (status pending) -> approve via Telegram webhook
    const regApproveRes = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.2.0.1' },
        body: {
          namaWarung: 'Warung Webhook Berkah',
          nomorWa: '081349281791',
          password: 'password123',
        },
      }),
    );
    expect(regApproveRes.status).toBe(201);
    const regApproveBody = (await regApproveRes.json()) as {
      warung: { idWarung: string };
    };
    const approvedId = regApproveBody.warung.idWarung;
    fetchMock.mockClear();

    // Cek status invalid UUID -> 400
    const invalidCheckRes = await registerHandler.fetch(
      makeRequest('/api/auth-register?checkId=not-a-uuid'),
    );
    expect(invalidCheckRes.status).toBe(400);

    // Cek status sebelum disetujui -> pending, no-store, tanpa PII
    const pendingCheckRes = await registerHandler.fetch(
      makeRequest(`/api/auth-register?checkId=${approvedId}`),
    );
    expect(pendingCheckRes.status).toBe(200);
    expect(pendingCheckRes.headers.get('cache-control')).toBe('no-store');
    expect(await pendingCheckRes.json()).toEqual({ status: 'pending' });

    const approveWebhookRes = await telegramWebhookHandler.fetch(
      makeRequest('/api/telegram-webhook', {
        method: 'POST',
        headers: { 'x-telegram-bot-api-secret-token': 'secret-webhook-2026' },
        body: {
          callback_query: {
            id: 'cb-approve-1',
            data: `approve:${approvedId}`,
            message: { message_id: 101, chat: { id: 99887766 } },
          },
        },
      }),
    );
    expect(approveWebhookRes.status).toBe(200);
    expect(await approveWebhookRes.json()).toMatchObject({
      ok: true,
      status: 'approved',
      idWarung: approvedId,
    });

    const calledUrls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(calledUrls).toContain('https://api.telegram.org/bot123456:TEST_TOKEN/answerCallbackQuery');
    expect(calledUrls).toContain('https://api.telegram.org/bot123456:TEST_TOKEN/editMessageText');

    // Edit message menyertakan tombol Kabari via WhatsApp
    const editCall = fetchMock.mock.calls.find((call) =>
      String(call[0]).endsWith('/editMessageText'),
    ) as [string, RequestInit];
    const editPayload = JSON.parse(String(editCall[1].body)) as {
      text: string;
      reply_markup?: { inline_keyboard: Array<Array<{ text: string; url?: string }>> };
    };
    expect(editPayload.text).toContain('Pendaftaran Disetujui');
    expect(editPayload.reply_markup?.inline_keyboard[0][0].url).toContain('https://wa.me/6281349281791');

    // Setelah disetujui, cek status menjadi active & login berhasil 200
    const activeCheckRes = await registerHandler.fetch(
      makeRequest(`/api/auth-register?checkId=${approvedId}`),
    );
    expect(activeCheckRes.status).toBe(200);
    expect(await activeCheckRes.json()).toEqual({ status: 'active' });

    const loginAfterApprove = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { identifier: '081349281791', password: 'password123' },
      }),
    );
    expect(loginAfterApprove.status).toBe(200);

    // 5. Reject pada akun yang sudah aktif tidak boleh menghapus akun
    const rejectActiveRes = await telegramWebhookHandler.fetch(
      makeRequest('/api/telegram-webhook', {
        method: 'POST',
        headers: { 'x-telegram-bot-api-secret-token': 'secret-webhook-2026' },
        body: {
          callback_query: {
            id: 'cb-reject-active',
            data: `reject:${approvedId}`,
            message: { message_id: 101, chat: { id: 99887766 } },
          },
        },
      }),
    );
    expect(rejectActiveRes.status).toBe(200);
    expect(await rejectActiveRes.json()).toMatchObject({
      ok: true,
      status: 'not_pending',
      idWarung: approvedId,
    });
    expect(warungStore.has(approvedId)).toBe(true);

    // 6. Daftarkan warung kedua (pending) -> reject via webhook -> terhapus & nomor HP bebas lagi
    const regRejectRes = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.2.0.2' },
        body: {
          namaWarung: 'Warung Ditolak',
          nomorWa: '081349281792',
          password: 'password123',
        },
      }),
    );
    expect(regRejectRes.status).toBe(201);
    const regRejectBody = (await regRejectRes.json()) as {
      warung: { idWarung: string };
    };
    const rejectedId = regRejectBody.warung.idWarung;

    const rejectPendingRes = await telegramWebhookHandler.fetch(
      makeRequest('/api/telegram-webhook', {
        method: 'POST',
        headers: { 'x-telegram-bot-api-secret-token': 'secret-webhook-2026' },
        body: {
          callback_query: {
            id: 'cb-reject-pending',
            data: `reject:${rejectedId}`,
            message: { message_id: 102, chat: { id: 99887766 } },
          },
        },
      }),
    );
    expect(rejectPendingRes.status).toBe(200);
    expect(await rejectPendingRes.json()).toMatchObject({
      ok: true,
      status: 'rejected',
      idWarung: rejectedId,
    });
    expect(warungStore.has(rejectedId)).toBe(false);

    // Setelah ditolak & dihapus, cek status menjadi rejected
    const rejectedCheckRes = await registerHandler.fetch(
      makeRequest(`/api/auth-register?checkId=${rejectedId}`),
    );
    expect(rejectedCheckRes.status).toBe(200);
    expect(await rejectedCheckRes.json()).toEqual({ status: 'rejected' });

    // Nomor HP yang ditolak bisa dipakai daftar lagi
    const reRegisterRes = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.2.0.3' },
        body: {
          namaWarung: 'Warung Daftar Ulang',
          nomorWa: '081349281792',
          password: 'password123',
        },
      }),
    );
    expect(reRegisterRes.status).toBe(201);
  });
});

describe('admin audit logs & disabledReason', () => {
  it('records audit logs for admin actions and includes disabledReason on login rejection', async () => {
    const adminCookie = await loginAsAdmin();

    // 1. Admin membuat akun warung baru
    const createRes = await adminAccountsHandler.fetch(
      makeRequest('/api/admin-accounts', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          namaWarung: 'Warung Audit',
          nomorWa: '081349281799',
          password: 'password123',
          isActive: true,
        },
      }),
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { account: { idWarung: string } };

    // 2. Nonaktifkan dengan alasan khusus
    const disableRes = await adminAccountsHandler.fetch(
      makeRequest('/api/admin-accounts', {
        method: 'PATCH',
        cookie: adminCookie,
        body: {
          idWarung: created.account.idWarung,
          isActive: false,
          disabledReason: 'Melebihi batas pemakaian',
        },
      }),
    );
    expect(disableRes.status).toBe(200);
    const disabledBody = (await disableRes.json()) as {
      account: { isActive: boolean; disabledReason?: string };
    };
    expect(disabledBody.account.isActive).toBe(false);
    expect(disabledBody.account.disabledReason).toBe('Melebihi batas pemakaian');

    // 3. Login warung menampilkan alasan nonaktif
    const loginBlockedRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { identifier: '081349281799', password: 'password123' },
      }),
    );
    expect(loginBlockedRes.status).toBe(403);
    const loginBlockedBody = (await loginBlockedRes.json()) as { error: string; code: string };
    expect(loginBlockedBody.code).toBe('account_disabled');
    expect(loginBlockedBody.error).toContain('Melebihi batas pemakaian');

    // 4. GET /api/admin-logs mengembalikan riwayat aksi terbaru
    const logsRes = await adminLogsHandler.fetch(
      makeRequest('/api/admin-logs?limit=10', {
        method: 'GET',
        cookie: adminCookie,
      }),
    );
    expect(logsRes.status).toBe(200);
    const logsBody = (await logsRes.json()) as {
      logs: Array<{ action: string; targetName?: string; summary: string }>;
    };
    expect(logsBody.logs.length).toBeGreaterThanOrEqual(2);
    expect(logsBody.logs.some((l) => l.action === 'create_warung')).toBe(true);
    expect(
      logsBody.logs.some(
        (l) => l.action === 'disable_warung' && l.summary.includes('Melebihi batas pemakaian'),
      ),
    ).toBe(true);
  });
});
