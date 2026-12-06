import {
  buildClearSessionCookie,
  buildSessionCookie,
  isSessionVersionValid,
  normalizeNamaWarung,
  requireSession,
  resolveSessionVersion,
  signSessionToken,
  toNamaWarungKey,
} from './_lib/auth.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonResponse,
  jsonWithCookie,
  methodNotAllowedResponse,
} from './_lib/http.js';
import { authMePatchSchema, parseJsonBody, toWarungProfile, type WarungDoc } from './_lib/validation.js';
import {
  WarungNameConflictError,
  WarungNotFoundError,
  renameWarungAtomic,
} from './_lib/warungNames.js';

/**
 * GET /api/auth-me — Cek sesi aktif warung.
 * PATCH /api/auth-me — Ubah nama warung yang sedang login.
 */
export default {
  async fetch(req: Request): Promise<Response> {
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

      if (!isSessionVersionValid(session, data)) {
        return jsonWithCookie(
          { error: 'Sesi sudah berakhir. Silakan masuk kembali.' },
          buildClearSessionCookie(req),
          401,
        );
      }

      if (req.method === 'GET') {
        return jsonResponse({ warung: toWarungProfile(doc.id, data) }, { status: 200 });
      }

      const parsed = await parseJsonBody(req, authMePatchSchema);
      if (!parsed.ok) {
        return parsed.response;
      }

      const nextNama = normalizeNamaWarung(parsed.data.namaWarung);
      const nextKey = toNamaWarungKey(nextNama);
      const updatedAt = new Date().toISOString();

      let updatedData: Partial<WarungDoc>;
      try {
        updatedData = await renameWarungAtomic(db, {
          idWarung: doc.id,
          nextNama,
          nextKey,
          updatedAt,
        });
      } catch (err) {
        if (err instanceof WarungNotFoundError) {
          return jsonWithCookie(
            { error: err.message },
            buildClearSessionCookie(req),
            401,
          );
        }
        if (err instanceof WarungNameConflictError) {
          return errorResponse(err.message, 409);
        }
        throw err;
      }

      const token = await signSessionToken({
        idWarung: doc.id,
        namaWarung: nextNama,
        sessionVersion: resolveSessionVersion(updatedData.sessionVersion),
      });
      const cookie = buildSessionCookie(token, req);

      return jsonWithCookie(
        {
          warung: toWarungProfile(doc.id, updatedData),
        },
        cookie,
        200,
      );
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal memproses sesi warung.');
    }
  },
};
