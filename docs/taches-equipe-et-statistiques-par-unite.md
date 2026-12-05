# Tâches d'équipe et statistiques par unité

Les tâches peuvent maintenant être personnelles (sans unité) ou rattachées à une unité organisationnelle.

- Une tâche d'équipe ne peut être créée que par un responsable actif de l'unité.
- Le destinataire doit être un membre actif de la même unité.
- La consultation d'équipe ne renvoie que les tâches des unités dont l'acteur est responsable.
- Le changement de statut et l'historique d'une tâche d'équipe sont réservés à son destinataire, son créateur ou un responsable actif de l'unité.
- Les permissions RBAC restent obligatoires; l'appartenance à une unité ne donne pas automatiquement accès à l'API.
- GET /api/v1/admin/tasks/team/summary retourne les statistiques de tâches pour les unités gérées par le responsable, avec une ventilation par administrateur membre : volume total, tâches terminées et répartition par statut.
- La ventilation individuelle est limitée aux membres actifs des unités gérées; aucun résultat d'une autre unité n'est inclus.

Les tâches sans unité restent strictement personnelles. Les statistiques financières ne sont pas concernées.
