import type { AccountMeta } from '../../../shared/types';
import { listAccounts, toAccountMeta } from '../../lib/d1/accounts';
import { jsonResponse } from '../../lib/http';
import type { Env } from '../../types';

export async function list(env: Env): Promise<Response> {
  const rows = await listAccounts(env.DB);
  const accounts: AccountMeta[] = rows.map(toAccountMeta);
  return jsonResponse({ accounts });
}
