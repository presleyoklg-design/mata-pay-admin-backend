import { Prisma, PrismaClient } from '@prisma/client';
import { randomBytes, randomUUID, scrypt } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { createAuditEvent } from '../src/modules/audit/audit-event';

const prisma = new PrismaClient();
const KEY_LENGTH = 64;
const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const TARGET_IDENTIFIER = 'SA-DESTIN-001';
const RESET_CONFIRMATION = 'RESET_EXISTING_SUPER_ADMIN';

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

async function askHidden(question: string): Promise<string> {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    throw new Error('Cette commande exige un terminal interactif sécurisé.');
  }

  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');

  return new Promise<string>((resolve, reject) => {
    let value = '';
    let finished = false;
    const cleanup = () => {
      if (finished) return;
      finished = true;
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
        if (char >= ' ' && char !== '\u007f') value += char;
      }
    };
    stdin.on('data', onData);
  });
}

async function resetWithAudit(passwordHash: string): Promise<{ revokedSessions: number }> {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const account = await tx.adminAccount.findUnique({
          where: { professionalIdentifier: TARGET_IDENTIFIER },
          include: { roles: { include: { role: { select: { code: true } } } } },
        });

        if (!account || account.status !== 'ACTIVE') {
          throw new Error('Le compte SA cible est absent ou inactif. Aucun changement effectué.');
        }
        if (!account.roles.some(({ role }) => role.code === 'SA')) {
          throw new Error('Le compte cible ne possède pas le rôle SA. Aucun changement effectué.');
        }

        const saCount = await tx.adminAccountRole.count({
          where: { role: { code: 'SA' } },
        });
        if (saCount !== 1) {
          throw new Error('Le nombre de comptes SA est inattendu. Réinitialisation bloquée.');
        }

        const head = await tx.auditChainHead.findUnique({
          where: { id: 'global' },
          select: { eventHash: true },
        });
        if (!head) {
          throw new Error('Tête de chaîne d’audit introuvable. Aucun changement effectué.');
        }

        const now = new Date();
        await tx.adminAccount.update({
          where: { id: account.id },
          data: { passwordHash },
        });
        const sessions = await tx.adminSession.updateMany({
          where: { adminAccountId: account.id, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.adminLoginChallenge.updateMany({
          where: { adminAccountId: account.id, usedAt: null },
          data: { usedAt: now },
        });

        const event = createAuditEvent({
          eventId: randomUUID(),
          occurredAt: now.toISOString(),
          actorAccountId: 'SYSTEM',
          actorType: 'SYSTEM',
          action: 'ADMIN_SUPER_ADMIN_PASSWORD_RESET',
          targetAccountId: account.id,
          scope: 'AUTHENTICATION',
          requestId: randomUUID(),
          reason: 'Réinitialisation hors bande du mot de passe SA ; sessions et défis de connexion révoqués.',
          outcome: 'SUCCESS',
          previousEventHash: head.eventHash,
        });

        await tx.auditEvent.create({
          data: {
            eventId: event.eventId,
            occurredAt: now,
            actorAccountId: event.actorAccountId,
            actorType: event.actorType,
            action: event.action,
            targetAccountId: event.targetAccountId,
            scope: event.scope,
            requestId: event.requestId,
            reason: event.reason,
            outcome: event.outcome,
            previousEventHash: event.previousEventHash,
            eventHash: event.eventHash,
          },
        });

        const advanced = await tx.auditChainHead.updateMany({
          where: { id: 'global', eventHash: head.eventHash },
          data: { eventHash: event.eventHash },
        });
        if (advanced.count !== 1) {
          throw new Error('AUDIT_CHAIN_CONFLICT');
        }

        return { revokedSessions: sessions.count };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      const code = (error as { code?: string })?.code;
      const message = error instanceof Error ? error.message : '';
      if (attempt < 3 && (code === 'P2034' || message === 'AUDIT_CHAIN_CONFLICT')) {
        continue;
      }
      throw error;
    }
  }
  throw new Error('Conflit de chaîne d’audit après trois tentatives. Aucun changement conservé.');
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL doit pointer vers la base MATA-PAY ADMIN autorisée.');
  }
  if (
    process.env.CI === 'true' ||
    process.env.GITLAB_CI === 'true' ||
    process.env.GITHUB_ACTIONS === 'true'
  ) {
    throw new Error('Réinitialisation interdite depuis un pipeline CI.');
  }
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    throw new Error('Cette commande doit être lancée depuis un terminal interactif sécurisé.');
  }
  if (process.env.MATA_PAY_SA_RESET_CONFIRM !== RESET_CONFIRMATION) {
    throw new Error('Confirmation hors bande absente. Définir MATA_PAY_SA_RESET_CONFIRM uniquement pour cette opération.');
  }

  console.info('Réinitialisation contrôlée du mot de passe du Super Admin.');
  console.info('Cible fixe : SA-DESTIN-001. Le compte et ses rôles seront conservés.');
  console.info('Le mot de passe ne sera ni affiché ni enregistré dans les journaux.');

  const identifier = await askVisible('Saisir exactement SA-DESTIN-001 pour confirmer : ');
  if (identifier !== TARGET_IDENTIFIER) {
    throw new Error('Identifiant de confirmation incorrect. Aucun changement effectué.');
  }

  const password = await askHidden('Nouveau mot de passe (16 à 128 caractères) : ');
  const confirmation = await askHidden('Confirmer le nouveau mot de passe : ');
  if (password !== confirmation) {
    throw new Error('Les deux saisies ne correspondent pas. Aucun changement effectué.');
  }
  if (password.length < 16 || password.length > 128) {
    throw new Error('Le mot de passe doit contenir entre 16 et 128 caractères.');
  }

  const passwordHash = await hashPassword(password);
  const result = await resetWithAudit(passwordHash);

  console.info('Réinitialisation terminée et événement ajouté à la chaîne d’audit.');
  console.info('Compte conservé : SA-DESTIN-001 (ACTIVE).');
  console.info(`Sessions révoquées : ${result.revokedSessions}.`);
  console.info('Reconnectez-vous puis configurez la double authentification.');
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Échec de la réinitialisation.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
