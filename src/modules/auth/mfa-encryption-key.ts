import { hkdfSync } from 'node:crypto';

/**
 * Derives the fixed-size AES-256 key from the protected, high-entropy GitHub
 * secret. The input is kept as text so padded/unpadded Base64-like secret
 * values are not mis-decoded by permissive Buffer parsing.
 */
export function deriveMfaEncryptionKey(secretValue: string): Buffer {
  const secret = secretValue.trim();
  if (
    secret.length < 64 ||
    secret.length > 512 ||
    !/^[A-Za-z0-9+/_=-]+$/.test(secret)
  ) {
    throw new Error(
      'MFA_ENCRYPTION_KEY doit être une valeur aléatoire Base64/Base64URL de 64 à 512 caractères, sans espaces.',
    );
  }

  return Buffer.from(
    hkdfSync(
      'sha256',
      Buffer.from(secret, 'utf8'),
      Buffer.from('MATA-PAY-ADMIN-MFA-KEY-DERIVATION-V1', 'utf8'),
      Buffer.from('AES-256-GCM TOTP secret encryption', 'utf8'),
      32,
    ),
  );
}
