# MATA-PAY ADMIN — dossier de transmission au propriétaire

**Branche de référence :** `stabilisation-pwa`  
**Dépôt :** `presleyoklg-design/mata-pay-admin-backend`  
**Portail ADMIN :** https://presleyoklg-design.github.io/mata-pay-admin-backend/  
**API :** https://mata-pay-admin-api-33bj.onrender.com  
**État financier :** simulation uniquement — aucune opération financière réelle n'est autorisée.

> Ce dossier décrit l'état technique constaté dans le dépôt et les contrôles rapportés pendant la vérification. Il ne constitue ni une certification de sécurité, ni une autorisation de mise en production.

## 1. État actuel

- Le portail ADMIN est publié via GitHub Pages sur la branche `stabilisation-pwa`.
- L'API NestJS répond au contrôle `GET /api/v1/health`.
- Le résultat communiqué lors du contrôle était : `status: ok`, `readiness: ready`, `database: connected`, `authentication: implemented`, `financialMode: simulation-only`.
- `readiness: ready` confirme que l'API et PostgreSQL répondent au contrôle léger. Cela ne prouve pas que les fonctions métier, les habilitations ou la sécurité sont prêtes pour une exploitation réelle.
- L'interface prototype contient encore des modules métier alimentés par des données locales fictives. Une session ADMIN valide ne signifie pas que ces modules sont synchronisés avec le backend.
- Le profil authentifié est affiché depuis les données de session API ; le libellé de rôle de démonstration ne doit pas se substituer à l'identité serveur.

## 2. Authentification et protections présentes

Le README de la branche décrit notamment :
- authentification administrateur et sessions conservées en base ;
- vérification des mots de passe avec scrypt ;
- stockage du hash du jeton de session plutôt que du jeton brut ;
- sessions configurées pour huit heures et révocables à la déconnexion ;
- garde global de session et contrôle d'accès côté serveur ;
- limitation des tentatives de connexion sur des fenêtres de quinze minutes ;
- authentification TOTP, codes de récupération à usage unique et chiffrement du secret TOTP ;
- journalisation des refus et des changements d'accès, avec refus par défaut si l'écriture de certains événements échoue.

Ces protections doivent encore faire l'objet de tests de sécurité indépendants et de vérifications opérationnelles avant tout usage réel.

## 3. Contrôle d'accès — constat de l'audit

Les huit profils du catalogue sont : **SA, DG, ADM, RS, AG, CI, SEC et AC**.

Points vérifiés dans le code examiné :
- refus par défaut : un compte doit être actif et posséder explicitement la permission exigée ;
- les rôles du catalogue ne donnent pas automatiquement des permissions ;
- les permissions et l'identité utilisées pour autoriser une requête proviennent de la session vérifiée côté serveur, et non de valeurs envoyées par le navigateur ;
- le workflow de demandes de rôles et permissions est intégré à un service Prisma persistant et à des routes ADMIN : création, consultation limitée, approbation, refus et annulation ;
- les changements approuvés sont appliqués dans une transaction PostgreSQL sérialisable avec l'événement d'audit correspondant ;
- l'approbation exige une permission indépendante ; le demandeur et le compte cible ne peuvent pas approuver ; les membres du rôle concerné ne peuvent pas décider d'une modification de ses permissions ;
- le rôle SA est exclu du circuit ordinaire ; les demandes expirent après sept jours et ne peuvent pas être approuvées après leur échéance ;
- la politique pure de transition et les tests unitaires complètent le service intégrateur.

**Consigne de transmission :** ne pas attribuer de nouveaux droits et ne pas activer de matrice rôle-permission sur la seule base des noms de profils ou de la documentation. La matrice doit être formellement approuvée, avec périmètres organisationnels et séparation des tâches.

## 4. Limites à traiter avant une exploitation élargie

