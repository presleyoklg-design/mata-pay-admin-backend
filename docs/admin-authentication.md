# MATA-PAY ADMIN — authentification administrateur

**Statut : première implémentation backend — nécessite une base PostgreSQL configurée et une revue avant toute exposition publique.**

## Endpoints

- `POST /api/v1/admin/auth/login` : identifiant professionnel et mot de passe ; retourne un jeton Bearer si MFA n'est pas encore activée, ou un challenge de deuxième facteur si elle l'est.
- `POST /api/v1/admin/auth/verify-2fa` : vérifie le code TOTP ou un code de récupération à usage unique.
- `POST /api/v1/admin/auth/mfa/enroll` : démarre l'enrôlement TOTP sur une session authentifiée.
- `POST /api/v1/admin/auth/mfa/confirm` : active TOTP après validation du code ; renvoie les codes de récupération une seule fois.
- `POST /api/v1/admin/auth/logout` : révoque la session courante.
- Les routes protégées exigent `Authorization: Bearer <jeton>`.

Les mots de passe sont dérivés avec scrypt et un sel aléatoire individuel. Seul le condensat SHA-256 du jeton de session est stocké en base. Les sessions expirent après vingt-quatre heures. Le portail conserve actuellement le jeton de session dans le stockage local du navigateur afin de restaurer la connexion après actualisation ou fermeture/réouverture de l'application ; le jeton reste opaque, sa seule empreinte SHA-256 est stockée en base et la session peut être révoquée côté serveur. Le stockage local reste exposé aux scripts exécutés dans l'origine : une évolution vers un cookie HttpOnly nécessite d'abord d'aligner les origines frontend/backend et les règles CSRF/CORS. Un compte qui n'est pas ACTIVE ne peut pas ouvrir ou conserver une session valide.

Les permissions et rôles sont rechargés depuis les relations PostgreSQL à chaque authentification de requête ; aucune permission fournie par le client n'est acceptée.

## Double authentification et limitation des connexions

- TOTP basé sur HMAC-SHA1, six chiffres et période de 30 secondes ; une tolérance d'un pas est acceptée.
- Les secrets TOTP en base sont chiffrés avec AES-256-GCM. La clé doit être fournie par `MFA_ENCRYPTION_KEY`, en base64, exactement 32 octets.
- Les challenges de connexion expirent après cinq minutes et sont à usage unique.
- Les pas TOTP déjà acceptés sont mémorisés pour refuser la réutilisation d'un même code.
- Dix codes de récupération sont générés à l'activation ; seuls leurs hashes sont conservés et chaque code ne peut servir qu'une fois.
- L'activation révoque toutes les sessions déjà ouvertes.
- Avec `MFA_REQUIRED=true`, un compte non enrôlé ne peut utiliser que les routes d'enrôlement, de confirmation et de déconnexion.
- Au démarrage, le backend refuse de se lancer si MFA est exigée et que la clé de chiffrement est absente ou invalide.
- Les échecs sont comptés dans PostgreSQL sur des fenêtres de 15 minutes : cinq par identifiant et vingt-cinq par adresse IP. Les clés sont hachées avant stockage.

Générer une clé avec `openssl rand -base64 32` et la conserver dans le gestionnaire de secrets du serveur. Ne jamais la committer ni la transmettre dans un message ou un ticket.

## Provisionnement initial du premier Super Admin

Aucune route publique d'inscription ou de création de compte n'existe. La commande locale interactive `npm run provision:admin` est réservée au premier provisionnement contrôlé. Elle exige :
- un terminal réellement interactif (le mot de passe n'est pas affiché) ;
- `DATABASE_URL` pointant vers la base PostgreSQL autorisée ;
- `MFA_REQUIRED=true` ;
- `MFA_ENCRYPTION_KEY` contenant en base64 une clé de 32 octets ;
- `MATA_PAY_BOOTSTRAP_CONFIRM=CREATE_FIRST_SUPER_ADMIN` défini uniquement pour cette opération ;
- un identifiant professionnel valide, un mot de passe initial fort saisi deux fois et la confirmation interactive `PREMIER-SA-CONFIRME`.

Le script refuse les doublons et toute base où un compte SA ou des permissions ont déjà été attribués au rôle SA. Il crée le premier compte actif avec le rôle SA, puis lui accorde uniquement deux permissions initiales : `admin.profile.read` et `admin.sa.overview.read`. La seconde permet d'ouvrir le tableau de bord SA en lecture seule, limité aux indicateurs agrégés. Aucun droit de création de comptes, d'attribution de rôles, de modification des permissions ou d'opération financière n'est accordé par ce bootstrap.

La création du compte, les deux permissions et l'événement de journalisation sont réalisés dans une transaction PostgreSQL sérialisable. Le compte doit ensuite effectuer sa première connexion, enrôler TOTP et conserver les codes de récupération hors ligne. Ne jamais transmettre le mot de passe, la clé MFA, le jeton ou les codes de récupération dans un message ou un ticket.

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
- Le script de provisionnement crée uniquement un compte PENDING sans rôle ; le bootstrap du premier SA et son activation indépendante restent à formaliser.
- Les périmètres organisationnels ne sont pas encore présents dans le principal de session.
- La matrice de permissions par rôle doit être validée puis enregistrée en base ; aucune attribution automatique n'est effectuée ici.
- Aucun paiement ni mouvement de fonds réel n'est pris en charge.
