# Gestion des administrateurs et des habilitations

## Fonctions présentes sur la branche `refonte-professionnelle`

### Annuaire administratif
- `GET /api/v1/admin/accounts` : liste au maximum 100 comptes administrateurs.
- Les réponses ne contiennent jamais les empreintes de mot de passe ni les jetons de session.
- `GET /api/v1/admin/accounts/me` : profil du compte connecté.

### Catalogue et demandes de changement
- `GET /api/v1/admin/access-control/roles` : catalogue des huit profils.
- `GET /api/v1/admin/access-control/permissions` : catalogue des permissions.
- `GET /api/v1/admin/access-control/requests` : demandes récentes, filtrables par statut.
- `POST /api/v1/admin/access-control/requests/roles/assign` : demander l'attribution d'un rôle à un autre compte actif.
- `POST /api/v1/admin/access-control/requests/roles/revoke` : demander le retrait d'un rôle.
- `POST /api/v1/admin/access-control/requests/permissions/assign` : demander l'attribution d'une permission à un rôle.
- `POST /api/v1/admin/access-control/requests/permissions/revoke` : demander le retrait d'une permission.
- `POST /api/v1/admin/access-control/requests/:id/approve` : approbation indépendante et application transactionnelle.
- `POST /api/v1/admin/access-control/requests/:id/reject` : refus motivé.
- `POST /api/v1/admin/access-control/requests/:id/cancel` : annulation par le demandeur initial.

## Contrôles de sécurité
- Le compte connecté et ses permissions proviennent exclusivement de la session vérifiée côté serveur.
- Le demandeur ne peut pas approuver sa propre demande.
- Le compte qui reçoit un rôle ne peut pas approuver cette attribution.
- Un membre du rôle ciblé ne peut pas approuver une modification des permissions de ce rôle.
- Une demande expire après sept jours ; une demande expirée ne peut pas être appliquée.
- L'application du changement et la mise à jour de la demande sont réalisées dans une transaction PostgreSQL.
- Les changements de rôles et de permissions sont journalisés.
- Le profil SA est exclu du circuit ordinaire ; son provisionnement nécessite une procédure exceptionnelle.
- Aucune attribution de rôle, permission ou niveau P1-P4 n'est créée par le seed.

## Permissions serveur nécessaires
- `admin.accounts.read`
- `admin.roles.assign` / `admin.roles.revoke`
- `admin.permissions.assign` / `admin.permissions.revoke`
- `admin.access.requests.read`
- `admin.access.requests.approve`
- `admin.access.requests.cancel`

Les permissions restent refusées par défaut. Le catalogue décrit les capacités disponibles, mais ne confère aucun droit aux huit profils.

## Limites restantes
- Aucun circuit de provisionnement initial du premier SA n'est exposé par API.
- La création de nouveaux comptes administrateurs et la gestion complète des statuts (suspension/réactivation avec approbations) restent à développer.
- Les périmètres organisationnels ne sont pas encore modélisés ; les demandes sont limitées à des changements globaux de rôles/permissions.
- L'expiration est contrôlée lors des décisions ; un worker planifié doit encore traiter et journaliser les demandes expirées automatiquement.
- La journalisation métier n'est pas encore atomique avec la transaction de changement d'habilitation ; une évolution de l'audit/outbox est nécessaire.
- Le système n'est pas prêt pour une exploitation financière réelle.

Toutes les opérations financières de MATA-PAY restent en mode simulation.
