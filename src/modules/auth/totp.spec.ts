import {
  decryptTotpSecret,
  encryptTotpSecret,
  findVerifiedTotpStep,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  verifyTotpCode,
} from './totp';

describe('TOTP security primitives', () => {
  const originalKey = process.env.MFA_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.MFA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  });

  afterAll(() => {
    if (originalKey === undefined) delete process.env.MFA_ENCRYPTION_KEY;
    else process.env.MFA_ENCRYPTION_KEY = originalKey;
  });

  it('generates a valid base32 secret and encrypts it at rest', () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]+$/);
    const encrypted = encryptTotpSecret(secret);
    expect(encrypted).not.toContain(secret);
    expect(decryptTotpSecret(encrypted)).toBe(secret);
  });

  it('accepts a current TOTP code and rejects malformed codes', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const timestamp = 59_000;
    // RFC 6238 SHA-1 test secret; six-digit truncation at 59 seconds is 287082.
    expect(verifyTotpCode(secret, '287082', timestamp)).toBe(true);
    expect(findVerifiedTotpStep(secret, '287082', timestamp)).toBe(1n);
    expect(verifyTotpCode(secret, '12345', timestamp)).toBe(false);
  });

  it('creates one-time recovery codes and stores only their hashes', () => {
    const recovery = generateRecoveryCodes();
    expect(recovery.codes).toHaveLength(10);
    expect(recovery.hashes).toHaveLength(10);
    expect(recovery.hashes[0]).toBe(hashRecoveryCode(recovery.codes[0]));
    expect(recovery.hashes[0]).not.toBe(recovery.codes[0]);
  });

  it('refuses encryption without a valid 32-byte key', () => {
    delete process.env.MFA_ENCRYPTION_KEY;
    expect(() => encryptTotpSecret('SECRET')).toThrow('MFA_ENCRYPTION_KEY_REQUIRED');
  });
});
