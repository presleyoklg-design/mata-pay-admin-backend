# Audit service — intégration future

Le service `AuditService` construit les événements côté serveur et les transmet à un port de stockage append-only (`AuditEventStore`). Il lit d'abord la tête de chaîne, calcule le nouvel événement, puis demande au stockage de l'ajouter uniquement si la tête n'a pas changé.

## Garanties de la couche applicative

- L'identifiant d'événement est généré côté serveur avec un UUID.
- L'horodatage est généré côté serveur en UTC.
- Le hash précédent est lu depuis le stockage, jamais accepté dans les données d'entrée.
- L'ajout utilise une comparaison atomique de la tête attendue.
- Un conflit concurrent ou une erreur de lecture/écriture fait échouer l'opération (fail closed).
- Le service ne fournit aucune méthode de modification ou de suppression.

## Contrat obligatoire de l'adaptateur de stockage

Toute implémentation de `AuditEventStore` doit :
1. Retourner le hash de la dernière entrée validée, ou `null` si le journal est vide.
2. Implémenter `appendIfHeadMatches` dans une transaction atomique ou via compare-and-swap.
3. Refuser les identifiants d'événements dupliqués.
4. Garantir un ordre total des ajouts concurrents.
5. Ne proposer aucune opération applicative d'édition ou de suppression.
6. Appliquer des contrôles d'accès séparés pour l'écriture, la lecture et l'administration du stockage.

## Limite transactionnelle à ne pas masquer

Le port garantit le chaînage du journal, mais ne rend pas encore atomiques une opération métier et son événement d'audit. Avant de raccorder les changements de privilèges, il faudra une transaction de base de données englobant la modification métier et l'écriture d'audit, ou un mécanisme outbox transactionnel équivalent avec reprise et détection des événements manquants.

Le service n'est volontairement pas enregistré dans `AppModule` et aucun adaptateur concret n'est fourni. Il ne peut donc pas encore être appelé par l'application en cours d'exécution. Cette étape prépare le contrat sans inventer une persistance inexistante.
