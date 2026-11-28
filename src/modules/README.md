# Modules du backend

Les modules métier seront ajoutés progressivement, avec des responsabilités et des permissions séparées.

Modules prévus :
- auth
- identity
- access-control
- organization
- savings
- loans
- transactions
- accounting
- customer-support
- security
- audit
- notifications
- reporting
- configuration

Règle impérative du prototype : aucune opération ne doit accepter, conserver ou transférer de fonds réels. Les opérations financières sont simulées jusqu'à l'intégration de partenaires habilités et à l'obtention des autorisations requises.

## État du module access-control

Le socle initial contient :
- une vérification des permissions côté serveur, avec refus par défaut ;
- le refus d'accès pour les comptes qui ne sont pas actifs ;
- un catalogue documentaire des huit profils approuvés : SA, DG, ADM, RS, AG, CI, SEC et AC ;
- des tests unitaires des contrôles et des limites de rôle.

Le catalogue décrit les périmètres et responsabilités validés. Il ne constitue pas à lui seul une attribution effective de permissions. Les droits effectifs devront être enregistrés côté serveur, limités au périmètre de chaque agent et soumis aux circuits de validation et à la journalisation prévus.

Les niveaux P1 à P4 ne sont pas attribués automatiquement aux rôles dans ce catalogue : leur application doit suivre les règles de privilège et de risque déjà définies, sans supposer une correspondance non validée.
