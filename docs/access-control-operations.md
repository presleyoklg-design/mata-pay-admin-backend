# Gestion des administrateurs et des habilitations

**Branche de référence :** `stabilisation-pwa`

Ce document décrit les fonctions effectivement exposées par le code examiné. Il ne vaut pas approbation d'une matrice rôle-permission et ne constitue pas une autorisation de production.

## Fonctions présentes

### Profil administrateur
- `GET /api/v1/admin/accounts/me` : accès au profil du compte connecté.
- Le répertoire global des comptes n'est pas ouvert tant que les périmètres organisationnels et les autorisations correspondantes ne sont pas définis.

### Catalogue des rôles et permissions
Le contrôleur `AdminAccessControlController` expose :
- `GET /api/v1/admin/access-control/roles` : retourne le catalogue des huit profils.
- `GET /api/v1/admin/access-control/permissions` : retourne le catalogue des permissions.

Ces routes exigent respectivement les permissions serveur `admin.roles.read` et `admin.permissions.read`. Le catalogue décrit des identifiants et capacités possibles ; il n'accorde pas ces droits aux comptes.

### Évaluation des permissions
`AccessControlService` applique une politique de refus par défaut :
- le compte doit être `ACTIVE` ;
- la permission requise doit être non vide ;
- la permission doit être présente dans la liste de droits fournie par le serveur ;
- les contrôles « au moins une » et « toutes » refusent également une liste de permissions requises vide.

Les rôles ou permissions envoyés par le navigateur ne doivent jamais servir de preuve d'autorisation.

## Politique de cycle de vie des demandes

`AssignmentWorkflow` contient une politique pure de transitions d'état. Elle vérifie notamment :
- le demandeur ne peut pas approuver sa propre demande ;
- le compte cible ne peut pas approuver sa propre attribution ;
- seul le demandeur peut annuler ;
- seul le système peut appliquer une demande déjà approuvée ;
- seul le système peut marquer une demande comme expirée ;
- une demande expirée ne peut pas être appliquée.

**Limite importante :** cette classe de politique ne réalise pas elle-même l'authentification, la persistance, l'autorisation de l'approbateur, l'écriture d'audit ou l'application en base. Ne pas présenter ces règles isolées comme un circuit complet de gestion des habilitations.

## Permissions et profils

Le catalogue comprend les profils SA, DG, ADM, RS, AG, CI, SEC et AC. Les permissions restent refusées par défaut en l'absence d'une attribution explicite vérifiée côté serveur.

Aucune correspondance rôle-permission ni aucun niveau P1-P4 ne doit être activé sur la seule base de ce document. La matrice doit être approuvée par le propriétaire et testée avec des périmètres organisationnels précis.

## Travaux restant à réaliser

1. Concevoir et implémenter la persistance des demandes de changement d'accès.
2. Relier les décisions à une permission d'approbation dédiée, avec vérification serveur de l'identité, du statut actif et de la séparation des tâches.
3. Implémenter l'application atomique des changements avec contrôles de concurrence et protection contre les doubles exécutions.
4. Relier chaque transition à une piste d'audit persistante et vérifier les rollbacks sur PostgreSQL par des tests d'intégration.
5. Définir et appliquer les périmètres organisationnels avant d'ouvrir un annuaire global ou une file globale de demandes.
6. Ajouter un traitement planifié des demandes expirées, avec journalisation.
7. Terminer le cycle de vie des comptes administrateurs : création, suspension, réactivation et révocation avec approbations.
8. Faire approuver la matrice rôle-permission, puis ajouter des tests positifs et négatifs pour chaque périmètre autorisé.

## Sécurité et périmètre financier

Les protections décrites ici ne suffisent pas à déclarer le système prêt pour la production. Les opérations financières de MATA-PAY restent en mode simulation ; aucune transaction réelle ne doit être activée.
