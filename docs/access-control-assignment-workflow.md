# MATA-PAY ADMIN — Circuit des demandes de privilèges

**Statut : spécification technique préparatoire — non activée, sans persistance et sans attribution réelle de droits.**

## 1. Objet

Ce circuit encadre les demandes d'attribution ou de révocation de rôles et de permissions. Il complète le catalogue atomique et les règles de contrôle. Il ne décide pas encore quels rôles peuvent approuver quelles opérations : cette matrice doit être validée séparément.

## 2. Cycle de vie

| Statut | Signification | Transition autorisée |
|---|---|---|
| REQUESTED | Demande déposée et en attente | APPROVED, REJECTED, CANCELLED ou EXPIRED |
| APPROVED | Approbation indépendante enregistrée | APPLIED ou EXPIRED |
| REJECTED | Demande refusée | Aucune |
| CANCELLED | Demande annulée par son demandeur avant décision | Aucune |
| APPLIED | Opération exécutée par le processus serveur après validation | Aucune |
| EXPIRED | Délai dépassé avant exécution | Aucune |

Une demande approuvée n'est pas encore un droit actif. L'application effective doit être réalisée par le backend, après revalidation des autorisations, du périmètre et de la validité de la demande.

## 3. Séparation des tâches

- Le demandeur ne peut pas approuver sa propre demande.
- Le compte qui recevra le privilège ne peut pas approuver cette demande.
- L'approbateur doit être un compte humain authentifié, actif et autorisé par une permission distincte.
- L'identité de l'approbateur doit être liée à l'identité authentifiée côté serveur ; un identifiant transmis par le client ne suffit pas.
- L'application du changement est réservée au processus serveur après approbation valide.
- Une demande expirée ne peut plus être approuvée ni appliquée.
- Le demandeur peut annuler sa demande tant qu'elle est en attente ; une demande déjà décidée ne peut pas être annulée par ce mécanisme.

## 4. Informations à conserver lors d'une future implémentation

Chaque demande devra notamment conserver :
- un identifiant unique ;
- le type d'opération (attribution ou révocation, rôle ou permission) ;
- le compte cible et le périmètre exact ;
- l'identité du demandeur ;
- le motif détaillé et la justification ;
- les dates de création et d'expiration ;
- l'identité de l'approbateur ou du décideur et sa décision ;
- l'horodatage de chaque transition ;
- l'état avant et après application ;
- la référence de l'événement d'audit correspondant.

Les événements d'audit devront être append-only du point de vue applicatif, protégés contre la modification par les personnes concernées et accessibles au contrôle indépendant selon le périmètre autorisé.

## 5. Contrôles obligatoires avant application

Le backend devra refaire les contrôles au moment de l'application : compte approbateur toujours actif, permission d'approbation toujours valide, séparation demandeur/approbateur/cible, périmètre toujours autorisé, demande non expirée, opération encore cohérente avec l'état courant. Une approbation ancienne ne doit pas devenir un passe-droit après modification des droits ou du périmètre.

Les opérations sensibles devront être protégées contre les doubles exécutions (idempotence) et les changements concurrents (contrôle de version ou mécanisme équivalent).

## 6. Limites de cette étape

Le code actuel est une politique pure de transition d'état. Il ne fournit pas encore :
- l'authentification ou la vérification des sessions ;
- le stockage des demandes ;
- la validation de la permission spécifique de l'approbateur ;
- la journalisation persistante ;
- l'exécution atomique des changements ;
- les notifications ;
- l'interface d'approbation.

Aucun rôle ni permission n'est attribué automatiquement. Les correspondances SA, DG, ADM, RS, AG, CI, SEC et AC avec les permissions, ainsi que les niveaux P1 à P4, restent à valider avant activation.
