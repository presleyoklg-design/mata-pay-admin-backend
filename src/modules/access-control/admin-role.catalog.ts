/**
 * Reference catalogue for the eight approved administrative role profiles.
 *
 * This catalogue documents role boundaries; it does not grant runtime access.
 * Actual permissions must be assigned and checked server-side, with scope,
 * approval workflow and audit requirements enforced separately.
 *
 * P1-P4 privilege-level assignments are intentionally not inferred here.
 */
export const ADMIN_ROLE_CODES = [
  'SA',
  'DG',
  'ADM',
  'RS',
  'AG',
  'CI',
  'SEC',
  'AC',
] as const;

export type AdminRoleCode = (typeof ADMIN_ROLE_CODES)[number];

export interface AdminRoleDefinition {
  readonly code: AdminRoleCode;
  readonly label: string;
  readonly scope: string;
  readonly responsibilities: readonly string[];
  readonly boundaries: readonly string[];
}

export const ADMIN_ROLE_CATALOG: readonly AdminRoleDefinition[] = [
  {
    code: 'SA',
    label: 'Super administrateur',
    scope: 'Global, principalement technique et administratif',
    responsibilities: [
      'Assurer les interventions techniques globales nécessaires.',
      'Créer exceptionnellement des comptes privilégiés ou techniques.',
      'Gérer exceptionnellement les suspensions et réactivations techniques, sous contrôle renforcé.',
    ],
    boundaries: [
      'Ne pas utiliser les privilèges globaux sans nécessité professionnelle.',
      'Ne pas s’auto-approuver une attribution ou une élévation de privilèges.',
      'Toute intervention sensible doit être justifiée et intégralement journalisée.',
    ],
  },
  {
    code: 'DG',
    label: 'Direction générale',
    scope: 'Gouvernance stratégique et supervision transversale',
    responsibilities: [
      'Consulter les statistiques consolidées.',
      'Consulter un dossier individuel uniquement sur justification et autorisation.',
      'Autoriser les créations et modifications stratégiques de comptes.',
      'Autoriser les décisions stratégiques de suspension ou de réactivation.',
    ],
    boundaries: [
      'Ne dispose pas d’un accès général et permanent à tous les dossiers individuels.',
      'Les autorisations stratégiques ne remplacent pas les contrôles techniques et de sécurité.',
    ],
  },
  {
    code: 'ADM',
    label: 'Administrateur central',
    scope: 'Périmètre administratif qui lui est attribué',
    responsibilities: [
      'Gérer les comptes ordinaires de son périmètre autorisé.',
      'Créer et modifier les comptes dans les limites de ses autorisations.',
      'Effectuer les suspensions et réactivations ordinaires de son périmètre.',
    ],
    boundaries: [
      'Ne peut pas agir en dehors de son périmètre.',
      'Les changements de rôles ou de permissions sensibles exigent une validation renforcée.',
    ],
  },
  {
    code: 'RS',
    label: 'Responsable de service',
    scope: 'Son propre service',
    responsibilities: [
      'Consulter les informations professionnelles des agents de son service.',
      'Demander la création de comptes pour les agents de son service.',
      'Demander la suspension ou la réactivation d’un compte relevant de son service.',
    ],
    boundaries: [
      'Une demande ne vaut pas approbation ni exécution automatique.',
      'Ne peut pas administrer les comptes des autres services.',
    ],
  },
  {
    code: 'AG',
    label: 'Agent',
    scope: 'Son propre compte et les informations expressément autorisées',
    responsibilities: [
      'Consulter les informations auxquelles son activité lui donne accès.',
      'Demander la correction de ses propres informations non sensibles.',
      'Signaler un problème de compte ou demander sa réactivation.',
    ],
    boundaries: [
      'Aucun droit ordinaire de création ou d’administration des comptes d’autrui.',
      'Aucune modification de ses propres rôles ou permissions.',
    ],
  },
  {
    code: 'CI',
    label: 'Contrôleur / auditeur (contrôle interne)',
    scope: 'Accès indépendant, limité aux audits et enquêtes autorisés',
    responsibilities: [
      'Consulter les éléments nécessaires aux contrôles et audits autorisés.',
      'Effectuer des vérifications indépendantes, notamment avant une réactivation lorsque cela est requis.',
      'Consigner les constats et recommandations de contrôle.',
    ],
    boundaries: [
      'Accès en lecture seule aux données contrôlées.',
      'Ne crée, ne modifie, ne suspend et ne réactive pas les comptes.',
      'Ne modifie pas les preuves ni les journaux audités.',
    ],
  },
  {
    code: 'SEC',
    label: 'Responsable sécurité',
    scope: 'Données et paramètres nécessaires à la sécurité de son périmètre',
    responsibilities: [
      'Consulter les informations nécessaires au traitement des incidents de sécurité.',
      'Modifier les paramètres de sécurité dans le périmètre autorisé.',
      'Déclencher une suspension préventive immédiate en cas de risque de sécurité.',
      'Intervenir dans une réactivation après vérification de sécurité.',
    ],
    boundaries: [
      'Aucun droit ordinaire de création de comptes administratifs.',
      'L’accès aux données métier reste limité au besoin de sécurité.',
      'Toute mesure de sécurité doit être motivée et journalisée.',
    ],
  },
  {
    code: 'AC',
    label: 'Agent clientèle',
    scope: 'Activités de service clientèle et informations strictement autorisées',
    responsibilities: [
      'Consulter les informations nécessaires au traitement des demandes clientèle autorisées.',
      'Modifier ses propres informations non sensibles lorsque cette action est autorisée.',
      'Signaler un compte suspect et demander la réactivation de son propre compte.',
    ],
    boundaries: [
      'Ne peut ni suspendre ni supprimer un compte.',
      'Ne peut pas modifier ses propres rôles ou permissions.',
      'Ne peut accéder aux données clientèle qu’en fonction de son besoin professionnel et des permissions attribuées.',
    ],
  },
] as const;

export function findAdminRole(
  code: string,
): AdminRoleDefinition | undefined {
  return ADMIN_ROLE_CATALOG.find((role) => role.code === code);
}
