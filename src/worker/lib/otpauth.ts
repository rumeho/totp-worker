import type { TotpAlgorithm } from '../../shared/types';
import { HttpError } from './http';

export interface ParsedAccount {
  issuer: string;
  account: string;
  secret: string;
  algorithm: TotpAlgorithm;
  digits: number;
  period: number;
}

const BASE32_PATTERN = /^[A-Z2-7]+$/;

export function normalizeSecret(secret: string): string {
  const cleaned = secret.replace(/[\s-]/g, '').toUpperCase().replace(/=+$/, '');
  if (!BASE32_PATTERN.test(cleaned)) {
    throw new HttpError(400, 'invalid_secret', 'secret 不是合法的 base32');
  }
  return cleaned;
}

function parseAlgorithm(value: string | null): TotpAlgorithm {
  if (value === null) return 'SHA1';
  const normalized = value.toUpperCase();
  if (
    normalized === 'SHA1' ||
    normalized === 'SHA256' ||
    normalized === 'SHA512'
  ) {
    return normalized;
  }
  throw new HttpError(
    400,
    'invalid_algorithm',
    'algorithm 僅支持 SHA1/SHA256/SHA512',
  );
}

function parseDigits(value: string | null): number {
  if (value === null) return 6;
  const digits = Number(value);
  if (!Number.isInteger(digits) || digits < 6 || digits > 8) {
    throw new HttpError(400, 'invalid_digits', 'digits 必須是 6-8 的整數');
  }
  return digits;
}

function parsePeriod(value: string | null): number {
  if (value === null) return 30;
  const period = Number(value);
  if (!Number.isInteger(period) || period < 1 || period > 300) {
    throw new HttpError(400, 'invalid_period', 'period 必須是 1-300 的整數');
  }
  return period;
}

/** 解析標準 otpauth URI（Google Key Uri Format） */
export function parseOtpauthUri(uri: string): ParsedAccount {
  let url: URL;
  try {
    url = new URL(uri.trim());
  } catch {
    throw new HttpError(400, 'invalid_uri', '不是合法的 URI');
  }

  if (url.protocol !== 'otpauth:') {
    throw new HttpError(400, 'invalid_uri', 'URI 必須以 otpauth:// 開頭');
  }
  if (url.host.toLowerCase() !== 'totp') {
    throw new HttpError(400, 'unsupported_type', '僅支援 totp 類型');
  }

  const rawLabel = url.pathname.replace(/^\//, '');
  let label: string;
  try {
    label = decodeURIComponent(rawLabel);
  } catch {
    throw new HttpError(
      400,
      'invalid_uri',
      'label 不是合法的 percent-encoding',
    );
  }
  if (label === '') {
    throw new HttpError(400, 'invalid_uri', 'label 不能為空');
  }

  const separator = label.indexOf(':');
  const labelIssuer = separator === -1 ? '' : label.slice(0, separator).trim();
  const account = (
    separator === -1 ? label : label.slice(separator + 1)
  ).trim();
  if (account === '' || account.includes(':')) {
    throw new HttpError(400, 'invalid_label', 'label 中的賬戶名無效');
  }

  const params = url.searchParams;
  const paramIssuer = params.get('issuer');
  const issuer = paramIssuer ?? labelIssuer;
  if (
    paramIssuer !== null &&
    labelIssuer !== '' &&
    paramIssuer !== labelIssuer
  ) {
    throw new HttpError(
      400,
      'issuer_mismatch',
      'label 前綴與 issuer 參數不一致',
    );
  }
  if (paramIssuer === null && labelIssuer === '') {
    throw new HttpError(400, 'missing_issuer', '缺少 issuer');
  }

  const secretParam = params.get('secret');
  if (secretParam === null) {
    throw new HttpError(400, 'missing_secret', '缺少 secret 參數');
  }

  return {
    issuer,
    account,
    secret: normalizeSecret(secretParam),
    algorithm: parseAlgorithm(params.get('algorithm')),
    digits: parseDigits(params.get('digits')),
    period: parsePeriod(params.get('period')),
  };
}

/** 由結構化賬戶建構標準 otpauth URI，供儲存與導出 */
export function buildOtpauthUri(account: ParsedAccount): string {
  const label = account.issuer
    ? `${encodeURIComponent(account.issuer)}:${encodeURIComponent(account.account)}`
    : encodeURIComponent(account.account);

  // 手動組 query：URLSearchParams 會把空格編碼成 '+'，與 RFC 3986 的 %20 不符
  const query = [
    `secret=${account.secret}`,
    account.issuer ? `issuer=${encodeURIComponent(account.issuer)}` : '',
    `algorithm=${account.algorithm}`,
    `digits=${account.digits}`,
    `period=${account.period}`,
  ]
    .filter((part) => part !== '')
    .join('&');

  return `otpauth://totp/${label}?${query}`;
}

function asRecord(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'invalid_body', '請求體必須是對象');
  }
  return body as Record<string, unknown>;
}

function requireString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new HttpError(400, `invalid_${key}`, `${key} 必須是非空字符串`);
  }
  return value.trim();
}

/** 校驗新增賬戶的 JSON 輸入 */
export function parseAccountInput(body: unknown): ParsedAccount {
  const record = asRecord(body);
  const algorithm = record['algorithm'];
  const digits = record['digits'];
  const period = record['period'];

  return {
    issuer: requireString(record, 'issuer'),
    account: requireString(record, 'account'),
    secret: normalizeSecret(requireString(record, 'secret')),
    algorithm:
      algorithm === undefined
        ? 'SHA1'
        : parseAlgorithm(typeof algorithm === 'string' ? algorithm : null),
    digits:
      digits === undefined
        ? 6
        : parseDigits(typeof digits === 'number' ? String(digits) : null),
    period:
      period === undefined
        ? 30
        : parsePeriod(typeof period === 'number' ? String(period) : null),
  };
}

/** 合併更新字段，未提供的字段沿用原值 */
export function mergeAccountInput(
  base: ParsedAccount,
  body: unknown,
): ParsedAccount {
  const record = asRecord(body);
  const merged: ParsedAccount = { ...base };

  if (record['issuer'] !== undefined) {
    merged.issuer = requireString(record, 'issuer');
  }
  if (record['account'] !== undefined) {
    merged.account = requireString(record, 'account');
  }
  if (record['secret'] !== undefined) {
    merged.secret = normalizeSecret(requireString(record, 'secret'));
  }
  if (record['algorithm'] !== undefined) {
    merged.algorithm = parseAlgorithm(
      typeof record['algorithm'] === 'string' ? record['algorithm'] : null,
    );
  }
  if (record['digits'] !== undefined) {
    merged.digits = parseDigits(
      typeof record['digits'] === 'number' ? String(record['digits']) : null,
    );
  }
  if (record['period'] !== undefined) {
    merged.period = parsePeriod(
      typeof record['period'] === 'number' ? String(record['period']) : null,
    );
  }

  return merged;
}
