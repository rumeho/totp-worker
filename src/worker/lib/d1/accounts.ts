import type { AccountMeta, TotpAlgorithm } from '../../../shared/types';

export interface AccountRow {
  id: string;
  uri: string;
  issuer: string;
  account: string;
  algorithm: TotpAlgorithm;
  digits: number;
  period: number;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface AccountInsert {
  id: string;
  uri: string;
  issuer: string;
  account: string;
  algorithm: TotpAlgorithm;
  digits: number;
  period: number;
}

export function toAccountMeta(row: AccountRow): AccountMeta {
  return {
    id: row.id,
    issuer: row.issuer,
    account: row.account,
    algorithm: row.algorithm,
    digits: row.digits,
    period: row.period,
    sortOrder: row.sortOrder,
  };
}

const SELECT_COLUMNS = `
  id, uri, issuer, account, algorithm, digits, period,
  sort_order AS sortOrder, created_at AS createdAt, updated_at AS updatedAt
`;

export async function listAccounts(db: D1Database): Promise<AccountRow[]> {
  const result = await db
    .prepare(
      `SELECT ${SELECT_COLUMNS} FROM accounts ORDER BY sort_order, createdAt`,
    )
    .all<AccountRow>();
  return result.results;
}

export async function getAccount(
  db: D1Database,
  id: string,
): Promise<AccountRow | null> {
  const row = await db
    .prepare(`SELECT ${SELECT_COLUMNS} FROM accounts WHERE id = ?`)
    .bind(id)
    .first<AccountRow>();
  return row ?? null;
}

export async function insertAccount(
  db: D1Database,
  account: AccountInsert,
): Promise<void> {
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO accounts
        (id, uri, issuer, account, algorithm, digits, period, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      account.id,
      account.uri,
      account.issuer,
      account.account,
      account.algorithm,
      account.digits,
      account.period,
      now,
      now,
      now,
    )
    .run();
}

/** 批量導入走 db.batch，單次往返且同一事務 */
export async function importAccounts(
  db: D1Database,
  accounts: AccountInsert[],
): Promise<void> {
  if (accounts.length === 0) return;

  const now = Date.now();
  const statement = db.prepare(
    `INSERT INTO accounts
      (id, uri, issuer, account, algorithm, digits, period, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  await db.batch(
    accounts.map((account, index) =>
      statement.bind(
        account.id,
        account.uri,
        account.issuer,
        account.account,
        account.algorithm,
        account.digits,
        account.period,
        now + index,
        now,
        now,
      ),
    ),
  );
}

export async function updateAccount(
  db: D1Database,
  id: string,
  fields: {
    uri: string;
    issuer: string;
    account: string;
    algorithm: TotpAlgorithm;
    digits: number;
    period: number;
  },
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE accounts
       SET uri = ?, issuer = ?, account = ?, algorithm = ?, digits = ?, period = ?, updated_at = ?
       WHERE id = ?`,
    )
    .bind(
      fields.uri,
      fields.issuer,
      fields.account,
      fields.algorithm,
      fields.digits,
      fields.period,
      Date.now(),
      id,
    )
    .run();

  return (result.meta.changes ?? 0) > 0;
}

export async function deleteAccount(
  db: D1Database,
  id: string,
): Promise<boolean> {
  const result = await db
    .prepare('DELETE FROM accounts WHERE id = ?')
    .bind(id)
    .run();
  return (result.meta.changes ?? 0) > 0;
}
