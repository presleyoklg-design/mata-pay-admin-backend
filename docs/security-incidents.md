# Module incidents de sécurité

## Fonctionnalités présentes

- Tout administrateur authentifié et actif peut signaler un incident, sans approbation préalable.
- Chaque signalement reçoit une référence unique et est horodaté.
- Les niveaux S1 à S4 et les statuts validés sont stockés en base.
- La liste est limitée à 100 éléments et peut être filtrée par statut.
- Les changements de statut suivent une machine à états explicite.
- Un résumé est obligatoire pour passer un incident à « Résolu ».
- Les actions correctives peuvent être créées avec un responsable actif, une échéance facultative et un suivi de statut. Une preuve est obligatoire pour les soumettre à vérification ; seul le profil CI peut les valider indépendamment et les marquer terminées.
- Une revue post-incident est exigée avant la clôture des incidents S3 et S4. Elle est créée après résolution et réservée au profil CI, avec permission dédiée.
- Les signalements et changements de statut alimentent le journal d'audit.

## Limites à traiter avant une exploitation réelle

- Les délais S1 (2 jours ouvrés) et S2 (8 heures ouvrées) ne sont pas convertis en échéances calendaires tant que le calendrier institutionnel, les horaires de service et les jours fériés ne sont pas définis. Le backend ne fabrique donc pas de date d'échéance trompeuse. S3 est fixé à une heure et S4 est immédiat.
- Les routes de consultation et de gestion exigent des permissions serveur. Aucun droit n'est attribué automatiquement aux profils.
- Les opérations métier et l'écriture dans la chaîne d'audit ne sont pas encore atomiques dans une transaction commune. Une évolution du stockage d'audit devra garantir cette atomicité.
- Les alertes SLA, les escalades automatiques, les preuves de clôture vérifiables et la validation indépendante de la réalisation des actions correctives restent à compléter.
- Le module ne constitue pas un dispositif de gestion d'incident prêt pour la production.

## Endpoints

- `POST /api/v1/admin/security/incidents` — signalement par tout administrateur authentifié.
- `GET /api/v1/admin/security/incidents` — consultation avec permission `admin.security.incidents.read`.
- `GET /api/v1/admin/security/incidents/:id` — détail avec la même permission.
- `PATCH /api/v1/admin/security/incidents/:id/status` — évolution avec permission `admin.security.incidents.manage`.
- `POST /api/v1/admin/security/incidents/:id/actions` et `PATCH /api/v1/admin/security/incidents/:id/actions/:actionId` — gestion des actions correctives avec permission `admin.security.incidents.manage`.
- `POST /api/v1/admin/security/incidents/:id/actions/:actionId/verify` — vérification indépendante par CI avec permission `admin.security.incidents.verify_actions`.
- `POST /api/v1/admin/security/incidents/:id/review` — revue post-incident après résolution, réservée au rôle CI et à la permission `admin.security.incidents.review`.

Toutes les opérations financières de MATA-PAY restent en mode simulation.
