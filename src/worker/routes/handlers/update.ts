import { getAccount, updateAccount } from '../../lib/d1/accounts';
import { invalidateStream } from '../../lib/do/stream';
import { HttpError, jsonResponse, readJsonBody } from '../../lib/http';
import {
  buildOtpauthUri,
  mergeAccountInput,
  parseOtpauthUri,
} from '../../lib/otpauth';
import type { Env } from '../../types';

export async function update(
  env: Env,
  id: string,
  request: Request,
): Promise<Response> {
  const row = await getAccount(env.DB, id);
  if (!row) {
    throw new HttpError(404, 'not_found', '賬戶不存在');
  }

  const merged = mergeAccountInput(
    parseOtpauthUri(row.uri),
    await readJsonBody(request),
  );

  const changed = await updateAccount(env.DB, id, {
    uri: buildOtpauthUri(merged),
    issuer: merged.issuer,
    account: merged.account,
    algorithm: merged.algorithm,
    digits: merged.digits,
    period: merged.period,
  });
  if (!changed) {
    throw new HttpError(404, 'not_found', '賬戶不存在');
  }

  await invalidateStream(env);

  return jsonResponse({
    account: {
      id: row.id,
      issuer: merged.issuer,
      account: merged.account,
      algorithm: merged.algorithm,
      digits: merged.digits,
      period: merged.period,
      sortOrder: row.sortOrder,
    },
  });
}
