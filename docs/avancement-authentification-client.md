# Authentification client — fondation de données

Branche de travail : `feature/authentification-client`

## Éléments ajoutés

- `CustomerAccount` : identité client séparée des comptes administrateurs.
- `CustomerEmailVerification` : défi de vérification à usage unique, empreinte du code, expiration, compteur d'essais et consommation.
- `CustomerSession` : sessions client indépendantes, jeton stocké sous forme d'empreinte, expiration et révocation.
- Migration SQL correspondante : `20261204190000_add_customer_identity`.

## Séparation de sécurité

Les comptes clients ne réutilisent ni `AdminAccount`, ni `AdminSession`, ni les rôles/permissions administrateurs. Le futur module client doit valider les sessions client avec sa propre garde. Les routes publiques d'inscription/connexion doivent être marquées explicitement comme publiques pour la garde ADMIN globale; les routes `/customers/me` et `/customers/logout` doivent ensuite exiger la garde CLIENT.

## Compatibilité de l'interface existante

Le contrat attendu par le client stable est :
- `POST /customers/register` avec `email`, `phone`, `fullName`, `password`.
- `POST /customers/verify-email` avec `email`, `code`.
- `POST /customers/resend-verification` avec `email`.
- `POST /customers/login` avec `email`, `password`.
- `GET /customers/me` avec Bearer token.
- `POST /customers/logout` avec Bearer token.

Le parcours SMS est désactivé dans le client stable et n'est pas inclus dans cette première fondation.

## État de cette étape

Cette branche contient le modèle Prisma et le SQL de migration, mais pas encore le contrôleur/service/guard client. La migration n'a pas été appliquée à PostgreSQL et aucun déploiement Render n'a été déclenché. Il est donc incorrect d'annoncer que l'inscription client réelle est déjà disponible.

## Suite obligatoire avant activation

1. Implémenter DTO, contrôleur, service d'inscription/vérification/connexion, garde client et déconnexion.
2. Réutiliser le fournisseur transactionnel Brevo seulement après vérification de la configuration d'envoi client.
3. Ajouter tests unitaires et e2e : doublons, codes expirés/réutilisés, tentatives excessives, compte non vérifié/suspendu, session révoquée, isolation des profils.
4. Exécuter `prisma validate`, générer Prisma Client, appliquer la migration sur une base de préproduction sauvegardée, puis tests API de bout en bout.
5. Raccorder la branche de déploiement seulement après validation complète.

Aucune opération financière réelle n'est activée par cette évolution.
