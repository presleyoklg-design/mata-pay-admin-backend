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
- security-incidents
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

## État du module security-incidents

Le premier socle backend comprend :
- le signalement d'un incident par tout administrateur authentifié et actif, sans approbation préalable ;
- les niveaux S1 à S4 et les statuts de suivi validés ;
- les transitions d'état contrôlées côté serveur ;
- les délais S3 (1 heure) et S4 (immédiat) ; les échéances S1/S2 attendent la définition du calendrier ouvré ;
- les actions correctives avec responsable actif, échéance facultative et preuve référencée ;
- la vérification indépendante par CI avant qu'une action corrective soit marquée terminée ;
- la revue post-incident CI obligatoire avant clôture des incidents S3/S4 ;
- la journalisation des principales opérations.

Les permissions de consultation, de gestion, de vérification et de revue sont présentes dans le catalogue mais ne sont pas attribuées automatiquement aux profils. Les alertes SLA, escalades automatiques, périmètres organisationnels et preuves documentaires vérifiables restent à construire.
