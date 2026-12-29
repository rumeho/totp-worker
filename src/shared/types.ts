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
  /**
   * 自伺服器送出此訊息起算，該碼剩餘的有效毫秒數。
   * 刻意使用相對量：前端只做本地遞減即可，
   * 不受瀏覽器與伺服器時鐘偏移影響，也不在傳輸中暴露絕對時間。
   */
  expiresInMs: number;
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
