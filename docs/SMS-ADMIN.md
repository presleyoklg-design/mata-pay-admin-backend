# Centre SMS MATA-PAY ADMIN

## Fonctionnalités livrées dans cette branche

- `GET /api/v1/admin/sms/status` : état du service et compteurs calculés depuis PostgreSQL.
- `GET /api/v1/admin/sms/events?limit=50` : derniers événements de livraison, avec destinataire masqué et sans contenu SMS/OTP.
- `GET /api/v1/admin/sms/alerts` : alertes opérationnelles ouvertes et traitées.
- `PATCH /api/v1/admin/sms/alerts/:id/acknowledge` : prise en compte d'une alerte, protégée par permission et journalisée.
- Les consultations sensibles et accusés de prise en compte sont écrits dans la chaîne d'audit.
- Les rôles administratifs SA, DG, ADM, RS, AG, CI, SEC et AC reçoivent, au lancement du seed, les permissions de lecture du statut et des événements SMS.
- La permission de modification des alertes et celle de configuration du fournisseur restent distinctes et ne sont pas attribuées automatiquement.
- Les modèles PostgreSQL stockent uniquement les métadonnées nécessaires. Aucun code OTP ni contenu de message n'est stocké ou retourné.

## Migration et synchronisation

1. Installer les dépendances et générer le client Prisma : `npm ci && npx prisma generate`.
2. Appliquer la migration : `npx prisma migrate deploy`.
3. Synchroniser le catalogue et les permissions de lecture : `npm run db:seed`.

Le seed conserve les rôles et autres permissions existants ; il ajoute uniquement les deux droits de lecture SMS aux huit profils établis.

## Limites restantes — aucune intégration SMS réelle

Aucun fournisseur n'est encore sélectionné ou connecté. Les variables `SMS_PROVIDER`, `SMS_API_KEY` et `SMS_SENDER_ID` ne constituent pas à elles seules un adaptateur fonctionnel. Il n'y a pas encore :
- d'envoi réel de SMS ;
- de réception authentifiée des callbacks fournisseur ;
- de création automatique des événements de livraison ;
- de lecture du solde ou du quota fournisseur ;
- de seuils automatiques d'alerte, de recharge ou de bascule vers un fournisseur secondaire.

Les compteurs reflètent donc uniquement les événements réellement présents dans la base, et peuvent rester à zéro tant que l'adaptateur n'est pas branché. Aucun chiffre fictif n'est affiché.

## Sécurité

- Les secrets fournisseur restent côté serveur et ne sont jamais renvoyés par l'API.
- Les OTP et les corps des SMS ne doivent jamais être persistés dans ces tables.
- Les destinataires sont masqués avant insertion.
- Les permissions d'administration du fournisseur restent réservées à un processus de validation renforcée.
- Les opérations de lecture et de prise en compte sont auditées.

## Prochaine étape de production

Choisir un fournisseur prenant en charge les SMS OTP vers le Congo-Brazzaville, puis développer son adaptateur (envoi, statut, solde, signature des callbacks), les seuils d'alerte, et le basculement vers un second fournisseur. Cette étape nécessite les identifiants fournisseur et un environnement de test ; elle ne peut pas être déclarée opérationnelle avant un test de livraison réel.
