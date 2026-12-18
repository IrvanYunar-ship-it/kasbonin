/**
 * Helper respons HTTP bersama untuk seluruh Vercel Functions.
 */

export function jsonResponse(data: unknown, init?: ResponseInit): Response {
  return Response.json(data, init);
}

export function jsonWithCookie(data: unknown, cookie: string, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      'Set-Cookie': cookie,
    },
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
  return Response.json(body, { status });
}

export function methodNotAllowedResponse(allowedMethods: string[]): Response {
  return Response.json(
    { error: 'Metode HTTP tidak diizinkan.' },
    {
      status: 405,
      headers: {
        Allow: allowedMethods.join(', '),
      },
    },
  );
}

export function handleUnexpectedError(
  error: unknown,
  fallbackMessage = 'Terjadi kesalahan pada server.',
): Response {
  console.error('[kasbonin-api] Unexpected error:', error);
  return errorResponse(fallbackMessage, 500);
}
