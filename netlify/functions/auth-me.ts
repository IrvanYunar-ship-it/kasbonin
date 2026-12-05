import type { Context } from '@netlify/functions';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  normalizeNamaWarung,
  requireSession,
  signSessionToken,
  toNamaWarungKey,
} from './_lib/auth';
import { getFirestoreDb } from './_lib/firebase';
import {
  errorResponse,
  handleUnexpectedError,
  jsonResponse,
  jsonWithCookie,
  methodNotAllowedResponse,
} from './_lib/http';
import { authMePatchSchema, parseJsonBody, toWarungProfile, type WarungDoc } from './_lib/validation';

/**
 * GET /api/auth-me — Cek sesi aktif warung.
 * PATCH /api/auth-me — Ubah nama warung yang sedang login.
 */
export default async function handler(req: Request, _context: Context): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'PATCH') {
    return methodNotAllowedResponse(['GET', 'PATCH']);
  }

  const session = await requireSession(req);
  if (!session) {
    return errorResponse('Sesi tidak aktif. Silakan masuk kembali.', 401);
  }

  try {
    const db = getFirestoreDb();
    const warungRef = db.collection('warung').doc(session.idWarung);
    const doc = await warungRef.get();

    if (!doc.exists) {
      return jsonWithCookie(
        { error: 'Akun warung tidak ditemukan. Silakan masuk kembali.' },
        buildClearSessionCookie(req),
        401,
      );
    }

    const data = doc.data() as Partial<WarungDoc>;

    if (req.method === 'GET') {
      return jsonResponse({ warung: toWarungProfile(doc.id, data) }, { status: 200 });
    }

    const parsed = await parseJsonBody(req, authMePatchSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    const nextNama = normalizeNamaWarung(parsed.data.namaWarung);
    const nextKey = toNamaWarungKey(nextNama);

    if (nextKey !== data.namaWarungKey) {
      const duplicate = await db
        .collection('warung')
        .where('namaWarungKey', '==', nextKey)
        .limit(1)
        .get();

      const conflictDoc = duplicate.docs.find((item) => item.id !== doc.id);
      if (conflictDoc) {
        return errorResponse('Nama warung sudah digunakan oleh akun lain.', 409);
      }
    }

    const updatedAt = new Date().toISOString();
    await warungRef.update({
      namaWarung: nextNama,
      namaWarungKey: nextKey,
      updatedAt,
    });

    const token = await signSessionToken({
      idWarung: doc.id,
      namaWarung: nextNama,
    });
    const cookie = buildSessionCookie(token, req);

    return jsonWithCookie(
      {
        warung: toWarungProfile(doc.id, {
          ...data,
          namaWarung: nextNama,
          updatedAt,
        }),
      },
      cookie,
      200,
    );
  } catch (error) {
    return handleUnexpectedError(error, 'Gagal memproses sesi warung.');
  }
}
