import type { TotpAlgorithm } from '../../shared/types';
import { HttpError } from './http';

const HASH_NAMES: Record<TotpAlgorithm, string> = {
  SHA1: 'SHA-1',
  SHA256: 'SHA-256',
  SHA512: 'SHA-512',
};

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** RFC 4648 base32 解碼；忽略空白與連字符，容忍缺省 padding */
export function base32Decode(input: string): Uint8Array {
  const cleaned = input.replace(/[\s-]/g, '').toUpperCase().replace(/=+$/, '');
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;

  for (const char of cleaned) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) {
      throw new HttpError(400, 'invalid_secret', 'secret 不是合法的 base32');
    }
    buffer = (buffer << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }

  if (bytes.length === 0) {
    throw new HttpError(400, 'invalid_secret', 'secret 不能為空');
  }

  return Uint8Array.from(bytes);
}

export interface TotpOptions {
  algorithm: TotpAlgorithm;
  digits: number;
  period: number;
}

export interface TotpCode {
  code: string;
  expiresAt: number;
}

/** RFC 6238：HMAC 動態截斷後取模，補零到指定位數 */
export async function generateTotp(
  secret: string,
  options: TotpOptions,
  timestampMs: number,
): Promise<TotpCode> {
  const hashName = HASH_NAMES[options.algorithm];
  if (hashName === undefined) {
    throw new HttpError(400, 'invalid_algorithm', '不支持的算法');
  }

  const key = await crypto.subtle.importKey(
    'raw',
    base32Decode(secret),
    { name: 'HMAC', hash: hashName },
    false,
    ['sign'],
  );

  const counter = Math.floor(timestampMs / 1000 / options.period);
  const message = new ArrayBuffer(8);
  new DataView(message).setBigUint64(0, BigInt(counter));

  const signature = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, message),
  );
  const offset = (signature[signature.length - 1] ?? 0) & 0x0f;
  const binary =
    ((signature[offset] ?? 0) & 0x7f) * 0x1000000 +
    ((signature[offset + 1] ?? 0) & 0xff) * 0x10000 +
    ((signature[offset + 2] ?? 0) & 0xff) * 0x100 +
    (signature[offset + 3] ?? 0);

  const modulus = 10 ** options.digits;
  const code = (binary % modulus).toString().padStart(options.digits, '0');

  return {
    code,
    expiresAt: (counter + 1) * options.period * 1000,
  };
}
