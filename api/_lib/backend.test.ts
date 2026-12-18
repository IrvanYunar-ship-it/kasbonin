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
import { syncPushSchema } from './validation.js';

interface MemoryDoc {
  data: Record<string, unknown>;
  subcollections: Map<string, Map<string, MemoryDoc>>;
}

const warungStore = new Map<string, MemoryDoc>();
const warungEmailsStore = new Map<string, MemoryDoc>();
const systemConfigStore = new Map<string, MemoryDoc>();

function getCollectionMap(name: string): Map<string, MemoryDoc> {
  if (name === 'warung') return warungStore;
  if (name === 'warung_emails') return warungEmailsStore;
  if (name === 'system_config') return systemConfigStore;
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

const fakeDb = {
  collection(name: string) {
    return makeCollectionRef(getCollectionMap(name));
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

const { default: loginHandler } = await import('../auth-login.js');
const { default: registerHandler, resetRegisterCooldownForTests } = await import(
  '../auth-register.js'
);
const { default: logoutHandler } = await import('../auth-logout.js');
const { default: meHandler } = await import('../auth-me.js');
const { default: passwordHandler } = await import('../auth-password.js');
const { default: adminAccountsHandler } = await import('../admin-accounts.js');
const { default: adminStorageHandler } = await import('../admin-storage.js');
const { default: syncHandler } = await import('../sync.js');
const { default: healthHandler } = await import('../health.js');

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
        email: process.env.ADMIN_EMAIL,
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
    email?: string;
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
        email: overrides.email ?? 'warung@contoh.id',
        password: overrides.password ?? 'rahasia123',
        isActive: overrides.isActive ?? true,
        ...(overrides.quotaOverride !== undefined
          ? { quotaOverride: overrides.quotaOverride }
          : {}),
      },
    }),
  );
  const body = (await res.json()) as {
    account: { idWarung: string; namaWarung: string; email: string; isActive: boolean };
    error?: string;
  };
  return { res, body };
}

beforeEach(() => {
  warungStore.clear();
  warungEmailsStore.clear();
  systemConfigStore.clear();
  resetRegisterCooldownForTests();
  process.env.JWT_SECRET = 'test-super-secret-jwt-key-32-chars-minimum';
  process.env.ADMIN_EMAIL = 'admin@kasbonin.local';
  process.env.ADMIN_PASSWORD = 'AdminPassword123!';
  delete process.env.VERCEL_ENV;
  delete process.env.VERCEL;
});

describe('auth helpers & env-based admin security', () => {
  it('hashes secrets with bcrypt and signs/verifies warung & admin JWTs', async () => {
    const hash = await hashSecret('sandi-warung-123');
    expect(await verifySecret('sandi-warung-123', hash)).toBe(true);
    expect(await verifySecret('salah', hash)).toBe(false);

    const warungToken = await signWarungSessionToken({
      idWarung: 'w-1',
      namaWarung: 'Warung Maju',
      email: 'maju@warung.id',
      sessionVersion: 2,
    });
    const verifiedWarung = await verifySessionToken(warungToken);
    expect(verifiedWarung?.role).toBe('warung');
    if (verifiedWarung?.role === 'warung') {
      expect(verifiedWarung.idWarung).toBe('w-1');
      expect(verifiedWarung.email).toBe('maju@warung.id');
      expect(verifiedWarung.sessionVersion).toBe(2);
    }

    const adminMatch = verifyAdminCredentials('ADMIN@KASBONIN.LOCAL', 'AdminPassword123!');
    expect(adminMatch).not.toBeNull();
    expect(verifyAdminCredentials('admin@kasbonin.local', 'wrong-pass')).toBeNull();

    const adminToken = await signAdminSessionToken({
      email: adminMatch!.email,
      adminFingerprint: adminMatch!.fingerprint,
    });
    const verifiedAdmin = await verifySessionToken(adminToken);
    expect(verifiedAdmin?.role).toBe('admin');

    // Mengubah ADMIN_PASSWORD langsung menghanguskan sesi Admin lama
    process.env.ADMIN_PASSWORD = 'RotatedAdminPassword999!';
    expect(await verifySessionToken(adminToken)).toBeNull();
  });

  it('sets distinct Max-Age for admin (24h) and warung (7d) cookies and handles Secure flag', () => {
    const httpReq = makeRequest('/api/auth-login');
    const warungCookie = buildSessionCookie('tok', httpReq, WARUNG_SESSION_MAX_AGE_SECONDS);
    const adminCookie = buildSessionCookie('tok', httpReq, ADMIN_SESSION_MAX_AGE_SECONDS);

    expect(warungCookie).toContain(`Max-Age=${60 * 60 * 24 * 7}`);
    expect(adminCookie).toContain(`Max-Age=${60 * 60 * 24}`);
    expect(warungCookie).not.toContain('Secure');

    const httpsReq = makeRequest('/api/auth-login', {
      headers: { 'x-forwarded-proto': 'https' },
    });
    expect(buildSessionCookie('tok', httpsReq)).toContain('; Secure');

    const parsed = parseCookies(`${SESSION_COOKIE_NAME}=abc%20123; theme=violet-pink`);
    expect(parsed[SESSION_COOKIE_NAME]).toBe('abc 123');
  });
});

