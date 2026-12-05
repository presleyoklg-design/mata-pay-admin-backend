# MATA-PAY ADMIN — backend

Backend central modulaire du portail administratif MATA-PAY. Ce dépôt est distinct de l'application destinée aux clients MATA-PAY.

> **État actuel : socle de développement avancé, non autorisé pour la production financière.** Le backend possède une authentification administrateur avec sessions en base de données et des contrôles d'accès côté serveur. La double authentification TOTP, la limitation des tentatives de connexion et plusieurs contrôles d'accès sont déjà implémentés dans le code ; ils doivent encore être validés par des tests de sécurité indépendants avant toute utilisation réelle. Toutes les opérations financières du prototype restent simulées.

## Périmètre et branche

- Branche de travail : `refonte-professionnelle`.
- Ne pas effectuer les évolutions de cette refonte sur `main`.
- Le prototype d'interface se trouve dans `prototype/`.
- L'API backend NestJS se trouve dans `src/`.
- Les opérations de paiement, d'épargne et de crédit réelles sont hors périmètre : aucune transaction réelle ne doit être exécutée par ce prototype.

## Prérequis

- Node.js 20 ou supérieur (CI exécutée avec Node.js 22).
- npm.
- PostgreSQL disponible pour exécuter l'application et les commandes Prisma.

## Installation locale

1. Cloner le dépôt et sélectionner la branche de travail :

   ```bash
   git clone https://github.com/presleyoklg-design/mata-pay-admin-backend.git
   cd mata-pay-admin-backend
   git switch refonte-professionnelle
   ```

2. Installer les dépendances :

   ```bash
   npm install
   ```

3. Préparer la configuration locale :

   ```bash
   cp .env.example .env
   ```

4. Renseigner dans `.env` une variable `DATABASE_URL` pointant vers une base PostgreSQL de développement autorisée. Ne jamais publier ce fichier, des identifiants réels, des jetons ou des secrets dans Git.

5. Préparer la base selon les migrations du projet, puis démarrer :

   ```bash
   npx prisma migrate deploy
   npm run db:generate
   npm run start:dev
   ```

**Important :** `PrismaModule` est importé par `AuthModule`, lui-même importé par `AppModule`. Le service Prisma tente donc une connexion PostgreSQL au démarrage de NestJS. Sans base disponible et configuration valide, l'application ne doit pas être considérée comme démarrée correctement.

## Commandes disponibles

| Commande | Fonction |
| --- | --- |
| `npm run build` | Compile le backend NestJS. |
| `npm test -- --runInBand` | Exécute les tests unitaires. |
| `npm run test:e2e` | Exécute les tests de bout en bout configurés. |
| `npm run db:validate` | Vérifie le schéma Prisma. |
| `npm run db:generate` | Génère le client Prisma. |
| `npm run db:migrate:dev` | Crée/applique des migrations en développement. |
| `npm run db:seed` | Initialise les catalogues prévus par le seed. |
| `npm run start:dev` | Démarre NestJS en mode développement. |

## État des fonctions

### Authentification et sessions

- La route `POST /api/v1/admin/auth/login` vérifie l'identifiant professionnel, le mot de passe et le statut actif du compte.
- Les mots de passe sont vérifiés avec scrypt.
- Le jeton de session est généré aléatoirement ; seul son hash est conservé en base.
- Les sessions ont une durée configurée de huit heures et peuvent être révoquées à la déconnexion.
- Le garde global refuse par défaut les routes qui ne sont pas explicitement publiques et vérifie la session côté serveur.
- Les refus de connexion et les refus d'autorisation sur les routes portant une permission explicite sont transmis au journal d'audit append-only ; si l'écriture d'un refus d'autorisation échoue, la requête échoue également (refus par défaut).
- Les échecs de connexion sont comptés sur des fenêtres de 15 minutes dans PostgreSQL : seuil de 5 échecs par identifiant et 25 échecs par adresse IP. Les identifiants de compte et IP sont hachés avant stockage.
- Les réponses HTTP reçoivent des en-têtes de sécurité restrictifs et ne sont pas mises en cache.
- Le répertoire global des comptes renvoie volontairement une réponse 501 tant que les périmètres organisationnels et les autorisations au dossier ne sont pas construits. Le profil personnel reste accessible.
- La liste des demandes de changement d'accès est limitée aux demandes créées par le compte connecté ou le concernant comme cible.

Ces éléments constituent un socle d'authentification, mais ne suffisent pas à déclarer le système prêt pour la production.

### Double authentification (TOTP)

