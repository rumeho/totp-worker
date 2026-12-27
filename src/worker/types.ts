import type { TOTPStreamDO } from './lib/do/stream';

export interface Env {
  DB: D1Database;
  TOTP_STREAM: DurableObjectNamespace<TOTPStreamDO>;
}
