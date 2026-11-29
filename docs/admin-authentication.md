# MATA-PAY ADMIN — authentification administrateur

**Statut : première implémentation backend — nécessite une base PostgreSQL configurée et une revue avant toute exposition publique.**

## Endpoints

- `POST /api/v1/admin/auth/login` : identifiant professionnel et mot de passe ; retourne un jeton Bearer opaque.
- `POST /api/v1/admin/auth/logout` : révoque la session courante.
- Les routes protégées exigent `Authorization: Bearer <jeton>`.

Les mots de passe sont dérivés avec scrypt et un sel aléatoire individuel. Seul le condensat SHA-256 du jeton de session est stocké en base. Les sessions expirent après huit heures. Un compte qui n'est pas ACTIVE ne peut pas ouvrir ou conserver une session valide.

Les permissions et rôles sont rechargés depuis les relations PostgreSQL à chaque authentification de requête ; aucune permission fournie par le client n'est acceptée.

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
5. Ajouter une limitation de débit au point d'entrée (reverse proxy ou middleware distribué), une politique de rotation/révocation des sessions et une supervision des échecs avant exposition Internet.
6. Utiliser HTTPS exclusivement et ne jamais journaliser les mots de passe ou jetons.

## Limites restantes

- Pas encore de mécanisme de récupération de mot de passe.
- Pas encore de MFA.
- Pas encore de limitation de débit distribuée intégrée.
- Pas de provisionnement initial automatisé ni de comptes de démonstration.
- Les périmètres organisationnels ne sont pas encore présents dans le principal de session.
- La matrice de permissions par rôle doit être validée puis enregistrée en base ; aucune attribution automatique n'est effectuée ici.
- Aucun paiement ni mouvement de fonds réel n'est pris en charge.
