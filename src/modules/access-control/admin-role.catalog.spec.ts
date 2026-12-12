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

  it('documents SA as global but exceptional, justified and audited', () => {
    const role = findAdminRole('SA');

    expect(role?.scope).toContain('Global');
    expect(role?.responsibilities.join(' ')).toContain('exceptionnellement');
    expect(role?.boundaries.join(' ')).toContain('Ne pas s’auto-approuver');
    expect(role?.boundaries.join(' ')).toContain('journalisée');
  });

  it('limits DG to governance and justified individual-file access', () => {
    const role = findAdminRole('DG');

    expect(role?.scope).toContain('Gouvernance');
    expect(role?.responsibilities.join(' ')).toContain('sur justification');
    expect(role?.boundaries.join(' ')).toContain('pas d’un accès général et permanent');
  });

  it('keeps ADM within its assigned administrative scope', () => {
    const role = findAdminRole('ADM');

    expect(role?.scope).toContain('qui lui est attribué');
    expect(role?.boundaries.join(' ')).toContain('Ne peut pas agir en dehors de son périmètre');
  });

  it('keeps RS within the assigned service and request-based authority', () => {
    const role = findAdminRole('RS');

    expect(role?.scope).toBe('Son propre service');
    expect(role?.boundaries.join(' ')).toContain('Une demande ne vaut pas approbation');
    expect(role?.boundaries.join(' ')).toContain('autres services');
  });

  it('limits AG to own account and explicitly authorized information', () => {
    const role = findAdminRole('AG');

    expect(role?.scope).toContain('Son propre compte');
    expect(role?.boundaries.join(' ')).toContain('Aucun droit ordinaire');
    expect(role?.boundaries.join(' ')).toContain('propres rôles ou permissions');
  });

  it('documents CI as independent and read-only', () => {
    const role = findAdminRole('CI');

    expect(role).toBeDefined();
    expect(role?.boundaries.join(' ')).toContain('lecture seule');
    expect(role?.boundaries.join(' ')).toContain('ne réactive pas');
    expect(role?.boundaries.join(' ')).toContain('Ne modifie pas les preuves');
  });

  it('limits SEC to justified security work and preventive protection', () => {
    const role = findAdminRole('SEC');

    expect(role?.responsibilities.join(' ')).toContain('suspension préventive');
    expect(role?.boundaries.join(' ')).toContain('Aucun droit ordinaire de création');
    expect(role?.boundaries.join(' ')).toContain('journalisée');
  });

  it('defines AC as Agent clientèle without account suspension or deletion rights', () => {
    const role = findAdminRole('AC');

    expect(role?.label).toBe('Agent clientèle');
    expect(role?.responsibilities.join(' ')).toContain('compte suspect');
    expect(role?.responsibilities.join(' ')).toContain('son propre compte');
    expect(role?.boundaries.join(' ')).toContain('ni suspendre ni supprimer');
  });

  it('does not invent a role for an unknown code', () => {
    expect(findAdminRole('ROOT')).toBeUndefined();
  });
});
