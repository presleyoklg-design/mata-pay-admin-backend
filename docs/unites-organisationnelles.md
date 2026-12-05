# Unités organisationnelles — fondation

## Objectif
Préparer une structure hiérarchique des services et équipes MATA-PAY ADMIN, afin que les tâches d'équipe et les tableaux de bord puissent être limités à un périmètre vérifiable côté serveur.

## Modèle ajouté
- `OrgUnit` : unité codifiée, nommée, activable/archivable et éventuellement rattachée à une unité parente.
- `AdminOrgMembership` : rattachement daté d'un compte administrateur à une unité.
- Rôles organisationnels limités à `MEMBER` et `MANAGER`.
- Un rattachement peut avoir une date de fin ; les historiques sont conservés.

## Séparation essentielle
Le rôle organisationnel `MANAGER` ne confère aucune permission applicative. Les autorisations restent gérées exclusivement par le contrôle d'accès MATA-PAY ADMIN (RBAC) et doivent être vérifiées en plus du périmètre organisationnel.

## Protection des données
- Aucune adhésion ni unité n'est créée automatiquement.
- Aucune permission n'est attribuée automatiquement.
- Les affectations inter-comptes restent bloquées tant que les contrôles de périmètre et les workflows d'administration ne sont pas terminés.
- Les endpoints de consultation globale/équipe ne sont pas activés par ce seul changement de schéma.
- Les opérations financières ne sont pas concernées ; elles restent simulées.

## Étapes suivantes
1. API de création/archivage des unités, avec autorisation et audit.
2. Workflow d'affectation/retrait d'un administrateur à une unité, avec validation à deux personnes pour les périmètres sensibles.
3. Tests d'accès négatifs : autre unité, adhésion expirée, unité archivée, compte suspendu.
4. Filtrage des tâches d'équipe par unité commune et rôle d'accès explicite.
5. Affichage des performances par périmètre, sans divulgation inter-services.

Cette migration est une fondation de données et ne rend pas encore la gestion des équipes opérationnelle.
