# MATA-PAY ADMIN — backend

Backend central modulaire du portail administratif MATA-PAY. Ce dépôt est distinct de l'application destinée aux clients MATA-PAY.

> **État actuel : socle de développement en construction. Pas prêt pour la production.** La base de données n'est pas raccordée à l'application, l'authentification réelle n'est pas implémentée et les opérations financières restent exclusivement simulées.

## Prérequis

- Node.js 20 ou supérieur (CI exécutée avec Node.js 22).
- npm.
- PostgreSQL pour les futures fonctions qui utiliseront Prisma.

## Installation locale

1. Cloner le dépôt et se placer sur la branche de travail :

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

4. Modifier localement `.env` avec une URL PostgreSQL de développement si vous exécutez les commandes Prisma. Ne jamais publier ce fichier ni y placer des identifiants réels dans Git.

## Commandes disponibles

| Commande | Fonction |
| --- | --- |
| `npm run build` | Compile le backend NestJS. |
| `npm test -- --runInBand` | Exécute les tests unitaires. |
| `npm run db:validate` | Vérifie le schéma Prisma. |
| `npm run db:generate` | Génère le client Prisma. |
| `npm run start:dev` | Démarre NestJS en mode développement. |

## État des fonctions et limites importantes

- `GET /api/v1/health` est un contrôle public de santé technique. Il indique volontairement `readiness: not-ready`, `database: not-connected` et `authentication: not-implemented`.
- Un garde global refuse par défaut les routes qui ne sont pas explicitement déclarées publiques. Cette barrière provisoire ne constitue pas une connexion : aucun mot de passe ou jeton n'est actuellement vérifié.
- Le service Prisma et son module sont préparés, mais ne sont pas encore enregistrés dans l'application principale. La CI valide le schéma et génère le client ; elle ne démarre pas de serveur PostgreSQL et ne prouve donc pas une connexion réelle à la base.
- Les permissions effectives ne doivent jamais être déduites du seul code de rôle. La matrice de permissions des profils SA, DG, ADM, RS, AG, CI, SEC et AC doit être validée avant son activation.
- Le prototype financier ne doit jamais encaisser, conserver ni transférer de fonds réels.

## Sécurité et données

- Ne pas créer de compte administrateur par défaut ni publier des identifiants de démonstration réutilisables.
- Ne pas envoyer de mots de passe, secrets, jetons ou URL de base de données contenant des identifiants dans les issues, commits ou journaux.
- Ne pas faire confiance aux rôles, permissions ou identifiants d'acteur envoyés par le navigateur.
- Les actions sensibles devront être contrôlées côté serveur et reliées à une piste d'audit persistante.
- Les règles de gouvernance et de séparation des tâches sont documentées dans `docs/refonte-professionnelle-roadmap.md`.

## Développement

Les travaux de refonte sont réalisés sur `refonte-professionnelle`. Ne pas fusionner dans `main` et ne pas considérer les changements de cette branche comme publiés sur la démonstration avant une revue et une décision explicite.

Consulter la [feuille de route de la refonte](docs/refonte-professionnelle-roadmap.md).
