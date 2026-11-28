# MATA-PAY ADMIN — Matrice de référence des permissions

**Statut : proposition technique de travail — non activée et à valider par la gouvernance.**

Ce document transforme les limites des huit profils administratifs en une première matrice exploitable pour la conception. Il ne constitue ni une attribution effective de droits, ni une décision définitive sur les pouvoirs qui restent à arbitrer.

## 1. Légende

- **Oui (périmètre)** : capacité envisageable uniquement dans le périmètre explicitement attribué et avec une permission serveur.
- **Demande** : le rôle peut soumettre une demande ; il ne l'approuve pas et ne l'exécute pas automatiquement.
- **Conditionnel** : action exceptionnelle soumise à justification, contrôle renforcé et journalisation ; les validations précises restent à formaliser.
- **Lecture seule** : consultation autorisée pour une mission déterminée ; aucune modification des données contrôlées.
- **Non par défaut** : aucune permission accordée par défaut. Une éventuelle exception doit être décidée et documentée séparément.

## 2. Matrice initiale par capacité

| Capacité | SA | DG | ADM | RS | AG | CI | SEC | AC |
|---|---|---|---|---|---|---|---|---|
| Consulter le tableau de bord global | Conditionnel | Oui | Non par défaut | Non par défaut | Non par défaut | Selon audit | Selon mission | Non par défaut |
| Consulter les statistiques consolidées | Conditionnel | Oui | Périmètre | Service | Non par défaut | Selon audit | Selon incident | Non par défaut |
| Consulter les comptes administratifs | Conditionnel | Conditionnel | Périmètre | Service | Propre compte | Lecture seule, audit | Besoin sécurité | Besoin clientèle autorisé |
| Demander la création d'un compte | Conditionnel | Conditionnel | Périmètre | Demande | Non par défaut | Non par défaut | Non par défaut | Non par défaut |
| Créer un compte ordinaire | Conditionnel | Autorisation stratégique | Périmètre | Non | Non | Non | Non | Non |
| Modifier un compte ordinaire | Conditionnel | Autorisation stratégique | Périmètre | Demande | Ses données non sensibles | Non | Données nécessaires à l'incident | Ses données non sensibles |
| Suspendre un compte | Conditionnel | Décision stratégique | Périmètre, procédure ordinaire | Demande | Non | Non | Mesure préventive de sécurité | Non |
| Demander une réactivation | Conditionnel | Décision stratégique | Périmètre | Demande | Son propre compte | Recommandation/contrôle | Après vérification sécurité | Son propre compte |
| Exécuter une réactivation | Conditionnel | Selon circuit approuvé | Périmètre, selon motif | Non | Non | Non | Selon vérification et circuit | Non |
| Attribuer/modifier les rôles | Conditionnel, contrôle renforcé | Autorisation selon circuit | Non par défaut | Non | Non | Non | Non par défaut | Non |
| Modifier les permissions système | Conditionnel, contrôle renforcé | Non par défaut | Non | Non | Non | Non | Paramètres sécurité seulement | Non |
| Consulter les journaux d'audit | Selon nécessité | Selon nécessité | Périmètre autorisé | Non par défaut | Non | Lecture seule indépendante | Journaux sécurité nécessaires | Non |
| Modifier/supprimer les preuves d'audit | Non | Non | Non | Non | Non | Non | Non | Non |
| Traiter un incident de sécurité | Support technique conditionnel | Supervision | Coopération limitée | Signalement | Signalement | Contrôle indépendant | Oui, périmètre sécurité | Signalement |
| Consulter des données clientèle | Non par défaut | Sur justification | Non par défaut | Besoin de service | Non par défaut | Selon mandat d'audit | Besoin sécurité | Besoin professionnel autorisé |

**Important :** les cellules « conditionnel », « selon circuit », « selon audit » et « besoin autorisé » ne sont pas des autorisations implicites. Elles exigent une permission dédiée, une justification et, si nécessaire, une approbation indépendante.

## 3. Règles transversales obligatoires

1. **Refus par défaut** : toute permission absente, inconnue, expirée ou non vérifiée entraîne un refus.
2. **Contrôle côté serveur** : les rôles, permissions et périmètres sont chargés depuis une source de confiance côté backend. Les valeurs envoyées par le navigateur ou l'application mobile ne font jamais foi.
3. **Moindre privilège** : un compte ne reçoit que les permissions nécessaires à sa fonction.
4. **Périmètre explicite** : les droits ADM et RS sont limités à leur périmètre organisationnel enregistré.
5. **Séparation des tâches** : aucun agent ne peut approuver sa propre demande de création, d'élévation de privilèges ou d'opération sensible.
6. **Indépendance du CI** : le CI consulte les éléments autorisés en lecture seule et ne modifie ni comptes, ni permissions, ni preuves.
7. **Intervention SEC** : les mesures préventives de sécurité sont motivées, limitées au nécessaire, horodatées et auditées après intervention.
8. **Traçabilité** : toute attribution ou révocation de permission, suspension, réactivation et action privilégiée produit un événement d'audit non modifiable par l'acteur concerné.
9. **Pas de privilège implicite** : le titre SA ou DG ne donne pas automatiquement accès à toutes les données métier.
10. **Pas de droits financiers dans cette matrice** : les modules financiers et leurs circuits de validation restent hors périmètre de cette première étape.

## 4. Points à arbitrer avant toute activation

- Le périmètre exact des statistiques consultables par ADM et RS.
- Les actions que DG peut autoriser directement et celles qui nécessitent une seconde validation.
- Les circonstances et la durée des accès exceptionnels SA.
- Le circuit précis de réactivation selon le motif : administratif, sécurité ou décision stratégique.
- Les permissions AC exactes sur les dossiers clientèle et les données personnelles.
- La correspondance entre chaque rôle et les niveaux de privilège P1 à P4. Aucun niveau n'est attribué ici.
- Les droits de chaque rôle sur les douze services administratifs et leurs éventuels sous-périmètres.

## 5. Conséquence technique

Cette matrice reste documentaire. Elle ne doit pas être utilisée comme seed de permissions ni branchée sur les guards de production avant validation formelle. La prochaine implémentation devra définir un catalogue de permissions atomiques, des périmètres organisationnels, des règles d'approbation et des tests négatifs démontrant qu'un rôle ne peut pas dépasser ses droits.

Les transactions et portefeuilles du prototype MATA-PAY restent simulés. Ce document n'autorise aucun mouvement de fonds réels.
