import { PrismaClient } from '@prisma/client';
import { scrypt, timingSafeEqual } from 'node:crypto';

const prisma = new PrismaClient();
const KEY_LENGTH = 64;
const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      KEY_LENGTH,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

async function main(): Promise<void> {
  const identifier = (process.env.MATA_PAY_SA_IDENTIFIER ?? '').trim();
  const password = process.env.MATA_PAY_SA_INITIAL_PASSWORD ?? '';
  if (!process.env.DATABASE_URL || !identifier || !password) {
    throw new Error('Configuration absente. Aucun secret ne sera affiché.');
  }
  if (password.length < 16 || password.length > 128) {
    throw new Error('Le secret configuré ne respecte pas la longueur attendue. Aucun secret affiché.');
  }

  const account = await prisma.adminAccount.findUnique({
    where: { professionalIdentifier: identifier },
    select: { passwordHash: true, status: true },
  });
  if (!account) {
    console.log('RÉSULTAT : COMPTE INTROUVABLE pour l’identifiant configuré.');
    process.exitCode = 2;
    return;
  }

  const parts = account.passwordHash.split('$');
  if (
    parts.length !== 6 ||
    parts[0] !== 'scrypt' ||
    Number(parts[1]) !== SCRYPT_N ||
    Number(parts[2]) !== SCRYPT_R ||
    Number(parts[3]) !== SCRYPT_P
  ) {
    console.log('RÉSULTAT : FORMAT DE HASH INATTENDU. Aucun secret affiché.');
    process.exitCode = 3;
    return;
  }

  const salt = Buffer.from(parts[4], 'base64');
  const expected = Buffer.from(parts[5], 'base64');
  if (salt.length !== 16 || expected.length !== KEY_LENGTH) {
    console.log('RÉSULTAT : HASH ENREGISTRÉ INVALIDE. Aucun secret affiché.');
    process.exitCode = 3;
    return;
  }

  const actual = await derive(password, salt);
  const matches = timingSafeEqual(actual, expected);
  if (matches && account.status === 'ACTIVE') {
    console.log('RÉSULTAT : MOT DE PASSE CONFIRMÉ. Le secret GitHub correspond au hash Neon et le compte est ACTIVE.');
    return;
  }
  if (matches) {
    console.log('RÉSULTAT : MOT DE PASSE CONFIRMÉ, MAIS LE COMPTE N’EST PAS ACTIVE.');
    process.exitCode = 4;
    return;
  }
  console.log('RÉSULTAT : LE MOT DE PASSE GITHUB NE CORRESPOND PAS AU HASH NEON. Aucun secret affiché.');
  process.exitCode = 5;
}

main()
  .catch(() => {
    console.error('ÉCHEC DU CONTRÔLE. Vérifier les paramètres sans afficher les secrets.');
    process.exitCode = 10;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
