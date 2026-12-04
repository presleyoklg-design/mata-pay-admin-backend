# Centre SMS MATA-PAY ADMIN

## Fournisseur retenu pour la phase de test

Textbee est l'adaptateur retenu pour les essais. Le backend utilise son API REST :
- POST /api/v1/gateway/send-sms pour envoyer un SMS ;
- GET /api/v1/gateway/stats pour lire les totaux du compte ;
- GET /api/v1/gateway/devices pour vérifier le téléphone Android enregistré.

Textbee transmet les messages au téléphone Android associé au compte, puis le téléphone les envoie avec sa carte SIM. Le téléphone doit rester alimenté, connecté à Internet et autorisé à envoyer des SMS. Un iPhone ne peut pas servir de passerelle Textbee.

## Configuration serveur

Variables à définir dans l'environnement privé du serveur :
- EMAIL_VERIFICATION_PEPPER : secret aléatoire d'au moins 32 caractères pour hacher les codes de vérification e-mail et SMS ;
- SMS_PROVIDER=textbee
- SMS_MODE=test au départ ; live ouvre l'envoi à tous les numéros validés E.164 après approbation ;
- TEXTBEE_TEST_RECIPIENTS : liste séparée par des virgules de numéros E.164 autorisés à recevoir de vrais SMS pendant les essais ;
- TEXTBEE_API_KEY : clé API privée ;
- TEXTBEE_DEVICE_ID : identifiant du téléphone Android associé ;
- TEXTBEE_BASE_URL=https://api.textbee.dev/api/v1 ;
- TEXTBEE_WEBHOOK_SECRET : secret de signature de l'abonnement webhook Textbee.

Ne jamais enregistrer les identifiants dans Git, le navigateur ou les journaux. Ne jamais transmettre la clé API aux administrateurs via l'interface.

**Important :** SMS_MODE=test n'est pas une simulation. Les numéros autorisés dans TEXTBEE_TEST_RECIPIENTS reçoivent de vrais SMS via la carte SIM Android.

## Inscription client sans adresse e-mail

Les routes ajoutées :
- POST /api/v1/customers/register-phone : crée un compte client sans e-mail, exige la date de naissance (18 ans minimum côté serveur) et déclenche le SMS ;
- POST /api/v1/customers/resend-phone-verification : demande un nouvel envoi contrôlé ;
- POST /api/v1/customers/verify-phone : confirme le code et active le compte ;
- POST /api/v1/customers/login : accepte l'adresse e-mail ou le numéro E.164 comme identifiant.

Le numéro doit être au format international E.164, par exemple +242XXXXXXXXX. Avant l'envoi, le backend vérifie que le téléphone Textbee est activé et que son dernier heartbeat date de moins de deux intervalles prévus. Les codes sont à six chiffres, expirent après dix minutes, sont limités à cinq tentatives et ne sont jamais stockés en clair. Les demandes de renvoi sont limitées à cinq par jour et espacées d'au moins une minute.

L'inscription e-mail existante continue de fonctionner. Le champ e-mail est désormais nullable pour permettre les comptes créés uniquement avec un numéro de téléphone.

## Suivi administratif

- POST /api/v1/webhooks/textbee : réception des événements Textbee après vérification HMAC horodatée, anti-rejeu et déduplication ;
- GET /api/v1/admin/sms/status : statut Textbee, état de la passerelle et compteurs locaux ;
- GET /api/v1/admin/sms/events?limit=50 : événements SMS avec destinataire masqué ;
- GET /api/v1/admin/sms/alerts : alertes opérationnelles ;
- PATCH /api/v1/admin/sms/alerts/:id/acknowledge : prise en compte d'une alerte.

Les rôles SA, DG, ADM, RS, AG, CI, SEC et AC disposent des droits de consultation du statut, des événements et des alertes SMS, après synchronisation du catalogue par le seed. Les permissions de modification restent séparées et ne sont pas attribuées par ce seed. Aucun OTP, contenu de message ou secret fournisseur n'est visible dans le Centre SMS.

Les réponses d'envoi Textbee indiquent une acceptation par le fournisseur, pas une livraison finale. Les événements locaux enregistrent donc le statut ACCEPTED et ne le présentent pas comme une livraison confirmée.

