# MATA-PAY — état de livraison technique
Date du contrôle : 4 décembre 2026

## Décision de livraison

Cette version doit être présentée comme un **prototype fonctionnel en cours de validation**, et non comme un service financier ouvert au public. Les paiements, dépôts, retraits, crédits et soldes restent simulés. Aucune transaction réelle ne doit être effectuée.

## Éléments vérifiés dans les dépôts et les journaux

- Le backend NestJS ADMIN démarre sur Render ; les journaux du 4 décembre 2026 confirment le démarrage de l'application et l'enregistrement des routes d'administration, de gestion des incidents et de comptes clients.
- Les journaux de déploiement du 3 décembre 2026 indiquent que PostgreSQL a été joint, que 20 migrations Prisma ont été détectées et qu'aucune migration ne restait à appliquer.
- Le portail MATA-PAY ADMIN est publié comme site statique Render à partir du dossier `prototype/`.
- Le dépôt client comporte une branche de stabilisation distincte : `stabilisation-pwa-client-2026-12-04`.
- La branche client de stabilisation a été mise à jour pour retirer la dépendance à Textbee et désactiver le choix SMS tant que les routes et le fournisseur SMS centralisé ne sont pas intégrés.

## Points à ne pas présenter comme opérationnels

1. **SMS client :** les journaux du backend ne montrent que les routes `register`, `resend-verification`, `verify-email` et `login`. Les routes `register-phone` et `verify-phone` ne sont pas déclarées dans le démarrage actuellement observé. L'inscription par SMS est donc désactivée dans la branche client de stabilisation ; la vérification par e-mail reste le parcours prévu.
2. **Branche publiée du client :** le service Render `matapay-client-professionnelle` est configuré sur `refont-professionnelle`, tandis que la correction SMS a été commitée sur `stabilisation-pwa-client-2026-12-04`. La configuration du service doit être alignée sur la branche approuvée avant de prétendre que cette correction est visible sur le site publié.
3. **Portail ADMIN :** l'authentification est reliée à l'API, mais plusieurs écrans métier du prototype utilisent encore des données locales de démonstration. Une interface visible ne prouve pas que les opérations correspondantes sont persistées côté serveur.
4. **Permissions :** la matrice des rôles et permissions doit être validée et activée côté serveur avant tout usage opérationnel. Les contrôles de sécurité indépendants restent nécessaires.
5. **Production financière :** le système n'est pas certifié pour conserver des fonds, exécuter des paiements ou octroyer réellement des crédits.

## Actions restantes avant remise

- Aligner explicitement les branches des trois services Render avec les branches de livraison approuvées.
- Effectuer un test navigateur réel sur téléphone : affichage, formulaires, diaporamas, navigation et messages d'erreur.
- Tester un parcours d'inscription e-mail de bout en bout avec une adresse de test et vérifier la réception du code.
- Vérifier la connexion administrateur et le challenge TOTP avec un compte de test autorisé.
- Confirmer le résultat de `GET /api/v1/health` : `readiness: ready` et `database: connected`.
- Faire une sauvegarde contrôlée de la base de démonstration et vérifier la procédure de restauration.
- Faire signer le périmètre de prototype et les limites par le propriétaire.

## Références des environnements observés

- API ADMIN : `https://mata-pay-admin-api-33bj.onrender.com`
- Portail ADMIN : `https://mata-pay-admin-portail.onrender.com`
- Client Render : `https://matapay-client-professionnelle.onrender.com`

Les liens indiquent les adresses configurées ; leur disponibilité et leur contenu doivent être confirmés depuis un navigateur avant une démonstration publique.
