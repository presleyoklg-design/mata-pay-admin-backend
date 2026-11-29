import { PrismaClient } from '@prisma/client';
import { ADMIN_PERMISSION_CATALOG } from '../src/modules/access-control/admin-permission.catalog';
import { ADMIN_ROLE_CATALOG } from '../src/modules/access-control/admin-role.catalog';

const prisma = new PrismaClient();

/**
 * Idempotently registers the approved role names and candidate atomic
 * permission vocabulary. Deliberately creates NO role-permission grants and
 * does not assign privilege levels; those require separate governance approval.
 */
async function main(): Promise<void> {
  await prisma.$transaction(async (tx) => {
    for (const role of ADMIN_ROLE_CATALOG) {
      await tx.role.upsert({
        where: { code: role.code },
        create: {
          code: role.code,
          name: role.label,
          privilegeLevel: null,
          isSystemRole: true,
        },
        update: {
          name: role.label,
          isSystemRole: true,
        },
      });
    }

    for (const permission of ADMIN_PERMISSION_CATALOG) {
      await tx.permission.upsert({
        where: { code: permission.code },
        create: {
          code: permission.code,
          description: permission.description,
        },
        update: {
          description: permission.description,
        },
      });
    }
  });

  const [roles, permissions, grants] = await Promise.all([
    prisma.role.count(),
    prisma.permission.count(),
    prisma.rolePermission.count(),
  ]);

  console.info(
    `Catalogue synchronisé : ${roles} rôles, ${permissions} permissions, ${grants} attribution(s) de permission existante(s).`,
  );
  console.info('Aucune nouvelle attribution de permission ni de niveau P1-P4 n’a été créée.');
}

main()
  .catch((error: unknown) => {
    console.error('Échec de synchronisation du catalogue.', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
