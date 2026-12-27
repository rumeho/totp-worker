import { STREAM_NAME } from '../lib/do/stream';
import { errorResponse } from '../lib/http';
import type { Env } from '../types';

export async function handleStream(
  env: Env,
  request: Request,
): Promise<Response> {
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
    return errorResponse(426, 'upgrade_required', '需要 WebSocket 升級');
  }

  return env.TOTP_STREAM.getByName(STREAM_NAME).fetch(request);
}
