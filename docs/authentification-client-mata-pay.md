# Authentification MATA-PAY Client — état et périmètre requis

Date : 4 décembre 2026

## Constat vérifié

Le client web sur la branche `stabilisation-pwa-client-2026-12-04` contient déjà un écran d'entrée qui masque l'application tant que la classe `customer-authenticated` n'est pas appliquée. Le parcours client appelle notamment :

- `POST /api/v1/customers/register`
- `POST /api/v1/customers/verify-email`
- `POST /api/v1/customers/resend-verification`
- `POST /api/v1/customers/login`
- `GET /api/v1/customers/me`
- `POST /api/v1/customers/logout`

Le formulaire SMS appelle également des routes `register-phone`, `verify-phone` et `resend-phone-verification`, mais l'option SMS est désactivée dans la branche stable du client.

Le backend vérifié sur `stabilisation-preproduction` expose l'authentification administrateur sous `/api/v1/admin/auth`. Le contrôleur correspondant authentifie des comptes administrateurs. Le schéma Prisma contient `AdminAccount` et `AdminSession`, mais aucun modèle de compte ou de session client n'a été identifié dans le schéma inspecté.

## Conclusion

Le parcours visuel d'accès client ne constitue pas encore une authentification client opérationnelle. Il ne faut pas déclarer l'inscription réelle ou la protection serveur comme terminées tant que les routes client et leur stockage dédié n'existent pas et n'ont pas été testés.

## Travail backend nécessaire

1. Ajouter un domaine client distinct des comptes administrateurs : compte client, statut de vérification, empreinte du mot de passe, dates de création et de modification.
2. Ajouter des sessions client révocables avec jetons aléatoires dont seuls les condensats sont stockés en base.
3. Ajouter l'inscription e-mail, l'envoi et la vérification d'un code à usage unique, limité dans le temps et en nombre d'essais.
4. Ajouter la connexion, la récupération/rotation de session, `GET /customers/me` et la déconnexion.
5. Ajouter une garde d'authentification client côté serveur pour toute route de données client. Ne jamais réutiliser la garde ou les rôles administrateurs pour les clients.
6. Ajouter limitation des tentatives, réponses anti-énumération, validation stricte des entrées, journalisation des événements de sécurité et révocation des sessions.
7. Garder les fonctions d'épargne, de crédit, de carte et de paiement en mode simulation uniquement tant qu'un cadre opérationnel autorisé n'existe pas.

## Travail client nécessaire après disponibilité de l'API

- Garder l'écran d'accès comme seule vue accessible sans session.
- Après connexion réussie, masquer toute action « Créer un compte » et afficher uniquement « Se connecter à un autre compte » et « Se déconnecter » dans l'espace compte.
- À la déconnexion, révoquer la session côté serveur, effacer le jeton en mémoire et revenir à l'écran de connexion.
- Au rechargement, exiger une nouvelle connexion tant qu'un mécanisme de session persistant sécurisé n'a pas été mis en place.
- Ne pas considérer une classe CSS ou un état JavaScript comme une mesure de sécurité : chaque accès aux données doit être vérifié côté serveur.

## Critères d'acceptation

- Visiteur non connecté : aucune page métier ni donnée client accessible.
- Compte non vérifié : connexion refusée.
- Compte vérifié : connexion et accès au seul profil associé.
- Déconnexion : session révoquée et retour à l'écran d'accès.
- Compte connecté : aucune action « Créer un compte » dans l'espace personnel.
- Compte administrateur : authentification et permissions strictement séparées du client.
- Tests automatisés des accès anonymes, des sessions expirées/révoquées, des comptes suspendus et de l'isolation entre deux clients.

## État de livraison

Aucune modification de production n'est effectuée par ce document. La mise en œuvre nécessite le modèle Prisma client, une migration de base, le module API client, la configuration du service d'envoi d'e-mails et des tests de bout en bout avant déploiement.
