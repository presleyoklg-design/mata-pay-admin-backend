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
- Les secrets TOTP en base sont chiffrés avec AES-256-GCM. La clé doit être fournie par `MFA_ENCRYPTION_KEY`, en base64, exactement 32 octets.
- Les challenges de connexion expirent après cinq minutes et sont à usage unique.
- Les pas TOTP déjà acceptés sont mémorisés pour refuser la réutilisation d'un même code.
- Dix codes de récupération sont générés à l'activation ; seuls leurs hashes sont conservés et chaque code ne peut servir qu'une fois.
- L'activation révoque toutes les sessions déjà ouvertes.
- Avec `MFA_REQUIRED=true`, un compte non enrôlé ne peut utiliser que les routes d'enrôlement, de confirmation et de déconnexion.
- Au démarrage, le backend refuse de se lancer si MFA est exigée et que la clé de chiffrement est absente ou invalide.
- Les échecs sont comptés dans PostgreSQL sur des fenêtres de 15 minutes : cinq par identifiant et vingt-cinq par adresse IP. Les clés sont hachées avant stockage.

Générer une clé avec `openssl rand -base64 32` et la conserver dans le gestionnaire de secrets du serveur. Ne jamais la committer ni la transmettre dans un message ou un ticket.

## Provisionnement initial des comptes

Aucune route publique d'inscription ou de création de compte n'existe. Une commande locale interactive est disponible : `npm run provision:admin`. Elle exige un terminal interactif, demande l'identifiant et le mot de passe sans afficher ce dernier, confirme la saisie, puis exige le mot `PROVISIONNER`. Le mot de passe est dérivé avec scrypt et un sel aléatoire ; il n'est ni passé en argument, ni affiché, ni écrit dans les journaux.

**La commande crée uniquement un compte au statut `PENDING`, sans rôle et sans permission.** Elle ne crée aucun compte actif, ne confère pas le rôle SA et ne contourne pas les validations indépendantes. L'activation et l'attribution du rôle SA restent bloquées jusqu'à approbation formelle et procédure séparée. Ne pas exécuter cette commande sur une base de production avant revue et validation de la procédure.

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