- Enrôlement TOTP avec secret temporaire chiffré AES-256-GCM en base.
- Vérification TOTP avec fenêtre de tolérance d'un pas de temps.
- Après activation, la connexion par mot de passe seule ne crée plus de session : un challenge de cinq minutes exige le deuxième facteur. Un pas TOTP déjà utilisé est refusé pour empêcher la réutilisation du même code.
- Dix codes de récupération à usage unique sont générés ; seuls leurs hashes sont conservés.
- L'activation révoque toutes les sessions existantes. Le personnel doit ensuite se reconnecter avec les deux facteurs.
- Lorsque `MFA_REQUIRED=true`, les comptes non enrôlés ne peuvent utiliser que les routes d'enrôlement, de confirmation et de déconnexion.
- `MFA_ENCRYPTION_KEY` doit être une clé aléatoire de 32 octets encodée en base64, stockée dans le gestionnaire de secrets du serveur. Ne jamais la committer.
- `CORS_ALLOWED_ORIGINS` est une liste d'origines exactes séparées par des virgules. En production, l'API refuse de démarrer si cette liste est vide ; seules les origines listées peuvent appeler l'API depuis un navigateur.
- Les variables `BREVO_API_KEY` et `BREVO_SENDER_EMAIL` doivent être configurées dans Render pour activer l'envoi d'e-mails ; elles ne doivent jamais être ajoutées au dépôt.
- La configuration exemple exige MFA. Générer la clé avec `openssl rand -base64 32`, puis la définir dans l'environnement avant le démarrage.

Routes :
- `POST /api/v1/admin/auth/login` : mot de passe ; retourne un challenge si le TOTP est déjà activé.
- `POST /api/v1/admin/auth/verify-2fa` : vérification TOTP ou code de récupération.
- `POST /api/v1/admin/auth/mfa/enroll` : démarrage de l'enrôlement authentifié.
- `POST /api/v1/admin/auth/mfa/confirm` : activation après vérification TOTP ; les codes de récupération sont affichés une seule fois.

### Points de sécurité à finaliser

- Construire une procédure indépendante et contrôlée de réinitialisation de la 2FA en cas de perte d'appareil ou de codes de récupération.
- Étendre les tests de charge et de concurrence de la limitation des connexions ; définir une stratégie de stockage partagé si plusieurs instances API sont déployées.
- Vérifier les parcours de récupération de compte, la révocation administrative et la gestion des sessions concurrentes.
- Vérifier la configuration HTTPS, les secrets, les sauvegardes, la restauration et la supervision.
- Configurer et tester les origines CORS réellement utilisées par le frontend avant toute intégration navigateur ; la valeur Render actuelle autorise l'origine GitHub Pages du projet.
- Finaliser et faire approuver la correspondance rôle-permission : les huit profils sont actuellement testés en refus par défaut sans attribution de droits, car la matrice documentaire reste une proposition non activée.
- Étendre les tests d'autorisation aux permissions et périmètres approuvés, y compris les refus.
- Faire réaliser une revue de sécurité indépendante avant toute utilisation réelle.

### Santé technique

- `GET /api/v1/health` est un endpoint public de contrôle.
- Il exécute une requête PostgreSQL légère (`SELECT 1`) et indique `database: connected` ou `database: unavailable`.
- `readiness` vaut `ready` uniquement si PostgreSQL répond ; `status: ok` indique seulement que le processus API répond.
- `authentication: implemented` signale la présence du module d'authentification, pas une validation de sa sécurité ni de la 2FA.
- Les erreurs techniques et secrets de connexion ne sont pas renvoyés au client. Ce contrôle ne certifie pas la préparation à la production financière.

### Permissions, audit et prototype

- Les permissions effectives doivent être accordées et contrôlées côté serveur. Ne jamais faire confiance aux rôles, permissions ou identifiants d'acteur envoyés par le navigateur.
- Les politiques documentées pour SA, DG, ADM, RS, AG, CI, SEC et AC doivent rester conformes à la matrice approuvée ; une documentation seule ne prouve pas qu'un circuit complet fonctionne.
- Le prototype HTML conserve des données locales de démonstration. Le stockage navigateur n'est pas une piste d'audit inviolable et ne remplace pas l'API.
- Les données et actions financières restent exclusivement simulées.

## Politique de dépendances et audit CI

- Prisma CLI et Client restent alignés sur la branche 6.19.3 pour préserver la compatibilité actuelle du schéma et du backend.
- Les dépendances transitives vulnérables identifiées dans cette branche sont surchargées vers des versions corrigées : `deepmerge-ts` 8.x, `effect` 3.22.1 ou ultérieure et `mysql2` 3.23.1 ou ultérieure. Les commandes Prisma (validation, génération, migrations), la compilation et les tests doivent confirmer la compatibilité de ces surcharges.
- Le contrôle CI échoue désormais sur les vulnérabilités critiques et élevées. Les vulnérabilités modérées ou faibles restent visibles comme avertissements ; l'outil de développement `@nestjs/cli` 11.x et ses dépendances doivent encore être mis à niveau sans casser l'alignement NestJS.
- **Transition à prévoir :** Prisma 6 n'est plus maintenu depuis novembre 2026. Une migration contrôlée vers Prisma 7 doit être planifiée et testée séparément ; ne pas faire de mise à niveau majeure automatique sur la branche de travail.
- Le dépôt ne contient pas encore de `package-lock.json` versionné. Les installations CI ne sont donc pas encore totalement reproductibles ; générer, vérifier puis versionner un lockfile validé reste un point de finalisation.

