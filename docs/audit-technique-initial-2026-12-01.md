# MATA-PAY ADMIN — audit technique initial

**Date :** 1 décembre 2026  
**Branche examinée :** `refonte-professionnelle`  
**Périmètre :** backend NestJS, Prisma/PostgreSQL, authentification, contrôle d'accès, audit, incidents de sécurité, CI et prototype HTML.  
**Statut :** audit statique du code source GitHub. Les tests n'ont pas été exécutés dans un environnement local et aucune base de données de production n'a été contactée.

## Synthèse

Le dépôt contient déjà un socle technique significatif : sessions persistées, vérification serveur des comptes actifs, mots de passe dérivés avec scrypt, TOTP, codes de récupération à usage unique, permissions évaluées côté serveur, demandes de changement de droits, cycle de vie des comptes, journal d'audit chaîné et gestion des incidents.

Le projet n'est toutefois **pas prêt pour une utilisation réelle**. Les points bloquants ci-dessous doivent être corrigés et validés avant toute mise en service.

## Constats prioritaires

### P0 — Cohérence entre mutations métier et audit des incidents

Dans `src/modules/security-incidents/security-incidents.service.ts`, plusieurs opérations écrivent d'abord la donnée métier puis appellent `audit.record()` séparément : signalement, changement de statut, création/modification/vérification d'action corrective et création de revue post-incident.

**Risque :** si l'écriture d'audit échoue après l'écriture métier, l'opération peut rester enregistrée sans événement d'audit correspondant. Certaines transitions sont également vérifiées avant l'écriture, sans verrouillage transactionnel empêchant deux décisions concurrentes.

**Correction requise :** réaliser chaque mutation et son événement d'audit dans une même transaction PostgreSQL, avec relecture/contrôle d'état dans la transaction et traitement explicite des conflits concurrents.

### P0 — Initialisation du premier administrateur privilégié

Le provisionnement documenté crée un compte `PENDING`, sans rôle ni permission. Le cycle de vie exige une permission d'approbation portée par un compte actif. La procédure indépendante permettant d'activer le premier compte Super Administrateur n'est pas encore formalisée.

**Risque :** blocage du démarrage administratif ou tentation de contourner les contrôles.

**Correction requise :** concevoir une procédure de bootstrap initiale hors route publique, à exécution contrôlée, avec preuve d'approbation, audit, secrets protégés et protection contre la réexécution. Ne pas attribuer automatiquement le rôle SA.

### P0 — Matrice des permissions non approuvée

`docs/access-control-permission-matrix.md` indique explicitement que la matrice est une proposition non activée. Le seed synchronise les rôles et le catalogue de permissions, mais ne crée volontairement aucune attribution dans `role_permissions`.

**Risque :** les parcours protégés restent indisponibles tant que les droits ne sont pas arbitrés ; activer une matrice non approuvée créerait des privilèges injustifiés.

**Correction requise :** finaliser la matrice de gouvernance et les périmètres organisationnels, faire valider chaque attribution, puis appliquer les droits via un workflow audité. Aucun privilège ne doit être inventé par le code.

### P1 — Contrôles CI insuffisamment bloquants

Dans `.github/workflows/ci.yml`, les commandes `npm audit` sont lancées avec `|| true` : les vulnérabilités sont rapportées mais ne font pas échouer le workflow. L'installation utilise `npm install` plutôt que `npm ci`. Le workflow exécute validation Prisma, migrations, seed, compilation et tests unitaires, mais ne lance pas le script de tests e2e.

**Correction requise :** installation reproductible avec `npm ci`, politique explicite de seuils de vulnérabilité, et tests d'intégration/e2e sur PostgreSQL. Les exceptions temporaires doivent être documentées et limitées dans le temps.

### P1 — SLA S1/S2 non calculés

Le service des incidents laisse `firstResponseDueAt` à `null` pour S1 et S2, en attendant la définition du calendrier ouvré et des jours fériés.