describe('auth endpoints (email login, admin 24h strict, warung 7d sliding)', () => {
  it('authenticates Admin from env with 24h strict cookie and does not slide on GET /api/auth-me', async () => {
    const loginRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { email: 'admin@kasbonin.local', password: 'AdminPassword123!' },
      }),
    );
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`Max-Age=${ADMIN_SESSION_MAX_AGE_SECONDS}`);

    const loginBody = (await loginRes.json()) as {
      role: string;
      admin: { role: string; email: string };
    };
    expect(loginBody.role).toBe('admin');
    expect(loginBody.admin.email).toBe('admin@kasbonin.local');

    const adminCookie = extractCookieHeader(loginRes);
    const meRes = await meHandler.fetch(makeRequest('/api/auth-me', { cookie: adminCookie }));
    expect(meRes.status).toBe(200);
    expect(meRes.headers.get('set-cookie')).toBeNull();

    // Admin tidak boleh PATCH /api/auth-me atau ganti password lewat /api/auth-password
    const patchRes = await meHandler.fetch(
      makeRequest('/api/auth-me', {
        method: 'PATCH',
        cookie: adminCookie,
        body: { namaWarung: 'Coba Ubah' },
      }),
    );
    expect(patchRes.status).toBe(403);

    const pwRes = await passwordHandler.fetch(
      makeRequest('/api/auth-password', {
        method: 'POST',
        cookie: adminCookie,
        body: { passwordLama: 'AdminPassword123!', passwordBaru: 'Baru123456' },
      }),
    );
    expect(pwRes.status).toBe(403);
  });

  it('returns generic 401 error on invalid credentials without leaking admin email', async () => {
    const wrongAdminPass = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { email: 'admin@kasbonin.local', password: 'salahpassword' },
      }),
    );
    expect(wrongAdminPass.status).toBe(401);
    const body1 = (await wrongAdminPass.json()) as { error: string };

    const unknownEmail = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { email: 'tidakada@contoh.id', password: 'salahpassword' },
      }),
    );
    expect(unknownEmail.status).toBe(401);
    const body2 = (await unknownEmail.json()) as { error: string };

    expect(body1.error).toBe('Email atau password salah.');
    expect(body2.error).toBe(body1.error);
  });

  it('supports warung email login, 7d sliding refresh on auth-me, password change, and disabled 403', async () => {
    const adminCookie = await loginAsAdmin();
    const { res: createRes, body: created } = await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Barokah',
      email: 'barokah@warung.id',
      password: 'password123',
    });
    expect(createRes.status).toBe(201);

    const loginRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { email: 'BAROKAH@warung.id', password: 'password123' },
      }),
    );
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers.get('set-cookie')).toContain(`Max-Age=${WARUNG_SESSION_MAX_AGE_SECONDS}`);
    const loginBody = (await loginRes.json()) as {
      role: string;
      warung: { idWarung: string; namaWarung: string; email: string; passwordHash?: string };
    };
    expect(loginBody.role).toBe('warung');
    expect(loginBody.warung.email).toBe('barokah@warung.id');
    expect(loginBody.warung.passwordHash).toBeUndefined();

    const warungCookie = extractCookieHeader(loginRes);

    // GET /api/auth-me memperpanjang sliding cookie 7 hari
    const meRes = await meHandler.fetch(makeRequest('/api/auth-me', { cookie: warungCookie }));
    expect(meRes.status).toBe(200);
    expect(meRes.headers.get('set-cookie')).toContain(`Max-Age=${WARUNG_SESSION_MAX_AGE_SECONDS}`);

    // Ganti password menaikkan sessionVersion sehingga cookie lama tidak lagi berlaku
    const pwRes = await passwordHandler.fetch(
      makeRequest('/api/auth-password', {
        method: 'POST',
        cookie: warungCookie,
        body: { passwordLama: 'password123', passwordBaru: 'passwordBaru456' },
      }),
    );
    expect(pwRes.status).toBe(200);
    const refreshedCookie = extractCookieHeader(pwRes);

    const oldMeRes = await meHandler.fetch(makeRequest('/api/auth-me', { cookie: warungCookie }));
    expect(oldMeRes.status).toBe(401);

    // Admin menonaktifkan akun warung -> auth-me & login ditolak 403
    const disableRes = await adminAccountsHandler.fetch(
      makeRequest('/api/admin-accounts', {
        method: 'PATCH',
        cookie: adminCookie,
        body: { idWarung: created.account.idWarung, isActive: false },
      }),
    );
    expect(disableRes.status).toBe(200);

    const disabledMeRes = await meHandler.fetch(
      makeRequest('/api/auth-me', { cookie: refreshedCookie }),
    );
    expect(disabledMeRes.status).toBe(401);

    const disabledLoginRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { email: 'barokah@warung.id', password: 'passwordBaru456' },
      }),
    );
    expect(disabledLoginRes.status).toBe(403);

    // Logout & health check
    const logoutRes = await logoutHandler.fetch(
      makeRequest('/api/auth-logout', { method: 'POST', cookie: refreshedCookie }),
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get('set-cookie')).toContain('Max-Age=0');

    const healthRes = await healthHandler.fetch(makeRequest('/api/health'));
    expect(healthRes.status).toBe(200);
  });
});

