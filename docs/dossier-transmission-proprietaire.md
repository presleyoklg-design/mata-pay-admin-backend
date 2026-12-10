# MATA-PAY ADMIN — dossier de transmission au propriétaire

**Branche de référence :** `stabilisation-pwa`  
**Dépôt de référence CI/ADMIN :** `presleyoklg-design/mata-pay-admin-backend` (branche `stabilisation-pwa`)  
**Source actuellement configurée pour l'API Render :** `pom-group1/mata-pay-admin-backend` sur GitLab, branche `stabilisation-pwa` (déploiement automatique désactivé ; déploiement manuel). **Divergence confirmée le 10/12/2026 :** le commit actuellement déployé sur Render (`97ae3f56e15ebf0cc1f2b457528ef0f0786075fc`) n'existe pas dans l'historique du dépôt GitHub de référence ; le projet GitLab signale en outre un échec de miroir/import. Les tests GitHub réussis ne certifient donc pas le code actuellement exécuté par l'API Render. Ne pas fusionner, remplacer la source Render ou synchroniser les branches automatiquement avant une comparaison complète des historiques et fichiers.  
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
4. **Demandes expirées :** un worker périodique traite les demandes d'accès et de cycle de vie arrivées à échéance. Il démarre avec le module, vérifie les demandes toutes les 60 secondes, traite des lots bornés et journalise les expirations dans PostgreSQL.
5. **Tests PostgreSQL :** les tests d'intégration exécutés en CI sur PostgreSQL 16 vérifient désormais la persistance de l'expiration d'une demande d'accès et d'une demande de cycle de vie, ainsi que leurs événements d'audit. Les tests de rollback réel des changements d'accès, de concurrence et de restauration après échec restent à compléter.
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

1. **Priorité de transmission :** comparer intégralement le dépôt GitLab branché sur Render et le dépôt GitHub qui exécute les tests ; identifier les commits et fichiers divergents, puis choisir avec le propriétaire une source de vérité. Ne pas basculer la source Render sans validation explicite et plan de retour arrière.
2. Le propriétaire confirme la gouvernance des profils et la matrice de permissions, sans activer de droits avant approbation.
3. L'équipe complète les tests PostgreSQL de rollback, de concurrence et de reprise après échec pour les workflows d'accès et de cycle de vie ; le traitement périodique des expirations est déjà intégré et testé dans la branche GitHub contrôlée.
4. L'équipe conçoit et teste les périmètres organisationnels avant d'activer des droits pour ADM et RS ; elle relie ensuite les écrans ADMIN aux routes déjà disponibles.
5. Un auditeur indépendant vérifie l'authentification, les autorisations, l'audit et l'exploitation.
6. Les fonctions financières restent simulées jusqu'à autorisation formelle, conformité applicable et validation technique complète.

## 9. Vérifications CI récentes

- Commit de correction des tests PostgreSQL : `cf23b5a1f56150467b5f01b312b8fcc83179bf73`.
- Workflow « Backend quality checks » : terminé avec succès ; migrations, validation Prisma, compilation TypeScript et tests unitaires/intégration PostgreSQL réussis.
- Workflow « Deploy MATA-PAY ADMIN prototype » : terminé avec succès pour le même commit.
- Dernier déploiement Render observé pour l'API : état `live`, terminé le 10 décembre 2026 à 12:04 UTC, depuis le dépôt GitLab connecté (commit `97ae3f56e15ebf0cc1f2b457528ef0f0786075fc`). Le commit n'est pas présent dans l'historique GitHub contrôlé ; le projet GitLab indique `import_status: failed`. La cohérence des deux sources reste à rétablir avant de considérer les tests GitHub comme preuve de validation du code API déployé.
- Ces résultats valident les contrôles automatisés exécutés en CI et l'état `live` du dernier déploiement Render observé ; ils ne remplacent pas une recette fonctionnelle par le propriétaire ni un audit de sécurité indépendant.

## 10. Liens utiles

- Portail ADMIN : https://presleyoklg-design.github.io/mata-pay-admin-backend/
- API de santé : https://mata-pay-admin-api-33bj.onrender.com/api/v1/health
- Dépôt backend : https://github.com/presleyoklg-design/mata-pay-admin-backend/tree/stabilisation-pwa
- Documentation des habilitations : `docs/access-control-operations.md`
- Documentation d'authentification : `docs/admin-authentication.md`
- Documentation d'audit : `docs/audit-traceability.md`
