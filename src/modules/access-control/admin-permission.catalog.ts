/**
 * Candidate atomic permission catalogue for MATA-PAY ADMIN.
 *
 * This is a vocabulary only: it grants nothing and maps no permission to a role.
 * Role grants, organizational scopes and approval workflows require explicit
 * governance approval before they can be persisted or enforced.
 */

export type PermissionRisk = 'LOW' | 'ELEVATED' | 'HIGH' | 'CRITICAL';
export type PermissionScope = 'SELF' | 'ASSIGNED_ORGANIZATION' | 'AUTHORIZED_CASE' | 'SYSTEM';

export interface PermissionDefinition {
  readonly code: string;
  readonly description: string;
  readonly risk: PermissionRisk;
  readonly scope: PermissionScope;
  readonly readOnly: boolean;
  readonly requiresApproval: boolean;
}

export const ADMIN_PERMISSION_CATALOG: readonly PermissionDefinition[] = [
  {
    code: 'admin.dashboard.read',
    description: 'Consulter les indicateurs globaux du tableau de bord après attribution explicite.',
    risk: 'ELEVATED',
    scope: 'SYSTEM',
    readOnly: true,
    requiresApproval: false,
  },
  {
    code: 'admin.statistics.read',
    description: 'Consulter les statistiques globales consolidées après attribution explicite.',
    risk: 'ELEVATED',
    scope: 'SYSTEM',
    readOnly: true,
    requiresApproval: false,
  },
  {
    code: 'admin.tasks.manage',
    description: 'Créer et attribuer des tâches administratives dans un périmètre autorisé.',
    risk: 'ELEVATED',
    scope: 'ASSIGNED_ORGANIZATION',
    readOnly: false,
    requiresApproval: false,
  },
  {
    code: 'admin.tasks.read.all',
    description: 'Consulter les tâches administratives de tous les comptes dans un périmètre autorisé.',
    risk: 'LOW',
    scope: 'ASSIGNED_ORGANIZATION',
    readOnly: true,
    requiresApproval: false,
  },
  {
    code: 'admin.org.units.read', description: 'Consulter les unités organisationnelles et leurs membres.',
    risk: 'ELEVATED', scope: 'SYSTEM', readOnly: true, requiresApproval: false,
  },
  {
    code: 'admin.org.units.create', description: 'Créer une unité organisationnelle.',
    risk: 'HIGH', scope: 'SYSTEM', readOnly: false, requiresApproval: true,
  },
  {
    code: 'admin.org.units.archive', description: 'Archiver une unité organisationnelle.',
    risk: 'HIGH', scope: 'SYSTEM', readOnly: false, requiresApproval: true,
  },
  {
    code: 'admin.org.memberships.read', description: 'Consulter les affectations organisationnelles.',
    risk: 'ELEVATED', scope: 'SYSTEM', readOnly: true, requiresApproval: false,
  },
  {
    code: 'admin.org.memberships.manage', description: 'Affecter ou retirer un membre d’une unité.',
    risk: 'HIGH', scope: 'SYSTEM', readOnly: false, requiresApproval: true,
  },
  {
    code: 'admin.org.memberships.designate_manager', description: 'Désigner un responsable par un administrateur distinct.',
    risk: 'CRITICAL', scope: 'SYSTEM', readOnly: false, requiresApproval: true,
  },
  {
    code: 'admin.profile.read',
    description: 'Consulter uniquement son propre profil administrateur.',
    risk: 'LOW',
    scope: 'SELF',
    readOnly: true,
    requiresApproval: false,
  },
  {
    code: 'admin.accounts.read',
    description: 'Consulter les comptes administratifs dans un périmètre autorisé.',
    risk: 'LOW',
    scope: 'ASSIGNED_ORGANIZATION',
    readOnly: true,
    requiresApproval: false,
  },
  {
    code: 'admin.accounts.read_case',
    description: 'Consulter un dossier individuel couvert par une autorisation documentée.',
    risk: 'ELEVATED',
    scope: 'AUTHORIZED_CASE',
    readOnly: true,
    requiresApproval: true,
  },
  {
    code: 'admin.accounts.create',
    description: 'Créer un compte administratif ordinaire dans un périmètre autorisé.',
    risk: 'HIGH',
    scope: 'ASSIGNED_ORGANIZATION',
    readOnly: false,
    requiresApproval: true,
  },
  {
    code: 'admin.accounts.update',
    description: 'Modifier les données administratives autorisées d’un compte.',
    risk: 'ELEVATED',
    scope: 'ASSIGNED_ORGANIZATION',
    readOnly: false,
    requiresApproval: false,
  },
  {
    code: 'admin.accounts.suspend',
    description: 'Suspendre un compte selon le circuit et le motif autorisés.',
    risk: 'HIGH',
    scope: 'ASSIGNED_ORGANIZATION',
    readOnly: false,
    requiresApproval: true,
  },
  {
    code: 'admin.accounts.reactivation.request',
    description: 'Soumettre une demande de réactivation de compte.',
    risk: 'LOW',
    scope: 'ASSIGNED_ORGANIZATION',
    readOnly: false,
    requiresApproval: false,
  },
  {
    code: 'admin.accounts.reactivate',
    description: 'Réactiver un compte après les contrôles et validations requis.',
    risk: 'HIGH',
    scope: 'ASSIGNED_ORGANIZATION',
    readOnly: false,
    requiresApproval: true,
  },
  {
    code: 'admin.accounts.lifecycle.request',
    description: 'Soumettre une demande de changement de statut d’un compte administratif.',
    risk: 'ELEVATED',
    scope: 'ASSIGNED_ORGANIZATION',
    readOnly: false,
    requiresApproval: false,
  },
  {
    code: 'admin.accounts.lifecycle.approve',
    description: 'Approuver indépendamment et appliquer un changement de statut de compte.',
    risk: 'CRITICAL',
    scope: 'ASSIGNED_ORGANIZATION',
    readOnly: false,
    requiresApproval: true,
  },
  {
    code: 'admin.accounts.lifecycle.read',
    description: 'Consulter les demandes de cycle de vie liées à son compte ou à un dossier autorisé.',
    risk: 'ELEVATED',
    scope: 'AUTHORIZED_CASE',
    readOnly: true,
    requiresApproval: false,
  },
  {
    code: 'admin.accounts.lifecycle.cancel',
    description: 'Annuler une demande de changement de statut soumise par son compte.',
    risk: 'LOW',
    scope: 'SELF',
    readOnly: false,
    requiresApproval: false,
  },
  {
    code: 'admin.roles.read',
    description: 'Consulter le catalogue des rôles administratifs.',
    risk: 'LOW',
    scope: 'SYSTEM',
    readOnly: true,
    requiresApproval: false,
  },
  {
    code: 'admin.roles.assign',
    description: 'Attribuer un rôle administratif selon le circuit approuvé.',
    risk: 'CRITICAL',
    scope: 'SYSTEM',
    readOnly: false,
    requiresApproval: true,
  },
  {
    code: 'admin.roles.revoke',
    description: 'Retirer un rôle administratif selon le circuit approuvé.',
    risk: 'CRITICAL',
    scope: 'SYSTEM',
    readOnly: false,
    requiresApproval: true,
  },
  {
    code: 'admin.permissions.read',
    description: 'Consulter le catalogue des permissions.',
    risk: 'LOW',
    scope: 'SYSTEM',
    readOnly: true,
    requiresApproval: false,
  },
  {
    code: 'admin.permissions.assign',
    description: 'Attribuer une permission à un rôle selon le circuit approuvé.',
    risk: 'CRITICAL',
    scope: 'SYSTEM',
    readOnly: false,
    requiresApproval: true,
  },
  {
    code: 'admin.permissions.revoke',
    description: 'Retirer une permission à un rôle selon le circuit approuvé.',
    risk: 'CRITICAL',
    scope: 'SYSTEM',
    readOnly: false,
    requiresApproval: true,
  },
  {
    code: 'admin.access.requests.read',
    description: 'Consulter les demandes de modification des rôles et permissions.',
    risk: 'ELEVATED',
    scope: 'SYSTEM',
    readOnly: true,
    requiresApproval: false,
  },
  {
    code: 'admin.access.requests.approve',
    description: 'Approuver ou refuser une demande de modification après contrôle indépendant.',
    risk: 'CRITICAL',
    scope: 'SYSTEM',
    readOnly: false,
    requiresApproval: true,
  },
  {
    code: 'admin.access.requests.cancel',
    description: 'Annuler une demande de modification soumise par son propre compte.',
    risk: 'LOW',
    scope: 'SYSTEM',
    readOnly: false,
    requiresApproval: false,
  },
  {
    code: 'admin.audit.read',
    description: 'Consulter les journaux et preuves d’audit autorisés.',
    risk: 'ELEVATED',
    scope: 'AUTHORIZED_CASE',
    readOnly: true,
    requiresApproval: false,
  },
  {
    code: 'admin.security.incidents.verify_actions',
    description: 'Vérifier indépendamment les preuves des actions correctives de sécurité.',
    risk: 'ELEVATED',
    scope: 'AUTHORIZED_CASE',
    readOnly: false,
    requiresApproval: false,
  },
  {
    code: 'admin.security.incidents.review',
    description: 'Réaliser la revue indépendante post-incident pour les événements S3 et S4.',
    risk: 'ELEVATED',
    scope: 'AUTHORIZED_CASE',
    readOnly: false,
    requiresApproval: false,
  },
  {
    code: 'admin.security.incidents.read_all',
    description: 'Consulter tous les incidents de sécurité ; permission transversale réservée à une mission formellement autorisée.',
    risk: 'CRITICAL',
    scope: 'SYSTEM',
    readOnly: true,
    requiresApproval: true,
  },
  {
    code: 'admin.security.incidents.sla.process',
    description: 'Détecter les premières réponses hors délai et créer des événements d’escalade internes idempotents.',
    risk: 'CRITICAL',
    scope: 'SYSTEM',
    readOnly: false,
    requiresApproval: true,
  },
  {
    code: 'admin.security.incidents.sla.dispatch',
    description: 'Prendre en charge les livraisons SLA et enregistrer les résultats confirmés du fournisseur.',
    risk: 'CRITICAL',
    scope: 'SYSTEM',
    readOnly: false,
    requiresApproval: true,
  },
  {
    code: 'admin.security.incidents.sla.acknowledge',
    description: 'Accuser réception d’une notification SLA livrée à son destinataire.',
    risk: 'ELEVATED',
    scope: 'AUTHORIZED_CASE',
    readOnly: false,
    requiresApproval: false,
  },
  {
    code: 'admin.security.incidents.assign_reviewer',
    description: 'Désigner un réviseur CI indépendant pour un incident de sécurité.',
    risk: 'CRITICAL',
    scope: 'SYSTEM',
    readOnly: false,
    requiresApproval: true,
  },
  {
    code: 'admin.security.incidents.assign',
    description: 'Affecter ou réaffecter un incident à un administrateur actif.',
    risk: 'CRITICAL',
    scope: 'SYSTEM',
    readOnly: false,
    requiresApproval: true,
  },
  {
    code: 'admin.security.incidents.manage',
    description: 'Qualifier, prendre en charge et faire évoluer les incidents de sécurité.',
    risk: 'HIGH',
    scope: 'AUTHORIZED_CASE',
    readOnly: false,
    requiresApproval: false,
  },
  {
    code: 'admin.security.incidents.read',
    description: 'Consulter les informations nécessaires à un incident de sécurité.',
    risk: 'ELEVATED',
    scope: 'AUTHORIZED_CASE',
    readOnly: true,
    requiresApproval: false,
  },
  {
    code: 'admin.security.controls.manage',
    description: 'Gérer les paramètres de sécurité explicitement délégués.',
    risk: 'HIGH',
    scope: 'SYSTEM',
    readOnly: false,
    requiresApproval: true,
  },
  {
    code: 'admin.security.accounts.protect',
    description: 'Déclencher une mesure préventive de protection d’un compte.',
    risk: 'CRITICAL',
    scope: 'AUTHORIZED_CASE',
    readOnly: false,
    requiresApproval: false,
  },
  {
    code: 'admin.customer-cases.read',
    description: 'Consulter les dossiers clientèle nécessaires à une mission autorisée.',
    risk: 'ELEVATED',
    scope: 'AUTHORIZED_CASE',
    readOnly: true,
    requiresApproval: false,
  },
  {
    code: 'admin.customer-cases.update',
    description: 'Mettre à jour les éléments de suivi clientèle autorisés.',
    risk: 'ELEVATED',
    scope: 'AUTHORIZED_CASE',
    readOnly: false,
    requiresApproval: false,
  },
] as const;

export function findAdminPermission(
  code: string,
): PermissionDefinition | undefined {
  return ADMIN_PERMISSION_CATALOG.find(
    (permission) => permission.code === code,
  );
}