describe('admin accounts & storage endpoints', () => {
  it('blocks non-admin requests to admin endpoints', async () => {
    const unauthAccounts = await adminAccountsHandler.fetch(makeRequest('/api/admin-accounts'));
    expect(unauthAccounts.status).toBe(401);

    const unauthStorage = await adminStorageHandler.fetch(makeRequest('/api/admin-storage'));
    expect(unauthStorage.status).toBe(401);

    const adminCookie = await loginAsAdmin();
    await createWarungViaAdmin(adminCookie, {
      email: 'biasa@warung.id',
      password: 'password123',
    });
    const warungLogin = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { email: 'biasa@warung.id', password: 'password123' },
      }),
    );
    const warungCookie = extractCookieHeader(warungLogin);

    const forbiddenAccounts = await adminAccountsHandler.fetch(
      makeRequest('/api/admin-accounts', { cookie: warungCookie }),
    );
    expect(forbiddenAccounts.status).toBe(403);

    const forbiddenStorage = await adminStorageHandler.fetch(
      makeRequest('/api/admin-storage', { cookie: warungCookie }),
    );
    expect(forbiddenStorage.status).toBe(403);
  });

  it('handles full admin CRUD lifecycle, email uniqueness, maxWarungAccounts, and cascade delete', async () => {
    const adminCookie = await loginAsAdmin();

    // Set batas maxWarungAccounts = 2
    const patchCfg = await adminStorageHandler.fetch(
      makeRequest('/api/admin-storage', {
        method: 'PATCH',
        cookie: adminCookie,
        body: { maxWarungAccounts: 2 },
      }),
    );
    expect(patchCfg.status).toBe(200);

    // Tolak email yang sama dengan ADMIN_EMAIL
    const adminEmailAttempt = await createWarungViaAdmin(adminCookie, {
      email: 'admin@kasbonin.local',
    });
    expect(adminEmailAttempt.res.status).toBe(409);

    const { res: res1, body: acc1 } = await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Pertama',
      email: 'pertama@warung.id',
    });
    expect(res1.status).toBe(201);

    // Tolak email duplikat
    const dupRes = await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Lain',
      email: 'PERTAMA@warung.id',
    });
    expect(dupRes.res.status).toBe(409);

    const { res: res2 } = await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Kedua',
      email: 'kedua@warung.id',
    });
    expect(res2.status).toBe(201);

    // Akun ke-3 ditolak karena maxWarungAccounts = 2
    const { res: res3 } = await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Ketiga',
      email: 'ketiga@warung.id',
    });
    expect(res3.status).toBe(409);

    // Edit email + reset password akun pertama
    const editRes = await adminAccountsHandler.fetch(
      makeRequest('/api/admin-accounts', {
        method: 'PATCH',
        cookie: adminCookie,
        body: {
          idWarung: acc1.account.idWarung,
          namaWarung: 'Warung Pertama Baru',
          email: 'pertama-baru@warung.id',
          passwordBaru: 'resetPass123',
        },
      }),
    );
    expect(editRes.status).toBe(200);

    // Login dengan password baru & email baru berhasil
    const relogin = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { email: 'pertama-baru@warung.id', password: 'resetPass123' },
      }),
    );
    expect(relogin.status).toBe(200);
    const warungCookie = extractCookieHeader(relogin);

    // Isi data pelanggan & transaksi agar teruji cascade delete
    const now = new Date().toISOString();
    const pushRes = await syncHandler.fetch(
      makeRequest('/api/sync', {
        method: 'POST',
        cookie: warungCookie,
        body: {
          items: [
            {
              id: 1,
              entityType: 'pelanggan',
              entityId: 'pel-1',
              action: 'upsert',
              createdAt: now,
              attempts: 0,
              payload: {
                nama: 'Pelanggan Satu',
                catatan: '',
                totalUtang: 20000,
                totalBayar: 0,
                sisaUtang: 20000,
                status: 'belum_lunas',
                lastDate: now,
                createdAt: now,
                updatedAt: now,
              },
            },
            {
              id: 2,
              entityType: 'transaksi',
              entityId: 'trx-1',
              action: 'upsert',
              createdAt: now,
              attempts: 0,
              payload: {
                idPelanggan: 'pel-1',
                tipe: 'utang',
                nominal: 20000,
                catatanBarang: 'Beras',
                tanggal: now,
                createdAt: now,
                updatedAt: now,
              },
            },
          ],
        },
      }),
    );
    expect(pushRes.status).toBe(200);

    // Hapus akun permanen beserta seluruh subkoleksi
    const delRes = await adminAccountsHandler.fetch(
      makeRequest('/api/admin-accounts', {
        method: 'DELETE',
        cookie: adminCookie,
        body: { idWarung: acc1.account.idWarung },
      }),
    );
    expect(delRes.status).toBe(200);
    const delBody = (await delRes.json()) as {
      ok: boolean;
      deletedPelanggan: number;
      deletedTransaksi: number;
    };
    expect(delBody.ok).toBe(true);
    expect(delBody.deletedPelanggan).toBe(1);
    expect(delBody.deletedTransaksi).toBe(1);

    // Email yang sudah dihapus bisa dipakai lagi
    const reuseRes = await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Pengganti',
      email: 'pertama-baru@warung.id',
    });
    expect(reuseRes.res.status).toBe(201);
  });

  it('monitors storage overview and purges old payment proofs without deleting transaction nominal', async () => {
    const adminCookie = await loginAsAdmin();
    const { body: created } = await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Bukti',
      email: 'bukti@warung.id',
      password: 'password123',
    });
    const loginRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { email: 'bukti@warung.id', password: 'password123' },
      }),
    );
    const warungCookie = extractCookieHeader(loginRes);

    const oldDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString();
    const recentDate = new Date().toISOString();
    const sampleProof = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

    const pushRes = await syncHandler.fetch(
      makeRequest('/api/sync', {
        method: 'POST',
        cookie: warungCookie,
        body: {
          items: [
            {
              id: 1,
              entityType: 'transaksi',
              entityId: 'trx-old-proof',
              action: 'upsert',
              createdAt: oldDate,
              attempts: 0,
              payload: {
                idPelanggan: 'pel-1',
                tipe: 'bayar',
                nominal: 50000,
                catatanBarang: 'Transfer lama',
                buktiBayarDataUrl: sampleProof,
                buktiBayarSizeBytes: 1200,
                tanggal: oldDate,
                createdAt: oldDate,
                updatedAt: oldDate,
              },
            },
            {
              id: 2,
              entityType: 'transaksi',
              entityId: 'trx-new-proof',
              action: 'upsert',
              createdAt: recentDate,
              attempts: 0,
              payload: {
                idPelanggan: 'pel-1',
                tipe: 'bayar',
                nominal: 25000,
                catatanBarang: 'Transfer baru',
                buktiBayarDataUrl: sampleProof,
                buktiBayarSizeBytes: 1200,
                tanggal: recentDate,
                createdAt: recentDate,
                updatedAt: recentDate,
              },
            },
          ],
        },
      }),
    );
    expect(pushRes.status).toBe(200);

    const overviewBefore = await adminStorageHandler.fetch(
      makeRequest('/api/admin-storage', { cookie: adminCookie }),
    );
    expect(overviewBefore.status).toBe(200);
    const beforeData = (await overviewBefore.json()) as {
      totalBuktiBayar: number;
      sparkPlanLimitBytes: number;
      perWarung: Array<{ idWarung: string; buktiBayarCount: number }>;
    };
    expect(beforeData.totalBuktiBayar).toBe(2);
    expect(beforeData.sparkPlanLimitBytes).toBe(1024 * 1024 * 1024);

    // Purge bukti lebih lama dari 30 hari
    const purgeRes = await adminStorageHandler.fetch(
      makeRequest('/api/admin-storage', {
        method: 'POST',
        cookie: adminCookie,
        body: {
          action: 'purge_old_proofs',
          olderThanDays: 30,
          idWarung: created.account.idWarung,
        },
      }),
    );
    expect(purgeRes.status).toBe(200);
    const purgeData = (await purgeRes.json()) as { purgedCount: number; freedBytes: number };
    expect(purgeData.purgedCount).toBe(1);
    expect(purgeData.freedBytes).toBe(1200);

    // Verifikasi nominal transaksi lama tetap utuh, hanya buktiBayarDataUrl yang terhapus
    const pullRes = await syncHandler.fetch(makeRequest('/api/sync', { cookie: warungCookie }));
    expect(pullRes.status).toBe(200);
    const pulled = (await pullRes.json()) as {
      transaksi: Array<{ idTransaksi: string; nominal: number; buktiBayarDataUrl?: string }>;
    };
    const oldTrx = pulled.transaksi.find((t) => t.idTransaksi === 'trx-old-proof');
    const newTrx = pulled.transaksi.find((t) => t.idTransaksi === 'trx-new-proof');
    expect(oldTrx?.nominal).toBe(50000);
    expect(oldTrx?.buktiBayarDataUrl).toBeUndefined();
    expect(newTrx?.buktiBayarDataUrl).toBe(sampleProof);
  });
});

