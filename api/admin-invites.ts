import { requireSession } from './_lib/auth.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonResponse,
  methodNotAllowedResponse,
} from './_lib/http.js';
import {
  generateUniqueInviteCode,
  listInviteCodes,
  purgeInviteHistory,
  revokeInviteCode,
} from './_lib/inviteCodes.js';
import {
  adminCreateInviteSchema,
  adminDeleteInviteSchema,
  parseJsonBody,
} from './_lib/validation.js';

/**
 * GET /api/admin-invites — Daftar kode undangan 4 angka (+ lazy auto-delete kedaluwarsa).
 * POST /api/admin-invites — Buat kode undangan 4 angka baru (berlaku 24 jam, sekali pakai).
 * DELETE /api/admin-invites — Cabut 1 kode aktif atau bersihkan riwayat kode terpakai/dicabut.
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'GET' && req.method !== 'POST' && req.method !== 'DELETE') {
      return methodNotAllowedResponse(['GET', 'POST', 'DELETE']);
    }

    const session = await requireSession(req);
    if (!session) {
      return errorResponse('Sesi tidak aktif. Silakan masuk kembali.', 401);
    }
    if (session.role !== 'admin') {
      return errorResponse('Akses ditolak. Hanya Admin yang diizinkan.', 403);
    }

    try {
      const db = getFirestoreDb();

      if (req.method === 'GET') {
        const result = await listInviteCodes(db);
        return jsonResponse(result, { status: 200 });
      }

      if (req.method === 'POST') {
        const parsed = await parseJsonBody(req, adminCreateInviteSchema);
        if (!parsed.ok) {
          return parsed.response;
        }
        try {
          const invite = await generateUniqueInviteCode(db, {
            label: parsed.data.label,
          });
          return jsonResponse({ invite }, { status: 201 });
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Gagal membuat kode undangan baru.';
          return errorResponse(message, 409);
        }
      }

      // DELETE
      const parsed = await parseJsonBody(req, adminDeleteInviteSchema);
      if (!parsed.ok) {
        return parsed.response;
      }

      if ('action' in parsed.data) {
        const deletedCount = await purgeInviteHistory(db);
        return jsonResponse({ ok: true, deletedCount }, { status: 200 });
      }

      const outcome = await revokeInviteCode(db, parsed.data.code);
      if (outcome === 'not_found') {
        return errorResponse('Kode undangan tidak ditemukan.', 404);
      }

      return jsonResponse({ ok: true, code: parsed.data.code }, { status: 200 });
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal memproses kode undangan.');
    }
  },
};
