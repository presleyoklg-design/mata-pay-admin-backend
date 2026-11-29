# MATA-PAY ADMIN — authentification administrateur

**Statut : première implémentation backend — nécessite une base PostgreSQL configurée et une revue avant toute exposition publique.**

## Endpoints

- `POST /api/v1/admin/auth/login` : identifiant professionnel et mot de passe ; retourne un jeton Bearer opaque.
- `POST /api/v1/admin/auth/logout` : révoque la session courante.
- Les routes protégées exigent `Authorization: Bearer <jeton>`.

Les mots de passe sont dérivés avec scrypt et un sel aléatoire individuel. Seul le condensat SHA-256 du jeton de session est stocké en base. Les sessions expirent après huit heures. Un compte qui n'est pas ACTIVE ne peut pas ouvrir ou conserver une session valide.

Les permissions et rôles sont rechargés depuis les relations PostgreSQL à chaque authentification de requête ; aucune permission fournie par le client n'est acceptée.

## Provisionnement des comptes

Aucune route publique d'inscription ou de création de compte n'existe. Les comptes doivent être créés par une procédure de provisionnement contrôlée, après validation des responsables habilités. Le service expose une méthode de dérivation scrypt destinée à cette procédure ; elle ne constitue pas un endpoint HTTP.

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