describe('sync endpoint (new fields, admin rejection, and quota enforcement)', () => {
  it('validates syncPushSchema', () => {
    expect(syncPushSchema.safeParse({ items: [] }).success).toBe(true);
    expect(syncPushSchema.safeParse({ items: 'invalid' }).success).toBe(false);
  });

  it('rejects admin session on /api/sync and enforces per-warung quota_exceeded', async () => {
    const adminCookie = await loginAsAdmin();
    const adminSync = await syncHandler.fetch(makeRequest('/api/sync', { cookie: adminCookie }));
    expect(adminSync.status).toBe(403);

    // Buat warung dengan quotaOverride ketat: maks 1 pelanggan & 1 bukti bayar
    await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Kuota',
      email: 'kuota@warung.id',
      password: 'password123',
      quotaOverride: {
        maxPelanggan: 1,
        maxBuktiBayar: 1,
      },
    });

    const loginRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { email: 'kuota@warung.id', password: 'password123' },
      }),
    );
    const warungCookie = extractCookieHeader(loginRes);
    const now = new Date().toISOString();
    const sampleProof = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';

    const pushRes = await syncHandler.fetch(
      makeRequest('/api/sync', {
        method: 'POST',
        cookie: warungCookie,
        body: {
          items: [
            {
              id: 10,
              entityType: 'pelanggan',
              entityId: 'pel-1',
              action: 'upsert',
              createdAt: now,
              attempts: 0,
              payload: {
                nama: 'Pelanggan Pertama',
                catatan: 'Langganan beras',
                nomorWa: '6281234567890',
                jatuhTempo: '2026-12-30',
                dendaNominal: 10000,
                dendaSkema: 'bulanan',
                dendaKeterangan: 'Denda beras',
                dendaDibebaskan: false,
                totalUtang: 100000,
                totalBayar: 0,
                sisaUtang: 100000,
                status: 'belum_lunas',
                lastDate: now,
                createdAt: now,
                updatedAt: now,
              },
            },
            {
              id: 11,
              entityType: 'pelanggan',
              entityId: 'pel-2',
              action: 'upsert',
              createdAt: now,
              attempts: 0,
              payload: {
                nama: 'Pelanggan Kedua (Melebihi Kuota)',
                catatan: '',
                totalUtang: 10000,
                totalBayar: 0,
                sisaUtang: 10000,
                status: 'belum_lunas',
                lastDate: now,
                createdAt: now,
                updatedAt: now,
              },
            },
            {
              id: 12,
              entityType: 'transaksi',
              entityId: 'trx-1',
              action: 'upsert',
              createdAt: now,
              attempts: 0,
              payload: {
                idPelanggan: 'pel-1',
                tipe: 'bayar',
                nominal: 50000,
                catatanBarang: 'Cicil pertama',
                buktiBayarDataUrl: sampleProof,
                buktiBayarSizeBytes: 512,
                isDenda: false,
                tanggal: now,
                createdAt: now,
                updatedAt: now,
              },
            },
            {
              id: 13,
              entityType: 'transaksi',
              entityId: 'trx-2',
              action: 'upsert',
              createdAt: now,
              attempts: 0,
              payload: {
                idPelanggan: 'pel-1',
                tipe: 'bayar',
                nominal: 50000,
                catatanBarang: 'Cicil kedua (lebih kuota bukti)',
                buktiBayarDataUrl: sampleProof,
                buktiBayarSizeBytes: 512,
                tanggal: now,
                createdAt: now,
                updatedAt: now,
              },
            },
          ],
        },
      }),
    );

    expect(pushRes.status).toBe(200);
    expect(pushRes.headers.get('set-cookie')).toContain(`Max-Age=${WARUNG_SESSION_MAX_AGE_SECONDS}`);
    const pushBody = (await pushRes.json()) as {
      syncedIds: number[];
      failedIds?: number[];
      failedItems?: Array<{ id: number; reason: string; permanent: boolean }>;
    };
    expect(pushBody.syncedIds).toEqual([10, 12]);
    expect(pushBody.failedIds).toEqual([11, 13]);
    expect(pushBody.failedItems?.every((item) => item.reason === 'quota_exceeded' && !item.permanent)).toBe(
      true,
    );

    // Pull memastikan seluruh field baru tersimpan & terpetakan utuh
    const pullRes = await syncHandler.fetch(makeRequest('/api/sync', { cookie: warungCookie }));
    expect(pullRes.status).toBe(200);
    const pullBody = (await pullRes.json()) as {
      pelanggan: Array<{
        idPelanggan: string;
        nomorWa?: string;
        jatuhTempo?: string;
        dendaNominal?: number;
        dendaSkema?: string;
        dendaKeterangan?: string;
      }>;
      transaksi: Array<{
        idTransaksi: string;
        buktiBayarDataUrl?: string;
        buktiBayarSizeBytes?: number;
        isDenda?: boolean;
      }>;
    };
    expect(pullBody.pelanggan).toHaveLength(1);
    expect(pullBody.pelanggan[0]).toMatchObject({
      idPelanggan: 'pel-1',
      nomorWa: '6281234567890',
      jatuhTempo: '2026-12-30',
      dendaNominal: 10000,
      dendaSkema: 'bulanan',
      dendaKeterangan: 'Denda beras',
    });
    expect(pullBody.transaksi).toHaveLength(1);
    expect(pullBody.transaksi[0]).toMatchObject({
      idTransaksi: 'trx-1',
      buktiBayarDataUrl: sampleProof,
      buktiBayarSizeBytes: 512,
      isDenda: false,
    });
  });
});

