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
