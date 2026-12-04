# MATA-PAY ADMIN — dossier de présentation

## Objet

MATA-PAY ADMIN est le prototype de l'interface de pilotage et de contrôle du projet MATA-PAY. Il présente les espaces de gestion, les responsabilités et les processus administratifs envisagés.

## Ouvrir la maquette

Le fichier de démonstration se trouve dans `prototype/index.html`. Ouvrir ce fichier dans un navigateur moderne. La maquette est autonome et conserve certaines modifications dans le stockage local du navigateur.

## Espaces représentés

- Tableau de bord et indicateurs de démonstration.
- Utilisateurs, demandes d'accès, rôles et services.
- Épargne, crédits et transactions simulés.
- Comptabilité et finances de démonstration.
- Service clientèle et tickets.
- Incidents de sécurité et suivi.
- Contrôle interne, audit et traçabilité.
- Ressources humaines.
- Sécurité, rapports et configuration.

## Gouvernance déjà définie

Les huit profils organisationnels documentés sont SA, DG, ADM, RS, AG, CI, SEC et AC. Les règles de séparation des responsabilités, de validation des accès, de journalisation et de traitement des incidents sont décrites dans les documents du dossier `docs/`.

## État technique constaté

- Interface ADMIN : maquette HTML autonome, avec interactions locales et données d'exemple.
- Backend : projet NestJS initialisé.
- Base de données : PostgreSQL prévu avec Prisma.
- Modèle Prisma initial : comptes administrateurs, rôles, permissions et événements d'audit.
- Modules de code déjà amorcés : contrôle d'accès et audit.

## Limites importantes

- La maquette ADMIN ne se connecte pas encore à une API métier.
- Les données de démonstration sont stockées dans le navigateur et ne sont pas partagées avec le Client.
- Le schéma de données ne couvre pas encore tous les domaines métier (épargne, prêts, transactions, comptabilité, support, incidents, RH et notifications).
- L'authentification réelle, la 2FA opérationnelle, les déploiements, les sauvegardes et les tests de sécurité de production restent à réaliser.
- Aucune opération financière réelle ne doit être activée dans cette version.

## Démonstration recommandée

1. Présenter le tableau de bord et la navigation.
2. Ouvrir la gestion des utilisateurs et les demandes d'accès.
3. Montrer les rubriques épargne, prêts et transactions en précisant leur caractère simulé.
4. Présenter les incidents, l'audit et la sécurité.
5. Terminer par la séparation des profils et les prochaines étapes du backend.

## Prochaines étapes de développement

1. Stabiliser et tester l'interface ADMIN sur ordinateur et téléphone.
2. Finaliser l'authentification et le contrôle d'accès côté serveur.
3. Construire les modules métier et leurs modèles de données.
4. Développer une API documentée et relier le Client à l'ADMIN.
5. Mettre en place tests automatisés, journalisation, sauvegardes et audit de sécurité.
6. N'envisager des flux financiers réels qu'après les partenaires, autorisations et contrôles requis.

**Statut de livraison :** prototypes de présentation et socle backend initial. Ce dépôt ne constitue pas encore une plateforme financière opérationnelle.
