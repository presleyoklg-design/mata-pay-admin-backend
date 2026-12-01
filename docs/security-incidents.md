# Module incidents de sécurité

## Fonctionnalités présentes

- Tout administrateur authentifié et actif peut signaler un incident, sans approbation préalable.
- Chaque signalement reçoit une référence unique et est horodaté.
- Les niveaux S1 à S4 et les statuts validés sont stockés en base.
- La liste est limitée à 100 éléments et peut être filtrée par statut. Par défaut, un administrateur ne consulte que les incidents qu'il a signalés, qui lui sont attribués pour traitement ou pour lesquels il est le réviseur CI désigné. Une permission distincte `admin.security.incidents.read_all` est requise pour une consultation transversale ; elle n'est attribuée à aucun profil.
- Les incidents peuvent être affectés ou réaffectés via une route dédiée, protégée par `admin.security.incidents.assign`. Le responsable doit être actif et différent du déclarant ; les incidents clôturés ne sont pas réaffectables.
- Le réviseur indépendant est désigné séparément via `admin.security.incidents.assign_reviewer`. Seuls SEC ou DG disposant de cette permission peuvent désigner un compte actif portant le rôle CI. Le réviseur doit être distinct du déclarant, du responsable opérationnel et de tous les responsables d'actions correctives. Sa désignation ne peut plus être modifiée après réalisation de la revue post-incident. Les affectations et leurs événements d'audit sont transactionnels.
- Un résumé est obligatoire pour passer un incident à « Résolu ».
- Les actions correctives peuvent être créées avec un responsable actif, une échéance facultative et un suivi de statut. Une preuve est obligatoire pour les soumettre à vérification ; seul le profil CI peut les valider indépendamment et les marquer terminées.
- Une revue post-incident est exigée avant la clôture des incidents S3 et S4. Elle est créée après résolution et réservée au profil CI, avec permission dédiée.
- Les signalements et changements de statut alimentent le journal d'audit.

## Limites à traiter avant une exploitation réelle

- Les délais S1 (2 jours ouvrés) et S2 (8 heures ouvrées) ne sont pas convertis en échéances calendaires tant que le calendrier institutionnel, les horaires de service et les jours fériés ne sont pas définis. Le backend ne fabrique donc pas de date d'échéance trompeuse. S3 est fixé à une heure et S4 est immédiat.
- Les routes de consultation et de gestion exigent des permissions serveur. Aucun droit n'est attribué automatiquement aux profils.
- Les changements de statut et les actions correctives sont réservés au déclarant ou au responsable opérationnel. Le réviseur CI dispose d'un accès en lecture au dossier, mais pas des droits de traitement. Seul le réviseur CI expressément désigné peut vérifier les actions correctives et réaliser la revue post-incident ; il ne peut jamais vérifier une action dont il est propriétaire.
- Les permissions `admin.security.incidents.assign` et `admin.security.incidents.assign_reviewer` sont uniquement inscrites au catalogue : elles ne sont attribuées à aucun rôle. Les circuits restent bloqués jusqu'à validation de gouvernance et attribution explicite.
- La lecture est filtrée par déclarant, responsable opérationnel ou réviseur CI désigné. Le réviseur ne reçoit pas pour autant de droits de gestion opérationnelle.
- Les opérations de signalement, changement de statut et actions correctives utilisent la journalisation d'audit transactionnelle. Les tests d'intégration PostgreSQL restent nécessaires pour confirmer les rollbacks réels.
- Le backend détecte les incidents S3/S4 en retard et crée des événements d'escalade internes idempotents. Chaque destinataire SEC/DG actif reçoit désormais une ligne de livraison distincte avec statut, compteur de tentatives, prochaine tentative, horodatage de livraison, accusé de réception, identifiant fournisseur et dernière erreur. Ces lignes sont une file de suivi, pas une preuve d'envoi : aucun courriel, SMS ou push n'est envoyé sans adaptateur fournisseur. Les accusés de réception ne doivent être enregistrés qu'après confirmation réelle du destinataire.
- Un worker autorisé peut réclamer un lot de livraisons via `POST /api/v1/admin/security/incidents/sla/deliveries/claim`, puis enregistrer le résultat confirmé du fournisseur via `POST /api/v1/admin/security/incidents/sla/deliveries/:deliveryId/result`. Les échecs sont relancés avec un délai exponentiel (1, 2, 4, 8 puis 16 minutes) et passent en `DEAD` après cinq tentatives. Le succès fournisseur produit `DELIVERED`, jamais `ACKNOWLEDGED` : seul le destinataire authentifié peut appeler `POST /api/v1/admin/security/incidents/sla/deliveries/:deliveryId/acknowledge`. Le transport réel reste à connecter ; ces routes ne simulent pas une livraison.
- Le traitement est déclenché par `POST /api/v1/admin/security/incidents/sla/process-overdue`, protégé par `admin.security.incidents.sla.process`, permission critique non attribuée. Un ordonnanceur externe devra appeler ce point de manière régulière après validation de gouvernance. La route examine au maximum 500 incidents par passage. La file individuelle de livraison est préparée, mais l'adaptateur de transport, la politique de relance, les accusés de réception et l'escalade séquentielle SEC puis DG restent à intégrer.
- Les S1/S2 restent sans échéance tant que le calendrier ouvré (fuseau, horaires, jours fériés) n'est pas configuré. Les alertes SLA, les escalades automatiques planifiées et les preuves de clôture vérifiables ne sont donc pas encore un dispositif opérationnel complet. Les migrations et tests PostgreSQL devront être exécutés avant toute exploitation.
- Les permissions `admin.security.incidents.sla.dispatch` et `admin.security.incidents.sla.acknowledge` sont ajoutées au catalogue mais ne sont attribuées à aucun rôle. L'identité SYSTEM des événements d'audit doit être vérifiée dans les tests et l'implémentation du service d'audit avant activation.
- Le module ne constitue pas un dispositif de gestion d'incident prêt pour la production.