describe('controlled self-registration & admin approval workflow (Poin 3b)', () => {
  it('supports GET status, 4 anti-spam layers, pending login 403, admin approve, and purge_pending', async () => {
    const adminCookie = await loginAsAdmin();

    // 1. GET status awal (terbuka, tidak penuh, tanpa membocorkan jumlah akun)
    const statusRes = await registerHandler.fetch(makeRequest('/api/auth-register'));
    expect(statusRes.status).toBe(200);
    const statusBody = (await statusRes.json()) as Record<string, unknown>;
    expect(statusBody).toEqual({ allowSelfRegister: true, queueFull: false });

    // 2. Honeypot terisi ditolak 400 tanpa membuat akun
    const honeypotRes = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.10' },
        body: {
          namaWarung: 'Bot Spam',
          email: 'bot@spam.id',
          nomorWa: '081234567890',
          password: 'password123',
          website: 'https://spam.example',
        },
      }),
    );
    expect(honeypotRes.status).toBe(400);
    expect(warungStore.size).toBe(0);

    // 3. Daftar mandiri valid -> status pending, tanpa cookie sesi
    const reg1 = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.11' },
        body: {
          namaWarung: 'Warung Baru Mandiri',
          email: 'mandiri1@warung.id',
          nomorWa: '0812-3456-7891',
          password: 'password123',
        },
      }),
    );
    expect(reg1.status).toBe(201);
    expect(reg1.headers.get('set-cookie')).toBeNull();
    const reg1Body = (await reg1.json()) as { status: string; email: string };
    expect(reg1Body.status).toBe('pending');
    expect(reg1Body.email).toBe('mandiri1@warung.id');

    // 4. Cooldown IP yang sama langsung ditolak 429
    const cooldownRes = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.11' },
        body: {
          namaWarung: 'Warung Cepat',
          email: 'cepat@warung.id',
          nomorWa: '081234567892',
          password: 'password123',
        },
      }),
    );
    expect(cooldownRes.status).toBe(429);
    const cooldownBody = (await cooldownRes.json()) as { code?: string };
    expect(cooldownBody.code).toBe('rate_limited');

    // 5. Login akun pending: password salah tetap 401 generik; password benar -> 403 account_pending
    const wrongPassPending = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { email: 'mandiri1@warung.id', password: 'passwordsalah' },
      }),
    );
    expect(wrongPassPending.status).toBe(401);
    const wrongPassBody = (await wrongPassPending.json()) as { error: string; code?: string };
    expect(wrongPassBody.error).toBe('Email atau password salah.');
    expect(wrongPassBody.code).toBeUndefined();

    const validPassPending = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { email: 'mandiri1@warung.id', password: 'password123' },
      }),
    );
    expect(validPassPending.status).toBe(403);
    const pendingBody = (await validPassPending.json()) as { error: string; code?: string };
    expect(pendingBody.code).toBe('account_pending');

    // 6. Batas keras maxPendingAccounts = 2
    const patchLimit = await adminStorageHandler.fetch(
      makeRequest('/api/admin-storage', {
        method: 'PATCH',
        cookie: adminCookie,
        body: { maxPendingAccounts: 2 },
      }),
    );
    expect(patchLimit.status).toBe(200);

    const reg2 = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.12' },
        body: {
          namaWarung: 'Warung Pending Kedua',
          email: 'mandiri2@warung.id',
          nomorWa: '081234567893',
          password: 'password123',
        },
      }),
    );
    expect(reg2.status).toBe(201);

    // Status GET kini queueFull: true
    const fullStatusRes = await registerHandler.fetch(makeRequest('/api/auth-register'));
    expect(await fullStatusRes.json()).toEqual({ allowSelfRegister: true, queueFull: true });

    // Pendaftar ke-3 ditolak 409 registration_closed
    const reg3 = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.13' },
        body: {
          namaWarung: 'Warung Pending Ketiga',
          email: 'mandiri3@warung.id',
          nomorWa: '081234567894',
          password: 'password123',
        },
      }),
    );
    expect(reg3.status).toBe(409);
    expect(((await reg3.json()) as { code?: string }).code).toBe('registration_closed');

    // 7. Admin GET accounts menyertakan counts pending/active/disabled
    const listRes = await adminAccountsHandler.fetch(
      makeRequest('/api/admin-accounts', { cookie: adminCookie }),
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      accounts: Array<{ idWarung: string; email: string; accountStatus: string }>;
      counts: { total: number; pending: number; active: number; disabled: number };
    };
    expect(listBody.counts).toEqual({ total: 2, pending: 2, active: 0, disabled: 0 });

    // 8. Admin approve akun pertama -> aktif + approvedAt -> bisa login!
    const acc1 = listBody.accounts.find((a) => a.email === 'mandiri1@warung.id')!;
    const approveRes = await adminAccountsHandler.fetch(
      makeRequest('/api/admin-accounts', {
        method: 'PATCH',
        cookie: adminCookie,
        body: { idWarung: acc1.idWarung, action: 'approve' },
      }),
    );
    expect(approveRes.status).toBe(200);
    const approveBody = (await approveRes.json()) as {
      account: { accountStatus: string; isActive: boolean; approvedAt?: string };
    };
    expect(approveBody.account.accountStatus).toBe('active');
    expect(approveBody.account.isActive).toBe(true);
    expect(typeof approveBody.account.approvedAt).toBe('string');

    const approvedLogin = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { email: 'mandiri1@warung.id', password: 'password123' },
      }),
    );
    expect(approvedLogin.status).toBe(200);

    // 9. Admin purge_pending menghapus sisa akun pending & melepas kunci emailnya, akun aktif tetap utuh
    const purgeRes = await adminAccountsHandler.fetch(
      makeRequest('/api/admin-accounts', {
        method: 'DELETE',
        cookie: adminCookie,
        body: { action: 'purge_pending' },
      }),
    );
    expect(purgeRes.status).toBe(200);
    expect(await purgeRes.json()).toEqual({ ok: true, deletedCount: 1 });

    // Email mandiri2@warung.id sudah bebas dan bisa didaftarkan ulang
    const reregisterRes = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.14' },
        body: {
          namaWarung: 'Warung Daftar Ulang',
          email: 'mandiri2@warung.id',
          nomorWa: '081234567895',
          password: 'password123',
        },
      }),
    );
    expect(reregisterRes.status).toBe(201);

    // 10. Admin menutup saklar allowSelfRegister -> GET false & POST 403 registration_closed
    const closeRes = await adminStorageHandler.fetch(
      makeRequest('/api/admin-storage', {
        method: 'PATCH',
        cookie: adminCookie,
        body: { allowSelfRegister: false },
      }),
    );
    expect(closeRes.status).toBe(200);

    const closedStatus = await registerHandler.fetch(makeRequest('/api/auth-register'));
    expect(await closedStatus.json()).toEqual({ allowSelfRegister: false, queueFull: false });

    const closedPost = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.15' },
        body: {
          namaWarung: 'Warung Ditolak',
          email: 'ditolak@warung.id',
          nomorWa: '081234567896',
          password: 'password123',
        },
      }),
    );
    expect(closedPost.status).toBe(403);
    expect(((await closedPost.json()) as { code?: string }).code).toBe('registration_closed');
  });
});