## Abonnement webhook Textbee

Créer l'abonnement depuis le tableau de bord Textbee (Webhooks) avec :
- URL publique HTTPS : https://<domaine-api>/api/v1/webhooks/textbee ;
- événements : MESSAGE_SENT, MESSAGE_DELIVERED, MESSAGE_FAILED et UNKNOWN_STATE ;
- un secret de signature d'au moins 20 caractères.

La valeur du secret configurée dans l'abonnement Textbee doit être exactement la même que TEXTBEE_WEBHOOK_SECRET dans l'environnement privé du backend. Chaque abonnement a son propre secret. Ne pas utiliser la clé API Textbee comme secret webhook.

Le backend vérifie X-Textbee-Signature sur le corps brut, avec HMAC-SHA256 de <timestamp>.<raw body>, une fenêtre de 300 secondes et une comparaison en temps constant. Les doublons sont écartés par idempotencyKey. Textbee ne garantit pas l'ordre des événements : SENT ne peut pas remplacer un état plus avancé ; UNKNOWN_STATE reste provisoire et peut être remplacé par un événement confirmé DELIVERED ou FAILED. Les états finaux DELIVERED et FAILED ne se remplacent pas mutuellement.

Le format officiel Textbee est un objet JSON plat. L'enveloppe commune contient notamment smsId, message, deviceId, webhookSubscriptionId, webhookEvent et idempotencyKey. Les événements sortants ajoutent smsBatchId, status, recipient et, selon le cas, sentAt, deliveredAt, failedAt, errorCode et errorName. MESSAGE_RECEIVED ajoute sender et receivedAt. Le champ message peut contenir un OTP : il n'est jamais enregistré ni journalisé. MESSAGE_RECEIVED est accepté puis ignoré par le suivi de livraison. SMS_STATUS_UPDATED est réservé par Textbee et n'est pas émis actuellement ; le suivi utilise MESSAGE_SENT, MESSAGE_DELIVERED, MESSAGE_FAILED et UNKNOWN_STATE.

Le fournisseur renvoie un smsBatchId. Le parcours actuel envoie un seul destinataire par demande ; les webhooks sont donc rapprochés du seul événement de livraison correspondant à ce lot. Si un futur parcours envoie plusieurs destinataires dans un même lot, il faudra étendre le rapprochement pour suivre chaque smsId/recipient séparément avant d'activer les envois groupés. Les erreurs du fournisseur sont réduites à un code technique stable.

## Migration et activation

1. Installer les dépendances et générer le client Prisma : npm install && npx prisma generate.
2. Valider le schéma : npx prisma validate.
3. Appliquer les migrations : npx prisma migrate deploy.
4. Synchroniser les rôles et droits de lecture SMS : npm run db:seed.
5. Définir les variables Textbee sur l'hébergement, puis vérifier GET /api/v1/admin/sms/status.
6. Garder SMS_MODE=test et renseigner uniquement les numéros de test dans TEXTBEE_TEST_RECIPIENTS ; ces numéros reçoivent de vrais SMS via la SIM. Passer à SMS_MODE=live uniquement après validation opérationnelle et approbation explicite.

## Limites qui restent à traiter avant la production

- Aucun téléphone Android Textbee n'a été enregistré ou vérifié dans ce dépôt.
- Aucun identifiant API Textbee réel n'a été fourni ; aucun SMS réel n'a été envoyé depuis cette intégration.
- L'abonnement webhook doit être créé dans le tableau de bord Textbee et son URL doit être publiquement accessible en HTTPS.
- Le solde et le quota ne sont pas exposés par les compteurs de statistiques ; ils restent affichés comme inconnus.
- Les seuils d'alerte automatiques, la recharge et le fournisseur secondaire de secours ne sont pas encore implémentés.
- Le service d'envoi OTP est appelé par le nouveau parcours téléphone. En mode test, seuls les numéros autorisés reçoivent de vrais SMS ; en mode live, les numéros E.164 valides sont acceptés.

Les SMS sont financés par MATA-PAY selon le forfait du fournisseur et les coûts opérateur de la SIM ; l'utilisateur final n'a pas de paiement SMS à effectuer dans l'application.