## Endpoints

- `POST /api/v1/admin/security/incidents` — signalement par tout administrateur authentifié.
- `POST /api/v1/admin/security/incidents/sla/deliveries/claim` et `POST /api/v1/admin/security/incidents/sla/deliveries/:deliveryId/result` — traitement par worker avec permission critique `admin.security.incidents.sla.dispatch` (non attribuée).
- `POST /api/v1/admin/security/incidents/sla/deliveries/:deliveryId/acknowledge` — accusé du destinataire avec `admin.security.incidents.sla.acknowledge` (non attribuée).
- `POST /api/v1/admin/security/incidents/sla/process-overdue` — détection et mise en file des événements de dépassement S3/S4, avec permission critique `admin.security.incidents.sla.process` (non attribuée ; aucun envoi externe).
- `GET /api/v1/admin/security/incidents` — consultation avec permission `admin.security.incidents.read`, limitée aux incidents signalés par le compte, attribués pour traitement ou désignés pour revue CI ; `admin.security.incidents.read_all` est une permission transversale distincte, non attribuée.
- `GET /api/v1/admin/security/incidents/:id` — détail avec la même permission.
- `PATCH /api/v1/admin/security/incidents/:id/assignment` — affectation/réaffectation avec permission critique `admin.security.incidents.assign` (non attribuée à ce stade).
- `PATCH /api/v1/admin/security/incidents/:id/review-assignment` — désignation du réviseur indépendant avec `admin.security.incidents.assign_reviewer` (non attribuée ; acteur SEC ou DG).
- `PATCH /api/v1/admin/security/incidents/:id/status` — évolution avec permission `admin.security.incidents.manage` et contrôle déclarant/responsable assigné.
- `POST /api/v1/admin/security/incidents/:id/actions` et `PATCH /api/v1/admin/security/incidents/:id/actions/:actionId` — gestion des actions correctives avec permission `admin.security.incidents.manage`.
- `POST /api/v1/admin/security/incidents/:id/actions/:actionId/verify` — vérification par le réviseur CI désigné, avec permission `admin.security.incidents.verify_actions`.
- `POST /api/v1/admin/security/incidents/:id/review` — revue post-incident après résolution, réservée au rôle CI et à la permission `admin.security.incidents.review`.

Toutes les opérations financières de MATA-PAY restent en mode simulation.
