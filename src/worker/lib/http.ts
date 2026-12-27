export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
): Response {
  return jsonResponse({ error: { code, message } }, status);
}

export function methodNotAllowed(allowed: string[]): Response {
  return new Response(
    JSON.stringify({
      error: { code: 'method_not_allowed', message: '方法不被允許' },
    }),
    {
      status: 405,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        allow: allowed.join(', '),
      },
    },
  );
}

const MAX_BODY_BYTES = 64 * 1024;

export async function readJsonBody(request: Request): Promise<unknown> {
  const declared = request.headers.get('content-length');
  if (declared !== null && Number(declared) > MAX_BODY_BYTES) {
    throw new HttpError(413, 'payload_too_large', '請求體過大');
  }

  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    throw new HttpError(413, 'payload_too_large', '請求體過大');
  }

  if (text.trim() === '') {
    throw new HttpError(400, 'invalid_body', '請求體不能為空');
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid_json', '請求體不是合法 JSON');
  }
}

export function toErrorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return errorResponse(error.status, error.code, error.message);
  }
  console.error('unhandled_error', error);
  return errorResponse(500, 'internal_error', '服務器內部錯誤');
}
