# MATA-PAY ADMIN

Prototype d'administration et backend central de MATA-PAY.

## Présentation et livrables

- [Dossier de présentation destiné au propriétaire](docs/dossier-presentation-proprietaire.md)
- [Documentation technique de l'inscription réelle](docs/inscription-clients-api.md)
- [Gestion des comptes clients — interface ADMIN](prototype/customers.html)

## Contenu du dépôt

- `prototype/index.html` : interface ADMIN de démonstration autonome.
- `prototype/customers.html` : écran de gestion des comptes clients relié à l'API (clé d'administration privée).
- `src/` : API NestJS.
- `prisma/schema.prisma` et `prisma/migrations/` : modèle PostgreSQL et migration versionnée.
- `src/modules/customer-auth/` : création de compte, connexion, profil et fermeture de session.
- `src/modules/customer-admin/` : liste des comptes, activation/suspension et journalisation.
- `src/modules/audit/` : chaîne d'audit.
- `.env.example` : noms et formats des variables nécessaires, sans secret réel.

## Démarrage du backend

1. Créer PostgreSQL et configurer les variables privées selon `.env.example`.
2. Installer les dépendances : `npm ci`.
3. Générer Prisma : `npm run db:generate`.
4. Appliquer les migrations : `npm run db:migrate:deploy`.
5. Construire : `npm run build`.
6. Démarrer : `npm run start:prod`.

Le point de santé `GET /api/v1/health` confirme si la base est connectée.

## État et limites

L'inscription écrit dans PostgreSQL. Les comptes restent en attente jusqu'à validation administrative ; la connexion est réservée aux comptes actifs. Les mots de passe sont hachés et les sessions sont stockées sous forme de hash. La gestion administrative dédiée utilise provisoirement une clé privée serveur, en attendant l'intégration de l'authentification ADMIN nominative, des rôles, permissions et 2FA.

**Important :** aucune transaction financière réelle, aucun dépôt, retrait, paiement, carte réelle ou prêt réel n'est disponible. La vérification SMS/e-mail, le KYC et les protections opérationnelles supplémentaires doivent être intégrés avant l'ouverture publique. Ne pas utiliser de données bancaires réelles.
