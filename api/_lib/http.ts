/**
 * Helper respons HTTP bersama untuk seluruh Vercel Functions.
 */

const MUTATION_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

function withDefaultNoStoreHeaders(initHeaders?: HeadersInit): Headers {
  const headers = new Headers(initHeaders);
  if (!headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-store');
  }
  return headers;
}

export function jsonResponse(data: unknown, init?: ResponseInit): Response {
  return Response.json(data, {
    ...init,
    headers: withDefaultNoStoreHeaders(init?.headers),
  });
}

export function jsonWithCookie(
  data: unknown,
  cookie: string,
  status = 200,
  extraHeaders?: HeadersInit,
): Response {
  const headers = withDefaultNoStoreHeaders(extraHeaders);
  headers.set('Set-Cookie', cookie);
  return Response.json(data, {
    status,
    headers,
  });
}

export function errorResponse(
  message: string,
  status = 400,
  details?: unknown,
  code?: string,
): Response {
  const body: Record<string, unknown> = { error: message };
  if (code) {
    body.code = code;
  }
  if (details !== undefined) {
    body.details = details;
  }
  return Response.json(body, {
    status,
    headers: withDefaultNoStoreHeaders(),
  });
}

export function methodNotAllowedResponse(allowedMethods: string[]): Response {
  return Response.json(
    { error: 'Metode HTTP tidak diizinkan.' },
    {
      status: 405,
      headers: withDefaultNoStoreHeaders({
        Allow: allowedMethods.join(', '),
      }),
    },
  );
}

/**
 * Guard CSRF ringan (defense-in-depth di atas cookie SameSite=Lax) untuk metode mutasi.
 * Menolak permintaan cross-site atau dengan header Origin yang tidak cocok dengan Host server.
 */
export function verifySameOriginMutation(req: Request): Response | null {
  if (!MUTATION_METHODS.has(req.method.toUpperCase())) {
    return null;
  }

  const fetchSite = req.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (fetchSite === 'cross-site') {
    return errorResponse('Asal permintaan lintas situs tidak diizinkan.', 403);
  }

  const origin = req.headers.get('origin')?.trim();
  if (!origin) {
    return null;
  }

  let originHost = '';
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return errorResponse('Header asal permintaan tidak valid.', 403);
  }

  const forwardedHost = req.headers
    .get('x-forwarded-host')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();
  const hostHeader = req.headers.get('host')?.trim().toLowerCase();
  let requestHost = forwardedHost || hostHeader || '';

  if (!requestHost && req.url) {
    try {
      requestHost = new URL(req.url).host.toLowerCase();
    } catch {
      requestHost = '';
    }
  }

  if (requestHost && originHost !== requestHost) {
    return errorResponse('Asal permintaan tidak sesuai dengan domain aplikasi.', 403);
  }

  return null;
}

export function handleUnexpectedError(
  error: unknown,
  fallbackMessage = 'Terjadi kesalahan pada server.',
): Response {
  console.error('[kasbonin-api] Unexpected error:', error);
  return errorResponse(fallbackMessage, 500);
}
