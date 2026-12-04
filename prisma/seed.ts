import { PrismaClient } from '@prisma/client';
import { ADMIN_PERMISSION_CATALOG } from '../src/modules/access-control/admin-permission.catalog';
import { ADMIN_ROLE_CATALOG } from '../src/modules/access-control/admin-role.catalog';

const prisma = new PrismaClient();

/**
 * Idempotently registers the approved role names and candidate atomic
 * permission vocabulary. Grants only low-risk SMS monitoring read access to
 * every established admin role, as approved for operational continuity.
 * Elevated alert/provider controls remain unassigned and require approval.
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

    // All eight admin profiles may monitor SMS status and delivery metadata.
    // No OTP content, provider secrets, alert mutation, or provider settings.
    const monitoringCodes = ['admin.sms.dashboard.read', 'admin.sms.events.read'];
    for (const roleCode of ['SA', 'DG', 'ADM', 'RS', 'AG', 'CI', 'SEC', 'AC']) {
      const role = await tx.role.findUnique({ where: { code: roleCode } });
      if (!role) throw new Error(`SMS_MONITORING_ROLE_MISSING:${roleCode}`);
      for (const permissionCode of monitoringCodes) {
        const permission = await tx.permission.findUnique({ where: { code: permissionCode } });
        if (!permission) throw new Error(`SMS_MONITORING_PERMISSION_MISSING:${permissionCode}`);
        await tx.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
          create: { roleId: role.id, permissionId: permission.id },
          update: {},
        });
      }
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
  console.info('Accès de lecture SMS attribué aux huit profils administratifs. Aucun droit de modification des alertes ou du fournisseur n’a été attribué.');
}

main()
  .catch((error: unknown) => {
    console.error('Échec de synchronisation du catalogue.', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
