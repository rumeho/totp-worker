export type TotpAlgorithm = 'SHA1' | 'SHA256' | 'SHA512';

export interface AccountMeta {
  id: string;
  issuer: string;
  account: string;
  algorithm: TotpAlgorithm;
  digits: number;
  period: number;
  sortOrder: number;
}

export interface CodeItem {
  id: string;
  code: string;
  /** 該碼失效的絕對時間（epoch ms），前端倒計時以它為準 */
  expiresAt: number;
}

export type ServerMessage =
  | { type: 'accounts'; accounts: AccountMeta[]; items: CodeItem[] }
  | { type: 'codes'; items: CodeItem[] };

export interface AccountInput {
  issuer: string;
  account: string;
  secret: string;
  algorithm?: TotpAlgorithm;
  digits?: number;
  period?: number;
}

export interface ApiError {
  error: { code: string; message: string };
}
