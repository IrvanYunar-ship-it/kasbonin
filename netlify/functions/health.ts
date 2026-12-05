import type { Context } from '@netlify/functions';

export default async function handler(_req: Request, _context: Context): Promise<Response> {
  return Response.json({
    status: 'ok',
    service: 'kasbonin-api',
    timestamp: new Date().toISOString(),
  });
}
