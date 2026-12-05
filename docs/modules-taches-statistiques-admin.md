# MATA-PAY ADMIN — Tâches, calendrier et statistiques

## Tâches et calendrier

- `GET /api/v1/admin/tasks` : tâches affectées à l'administrateur connecté.
- `GET /api/v1/admin/tasks/calendar?month=YYYY-MM` : calendrier mensuel personnel, fuseau UTC.
- `GET /api/v1/admin/tasks/team` : désactivé temporairement (HTTP 501) jusqu'à la configuration des unités organisationnelles et des périmètres d'accès.
- `POST /api/v1/admin/tasks` : création d'une tâche personnelle, permission `admin.tasks.manage`. L'affectation à un autre compte est bloquée jusqu'à la mise en place des périmètres organisationnels.
- `PATCH /api/v1/admin/tasks/:id/status` : changement de statut par le destinataire ou un gestionnaire autorisé.
- `GET /api/v1/admin/tasks/:id/history` : historique chronologique des événements.

Les statuts terminaux COMPLETED et CANCELLED ne peuvent pas être réouverts par l'API. Les événements sont conservés et chaque création/changement de statut écrit une entrée dans la chaîne d'audit.

## Statistiques

- `GET /api/v1/admin/analytics/dashboard?from=<ISO>&to=<ISO>`
- Permissions cumulatives : `admin.dashboard.read` et `admin.statistics.read`.
- Par défaut, la période couvre les 30 derniers jours.
- Les compteurs proviennent de PostgreSQL : comptes clients, comptes administrateurs, nouvelles inscriptions, tâches et incidents ouverts.
- Aucun montant ni volume de transaction financière réelle n'est affiché ; les opérations financières restent simulées.

## Permissions

Les permissions `admin.tasks.manage` et `admin.tasks.read.all` sont ajoutées au catalogue. Comme pour les autres permissions, leur ajout au catalogue ne les attribue à aucun rôle. Les permissions de tableau de bord/statistiques sont classées `SYSTEM`, car elles exposent des compteurs globaux. Les attributions doivent suivre le processus de gouvernance existant.

L'affectation inter-administrateurs et la consultation des tâches d'équipe restent désactivées tant que le modèle d'unités organisationnelles et les appartenances validées ne sont pas disponibles. Cette limite évite qu'un administrateur puisse consulter ou modifier des tâches hors de son périmètre.

## Migration

Migration : `20261204200000_add_admin_tasks`. À appliquer uniquement après validation CI et sauvegarde de la base de préproduction.
