import {
  ADMIN_ROLE_CATALOG,
  ADMIN_ROLE_CODES,
  findAdminRole,
} from './admin-role.catalog';

describe('administrative role catalogue', () => {
  it('contains exactly the eight approved role codes', () => {
    expect(ADMIN_ROLE_CODES).toEqual([
      'SA',
      'DG',
      'ADM',
      'RS',
      'AG',
      'CI',
      'SEC',
      'AC',
    ]);
    expect(ADMIN_ROLE_CATALOG.map((role) => role.code)).toEqual(
      ADMIN_ROLE_CODES,
    );
  });

  it('documents CI as independent and read-only', () => {
    const role = findAdminRole('CI');

    expect(role).toBeDefined();
    expect(role?.boundaries.join(' ')).toContain('lecture seule');
    expect(role?.boundaries.join(' ')).toContain('ne réactive pas');
  });

  it('keeps RS within the assigned service and request-based authority', () => {
    const role = findAdminRole('RS');

    expect(role?.scope).toBe('Son propre service');
    expect(role?.boundaries.join(' ')).toContain('Une demande ne vaut pas approbation');
  });

  it('does not invent a role for an unknown code', () => {
    expect(findAdminRole('ROOT')).toBeUndefined();
  });
});