**Correction requise :** définir le calendrier opérationnel applicable, le fuseau horaire, les jours ouvrés et les jours fériés, puis calculer et tester les délais convenus. Ne pas convertir arbitrairement des heures ouvrées en heures calendaires.

### P1 — Périmètres d'accès aux incidents à formaliser

Les routes de liste et de consultation des incidents reposent sur des permissions globales. Le modèle doit encore démontrer l'application des périmètres organisationnels et des besoins d'accès par mission pour les profils concernés.

**Correction requise :** définir les portées par service/mission, appliquer les filtres côté serveur et tester les refus d'accès inter-périmètres. Le contrôle CI doit rester indépendant et en lecture seule pour les fonctions de vérification.

### P1 — Frontière interface/API et déploiement

Le prototype HTML est explicitement une démonstration locale et n'est pas relié aux endpoints backend. Les données locales, les acteurs simulés et les journaux du navigateur ne constituent pas une source de vérité. Le déploiement de démonstration ne doit pas être présenté comme la publication du backend.

**Correction requise :** définir l'origine API, HTTPS, CORS à liste blanche, gestion sûre des sessions côté interface, contrats d'API, états d'erreur et tests sur navigateur mobile. Remplacer les données locales progressivement, module par module.

## Points déjà présents à conserver

- Garde global d'authentification avec refus par défaut.
- Vérification des sessions en base et du statut actif du compte.
- Hash des mots de passe avec scrypt et des jetons de session avant stockage.
- TOTP avec secret chiffré, prévention de réutilisation du pas TOTP et codes de récupération à usage unique.
- Permissions chargées côté serveur, sans confiance accordée aux données du navigateur.
- Séparation demandeur / approbateur / cible dans les workflows administratifs.
- Écritures transactionnelles et audit atomique déjà employés dans plusieurs workflows d'accès et de cycle de vie.
- Mode financier du prototype explicitement limité à la simulation.

## Ordre de correction proposé

1. Rendre atomiques les mutations du module incidents et leurs événements d'audit.
2. Formaliser et tester le bootstrap contrôlé du premier administrateur.
3. Finaliser la matrice de permissions et les périmètres avant toute attribution.
4. Renforcer CI, tests PostgreSQL, tests e2e et politique de dépendances.
5. Finaliser les SLA et les accès au centre de sécurité.
6. Définir le contrat API et raccorder progressivement le prototype.
7. Effectuer une recette fonctionnelle, mobile, sécurité et exploitation avant toute mise en service.

## Limites de cet audit

Cet audit est statique et fondé sur les fichiers consultés dans la branche indiquée. Il ne prouve ni le résultat des tests CI récents, ni la sécurité d'un environnement déployé, ni le bon fonctionnement de l'interface sur appareil. Aucun secret, compte réel ou mouvement financier n'a été utilisé.


## Suivi des corrections — 1er décembre 2026

### Correction réalisée : atomicité des opérations du centre de sécurité

Sur la branche `refonte-professionnelle`, les six opérations d’écriture du module `security-incidents` utilisent désormais une transaction Prisma sérialisable et `AuditService.recordWithinTransaction` :

- signalement d’un incident ;
- changement de statut d’un incident ;
- création d’une action corrective ;
- mise à jour d’une action corrective ;
- vérification indépendante d’une action corrective par CI ;
- création d’une revue post-incident par CI.

Les transitions de statut utilisent également des mises à jour conditionnelles qui refusent une modification si l’état a changé entre la lecture et l’écriture. En cas d’échec de l’écriture d’audit, la transaction doit annuler la mutation métier. Les conflits concurrents sont refusés plutôt que validés silencieusement.

**État de validation :** les modifications ont été enregistrées sur GitHub, mais la compilation, les tests unitaires et les tests PostgreSQL n’ont pas encore été exécutés dans cet environnement. Cette correction n’est donc pas encore déclarée validée par les tests.

