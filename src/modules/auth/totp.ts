import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_STEP_MS = 30_000;
const TOTP_DIGITS = 6;

export function generateTotpSecret(): string {
  const bytes = randomBytes(20);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32[(value << (5 - bits)) & 31];
  return output;
}

function decodeBase32(value: string): Buffer {
  let bits = 0;
  let accumulator = 0;
  const bytes: number[] = [];
  for (const character of value.toUpperCase().replace(/=+$/g, '').replace(/\s/g, '')) {
    const index = BASE32.indexOf(character);
    if (index < 0) throw new Error('INVALID_TOTP_SECRET');
    accumulator = (accumulator << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((accumulator >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function encryptionKey(): Buffer {
  const encoded = process.env.MFA_ENCRYPTION_KEY?.trim();
  if (!encoded) throw new Error('MFA_ENCRYPTION_KEY_REQUIRED');
  const isHex = /^[a-fA-F0-9]{64}$/.test(encoded);
  const key = isHex ? Buffer.from(encoded, 'hex') : Buffer.from(encoded, 'base64');
  const isCanonicalBase64 = key.toString('base64') === encoded;
  if (key.length !== 32 || (!isHex && !isCanonicalBase64)) {
    throw new Error('MFA_ENCRYPTION_KEY_MUST_BE_32_BYTES');
  }
  return key;
}

export function encryptTotpSecret(secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('hex'), tag.toString('hex'), encrypted.toString('hex')].join('.');
}

export function decryptTotpSecret(value: string): string {
  const [version, ivHex, tagHex, encryptedHex] = value.split('.');
  if (version !== 'v1' || !ivHex || !tagHex || !encryptedHex) {
    throw new Error('INVALID_ENCRYPTED_TOTP_SECRET');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    encryptionKey(),
    Buffer.from(ivHex, 'hex'),
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedHex, 'hex')),
    decipher.final(),
  ]).toString('utf8');
}

function totpAt(secret: string, timestamp: number): string {
  const counter = Math.floor(timestamp / TOTP_STEP_MS);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', decodeBase32(secret)).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

export function findVerifiedTotpStep(
  secret: string,
  code: string,
  timestamp = Date.now(),
): bigint | null {
  if (!/^\d{6}$/.test(code)) return null;
  const supplied = Buffer.from(code);
  for (const offset of [-1, 0, 1]) {
    const stepTime = timestamp + offset * TOTP_STEP_MS;
    const expected = Buffer.from(totpAt(secret, stepTime));
    if (timingSafeEqual(supplied, expected)) {
      return BigInt(Math.floor(stepTime / TOTP_STEP_MS));
    }
  }
  return null;
}

export function verifyTotpCode(
  secret: string,
  code: string,
  timestamp = Date.now(),
): boolean {
  return findVerifiedTotpStep(secret, code, timestamp) !== null;
}

export function hashRecoveryCode(code: string): string {
  const normalized = code.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

export function generateRecoveryCodes(): { codes: string[]; hashes: string[] } {
  const codes = Array.from({ length: 10 }, () => randomBytes(8).toString('hex').toUpperCase());
  return { codes, hashes: codes.map(hashRecoveryCode) };
}

export function totpEnrollmentUri(identifier: string, secret: string): string {
  const issuer = 'MATA-PAY ADMIN';
  const label = encodeURIComponent(`${issuer}:${identifier}`);
  const query = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: '30',
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}
