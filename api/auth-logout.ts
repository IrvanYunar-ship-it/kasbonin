import { buildClearSessionCookie } from './_lib/auth.js';
import { jsonWithCookie, methodNotAllowedResponse } from './_lib/http.js';

/**
 * POST /api/auth-logout — Menghapus cookie sesi warung.
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST') {
      return methodNotAllowedResponse(['POST']);
    }

    return jsonWithCookie({ ok: true }, buildClearSessionCookie(req), 200);
  },
};
