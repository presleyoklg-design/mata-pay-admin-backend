# API des unités organisationnelles

Routes sous /api/v1/admin/organization-units :
- GET : catalogue des unités et membres actifs.
- POST : créer une unité, éventuellement sous une unité parente active.
- PATCH /:id/archive : archiver uniquement sans membre actif ni enfant actif.
- GET /:id/members : consulter les affectations et leur historique.
- POST /:id/members : affecter un membre ou responsable.
- POST /:id/managers : désigner un responsable.
- PATCH /:id/members/:adminId/remove : clôturer une affectation sans effacer l'historique.

Permissions dédiées : admin.org.units.read/create/archive et admin.org.memberships.read/manage/designate_manager. Aucune n'est attribuée automatiquement. L'auto-désignation d'un responsable est interdite; le compte cible doit être actif.

Chaque changement est inscrit dans la chaîne d'audit dans la même transaction. L'appartenance ne donne pas, à elle seule, accès aux données du service. La consultation des tâches d'équipe reste HTTP 501 jusqu'à l'implémentation et aux tests des filtres de périmètre.
