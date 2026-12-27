import { deleteAccount } from '../../lib/d1/accounts';
import { invalidateStream } from '../../lib/do/stream';
import { HttpError, jsonResponse } from '../../lib/http';
import type { Env } from '../../types';

export async function remove(env: Env, id: string): Promise<Response> {
  const changed = await deleteAccount(env.DB, id);
  if (!changed) {
    throw new HttpError(404, 'not_found', '賬戶不存在');
  }

  await invalidateStream(env);
  return jsonResponse({ ok: true });
}