1. **Matrice d'habilitations :** valider formellement les permissions par profil, les niveaux de criticité et les périmètres organisationnels. À ce stade, les rôles sont refusés par défaut en l'absence d'attribution explicite.
2. **Périmètres :** les limites organisationnelles ne sont pas encore modélisées ; ne pas ouvrir un annuaire ou une file globale de demandes à des personnes non expressément autorisées.
3. **Comptes administrateurs :** terminer et tester les procédures de création, suspension, réactivation et révocation.
4. **Demandes expirées :** ajouter un traitement planifié commun aux demandes de privilèges et de cycle de vie, avec journalisation automatique. Les contrôles d'expiration existent lors des décisions, mais aucun worker périodique n'a été confirmé.
5. **Transactions PostgreSQL :** réaliser des tests d'intégration démontrant le rollback réel des changements d'accès et des événements d'audit.
6. **Sécurité indépendante :** vérifier la récupération de compte et de 2FA, les sessions concurrentes, la révocation, les en-têtes, CORS, HTTPS, les sauvegardes, la restauration, la supervision et la résistance aux charges/concurrences.
7. **Dépendances :** vérifier que le lockfile npm est présent, cohérent et utilisé par la CI ; planifier séparément une migration contrôlée de Prisma 6 vers Prisma 7.
8. **E-mail client :** tester la configuration Brevo dans l'environnement serveur et le parcours complet de vérification d'adresse.
9. **Domaine client :** les comptes clients sont séparés des comptes administrateurs, mais les modules d'épargne, Mobikisi et crédit ne sont pas synchronisés. KYC, récupération de compte et support restent incomplets.

## 5. Fonctions qui restent en démonstration

Les écrans RH, épargne, prêts, comptabilité, transactions, demandes et tâches du prototype utilisent des données locales fictives lorsqu'ils ne sont pas reliés à une route métier serveur.

Le contrôle de santé public ne vérifie que la disponibilité du service et de PostgreSQL. Il ne confirme ni la synchronisation des données, ni l'exécution d'opérations financières.

**Aucune transaction réelle, aucun dépôt, paiement, transfert ou décaissement ne doit être activé dans cette version.** Ne pas utiliser de données financières réelles dans le prototype.

## 6. Configuration et secrets

Les secrets doivent rester dans le gestionnaire de secrets de l'environnement d'exécution, jamais dans Git, les tickets, les captures d'écran ou les journaux. Cela inclut notamment les clés MFA, les identifiants PostgreSQL, les clés Brevo, les mots de passe et les jetons.

Ne pas relancer le provisionnement du premier Super Admin pour une opération ordinaire : le dépôt prévoit une procédure hors bande exceptionnelle qui refuse de s'exécuter si un rôle SA existe déjà. Toute intervention sur ce compte doit suivre une procédure contrôlée et approuvée par le propriétaire.

## 7. État des workflows administratifs

- Les demandes de modification des rôles et permissions disposent d'un service persistant, de routes, de contrôles d'approbation et d'une application transactionnelle.
- Le cycle de vie des comptes administratifs dispose également d'un service et de routes pour ACTIVATE, SUSPEND, REACTIVATE et DISABLE ; la suspension et la désactivation révoquent les sessions.
- Les invitations administratives disposent d'un parcours d'invitation et d'acceptation ; les comptes invités restent PENDING et l'attribution de rôle passe par une demande séparée.
- Les interfaces du prototype ne sont pas encore toutes reliées à ces routes. La présence d'une API ne signifie pas que l'écran correspondant est opérationnel.

## 8. Ordre recommandé de la suite

1. Le propriétaire confirme la gouvernance des profils et la matrice de permissions, sans activer de droits avant approbation.
2. L'équipe ajoute le traitement planifié des demandes expirées et des tests d'intégration PostgreSQL/rollback pour les workflows existants.
3. L'équipe conçoit et teste les périmètres organisationnels avant d'activer des droits pour ADM et RS ; elle relie ensuite les écrans ADMIN aux routes déjà disponibles.
4. Un auditeur indépendant vérifie l'authentification, les autorisations, l'audit et l'exploitation.
5. Les fonctions financières restent simulées jusqu'à autorisation formelle, conformité applicable et validation technique complète.

## 9. Liens utiles

- Portail ADMIN : https://presleyoklg-design.github.io/mata-pay-admin-backend/
- API de santé : https://mata-pay-admin-api-33bj.onrender.com/api/v1/health
- Dépôt backend : https://github.com/presleyoklg-design/mata-pay-admin-backend/tree/stabilisation-pwa
- Documentation des habilitations : `docs/access-control-operations.md`
- Documentation d'authentification : `docs/admin-authentication.md`
- Documentation d'audit : `docs/audit-traceability.md`