describe('private 2-way WhatsApp & secure self-update email/WA (Poin 3c)', () => {
  it('enforces nomorWa on register, keeps adminWhatsapp private, and secures PATCH /api/auth-me email/WA updates', async () => {
    const adminCookie = await loginAsAdmin();

    // 1. Register tanpa nomorWa ditolak 400
    const missingWaRes = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '198.51.100.1' },
        body: {
          namaWarung: 'Tanpa WA',
          email: 'tanpawa@warung.id',
          password: 'password123',
        },
      }),
    );
    expect(missingWaRes.status).toBe(400);

    // 2. Admin menyimpan adminWhatsapp di system_config/storage_quota
    const setAdminWa = await adminStorageHandler.fetch(
      makeRequest('/api/admin-storage', {
        method: 'PATCH',
        cookie: adminCookie,
        body: { adminWhatsapp: '0811-2233-4455' },
      }),
    );
    expect(setAdminWa.status).toBe(200);
    const setAdminWaBody = (await setAdminWa.json()) as { config: { adminWhatsapp?: string } };
    expect(setAdminWaBody.config.adminWhatsapp).toBe('6281122334455');

    // 3. GET /api/auth-register (publik) TIDAK PERNAH membocorkan adminWhatsapp
    const pubStatus = await registerHandler.fetch(makeRequest('/api/auth-register'));
    const pubBody = (await pubStatus.json()) as Record<string, unknown>;
    expect(pubBody.adminWhatsapp).toBeUndefined();

    // 4. Register valid menormalisasi nomorWa 08... -> 628...
    const regOk = await registerHandler.fetch(
      makeRequest('/api/auth-register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '198.51.100.2' },
        body: {
          namaWarung: 'Warung WA',
          email: 'wa1@warung.id',
          nomorWa: '+62 812-9988-7766',
          password: 'password123',
        },
      }),
    );
    expect(regOk.status).toBe(201);

    // Admin melihat nomorWa di daftar akun & menyetujuinya
    const listRes = await adminAccountsHandler.fetch(
      makeRequest('/api/admin-accounts', { cookie: adminCookie }),
    );
    const listBody = (await listRes.json()) as {
      accounts: Array<{ idWarung: string; email: string; nomorWa?: string }>;
    };
    const warung1 = listBody.accounts.find((a) => a.email === 'wa1@warung.id')!;
    expect(warung1.nomorWa).toBe('6281299887766');

    await adminAccountsHandler.fetch(
      makeRequest('/api/admin-accounts', {
        method: 'PATCH',
        cookie: adminCookie,
        body: { idWarung: warung1.idWarung, action: 'approve' },
      }),
    );

    // Buat akun kedua untuk uji konflik duplikat email
    await createWarungViaAdmin(adminCookie, {
      namaWarung: 'Warung Lain',
      email: 'lain@warung.id',
      password: 'password123',
    });

    // Login warung1
    const loginRes = await loginHandler.fetch(
      makeRequest('/api/auth-login', {
        method: 'POST',
        body: { email: 'wa1@warung.id', password: 'password123' },
      }),
    );
    expect(loginRes.status).toBe(200);
    const warungCookie = extractCookieHeader(loginRes);

    // 5. GET /api/auth-me warung aktif menyertakan adminWhatsapp & nomorWa
    const meWithAdminWa = await meHandler.fetch(
      makeRequest('/api/auth-me', { cookie: warungCookie }),
    );
    expect(meWithAdminWa.status).toBe(200);
    const meBody = (await meWithAdminWa.json()) as {
      warung: { nomorWa?: string };
      adminWhatsapp?: string;
    };
    expect(meBody.adminWhatsapp).toBe('6281122334455');
    expect(meBody.warung.nomorWa).toBe('6281299887766');

    // 6. PATCH /api/auth-me ubah namaWarung saja tidak butuh passwordSaatIni
    const renameRes = await meHandler.fetch(
      makeRequest('/api/auth-me', {
        method: 'PATCH',
        cookie: warungCookie,
        body: { namaWarung: 'Warung WA Jaya' },
      }),
    );
    expect(renameRes.status).toBe(200);

    // 7. PATCH /api/auth-me ubah email/WA tanpa passwordSaatIni atau password salah ditolak 400
    const noPassEmail = await meHandler.fetch(
      makeRequest('/api/auth-me', {
        method: 'PATCH',
        cookie: warungCookie,
        body: { email: 'wa1-baru@warung.id' },
      }),
    );
    expect(noPassEmail.status).toBe(400);

    const wrongPassWa = await meHandler.fetch(
      makeRequest('/api/auth-me', {
        method: 'PATCH',
        cookie: warungCookie,
        body: { nomorWa: '081300001111', passwordSaatIni: 'salahpassword' },
      }),
    );
    expect(wrongPassWa.status).toBe(400);

    // 8. Tolak ubah email ke ADMIN_EMAIL atau email akun lain (409)
    const adminEmailConflict = await meHandler.fetch(
      makeRequest('/api/auth-me', {
        method: 'PATCH',
        cookie: warungCookie,
        body: { email: 'admin@kasbonin.local', passwordSaatIni: 'password123' },
      }),
    );
    expect(adminEmailConflict.status).toBe(409);

    const dupEmailConflict = await meHandler.fetch(
      makeRequest('/api/auth-me', {
        method: 'PATCH',
        cookie: warungCookie,
        body: { email: 'lain@warung.id', passwordSaatIni: 'password123' },
      }),
    );
    expect(dupEmailConflict.status).toBe(409);

    // 9. Ubah email + nomorWa dengan passwordSaatIni benar -> sukses, sessionVersion naik, cookie lama hangus!
    const updateEmailRes = await meHandler.fetch(
      makeRequest('/api/auth-me', {
        method: 'PATCH',
        cookie: warungCookie,
        body: {
          email: 'wa1-baru@warung.id',
          nomorWa: '0813-0000-1111',
          passwordSaatIni: 'password123',
        },
      }),
    );
    expect(updateEmailRes.status).toBe(200);
    const updatedBody = (await updateEmailRes.json()) as {
      warung: { email?: string; nomorWa?: string };
    };
    expect(updatedBody.warung.email).toBe('wa1-baru@warung.id');
    expect(updatedBody.warung.nomorWa).toBe('6281300001111');
    const newCookie = extractCookieHeader(updateEmailRes);

    // Cookie lama ditolak 401 (sesi HP lain terputus)
    const oldSessionCheck = await meHandler.fetch(
      makeRequest('/api/auth-me', { cookie: warungCookie }),
    );
    expect(oldSessionCheck.status).toBe(401);

    // Admin mengosongkan adminWhatsapp -> GET /api/auth-me dengan cookie baru tidak lagi menyertakannya
    await adminStorageHandler.fetch(
      makeRequest('/api/admin-storage', {
        method: 'PATCH',
        cookie: adminCookie,
        body: { adminWhatsapp: '' },
      }),
    );
    const newSessionCheck = await meHandler.fetch(
      makeRequest('/api/auth-me', { cookie: newCookie }),
    );
    expect(newSessionCheck.status).toBe(200);
    const newMeBody = (await newSessionCheck.json()) as { adminWhatsapp?: string };
    expect(newMeBody.adminWhatsapp).toBeUndefined();
  });
});
