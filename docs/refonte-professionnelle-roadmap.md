# MATA-PAY ADMIN — feuille de route de la refonte professionnelle

**Branche de travail :** `refonte-professionnelle`  
**Branche principale protégée par notre méthode de travail :** `main`  
**Périmètre :** portail administratif MATA-PAY et son backend. L'application destinée aux clients MATA-PAY reste dans son dépôt séparé.

## Principes non négociables

1. Conserver les décisions administratives déjà validées : profils SA, DG, ADM, RS, AG, CI, SEC et AC ; moindre privilège ; séparation des tâches ; accès d'urgence contrôlé ; réactivation selon le profil et le motif ; contrôles périodiques.
2. Ne pas transformer une proposition documentaire en permission active sans validation explicite.
3. Ne jamais faire confiance aux rôles, permissions, identifiants d'acteur ou décisions transmis par le navigateur.
4. Garder le prototype financier entièrement simulé : aucun fonds réel encaissé, conservé ou transféré.
5. Préserver l'interface V12 comme référence fonctionnelle et visuelle tant qu'une évolution précise n'a pas été examinée et validée.
6. Travailler par changements limités, testés et réversibles. Ne pas fusionner dans `main` avant revue.

## État constaté au démarrage de la refonte

- Le dépôt contient un backend NestJS/TypeScript, un schéma Prisma, des modules préparatoires d'accès et d'audit, des tests unitaires et un prototype HTML autonome.
- Le prototype HTML utilise un stockage local de démonstration ; il ne constitue pas une application reliée à une base de données ni un système d'autorisation serveur.
- Le module principal NestJS ne raccorde pas encore les modules métier préparatoires à l'application.
- Les règles d'accès et les circuits de privilèges sont en partie documentés ou testés comme politiques isolées ; cela ne prouve pas qu'un parcours complet d'authentification, d'approbation, de persistance et d'audit fonctionne de bout en bout.
- Le déploiement GitHub Pages du prototype est actuellement déclenché par les changements sur `main`. Les changements de cette branche ne doivent donc pas être considérés comme publiés sur le site de démonstration.

## Phases de travail

### Phase 1 — Sécuriser le processus de développement
- Exécuter les contrôles qualité sur `main` et `refonte-professionnelle`.
- Vérifier le résultat réel des workflows après chaque changement.
- Garder le déploiement de démonstration indépendant de la branche de travail.

**Critère de sortie :** compilation, validation Prisma et tests unitaires réussis sur la branche de refonte.

### Phase 2 — Rendre le socle backend cohérent
- Vérifier la configuration NestJS, Prisma et les modules.
- Raccorder uniquement les modules nécessaires, avec tests.
- Ajouter une configuration d'environnement documentée et des contrôles de démarrage.
- Définir les frontières entre prototype d'interface et API backend.

**Critère de sortie :** application backend démarrable et vérifiable, sans dépendre de données fictives présentées comme réelles.

### Phase 3 — Identité et authentification du personnel
- Définir le parcours d'authentification des agents.
- Stocker les mots de passe sous forme de hash robuste ; ne jamais les exposer dans les réponses API ou les journaux.
- Définir les sessions, leur expiration, la révocation et les protections contre les tentatives abusives.
- Vérifier l'identité de l'acteur côté serveur pour chaque action protégée.

**Critère de sortie :** tests démontrant qu'un utilisateur non authentifié ou un compte non actif ne peut pas accéder aux fonctions protégées.

### Phase 4 — Autorisations et circuits de validation
- Formaliser les permissions atomiques et les périmètres organisationnels.
- Valider la matrice des rôles avant toute activation.
- Implémenter les demandes, décisions indépendantes, expirations et applications contrôlées.
- Empêcher l'auto-approbation et les doubles exécutions.
- Couvrir les règles de suspension, réactivation et accès d'urgence.

**Critère de sortie :** tests positifs et négatifs pour chaque rôle et chaque action sensible.

