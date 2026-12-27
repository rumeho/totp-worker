import { insertAccount, type AccountInsert } from '../../lib/d1/accounts';
import { invalidateStream } from '../../lib/do/stream';
import { jsonResponse, readJsonBody } from '../../lib/http';
import { buildOtpauthUri, parseAccountInput } from '../../lib/otpauth';
import type { Env } from '../../types';

export async function create(env: Env, request: Request): Promise<Response> {
  const parsed = parseAccountInput(await readJsonBody(request));

  const account: AccountInsert = {
    id: crypto.randomUUID(),
    uri: buildOtpauthUri(parsed),
    issuer: parsed.issuer,
    account: parsed.account,
    algorithm: parsed.algorithm,
    digits: parsed.digits,
    period: parsed.period,
  };

  await insertAccount(env.DB, account);
  await invalidateStream(env);

  return jsonResponse(
    {
      account: {
        id: account.id,
        issuer: account.issuer,
        account: account.account,
        algorithm: account.algorithm,
        digits: account.digits,
        period: account.period,
        sortOrder: 0,
      },
    },
    201,
  );
}
