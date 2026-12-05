import type { Context } from '@netlify/functions';
import { buildClearSessionCookie } from './_lib/auth';
import { jsonWithCookie, methodNotAllowedResponse } from './_lib/http';

/**
 * POST /api/auth-logout — Menghapus cookie sesi warung.
 */
export default async function handler(req: Request, _context: Context): Promise<Response> {
  if (req.method !== 'POST') {
    return methodNotAllowedResponse(['POST']);
  }

  return jsonWithCookie({ ok: true }, buildClearSessionCookie(req), 200);
}