### Phase 5 — Audit et traçabilité persistants
- Raccorder l'audit à la base de données.
- Garantir la cohérence entre action métier et événement d'audit.
- Journaliser les refus et échecs des actions sensibles.
- Prévoir l'accès indépendant en lecture seule du CI et les contrôles d'intégrité.

**Critère de sortie :** chaque action privilégiée est traçable côté serveur ; un échec d'audit ne peut pas être silencieusement ignoré.

### Phase 6 — Relier progressivement l'interface au backend
- Conserver l'ergonomie de référence et faire évoluer les écrans par module.
- Remplacer progressivement les données locales par des API authentifiées.
- Afficher clairement les états de chargement, erreurs, refus et confirmations.
- Garder les données financières en simulation jusqu'aux autorisations et partenariats nécessaires.

**Critère de sortie :** parcours de démonstration cohérents, avec permissions vérifiées côté serveur et aucune confusion entre simulation et opération réelle.

## Méthode de validation

Pour chaque lot : examiner les fichiers concernés, effectuer un changement limité, lancer les contrôles automatisés, lire les résultats des workflows, puis documenter les limites restantes. Un contrôle statique ou un workflow réussi ne remplace pas un test réel dans le navigateur mobile ou un audit de sécurité indépendant.

## Hors périmètre de cette branche

- Le code de l'application client MATA-PAY.
- L'encaissement, la conservation ou le transfert de fonds réels.
- L'activation de permissions non validées.
- La publication automatique de la refonte sur le site public de démonstration.


## Point d'avancement — 28 novembre 2026

### Réalisé sur `refonte-professionnelle`

- Le workflow CI valide le schéma Prisma, génère le client, compile TypeScript et exécute les tests unitaires.
- Le garde global `AdminAuthGuard` est enregistré dans NestJS et applique un refus par défaut.
- La route de santé est explicitement déclarée publique ; les routes non déclarées publiques sont refusées.
- Des tests unitaires couvrent les routes publiques explicites, les routes non marquées et l'absence de métadonnées.
- Le contrôle CI du commit `83596d8842e66b3608a87b6db00002710ae91061` est terminé avec succès.

### Limites toujours ouvertes

- La connexion réelle des agents n'existe pas encore : aucun vérificateur de mot de passe ou de jeton n'est branché.
- Le module Prisma n'est pas encore enregistré dans `AppModule` ; aucune connexion PostgreSQL réelle n'a été démontrée.
- Il n'existe pas encore de session authentifiée, de révocation de session ou de vérification serveur du statut du compte au cours d'une requête.
- La matrice rôle-permission n'est pas validée et ne doit pas être inventée.
- Les tests automatisés actuels ne remplacent pas des tests d'intégration avec PostgreSQL, des essais dans l'interface mobile ni un audit indépendant.

**Décision technique de prudence :** ne pas activer une route métier ni annoncer une authentification fonctionnelle tant que la base de données, la vérification d'identité, le statut du compte et les contrôles d'autorisation ne sont pas reliés et testés ensemble.


## Point d'avancement — 29 novembre 2026

### Évolutions du prototype de gestion des utilisateurs

- Le répertoire des comptes présente le rôle, le service, le niveau de privilège, le statut et une colonne de dernière connexion. Cette dernière reste « Non renseignée » tant qu'une authentification réelle ne collecte pas l'information.
- Recherche et filtres par rôle et statut ajoutés.
- Fiche de compte enrichie et formulaire de modification des informations professionnelles ajouté.
- Les modifications de rôle, service et privilège ainsi que les suspensions et réactivations génèrent désormais des événements dans le journal local de démonstration.
- Le journal Sécurité & conformité affiche aussi le compte concerné lorsque l'événement le précise.
- Les demandes de création continuent de suivre le circuit de demande puis décision simulée ; aucune permission réelle n'est accordée par cette interface.

### Limites de cette évolution

