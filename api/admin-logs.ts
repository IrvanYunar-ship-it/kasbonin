import { listAdminLogs } from './_lib/adminLogs.js';
import { requireSession } from './_lib/auth.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonResponse,
  methodNotAllowedResponse,
} from './_lib/http.js';

/**
 * GET /api/admin-logs — Daftar riwayat aktivitas Admin terbaru (maks. 100 entri).
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'GET') {
      return methodNotAllowedResponse(['GET']);
    }

    const session = await requireSession(req);
    if (!session) {
      return errorResponse('Sesi tidak aktif. Silakan masuk kembali.', 401);
    }
    if (session.role !== 'admin') {
      return errorResponse('Akses ditolak. Hanya Admin yang diizinkan.', 403);
    }

    try {
      const url = new URL(req.url, 'http://localhost');
      const rawLimit = url.searchParams.get('limit');
      const parsedLimit = rawLimit ? Number.parseInt(rawLimit, 10) : undefined;

      const db = getFirestoreDb();
      const logs = await listAdminLogs(db, parsedLimit);

      return jsonResponse({ logs }, { status: 200 });
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal memuat riwayat aktivitas admin.');
    }
  },
};
