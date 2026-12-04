# MATA-PAY ADMIN — Tâches, calendrier et statistiques

## Tâches et calendrier

- `GET /api/v1/admin/tasks` : tâches affectées à l'administrateur connecté.
- `GET /api/v1/admin/tasks/calendar?month=YYYY-MM` : calendrier mensuel personnel, fuseau UTC.
- `GET /api/v1/admin/tasks/team` : tâches de l'équipe, permission `admin.tasks.read.all`.
- `POST /api/v1/admin/tasks` : création/attribution, permission `admin.tasks.manage`.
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

Les permissions `admin.tasks.manage` et `admin.tasks.read.all` sont ajoutées au catalogue. Comme pour les autres permissions, leur ajout au catalogue ne les attribue à aucun rôle. Les attributions doivent suivre le processus de gouvernance existant.

## Migration

Migration : `20261204200000_add_admin_tasks`. À appliquer uniquement après validation CI et sauvegarde de la base de préproduction.
