import { randomUUID } from 'node:crypto';
import type { Context } from '@netlify/functions';
import {
  DEFAULT_SESSION_VERSION,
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
import { registerWarungAtomic, WarungNameConflictError } from './_lib/warungNames';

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
      sessionVersion: DEFAULT_SESSION_VERSION,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await registerWarungAtomic(db, { idWarung, docData });
    } catch (err) {
      if (err instanceof WarungNameConflictError) {
        return errorResponse(err.message, 409);
      }
      throw err;
    }

    const token = await signSessionToken({
      idWarung,
      namaWarung,
      sessionVersion: DEFAULT_SESSION_VERSION,
    });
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