## Initialisation contrôlée du premier Super Admin

Le premier compte SA est créé exclusivement par une commande hors bande, jamais par une route HTTP ni par un compte public. Avant de lancer cette procédure :

1. Préparer la base PostgreSQL de l'environnement autorisé et appliquer les migrations.
2. Exécuter `npm run db:seed` pour créer le catalogue de rôles et de permissions.
3. Définir temporairement `MFA_REQUIRED=true`, `MFA_ENCRYPTION_KEY` (32 octets encodés en base64) et `MATA_PAY_BOOTSTRAP_CONFIRM=CREATE_FIRST_SUPER_ADMIN` dans l'environnement d'exécution sécurisé.
4. Depuis un terminal interactif privé, lancer `npm run provision:admin`, saisir l'identifiant et un mot de passe long, puis confirmer `PREMIER-SA-CONFIRME`.
5. Retirer immédiatement `MATA_PAY_BOOTSTRAP_CONFIRM` de l'environnement après la commande.

Le script refuse de s'exécuter si un compte porte déjà le rôle SA, si le rôle SA possède déjà des permissions, si la MFA n'est pas obligatoire ou si la clé de chiffrement est absente/invalide. La création du compte, l'attribution du rôle SA, le droit de lecture du propre profil et l'événement de journalisation sont atomiques dans PostgreSQL.

**Privilèges initiaux volontairement limités :** le premier SA reçoit uniquement `admin.profile.read`. Il peut se connecter, activer sa TOTP et consulter son profil, mais ne reçoit pas automatiquement le pouvoir de créer des comptes, d'attribuer des rôles ou de modifier les permissions. Ces droits critiques attendent la validation formelle de la matrice et du circuit de double contrôle. Ne jamais lancer le script sur une base contenant des données réelles sans procédure de gouvernance et de sauvegarde approuvée.

## Connexion de l'interface V14 à l'API

- L'écran d'accès V14 appelle `POST /api/v1/admin/auth/login`, gère le challenge TOTP, l'enrôlement initial, la confirmation TOTP et la déconnexion.
- Après authentification, l'interface appelle `GET /api/v1/admin/accounts/me`. Le jeton reste en mémoire dans la page et n'est pas écrit dans `localStorage`.
- L'origine API doit être saisie en HTTPS et doit figurer dans `CORS_ALLOWED_ORIGINS` côté serveur.
- Le mode démonstration locale reste disponible séparément.
- **Limite actuelle :** les écrans RH, épargne, prêts, comptabilité, transactions, demandes et tâches utilisent toujours des données locales fictives. Ils ne sont pas encore reliés à des routes métier du backend. La session API ne transforme pas ces données en données serveur.

## Sécurité des données

- Ne pas créer de compte administrateur par défaut ni publier d'identifiants de démonstration réutilisables.
- Ne pas envoyer de mots de passe, secrets, jetons ou URL de base contenant des identifiants dans les issues, commits ou journaux.
- Les actions sensibles doivent être contrôlées côté serveur et reliées à une piste d'audit persistante.
- Ne jamais utiliser de données financières réelles dans le prototype.

## Déploiement du prototype

Le workflow GitHub Pages de cette branche est déclenché par les changements dans `prototype/` ou dans son propre fichier de workflow, ainsi que par un lancement manuel. Le workflow publie uniquement le contenu de `prototype/`. Un déploiement réussi doit être confirmé dans l'onglet Actions avant de considérer le site comme mis à jour.

## Documentation

