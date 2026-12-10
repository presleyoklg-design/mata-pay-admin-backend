# MATA-PAY ADMIN — cycle de vie des comptes administratifs

**État : services et routes backend présents sur `stabilisation-pwa`. Les permissions sont dans le catalogue mais aucune n'est attribuée automatiquement à un rôle.**

## Transitions contrôlées

| Action | Statut de départ | Statut après approbation |
|---|---|---|
| ACTIVATE | PENDING | ACTIVE |
| SUSPEND | ACTIVE | SUSPENDED |
| REACTIVATE | SUSPENDED | ACTIVE |
| DISABLE | PENDING ou SUSPENDED | DISABLED |

Un compte actif doit d'abord être suspendu avant d'être désactivé. Les comptes ne peuvent pas demander leur propre changement de statut. Le demandeur et le compte cible ne peuvent ni approuver ni refuser la demande.

## Endpoints

- `GET /api/v1/admin/accounts/lifecycle` : demandes créées par le compte connecté ou le concernant comme cible.
- `POST /api/v1/admin/accounts/lifecycle` : crée une demande avec action, compte cible et justification.
- `POST /api/v1/admin/accounts/lifecycle/:id/approve` : approuve et applique la transition.
- `POST /api/v1/admin/accounts/lifecycle/:id/reject` : refuse avec une justification.
- `POST /api/v1/admin/accounts/lifecycle/:id/cancel` : annulation par le demandeur initial.

Les demandes expirent après sept jours. Une seule demande en attente par compte cible est autorisée. Les décisions et les changements de statut sont exécutés dans une transaction PostgreSQL sérialisable avec l'événement d'audit correspondant. La suspension et la désactivation révoquent les sessions ouvertes.

## Permissions candidates

- `admin.accounts.lifecycle.request`
- `admin.accounts.lifecycle.approve`
- `admin.accounts.lifecycle.read`
- `admin.accounts.lifecycle.cancel`

Le seed enregistre uniquement le vocabulaire des permissions. Il ne donne aucun droit à SA, DG, ADM, RS, AG, CI, SEC ou AC. Les attributions ne seront créées qu'après validation de la matrice et des périmètres organisationnels.

## Limites restantes

- Le premier compte SA doit être initialisé par une procédure exceptionnelle indépendante ; le script de provisionnement ordinaire crée seulement un compte PENDING sans rôle.
- Les périmètres organisationnels ne sont pas encore modélisés. Pour éviter une fuite globale, la liste ne montre pas toutes les demandes en attente à un approbateur ; seules les demandes liées au compte sont consultables.
- Le service d'invitations administratives existe : il exclut le rôle SA des invitations ordinaires, crée les comptes invités en statut PENDING et prépare une demande séparée d'attribution du rôle.
- Le parcours d'invitation et d'acceptation doit encore être vérifié de bout en bout dans l'environnement déployé.
- La réinitialisation de la 2FA doit suivre un circuit indépendant et audité.
- Les écrans du prototype ne sont pas encore tous reliés à ces endpoints.
- Aucun worker périodique d'expiration des demandes de cycle de vie n'a été confirmé ; l'expiration est vérifiée lors des décisions.
