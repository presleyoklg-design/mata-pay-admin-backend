# Module incidents de sécurité

## Fonctionnalités présentes

- Tout administrateur authentifié et actif peut signaler un incident, sans approbation préalable.
- Chaque signalement reçoit une référence unique et est horodaté.
- Les niveaux S1 à S4 et les statuts validés sont stockés en base.
- La liste est limitée à 100 éléments et peut être filtrée par statut. Par défaut, un administrateur ne consulte que les incidents qu'il a signalés ou qui lui sont attribués. Une permission distincte `admin.security.incidents.read_all` est requise pour une consultation transversale ; elle n'est attribuée à aucun profil.
- Les incidents peuvent être affectés ou réaffectés via une route dédiée, protégée par la permission critique distincte `admin.security.incidents.assign`. Le responsable doit être actif et différent du déclarant ; les incidents clôturés ne sont pas réaffectables. L'affectation et son événement d'audit sont enregistrés dans la même transaction.
- Un résumé est obligatoire pour passer un incident à « Résolu ».
- Les actions correctives peuvent être créées avec un responsable actif, une échéance facultative et un suivi de statut. Une preuve est obligatoire pour les soumettre à vérification ; seul le profil CI peut les valider indépendamment et les marquer terminées.
- Une revue post-incident est exigée avant la clôture des incidents S3 et S4. Elle est créée après résolution et réservée au profil CI, avec permission dédiée.
- Les signalements et changements de statut alimentent le journal d'audit.

## Limites à traiter avant une exploitation réelle

- Les délais S1 (2 jours ouvrés) et S2 (8 heures ouvrées) ne sont pas convertis en échéances calendaires tant que le calendrier institutionnel, les horaires de service et les jours fériés ne sont pas définis. Le backend ne fabrique donc pas de date d'échéance trompeuse. S3 est fixé à une heure et S4 est immédiat.
- Les routes de consultation et de gestion exigent des permissions serveur. Aucun droit n'est attribué automatiquement aux profils.
- Les changements de statut et les actions correctives vérifient également que l'acteur est le déclarant ou le responsable assigné à l'incident. La vérification CI exige le rôle CI, une affectation au dossier et interdit au propriétaire d'une action de vérifier sa propre action. La revue post-incident exige le rôle CI et l'affectation au dossier.
- La permission `admin.security.incidents.assign` est uniquement inscrite au catalogue : elle n'est attribuée à aucun rôle. L'affectation ne sera opérationnelle qu'après validation de gouvernance et attribution explicite.
- La lecture est filtrée par déclarant ou responsable assigné. En revanche, le périmètre des opérations de gestion (changement de statut et actions correctives) doit encore être aligné sur l'affectation et les missions autorisées ; la seule permission de gestion ne doit pas être accordée avant cette évolution.
- Les opérations de signalement, changement de statut et actions correctives utilisent la journalisation d'audit transactionnelle. Les tests d'intégration PostgreSQL restent nécessaires pour confirmer les rollbacks réels.
- Les alertes SLA, les escalades automatiques, les preuves de clôture vérifiables et la validation indépendante de la réalisation des actions correctives restent à compléter.
- Le module ne constitue pas un dispositif de gestion d'incident prêt pour la production.

## Endpoints

- `POST /api/v1/admin/security/incidents` — signalement par tout administrateur authentifié.
- `GET /api/v1/admin/security/incidents` — consultation avec permission `admin.security.incidents.read`, limitée aux incidents signalés par le compte ou qui lui sont attribués ; `admin.security.incidents.read_all` est une permission transversale distincte, non attribuée.
- `GET /api/v1/admin/security/incidents/:id` — détail avec la même permission.
- `PATCH /api/v1/admin/security/incidents/:id/assignment` — affectation/réaffectation avec permission critique `admin.security.incidents.assign` (non attribuée à ce stade).
- `PATCH /api/v1/admin/security/incidents/:id/status` — évolution avec permission `admin.security.incidents.manage` et contrôle déclarant/responsable assigné.
- `POST /api/v1/admin/security/incidents/:id/actions` et `PATCH /api/v1/admin/security/incidents/:id/actions/:actionId` — gestion des actions correctives avec permission `admin.security.incidents.manage`.
- `POST /api/v1/admin/security/incidents/:id/actions/:actionId/verify` — vérification indépendante par CI avec permission `admin.security.incidents.verify_actions`.
- `POST /api/v1/admin/security/incidents/:id/review` — revue post-incident après résolution, réservée au rôle CI et à la permission `admin.security.incidents.review`.

Toutes les opérations financières de MATA-PAY restent en mode simulation.
