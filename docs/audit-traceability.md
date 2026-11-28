# MATA-PAY ADMIN — Traçabilité des opérations privilégiées

**Statut : fondation technique préparatoire. Aucun journal persistant n'est encore connecté.**

## 1. Contenu d'un événement

Le module `src/modules/audit/audit-event.ts` définit un événement contenant :
- un identifiant d'événement ;
- une date/heure ISO fournie par le backend ;
- l'identifiant du compte acteur et le type d'acteur (humain ou système) ;
- l'action administrative ;
- le compte cible et le périmètre ;
- la référence de la demande ;
- le motif ;
- le résultat (succès, refus ou échec) ;
- le hash de l'événement précédent et le hash courant.

Les champs sont volontairement explicites. Il ne faut pas y placer de mot de passe, jeton de session, code secret, données bancaires, contenu privé de client ou copie inutile de pièces d'identité.

## 2. Intégrité

Chaque événement est haché en SHA-256 à partir d'une représentation déterministe de ses champs. Le vérificateur contrôle le hash de chaque événement, l'ordre de la chaîne, le lien vers l'événement précédent et l'absence d'identifiants dupliqués.

Un hash ne chiffre pas les données et ne garantit pas à lui seul l'inaltérabilité. Un acteur qui pourrait réécrire toute la chaîne et recalculer les hashes pourrait fabriquer un nouvel historique cohérent. Avant une mise en production, il faudra donc :
- stocker les événements dans un journal append-only contrôlé côté serveur ;
- séparer les droits d'écriture du journal et les droits d'administration audités ;
- protéger périodiquement la tête de chaîne (par exemple par ancrage dans un stockage indépendant) ;
- surveiller les suppressions, interruptions, retards et échecs d'écriture ;
- synchroniser les horloges des serveurs et conserver une source de temps fiable ;
- permettre au Contrôle interne (CI) une consultation indépendante en lecture seule.

## 3. Règles d'exploitation à respecter

- L'événement doit être construit par le backend à partir de l'identité authentifiée et des décisions réellement prises côté serveur.
- Ne jamais accepter un événement complet fourni par le navigateur ou l'application mobile.
- Écrire l'événement de refus aussi bien que celui de succès pour les actions sensibles.
- Une opération privilégiée ne doit pas être déclarée réussie si l'enregistrement d'audit obligatoire échoue.
- Les écritures métier et audit devront être cohérentes, idéalement dans la même transaction de base de données lorsque l'architecture le permet.
- L'accès aux journaux doit être journalisé à son tour.
- La conservation, l'export et la purge doivent suivre une politique formellement approuvée et les exigences légales applicables.

## 4. Limites actuelles

Cette étape fournit un format validé, une empreinte SHA-256 et des vérifications de chaîne en mémoire. Elle ne met pas en place :
- une base de données ou un stockage append-only ;
- une transaction métier/audit ;
- une protection indépendante de la tête de chaîne ;
- une synchronisation d'horloge ;
- un service d'audit NestJS ou une API ;
- des alertes ou une interface de consultation.

Le module n'est pas encore raccordé à l'application et ne doit pas être présenté comme un système d'audit de production.
