# MATA-PAY ADMIN — Politique de transition des demandes de privilèges

**Statut :** règles de transition implémentées sous forme de politique pure ; le circuit complet de gestion des demandes n'est pas fourni par cette classe.

## 1. Objet et portée

Le fichier `src/modules/access-control/assignment-workflow.ts` définit les transitions permises pour une demande d'attribution ou de révocation de rôle ou de permission.

Cette classe ne stocke pas les demandes et ne réalise pas à elle seule l'authentification, l'autorisation serveur, l'audit ou l'écriture des droits en base. Elle doit être intégrée à un service applicatif qui effectue ces contrôles avant toute opération.

## 2. États et transitions

| Statut | Signification | Transition prévue |
|---|---|---|
| REQUESTED | Demande en attente | APPROVED, REJECTED, CANCELLED ou EXPIRED |
| APPROVED | Demande approuvée, en attente d'application | APPLIED ou EXPIRED |
| REJECTED | Demande refusée | Aucune |
| CANCELLED | Demande annulée par le demandeur | Aucune |
| APPLIED | Changement appliqué par le système | Aucune |
| EXPIRED | Demande arrivée à expiration | Aucune |

La politique vérifie la validité de la date d'expiration et de l'heure courante. Une demande arrivée à expiration ne peut pas être approuvée, rejetée, annulée ou appliquée par les transitions ordinaires ; l'expiration est une action réservée au système.

## 3. Séparation des tâches vérifiée par la politique

- Seul un acteur humain peut approuver ou rejeter.
- Le demandeur ne peut pas approuver ou rejeter sa propre demande.
- Le compte cible ne peut pas approuver une demande qui le concerne.
- Seul le demandeur peut annuler.
- Seul un acteur système peut appliquer une demande approuvée.
- Seul un acteur système peut faire passer une demande à l'état EXPIRED.
- L'application exige une demande APPROVED et un approbateur distinct du demandeur et du compte cible.

Ces règles portent sur les identifiants et le type d'acteur fournis à la politique. L'appelant doit impérativement garantir que ces données proviennent d'une identité et d'un processus de confiance.

## 4. Contrôles qui doivent être assurés par le service intégrateur

Avant toute décision ou application, le service intégrateur doit encore garantir :
- l'authentification de l'acteur humain et la vérification de son statut actif ;
- la permission dédiée pour approuver ou rejeter ;
- l'autorisation du périmètre organisationnel ;
- la persistance fiable des demandes et de chaque transition ;
- la journalisation d'audit persistante ;
- l'application atomique du changement de rôle ou de permission ;
- l'idempotence et la protection contre les modifications concurrentes ;
- le traitement planifié des demandes expirées.

## 5. Données à conserver lors de l'implémentation complète

Prévoir au minimum un identifiant de demande, le type d'opération, le compte cible, le périmètre, le demandeur, le motif, les dates de création et d'expiration, l'approbateur, la décision, les horodatages de transition, l'état avant/après et la référence de l'événement d'audit.

## 6. État de mise en œuvre

La politique de transition et ses tests unitaires existent. Ils ne démontrent pas à eux seuls l'existence d'un workflow persistant complet.

Le contrôleur actuellement examiné expose le catalogue des rôles et permissions. Les routes de demande, d'approbation, de rejet, d'annulation et d'application ne doivent pas être considérées comme disponibles sur la seule base de cette spécification.

Aucune attribution de rôle ou permission n'est créée automatiquement. Les correspondances SA, DG, ADM, RS, AG, CI, SEC et AC avec les permissions, ainsi que les niveaux P1 à P4, restent à approuver avant activation.

## 7. Restriction financière

Toutes les opérations financières de MATA-PAY restent en mode simulation. Cette politique d'accès ne constitue pas une autorisation d'exécuter des opérations réelles.
