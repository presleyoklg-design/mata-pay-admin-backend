import { PrismaClient } from '@prisma/client';
import { randomBytes, scrypt } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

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

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return [
    'scrypt',
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    salt.toString('base64'),
    key.toString('base64'),
  ].join('$');
}

async function askVisible(question: string): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

/** Reads a password without echoing its characters to the terminal. */
async function askHidden(question: string): Promise<string> {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    throw new Error('Cette commande doit être exécutée dans un terminal interactif sécurisé.');
  }

  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');

  return new Promise<string>((resolve, reject) => {
    let value = '';
    const cleanup = () => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(false);
      stdout.write('\n');
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\u0003') {
          cleanup();
          reject(new Error('Opération interrompue.'));
          return;
        }
        if (char === '\r' || char === '\n') {
          cleanup();
          resolve(value);
          return;
        }
        if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1);
          continue;
        }
        if (char >= ' ' && char !== '\u007f') {
          value += char;
        }
      }
    };
    stdin.on('data', onData);
  });
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL doit pointer vers la base PostgreSQL autorisée.');
  }

  console.info('Provisionnement initial MATA-PAY ADMIN');
  console.info('Le compte sera créé au statut PENDING, sans rôle ni permission.');
  console.info('Aucun mot de passe ne sera affiché, enregistré dans les journaux ou passé en argument.');

  const professionalIdentifier = await askVisible('Identifiant professionnel : ');
  if (professionalIdentifier.length < 3 || professionalIdentifier.length > 80) {
    throw new Error('Identifiant invalide : 3 à 80 caractères requis.');
  }

  const password = await askHidden('Mot de passe initial (12 à 128 caractères) : ');
  if (password.length < 12 || password.length > 128) {
    throw new Error('Le mot de passe doit contenir entre 12 et 128 caractères.');
  }

  const confirmation = await askHidden('Confirmer le mot de passe : ');
  if (password !== confirmation) {
    throw new Error('Les deux saisies ne correspondent pas.');
  }

  const approval = await askVisible(
    'Pour créer ce compte PENDING sans privilège, saisir PROVISIONNER : ',
  );
  if (approval !== 'PROVISIONNER') {
    throw new Error('Confirmation absente : aucun compte créé.');
  }

  const passwordHash = await hashPassword(password);
  const account = await prisma.adminAccount.create({
    data: {
      professionalIdentifier,
      passwordHash,
      status: 'PENDING',
    },
    select: { id: true, professionalIdentifier: true, status: true, createdAt: true },
  });

  console.info('Compte initial créé en attente de validation.');
  console.info(JSON.stringify(account, null, 2));
  console.info('Aucun rôle ni droit n’a été attribué. Ne pas activer avant validation indépendante.');
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Échec du provisionnement.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