**Commits :**
- `ea9386d79d784180d41bb94514114e08725dcb55` — signalement et transitions d’incident ;
- `cc4c8fe6a8b68e7515823acac770670cf922b16f` — actions correctives et revues post-incident ;
- `032048c75604b835301523132a7d907ad3b92c90` — mise en forme du service.

### Prochaines priorités

1. Ajouter des tests démontrant le rollback métier lorsque l’audit échoue et le refus des transitions concurrentes.
2. Corriger et tester le processus de premier provisionnement du Super Admin.
3. Finaliser la matrice des permissions et les périmètres d’accès aux incidents.
4. Renforcer la CI et exécuter les tests d’intégration sur PostgreSQL.


### Tests unitaires ajoutés

Le fichier `src/modules/security-incidents/security-incidents.service.spec.ts` couvre maintenant :
- l'utilisation du client de transaction commun pour la création et l'audit ;
- le refus de succès si l'enregistrement d'audit échoue ;
- la mise à jour conditionnelle d'un statut ;
- le refus d'une transition lorsque l'état a été modifié concurremment.

Ces tests sont des tests unitaires avec doubles/mocks Prisma. Ils ne remplacent pas encore les tests d'intégration PostgreSQL capables de vérifier réellement le rollback de la transaction.

### Premier Super Admin — décision de sécurité

Le script actuel `scripts/provision-admin.ts` crée uniquement un compte `PENDING`, sans rôle ni permission. Le cycle de vie exige une permission d'approbation détenue par un compte actif. La matrice de permissions demeure explicitement non validée et aucun droit n'est attribué par le seed.

Il serait dangereux de résoudre ce blocage en attribuant automatiquement des privilèges étendus au premier compte. La procédure de premier démarrage doit donc rester bloquée jusqu'à validation formelle d'un jeu minimal de permissions de bootstrap, de sa séparation entre opérateur et approbateur, et de son événement d'audit. Aucun privilège SA n'a été ajouté automatiquement.


## 8. Contrôle complémentaire — circuit d'approbation des habilitations (2026-12-01)

Une revue ciblée du service d'habilitations a révélé un défaut d'autorisation : le service réutilisait la permission de dépôt d'une demande (`admin.roles.assign`, `admin.roles.revoke`, `admin.permissions.assign` ou `admin.permissions.revoke`) pour autoriser également sa décision. Le contrôleur exigeait déjà `admin.access.requests.approve`, mais la règle métier du service n'était pas alignée sur cette séparation.

### Corrections apportées sur `refonte-professionnelle`

- Le service exige maintenant un compte actif et la permission indépendante `admin.access.requests.approve` pour approuver ou refuser une demande.
- Un membre du rôle concerné ne peut ni approuver ni refuser une modification des permissions de ce rôle.
- La file globale des demandes est réservée aux comptes possédant la permission d'approbation ; les autres ne voient que les demandes les concernant comme demandeur ou compte cible.
- Le contrôleur transmet désormais le principal authentifié complet au service de liste.
- Les tests unitaires couvrent la séparation demandeur/décideur, la visibilité de la file et l'indépendance du contrôle sur les permissions.
- La documentation opérationnelle a été alignée sur ces règles.

### Vérification et limites

Les tests n'ont pas été exécutés dans cet environnement. GitHub ne retourne aucun statut de vérification ni exécution de workflow pour le dernier commit consulté ; cela ne signifie pas que les tests ont réussi. Les tests actuels simulent la transaction Prisma : des tests d'intégration PostgreSQL restent nécessaires pour démontrer les rollbacks et les comportements concurrents.

La permission `admin.access.requests.approve` donne actuellement accès à une file globale car les périmètres organisationnels ne sont pas encore modélisés. Elle ne doit être attribuée à aucun rôle avant validation formelle de la gouvernance et définition des périmètres.


## 9. Périmètre de lecture des incidents de sécurité (2026-12-01)

La revue a confirmé que les routes de lecture des incidents autorisaient une consultation globale dès lors que la permission générique `admin.security.incidents.read` était présente. Le modèle de données ne contient pas encore de périmètres organisationnels.

