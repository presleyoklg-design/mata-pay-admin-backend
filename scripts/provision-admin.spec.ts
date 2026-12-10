import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * These are source-contract regression tests for the one-time bootstrap command.
 * They do not connect to PostgreSQL, execute the command, or create an account.
 * Their purpose is to fail CI if critical safety gates are accidentally removed.
 */
describe('first Super Admin bootstrap safety contract', () => {
  const source = readFileSync(
    join(process.cwd(), 'scripts/provision-admin.ts'),
    'utf8',
  );

  it('refuses every CI runner and requires a real interactive terminal', () => {
    expect(source).toContain("process.env.CI === 'true'");
    expect(source).toContain("process.env.GITLAB_CI === 'true'");
    expect(source).toContain("process.env.GITHUB_ACTIONS === 'true'");
    expect(source).toContain('Provisionnement interdit depuis un pipeline CI.');
    expect(source).toContain('if (!stdin.isTTY || typeof stdin.setRawMode !== \'function\')');
    expect(source).toContain('Cette commande doit être exécutée dans un terminal interactif sécurisé.');
    expect(source).toContain("stdin.setRawMode(true)");
    expect(source).not.toContain('MATA_PAY_SA_INITIAL_PASSWORD');
  });

  it('requires production configuration and explicit out-of-band confirmation', () => {
    expect(source).toContain("if (!process.env.DATABASE_URL)");
    expect(source).toContain("process.env.MFA_REQUIRED !== 'true'");
    expect(source).toContain('MFA_ENCRYPTION_KEY');
    expect(source).toContain('deriveMfaEncryptionKey(configuredMfaSecret)');
    expect(source).toContain("process.env.MATA_PAY_BOOTSTRAP_CONFIRM !== BOOTSTRAP_CONFIRMATION");
    expect(source).toContain("const BOOTSTRAP_CONFIRMATION = 'CREATE_FIRST_SUPER_ADMIN'");
  });

  it('validates the professional identifier and requires a confirmed strong initial password', () => {
    expect(source).toContain('professionalIdentifier.length < 3 || professionalIdentifier.length > 80');
    expect(source).toContain('password.length < 16 || password.length > 128');
    expect(source).toContain('if (password !== confirmation)');
    expect(source).toContain("approval !== 'PREMIER-SA-CONFIRME'");
  });

  it('prevents duplicate first-SA creation and refuses pre-existing SA grants', () => {
    expect(source).toContain("where: { code: 'SA' }");
    expect(source).toContain('tx.adminAccountRole.count');
    expect(source).toContain('existingSaAccounts > 0');
    expect(source).toContain('tx.rolePermission.count');
    expect(source).toContain('existingRoleGrants > 0');
  });

  it('limits the initial role grants to own profile and the read-only SA overview', () => {
    expect(source).toContain("'admin.profile.read', 'admin.sa.overview.read'");
    expect(source).toContain('initialPermissions.length !== 2');
    expect(source).toContain('tx.rolePermission.create');
    expect(source).toContain('permission: { connect: { id: permission.id } }');
    expect(source).not.toContain("where: { code: 'admin.accounts.read' }");
  });

  it('creates the account, permission grant and audit record in one serializable transaction', () => {
    expect(source).toContain('tx.adminAccount.create');
    expect(source).toContain('tx.auditEvent.create');
    expect(source).toContain('tx.auditChainHead.upsert');
    expect(source).toContain('Prisma.TransactionIsolationLevel.Serializable');
    expect(source).toContain('ADMIN_FIRST_SUPER_ADMIN_BOOTSTRAPPED');
  });
});
