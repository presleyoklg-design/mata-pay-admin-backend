# MATA-PAY ADMIN — Workflow des demandes de privilèges

**État :** workflow backend implémenté ; matrice des permissions non approuvée et aucune attribution automatique par rôle.

## 1. Composants présents

- Politique de transition : `src/modules/access-control/assignment-workflow.ts`.
- Service persistant : `src/modules/access-control/access-change-requests.service.ts`.
- Contrôleur : `src/modules/access-control/access-change-requests.controller.ts`.
- Modèle PostgreSQL : `AccessChangeRequest` dans `prisma/schema.prisma`.
- Module : `src/modules/access-control/access-control.module.ts`.

Le service utilise l'identité authentifiée côté serveur. Les demandes et les changements de droits sont stockés dans PostgreSQL. Les opérations de création, décision et application utilisent des transactions et l'audit transactionnel.

## 2. Routes

Préfixe : `/api/v1/admin/access-control/requests`.

- `GET /` : liste des demandes ; les comptes ordinaires ne voient que les demandes qui les concernent.
- `POST /roles/assign` : demande d'attribution d'un rôle à un autre compte.
- `POST /roles/revoke` : demande de révocation d'un rôle.
- `POST /permissions/assign` : demande d'attribution d'une permission à un rôle.
- `POST /permissions/revoke` : demande de révocation d'une permission.
- `POST /:id/approve` : décision indépendante et application transactionnelle.
- `POST /:id/reject` : refus motivé.
- `POST /:id/cancel` : annulation par le demandeur initial.

Les routes exigent les permissions correspondantes, contrôlées par le garde global côté serveur.

## 3. Règles de sécurité

- Seuls les comptes ACTIVE ayant la permission requise peuvent créer ou décider une demande.
- Le demandeur ne peut pas modifier ses propres rôles ni approuver sa demande.
- Le compte cible ne peut pas approuver une attribution qui le concerne.
- L'approbation requiert une permission indépendante.
- Un membre du rôle concerné ne peut pas décider d'une modification des permissions de ce rôle.
- Le rôle SA est exclu du workflow ordinaire.
- Les demandes expirent après sept jours ; une demande expirée ne peut pas être appliquée.
- Les changements de rôles/permissions et leur événement d'audit sont exécutés dans une transaction sérialisable.
- Une erreur d'audit fait échouer la transaction ; le changement de droits n'est donc pas appliqué seul.

## 4. États

| Statut | Signification |
|---|---|
| REQUESTED | Demande enregistrée et en attente |
| APPROVED | État intermédiaire d'approbation dans la transaction d'application |
| REJECTED | Demande refusée |
| CANCELLED | Demande annulée par son auteur |
| APPLIED | Changement appliqué |
| EXPIRED | Demande arrivée à expiration |

L'approbation et l'application sont regroupées dans la même transaction ; l'état APPROVED n'est donc pas nécessairement visible comme un état durable entre les deux opérations.

## 5. Limites restantes

- Aucun worker périodique d'expiration n'a été confirmé ; les contrôles d'expiration sont exécutés lors des décisions.
- Les périmètres organisationnels ADM/RS ne sont pas encore modélisés.
- Les tests unitaires existent, mais les tests d'intégration PostgreSQL démontrant les rollbacks et les scénarios concurrents restent à compléter.
- La matrice rôle-permission demeure une proposition documentaire non approuvée. Le seed crée les catalogues sans attribuer de permissions aux rôles.
- Les écrans du prototype ne sont pas encore tous reliés aux endpoints de ce workflow.

## 6. Restriction financière

Les opérations financières de MATA-PAY restent en mode simulation. Ce workflow d'administration ne constitue aucune autorisation d'exécuter des dépôts, paiements, transferts ou décaissements réels.