- Le stockage reste local au navigateur et peut être modifié par son utilisateur ; ce n'est pas une piste d'audit inviolable.
- Les identités d'acteur affichées dans le prototype sont des libellés de démonstration, pas des identités authentifiées.
- Les actions de l'interface ne sont pas filtrées selon une session réelle et les rôles ne constituent pas encore un contrôle d'accès effectif.
- La dernière connexion ne peut pas être affichée de façon fiable avant la mise en place de l'authentification et de sessions côté serveur.
- Aucun test visuel réel sur navigateur Android n'a encore été effectué pour cette évolution.


## Point d'avancement — 30 novembre 2026 (lot de sécurisation)

### Modifications enregistrées sur `refonte-professionnelle`

- Ajout d'un compteur persistant de tentatives de connexion dans PostgreSQL. Les clés de compteur sont hachées : aucune adresse IP ni aucun identifiant professionnel brut n'est stocké dans cette table.
- Limites par fenêtre fixe de 15 minutes : 5 échecs pour un identifiant et 25 échecs pour une adresse IP. Le seuil IP plus élevé évite de bloquer trop rapidement un réseau partagé.
- Ajout d'en-têtes HTTP restrictifs, désactivation de l'en-tête `X-Powered-By` et désactivation du cache des réponses API.
- Désactivation explicite du répertoire global des comptes (réponse 501) tant que les périmètres organisationnels et les autorisations au dossier ne sont pas implémentés.
- La consultation des demandes de changement d'accès est limitée aux demandes du compte connecté ou le concernant comme cible.
- L'application d'une modification d'accès et son événement d'audit sont maintenant écrits dans une même transaction PostgreSQL sérialisable. Une défaillance de l'audit annule ainsi l'attribution ou le retrait concerné.

### Contrôles restant obligatoires

- La 2FA n'est pas encore implémentée.
- Les tests de concurrence et de charge du limiteur doivent être complétés, notamment pour plusieurs instances API derrière un proxy correctement configuré.
- La gestion complète des comptes, des organisations et des périmètres reste à construire.
- La liste des demandes en attente d'approbation nécessite un modèle d'organisation et de délégation avant de pouvoir être exposée aux décideurs.
- Les opérations de création, approbation/application, refus et annulation des demandes d'accès sont maintenant regroupées avec leur événement d'audit dans une transaction PostgreSQL sérialisable.
- La matrice rôle-permission reste sans attribution active ; aucun droit ne doit être accordé avant validation et tests de séparation des tâches.


### Lot MFA — 30 novembre 2026

- Enrôlement TOTP et chiffrement AES-256-GCM des secrets dans PostgreSQL.
- Challenge de deuxième facteur de cinq minutes après validation du mot de passe.
- Codes de récupération à usage unique, hachés en base.
- Révocation des sessions lors de l'activation de la 2FA.
- Mode `MFA_REQUIRED=true` : les comptes non enrôlés sont limités aux routes d'enrôlement, de confirmation et de déconnexion.
- La clé `MFA_ENCRYPTION_KEY` est obligatoire au démarrage lorsque MFA est exigée.
- Les tests unitaires des primitives TOTP et des frontières du garde MFA sont ajoutés.

À compléter : réinitialisation de MFA avec approbation indépendante, tests d'intégration complets du parcours de connexion MFA et essais réels avec une application d'authentification sur Android.


### Cycle de vie des comptes — 30 novembre 2026

- Modèle PostgreSQL des demandes de changement de statut.
- Transitions contrôlées : activation d'un compte PENDING, suspension d'un compte ACTIVE, réactivation d'un compte SUSPENDED, désactivation d'un compte PENDING ou SUSPENDED.
- Approbation indépendante : le demandeur et le compte cible ne peuvent pas approuver ou refuser.
- Suspension et désactivation révoquent les sessions ouvertes.
- Création, application, refus et annulation sont liés à leur événement d'audit dans une transaction sérialisable.
- Les permissions de cycle de vie sont ajoutées au catalogue sans être accordées à un rôle.

Blocages encore ouverts : bootstrap initial du premier SA, création/invitation de comptes depuis le portail, périmètres organisationnels, liste des approbations à l'intérieur de ces périmètres, réinitialisation contrôlée de MFA et connexion de l'interface aux API.
