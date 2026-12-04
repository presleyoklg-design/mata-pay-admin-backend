# MATA-PAY ADMIN

Prototype d'administration et socle backend initial de MATA-PAY.

## Dossier de présentation

Lire le [dossier de présentation destiné au propriétaire](docs/dossier-presentation-proprietaire.md) avant la démonstration.

## Contenu du dépôt

- `prototype/index.html` : interface ADMIN de démonstration autonome.
- `src/` : application backend NestJS initialisée.
- `prisma/schema.prisma` : premier modèle PostgreSQL/Prisma pour les comptes administrateurs, rôles, permissions et événements d'audit.
- `src/modules/access-control/` : socle de contrôle d'accès et catalogue des profils.
- `src/modules/audit/` : socle de journalisation et de traçabilité.
- `docs/` : règles d'accès, d'audit et dossier de présentation.

## État actuel

La maquette ADMIN présente les principaux espaces de gestion avec des données locales de démonstration. Le backend est un socle initial : les modules métier et la connexion avec l'application Client ne sont pas encore finalisés.

**Important :** aucune transaction financière réelle, aucun dépôt, retrait, paiement ou prêt réel n'est disponible. Ne pas utiliser de données personnelles ou bancaires réelles dans la maquette.

## Pile technique prévue

- API : NestJS
- Base de données : PostgreSQL
- ORM : Prisma
- Tests : Jest

Consulter le dossier de présentation pour les limites, le parcours de démonstration et les étapes restantes avant toute mise en production.
