import { errorResponse, methodNotAllowed } from '../lib/http';
import { create } from './handlers/create';
import { importUris } from './handlers/import';
import { list } from './handlers/list';
import { remove } from './handlers/remove';
import { update } from './handlers/update';
import type { Env } from '../types';

const BASE = '/api/accounts';

export async function handleAccounts(
  env: Env,
  request: Request,
  url: URL,
): Promise<Response> {
  const method = request.method.toUpperCase();
  const path = url.pathname;

  if (path === BASE) {
    if (method === 'GET') return list(env);
    if (method === 'POST') return create(env, request);
    return methodNotAllowed(['GET', 'POST']);
  }

  if (path === `${BASE}/import`) {
    if (method === 'POST') return importUris(env, request);
    return methodNotAllowed(['POST']);
  }

  if (path.startsWith(`${BASE}/`)) {
    const id = decodeURIComponent(path.slice(BASE.length + 1));
    if (method === 'GET') {
      return errorResponse(404, 'not_found', '路徑不存在');
    }
    if (method === 'PATCH' || method === 'PUT') return update(env, id, request);
    if (method === 'DELETE') return remove(env, id);
    return methodNotAllowed(['PATCH', 'DELETE']);
  }

  return errorResponse(404, 'not_found', '路徑不存在');
}
