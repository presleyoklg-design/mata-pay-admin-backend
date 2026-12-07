# MATA-PAY ADMIN — authentification administrateur

**Statut : première implémentation backend — nécessite une base PostgreSQL configurée et une revue avant toute exposition publique.**

## Endpoints

- `POST /api/v1/admin/auth/login` : identifiant professionnel et mot de passe ; retourne un jeton Bearer si MFA n'est pas encore activée, ou un challenge de deuxième facteur si elle l'est.
- `POST /api/v1/admin/auth/verify-2fa` : vérifie le code TOTP ou un code de récupération à usage unique.
- `POST /api/v1/admin/auth/mfa/enroll` : démarre l'enrôlement TOTP sur une session authentifiée.
- `POST /api/v1/admin/auth/mfa/confirm` : active TOTP après validation du code ; renvoie les codes de récupération une seule fois.
- `POST /api/v1/admin/auth/logout` : révoque la session courante.
- Les routes protégées exigent `Authorization: Bearer <jeton>`.

Les mots de passe sont dérivés avec scrypt et un sel aléatoire individuel. Seul le condensat SHA-256 du jeton de session est stocké en base. Les sessions expirent après huit heures. Un compte qui n'est pas ACTIVE ne peut pas ouvrir ou conserver une session valide.

Les permissions et rôles sont rechargés depuis les relations PostgreSQL à chaque authentification de requête ; aucune permission fournie par le client n'est acceptée.

## Double authentification et limitation des connexions

- TOTP basé sur HMAC-SHA1, six chiffres et période de 30 secondes ; une tolérance d'un pas est acceptée.
- Les secrets TOTP en base sont chiffrés avec AES-256-GCM. `MFA_ENCRYPTION_KEY` doit contenir une valeur aléatoire de 64 à 512 caractères. Le code la traite comme du texte et dérive une clé AES-256 de 32 octets avec HKDF-SHA256 ; une clé Base64 de 32 octets n'est donc pas le format attendu par cette implémentation.
- Les challenges de connexion expirent après cinq minutes et sont à usage unique.
- Les pas TOTP déjà acceptés sont mémorisés pour refuser la réutilisation d'un même code.
- Dix codes de récupération sont générés à l'activation ; seuls leurs hashes sont conservés et chaque code ne peut servir qu'une fois.
- L'activation révoque toutes les sessions déjà ouvertes.
- Avec `MFA_REQUIRED=true`, un compte non enrôlé ne peut utiliser que les routes d'enrôlement, de confirmation et de déconnexion.
- Au démarrage, le backend refuse de se lancer si MFA est exigée et que la clé de chiffrement est absente ou invalide.
- Les échecs sont comptés dans PostgreSQL sur des fenêtres de 15 minutes : cinq par identifiant et vingt-cinq par adresse IP. Les clés sont hachées avant stockage.

Créer cette valeur avec un générateur cryptographiquement sûr ou un gestionnaire de secrets, puis la conserver uniquement dans le gestionnaire de secrets du serveur. Ne jamais la committer ni la transmettre dans un message ou un ticket.

## Provisionnement initial du premier Super Admin

Aucune route publique d'inscription ou de création de compte n'existe. Le dépôt contient un script de bootstrap et un workflow GitHub Actions protégé. Ces mécanismes sont des opérations privilégiées : ils ne doivent pas être lancés comme tests de diagnostic ni contre une base de production sans validation formelle du propriétaire, vérification indépendante de la cible et revue de sécurité. Cette documentation ne constitue pas une autorisation d'exécution.

Le script actuel prend en charge deux modes : saisie masquée dans un terminal local réellement interactif, ou mode non interactif dans GitHub Actions lorsque les contrôles d'environnement et de confirmation sont satisfaits. Le mode GitHub Actions ne nécessite donc pas de terminal interactif.

Le bootstrap refuse les doublons et toute base où un compte SA ou des permissions ont déjà été attribués au rôle SA. En cas d'exécution autorisée, il crée un compte actif avec le rôle SA et accorde uniquement deux permissions initiales : `admin.profile.read` et `admin.sa.overview.read`. La seconde ouvre le tableau de bord SA en lecture seule, limité aux indicateurs agrégés. Aucun droit de création de comptes, d'attribution de rôles, de modification des permissions ou d'opération financière n'est accordé par ce bootstrap.

La création du compte, les deux permissions et l'événement de journalisation sont réalisés dans une transaction PostgreSQL sérialisable. Les identifiants initiaux, la clé MFA, les jetons et les codes de récupération doivent rester dans les gestionnaires sécurisés prévus à cet effet et ne jamais être transmis dans un message ou un ticket.

## Catalogue initial des rôles et permissions

Après les migrations, `npm run db:seed` synchronise de manière idempotente les huit rôles de référence et le vocabulaire des permissions atomiques. Les niveaux P1 à P4 restent non renseignés. Le seed ne crée aucune ligne dans `role_permissions` : aucun droit n'est accordé à un rôle tant que la matrice n'a pas été approuvée. Les entrées déjà présentes ne sont pas supprimées.

## Mise en service technique

1. Configurer un PostgreSQL de développement protégé dans `DATABASE_URL`.
2. Appliquer la migration `20261129080000_add_admin_sessions`.
3. Vérifier que les tables initiales de comptes, rôles et permissions ont déjà été migrées.
4. Provisionner un premier compte par une procédure administrative contrôlée, avec un mot de passe scrypt et le statut approprié.
5. Configurer un proxy de confiance correctement borné, tester la limitation de débit en environnement multi-instance et activer la supervision des échecs avant exposition Internet.
6. Utiliser HTTPS exclusivement et ne jamais journaliser les mots de passe ou jetons.

## Limites restantes

- Pas encore de mécanisme de récupération de mot de passe.
- Pas encore de procédure d'administration indépendante pour réinitialiser la MFA perdue.
- Le compteur de tentatives est persistant dans PostgreSQL, mais son comportement doit être testé sous charge et en déploiement multi-instance.
- Le bootstrap actuel crée un compte ACTIVE avec le rôle SA et deux permissions initiales en lecture seule ; il s'agit d'une opération privilégiée qui exige une revue et une autorisation indépendantes.
- Les périmètres organisationnels ne sont pas encore présents dans le principal de session.
- La matrice de permissions par rôle doit être validée puis enregistrée en base ; aucune attribution automatique n'est effectuée ici.
- Aucun paiement ni mouvement de fonds réel n'est pris en charge.
