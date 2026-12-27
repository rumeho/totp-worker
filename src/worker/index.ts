import { HttpError, toErrorResponse } from './lib/http';
import { handleAccounts } from './routes/accounts';
import { handleStream } from './routes/stream';
import type { Env } from './types';

export { TOTPStreamDO } from './lib/do/stream';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const startedAt = Date.now();

    try {
      const response = await route(request, env, url);
      if (response.status >= 500) {
        logFailure(request, url, response.status, startedAt);
      }
      return response;
    } catch (error) {
      const response = toErrorResponse(error);
      if (response.status >= 500) {
        logFailure(request, url, response.status, startedAt);
      }
      return response;
    }
  },
};

async function route(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname;

  if (path === '/api/stream') {
    return handleStream(env, request);
  }

  if (path === '/api/accounts' || path.startsWith('/api/accounts/')) {
    return handleAccounts(env, request, url);
  }

  return toErrorResponse(new HttpError(404, 'not_found', '路徑不存在'));
}

function logFailure(
  request: Request,
  url: URL,
  status: number,
  startedAt: number,
): void {
  console.error('request_failed', {
    method: request.method,
    path: url.pathname,
    status,
    duration: Date.now() - startedAt,
  });
}