### Correction appliquée

- La liste et la consultation par identifiant filtrent désormais les incidents sur le compte déclarant ou le compte responsable assigné.
- Une permission distincte `admin.security.incidents.read_all` a été ajoutée au catalogue technique. Elle est transversale, critique, soumise à approbation et n'est attribuée à aucun rôle.
- Le contrôleur transmet au service le principal authentifié issu de la session serveur.
- Des tests unitaires couvrent le filtrage par déclarant/assigné, la permission transversale distincte et l'absence de divulgation par identifiant hors périmètre.
- La documentation du module a été mise à jour.

### Limite restante importante

Cette correction protège la lecture, mais ne constitue pas encore un système complet de périmètres organisationnels. Les opérations de gestion (changement de statut et actions correctives) doivent encore vérifier l'affectation et la mission autorisée, et un workflow d'affectation sécurisé doit être conçu avant d'ouvrir largement les permissions de gestion. La permission transversale de lecture ne doit pas être attribuée avant décision de gouvernance.

Les tests unitaires n'ont pas été exécutés ici. Les tests d'intégration PostgreSQL et la validation CI restent nécessaires.


## 10. Contrôle des mutations d'incidents par affectation (2026-12-01)

Les contrôles ont été étendus au-delà de la lecture :
- Les changements de statut et les opérations sur les actions correctives exigent désormais que l'acteur soit le déclarant ou le responsable assigné à l'incident.
- La vérification CI et la revue post-incident exigent que le CI soit assigné au dossier, en plus du contrôle du rôle CI et des permissions de route.
- Un test unitaire négatif vérifie qu'un compte non concerné ne peut pas modifier le statut d'un incident.

Limite opérationnelle : le modèle contient le champ de responsable assigné, mais le workflow sécurisé d'affectation (désignation, changement, audit et contrôle d'indépendance) n'est pas encore exposé. Ne pas attribuer largement les permissions de gestion tant que ce workflow n'est pas livré. Les tests unitaires n'ont pas été exécutés ; validation CI et tests PostgreSQL restent en attente.


## 11. Fiabilisation du worker de notifications SLA (2026-12-01)

Le traitement des livraisons SLA dispose désormais d'un lease de traitement de dix minutes (processingStartedAt). Une livraison restée en état PROCESSING après l'arrêt d'un worker redevient récupérable à l'expiration du lease, avec une tentative supplémentaire et une mise à jour conditionnelle pour limiter les doubles prises en charge. Après cinq tentatives, une livraison dont le lease expire passe en DEAD et l'opération est auditée. Le résultat du fournisseur libère également le lease.

La durée de dix minutes est un paramètre technique provisoire, à ajuster après mesure des délais réels du transporteur. Le traitement reste une file interne : aucun fournisseur SMS/e-mail/push, ordonnanceur ni worker permanent n'est encore raccordé. L'escalade séquentielle SEC puis DG reste non activée : le délai d'accusé de réception et les règles d'escalade doivent être validés par la gouvernance avant de notifier le DG après le SEC.

Les tests unitaires de récupération et d'épuisement des tentatives ont été ajoutés, mais n'ont pas été exécutés ici. La migration PostgreSQL, le build NestJS et la CI restent à vérifier dans GitHub Actions.


## 12. Contrôle de confirmation fournisseur (2026-12-02)

La confirmation d'une livraison SLA exige désormais un identifiant de message fourni par le transporteur. Le service rejette une confirmation sans identifiant et applique une mise à jour conditionnelle sur l'état PROCESSING et le nombre de tentatives, afin qu'un résultat tardif ou concurrent ne puisse pas écraser un état déjà modifié. Les tests unitaires correspondants ont été ajoutés.

Cette exigence améliore la traçabilité mais ne prouve pas, à elle seule, l'authenticité du fournisseur : le canal de retour devra être authentifié (signature/HMAC ou mécanisme équivalent documenté par le prestataire) avant toute mise en production. Les routes actuelles restent des routes internes protégées par session administrateur et permission critique ; elles ne constituent pas une API de webhook fournisseur.

