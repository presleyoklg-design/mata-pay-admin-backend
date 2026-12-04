# Inscription réelle des clients — MATA-PAY

## API client

Base locale : `http://localhost:3000/api/v1`

- `POST /customers/auth/register` : crée un compte client dans PostgreSQL.
- `POST /customers/auth/login` : ouvre une session pour un compte activé.
- `GET /customers/auth/me` : retourne le compte lié au jeton Bearer.
- `POST /customers/auth/logout` : révoque la session.

L'inscription exige un nom, un téléphone international E.164 (ex. `+24206XXXXXXX`), un e-mail valide, un mot de passe d'au moins 12 caractères, une date de naissance correspondant à une personne majeure, un lieu de naissance, un genre et une localisation. La majorité est vérifiée côté serveur ; la validation du navigateur ne suffit pas. Le hash du mot de passe n'est jamais renvoyé.

Les nouveaux comptes ont le statut `PENDING_REVIEW`. Ils ne peuvent pas se connecter avant activation par l'administration. Les comptes suspendus ne peuvent pas se connecter et leurs sessions existantes sont révoquées.

## API d'administration des comptes

- `GET /admin/customers` : liste les 100 comptes les plus récents et les compteurs.
- `PATCH /admin/customers/:id/status` : active (`ACTIVE`) ou suspend (`SUSPENDED`) un compte.

Ces deux routes exigent l'en-tête `X-Admin-Api-Key`. La clé est lue depuis la variable serveur `CUSTOMER_ADMIN_API_KEY`, doit comporter au moins 32 caractères et ne doit jamais être placée dans le dépôt ni dans le Client. Chaque changement de statut écrit un événement dans la chaîne d'audit avec un motif obligatoire. La page d'administration est `prototype/customers.html`.

**Limite de sécurité à connaître :** cette clé dédiée est un mécanisme transitoire de protection de l'interface d'administration des clients. Avant la production, il faut la remplacer par l'authentification ADMIN individuelle existante dans la conception MATA-PAY, avec rôles, permissions côté serveur, sessions et 2FA. Ne partagez pas cette clé entre plusieurs agents et ne l'utilisez pas sur un appareil public.

## Base de données et configuration

1. Créer une base PostgreSQL dédiée.
2. Configurer `DATABASE_URL` et `CUSTOMER_ADMIN_API_KEY` dans les variables d'environnement privées du serveur. Ne jamais committer le fichier `.env`.
3. Copier `.env.example` comme référence ; générer une clé privée avec `openssl rand -hex 32`.
4. Appliquer les migrations versionnées : `npx prisma migrate deploy`.
5. Générer le client Prisma : `npx prisma generate`.
6. Construire et lancer : `npm run build`, puis `npm run start:prod`.
7. Vérifier `GET /api/v1/health` : la réponse doit indiquer `database: connected` et `readiness: ready`.
8. Dans l'application Client, saisir l'origine HTTPS de l'API dans « Mon compte », puis vérifier la connexion.

Scripts utiles : `npm run db:migrate:deploy`, `npm run db:generate`.

## Protection et limites restantes avant ouverture publique

- Les mots de passe sont dérivés avec PBKDF2-HMAC-SHA512 (sel aléatoire, 310 000 itérations).
- Les jetons de session sont aléatoires, stockés sous forme de hash SHA-256 côté base et expirent après 7 jours ; le navigateur ne les conserve qu'en mémoire.
- Les données de compte sont centralisées ; les opérations d'épargne, de carte, de paiement et de crédit restent simulées.
- Aucun fournisseur SMS/e-mail n'est configuré. Le contrôle des coordonnées doit être ajouté avant l'ouverture publique ; à ce stade, l'administration réalise une validation manuelle.
- Ajouter une limitation de débit distribuée, une récupération de compte, une politique de confidentialité, des sauvegardes/restaurations testées, une surveillance et des tests d'intrusion.
- Prévoir les documents KYC et leur stockage sécurisé dans un service dédié avant toute activité réglementée. Ne pas envoyer des photos de pièces d'identité à cette API actuelle.
- Ne pas utiliser de vraies données bancaires ou de vrais flux d'argent dans le prototype.
