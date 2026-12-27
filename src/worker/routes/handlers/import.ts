import { importAccounts, type AccountInsert } from '../../lib/d1/accounts';
import { invalidateStream } from '../../lib/do/stream';
import { HttpError, jsonResponse, readJsonBody } from '../../lib/http';
import { buildOtpauthUri, parseOtpauthUri } from '../../lib/otpauth';
import type { Env } from '../../types';

export async function importUris(
  env: Env,
  request: Request,
): Promise<Response> {
  const body = await readJsonBody(request);
  const uris =
    typeof body === 'object' &&
    body !== null &&
    Array.isArray((body as { uris?: unknown }).uris)
      ? (body as { uris: unknown[] }).uris
      : null;

  if (!uris) {
    throw new HttpError(400, 'invalid_body', '請求體必須包含 uris 陣列');
  }

  const accounts: AccountInsert[] = uris.map((uri, index) => {
    if (typeof uri !== 'string') {
      throw new HttpError(400, 'invalid_uri', `第 ${index + 1} 條不是字符串`);
    }
    const parsed = parseOtpauthUri(uri);
    return {
      id: crypto.randomUUID(),
      uri: buildOtpauthUri(parsed),
      issuer: parsed.issuer,
      account: parsed.account,
      algorithm: parsed.algorithm,
      digits: parsed.digits,
      period: parsed.period,
    };
  });

  await importAccounts(env.DB, accounts);
  await invalidateStream(env);

  return jsonResponse({ imported: accounts.length }, 201);
}
