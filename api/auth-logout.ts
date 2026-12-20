import { buildClearSessionCookie } from './_lib/auth.js';
import {
  jsonWithCookie,
  methodNotAllowedResponse,
  verifySameOriginMutation,
} from './_lib/http.js';

/**
 * POST /api/auth-logout — Menghapus cookie sesi warung.
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST') {
      return methodNotAllowedResponse(['POST']);
    }

    const originError = verifySameOriginMutation(req);
    if (originError) {
      return originError;
    }

    return jsonWithCookie({ ok: true }, buildClearSessionCookie(req), 200);
  },
};
