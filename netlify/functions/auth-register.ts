import { randomUUID } from 'node:crypto';
import type { Context } from '@netlify/functions';
import {
  buildSessionCookie,
  generateRecoveryCode,
  hashSecret,
  normalizeNamaWarung,
  signSessionToken,
  toNamaWarungKey,
} from './_lib/auth';
import { getFirestoreDb } from './_lib/firebase';
import {
  errorResponse,
  handleUnexpectedError,
  jsonWithCookie,
  methodNotAllowedResponse,
} from './_lib/http';
import { authRegisterSchema, parseJsonBody, toWarungProfile, type WarungDoc } from './_lib/validation';

/**
 * POST /api/auth-register — Registrasi warung baru & generate kode pemulihan WRG-XXXX-XXXX.
 */
export default async function handler(req: Request, _context: Context): Promise<Response> {
  if (req.method !== 'POST') {
    return methodNotAllowedResponse(['POST']);
  }

  const parsed = await parseJsonBody(req, authRegisterSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    const namaWarung = normalizeNamaWarung(parsed.data.namaWarung);
    const namaWarungKey = toNamaWarungKey(namaWarung);
    const db = getFirestoreDb();
    const warungCollection = db.collection('warung');

    const existing = await warungCollection
      .where('namaWarungKey', '==', namaWarungKey)
      .limit(1)
      .get();

    if (!existing.empty) {
      return errorResponse(
        'Nama warung sudah terdaftar. Gunakan nama lain atau masuk ke akun Anda.',
        409,
      );
    }

    const idWarung = randomUUID();
    const recoveryCode = generateRecoveryCode();
    const now = new Date().toISOString();

    const [passwordHash, recoveryCodeHash] = await Promise.all([
      hashSecret(parsed.data.password),
      hashSecret(recoveryCode),
    ]);

    const docData: WarungDoc = {
      namaWarung,
      namaWarungKey,
      passwordHash,
      recoveryCodeHash,
      createdAt: now,
      updatedAt: now,
    };

    await warungCollection.doc(idWarung).set(docData);

    const token = await signSessionToken({ idWarung, namaWarung });
    const cookie = buildSessionCookie(token, req);

    return jsonWithCookie(
      {
        warung: toWarungProfile(idWarung, docData),
        recoveryCode,
      },
      cookie,
      201,
    );
  } catch (error) {
    return handleUnexpectedError(error, 'Gagal mendaftarkan warung.');
  }
}