- [Feuille de route de la refonte](docs/refonte-professionnelle-roadmap.md)
- [Matrice des permissions](docs/access-control-permission-matrix.md)
- [Circuit d'attribution des accès](docs/access-control-assignment-workflow.md)
- [Authentification administrateur](docs/admin-authentication.md)
- [Cycle de vie des comptes](docs/admin-account-lifecycle.md)
- [Traçabilité d'audit](docs/audit-traceability.md)

## Liaison du prototype client MATA-PAY

Le prototype client de `presleyoklg-design/MATA-PAY-` utilise désormais le contrôle public `GET /api/v1/health` pour vérifier l'accès au même backend central que le portail ADMIN.

- Depuis **Mon compte → Connexion sécurisée à MATA-PAY**, saisir uniquement l'origine HTTPS de l'API (sans chemin, paramètres, identifiants ni jeton), puis lancer la vérification.
- Le navigateur vérifie l'identité du service, son mode `simulation-only` et l'état de disponibilité PostgreSQL.
- L'origine est mémorisée localement sur l'appareil ; aucun mot de passe, profil client ou historique financier n'est envoyé lors de ce contrôle.
- Le frontend n'envoie pas de cookies ni de jetons avec ce contrôle. Le backend doit autoriser exactement l'origine du site client dans `CORS_ALLOWED_ORIGINS`, en plus de l'origine ADMIN déjà prévue.
- Un état « backend connecté » confirme uniquement que le processus et PostgreSQL répondent. Il ne signifie pas que les dossiers clients, l'épargne, les crédits ou les paiements sont synchronisés.

**Étape suivante obligatoire avant toute synchronisation de données :** concevoir un domaine client séparé (identité client, authentification et récupération de compte, consentements, sessions, profils et périmètres), puis les contrats API dédiés. Les comptes clients ne doivent jamais être créés comme comptes administrateurs. Les opérations financières nécessiteront des modules distincts, des contrôles de conformité, une piste d'audit, des tests de sécurité et une autorisation explicite ; elles restent désactivées dans cette version.

## API d'identité client (première fondation)

Le domaine client est séparé des identités et sessions administrateur.

### Routes client

- `POST /api/v1/customers/register` — crée un compte en attente et envoie un code de vérification e-mail.
- `POST /api/v1/customers/verify-email` — confirme le code à usage unique et active le compte.
- `POST /api/v1/customers/resend-verification` — renvoie un code avec délai anti-abus et limite quotidienne, sans révéler si l’adresse existe.
- `POST /api/v1/customers/login` — ouvre une session client distincte et retourne un jeton Bearer.
- `GET /api/v1/customers/me` — retourne uniquement le profil associé à la session client.
- `PATCH /api/v1/customers/me` — permet au titulaire connecté de modifier son nom et son téléphone ; chaque changement est journalisé.
- `POST /api/v1/customers/logout` — révoque la session client.

Les mots de passe sont dérivés avec scrypt ; seuls les condensats des jetons de session sont stockés. Les codes e-mail sont hachés avec HMAC et une clé serveur. Les tentatives de connexion sont limitées. Un compte non vérifié ou suspendu ne peut pas ouvrir de session.

### Configuration requise

- `EMAIL_VERIFICATION_PEPPER` doit contenir au moins 32 caractères aléatoires.
- Les paramètres Brevo `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` et éventuellement `BREVO_SENDER_NAME` doivent être configurés dans l'environnement d'exécution.
- Appliquer les migrations Prisma avant de démarrer le backend.
- Ajouter l'origine exacte du site client dans `CORS_ALLOWED_ORIGINS`.

### Limites actuelles

Cette première fondation ne synchronise pas encore les données d'épargne, de Mobikisi ou de crédit. Elle n'intègre ni KYC, ni récupération de compte, ni gestion des appareils, ni parcours de support pour les comptes bloqués. Aucun paiement, dépôt ou prêt réel n'est activé. Ne pas ouvrir le service au public avant revue de sécurité, tests e2e, configuration e-mail et vérification des obligations réglementaires applicables.

## Intégration du parcours d'inscription client

La branche `customer-registration-integration` ajoute les champs de profil nécessaires à la création du compte client : date et lieu de naissance, genre, pays, ville, arrondissement et quartier. La date de naissance est contrôlée côté serveur : les comptes sont réservés aux personnes âgées d'au moins 18 ans. Cette date est stockée comme donnée de profil et ne peut pas être remplacée par un simple contrôle JavaScript côté navigateur.

Le parcours utilise le domaine client déjà présent sur `refonte-professionnelle` :

- `POST /api/v1/customers/register` : création en attente et émission d'un code e-mail.
- `POST /api/v1/customers/verify-email` : confirmation du code et activation.
- `POST /api/v1/customers/resend-verification` : renvoi contrôlé du code.
- `POST /api/v1/customers/login` : connexion par e-mail et mot de passe.
- `GET /api/v1/customers/me` : profil du client connecté.
- `POST /api/v1/customers/logout` : révocation de la session client.

L'interface ADMIN dispose d'une page **Comptes clients** avec uniquement des indicateurs consolidés via `GET /api/v1/admin/customers/summary`. Cette route exige `admin.statistics.read` et n'expose aucun nom, e-mail ou téléphone. L'accès aux dossiers individuels reste distinct et soumis aux règles de besoin d'en connaître, de périmètre, de justification et de journalisation. Aucune permission n'est attribuée automatiquement par cette évolution.

La migration `20261204120000_add_customer_profile_fields` est additive. Elle doit passer par la CI et être appliquée à l'environnement de production uniquement après validation et sauvegarde. Voir aussi la [checklist de validation avant ouverture](docs/customer-registration-release-checklist.md).