## 13. Accusé de réception SLA idempotent et concurrent-safe

L'accusé de réception d'une livraison SLA utilise désormais une mise à jour conditionnelle (status = DELIVERED et acknowledged_at IS NULL) dans la transaction. Si une requête concurrente a déjà confirmé la réception, la seconde retourne l'état enregistré sans écrire un deuxième événement d'audit. Les tests unitaires correspondants ont été ajoutés.

**Limite de validation :** ces tests ont été ajoutés au dépôt mais n'ont pas été exécutés dans cet environnement. Le comportement réel sous PostgreSQL et le traitement des conflits de sérialisation restent à vérifier par CI et tests d'intégration.

## 14. Confirmation de livraison fournisseur désactivée par défaut

Tant qu'aucun fournisseur n'a été choisi et qu'aucun mécanisme de signature/HMAC n'a été intégré et validé, l'API refuse désormais tout résultat `DELIVERED`, même si un identifiant de message est fourni. Un identifiant seul peut être inventé et ne prouve pas l'acceptation ni la livraison d'une notification. Les résultats `FAILED` restent enregistrables afin de conserver la traçabilité des tentatives et des reprises.

**Conséquence fonctionnelle :** les notifications peuvent être mises en file et réessayées, mais aucune ne peut être marquée comme livrée via cette route tant que l'intégration fournisseur authentifiée n'existe pas. Aucun SMS, e-mail ou push réel n'est actuellement envoyé.



## 15. Vérification des adresses e-mail administrateur

Décision validée : chaque administrateur renseigne sa propre adresse depuis son profil ; une adresse ne devient utilisable pour les alertes qu'après confirmation d'un code temporaire envoyé par Brevo. Cette vérification ne confère aucun rôle ni permission supplémentaire.

### Implémentation ajoutée sur `refonte-professionnelle`

- Champs `email`, `pendingEmail` et `emailVerifiedAt` sur `AdminAccount). Une nouvelle adresse reste en attente et ne remplace pas l'adresse vérifiée avant confirmation.
- Table `admin_email_verifications` : code conservé sous forme de HMAC-SHA-256, expiration après 10 minutes, compteur d'essais, consommation à usage unique.
- Limites : délai de renvoi d'une minute, cinq demandes sur 24 heures et cinq tentatives par code.
- Adresse normalisée en minuscules, contrôle d'unicité sur les adresses vérifiées et en attente.
- Événements d'audit transactionnels pour demande, échec d'envoi, refus de code et confirmation.
- Adaptateur Brevo via l'API transactionnelle, sans SDK supplémentaire ; les secrets restent dans l'environnement d'exécution.
- Routes authentifiées de demande et confirmation sur le profil personnel :
  - `POST /api/v1/admin/accounts/me/email/request-verification`
  - `POST /api/v1/admin/accounts/me/email/confirm`
- Le profil personnel affiche l'adresse vérifiée, l'adresse en attente et son état de vérification.

Migration : `prisma/migrations/20261202010000_add_admin_email_verification/migration.sql`.

### Limites et validation

Les tests unitaires ont été ajoutés pour le profil, l'adaptateur Brevo et le parcours de vérification. **Ils n'ont pas été exécutés ici.** La validation Prisma, la génération du client, la compilation NestJS, les tests unitaires et l'intégration PostgreSQL restent à effectuer.

L'acceptation HTTP de Brevo signifie seulement que le fournisseur a accepté la requête ; elle ne prouve pas la livraison du message. Le code reçu par l'administrateur est la preuve de contrôle de l'adresse. Le statut de livraison des alertes SLA reste séparé et désactivé jusqu'à intégration d'un webhook fournisseur authentifié.

Ne pas appliquer la migration en production avant validation Prisma, revue SQL, sauvegarde et plan de retour arrière. Ne pas placer la clé Brevo ni le pepper dans GitHub ou dans le code source.
