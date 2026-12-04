# Inscription réelle des clients — MATA-PAY

## Endpoints

Base locale : `http://localhost:3000/api/v1`

- `POST /customers/auth/register` : crée un compte client PostgreSQL.
- `POST /customers/auth/login` : ouvre une session et retourne un jeton Bearer.
- `GET /customers/auth/me` : retourne le compte lié au jeton.
- `POST /customers/auth/logout` : révoque la session.

Le téléphone doit être au format international E.164 (ex. `+24206XXXXXXX`). Le mot de passe doit contenir au moins 12 caractères. L'API ne retourne jamais le hash du mot de passe.

## État et limites

Les nouveaux comptes ont le statut `PENDING_REVIEW`. Le flux de vérification par SMS/e-mail et l'écran d'administration pour approuver/suspendre les clients restent à connecter avant ouverture publique. La connexion est possible pour les comptes en attente, mais aucun service financier réel n'est activé.

Les jetons de session sont aléatoires, stockés sous forme de hash SHA-256 côté base et expirent après 7 jours. Les mots de passe sont dérivés avec PBKDF2-HMAC-SHA512 et un sel aléatoire.

## Préparation locale

1. Configurer `DATABASE_URL` dans les variables d'environnement du serveur, jamais dans le code client ni dans Git.
2. Appliquer une migration Prisma relue :
   `npx prisma migrate dev --name customer_registration`
3. Générer le client :
   `npx prisma generate`
4. Démarrer l'API : `npm run start:dev`.

Ne pas utiliser de données bancaires ou de vrais flux d'argent. Avant une ouverture publique, ajouter vérification SMS/e-mail, limitation de débit distribuée, politique de confidentialité, procédure de récupération de compte, surveillance et tests de sécurité.
