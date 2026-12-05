# Compatibilité MATA-PAY Client / ADMIN

## Périmètre vérifié

- Client de référence : dépôt `presleyoklg-design/MATA-PAY-`, branche `stabilisation-pwa-client-2026-12-04`.
- Backend de travail : dépôt `presleyoklg-design/mata-pay-admin-backend`, branche `feature/cash-operations-foundation`.
- Audit effectué par lecture statique des sources GitHub. Aucun test réel dans un navigateur ou sur un téléphone n'est revendiqué.
- Le dépôt et l'interface MATA-PAY Client ne doivent pas être modifiés dans le cadre de ce chantier.

## Correspondances existantes

| Fonction client | Appel client | État côté backend |
|---|---|---|
| Inscription par e-mail | `POST /api/v1/customers/register` | Présent. Le DTO accepte e-mail, nom complet, mot de passe et téléphone facultatif. |
| Vérification e-mail | `POST /api/v1/customers/verify-email` | Présent. Le validateur du code à six chiffres a été corrigé et un test unitaire a été ajouté. |
| Renvoi du code e-mail | `POST /api/v1/customers/resend-verification` | Présent. |
| Connexion e-mail | `POST /api/v1/customers/login` | Présent. |
| Profil connecté | `GET /api/v1/customers/me` | Présent. |
| Mise à jour profil | `PATCH /api/v1/customers/me` | Partiel : nom complet et téléphone uniquement. |
| Déconnexion | `POST /api/v1/customers/logout` | Présent. |

## Écarts bloquants identifiés

### 1. Inscription et vérification par SMS

Le client propose un mode SMS et appelle :
- `POST /api/v1/customers/register-phone`
- `POST /api/v1/customers/verify-phone`
- `POST /api/v1/customers/resend-phone-verification`

Ces trois routes n'existent pas dans le backend actuel. Le modèle client actuel exige aussi une adresse e-mail unique et ne possède pas de vérification téléphonique. Il ne faut pas simuler une vérification SMS : une solution fiable nécessite un fournisseur SMS configuré, des secrets côté serveur, une politique de limitation des tentatives et un modèle d'identité adapté. En attendant, le parcours e-mail est le seul parcours backend réellement pris en charge.

### 2. Données du profil

L'interface client collecte davantage de renseignements (date et lieu de naissance, genre, pays, ville, arrondissement et quartier). L'appel d'inscription observé transmet actuellement seulement e-mail, téléphone, nom complet et mot de passe. Le backend ne conserve pour le moment que ces champs d'identité de base. La photo de profil est explicitement stockée localement dans cette version du prototype.

Ne pas présenter les autres champs comme synchronisés ou conservés côté serveur.

### 3. Épargne et caisse

Le client conserve les opérations, pointages et soldes de démonstration dans le stockage local du navigateur (`matapay-demo-v1`). Aucun appel client observé ne transmet les dépôts, retraits ou pointages au backend.

Le backend possède maintenant les fondations de caisse :
- ouverture et fermeture de caisse ;
- création, confirmation et rejet d'opérations ;
- consultation du solde calculé depuis le journal ;
- écritures comptables append-only et contre-passations.

Ces routes sont des routes d'administration protégées sous `/api/v1/admin/cash`, et non des routes client. Le schéma contient `SavingsAccount`, mais aucun parcours/API de création et d'activation d'un compte d'épargne client n'a été trouvé dans ce chantier. Il manque donc le lien opérationnel entre le compte client, le compte d'épargne, l'agent et la caisse.

### 4. Crédit

Le calculateur et les fiches de crédit visibles dans le client sont des fonctionnalités de démonstration locales. Aucun flux backend de demande, instruction, décision, décaissement ou remboursement de crédit n'a été identifié dans les routes vérifiées. Ne pas présenter le calculateur comme une demande de crédit transmise à l'administration.

### 5. Carte Mobikisi

La carte Mobikisi affichée dans le client est une présentation de démonstration. Aucun service backend d'émission, de gestion ou de paiement par carte n'a été identifié. Elle ne doit pas être présentée comme une carte activée ou utilisable pour payer.

## Correction réalisée sur la branche backend

Le validateur du code e-mail dans `CustomerConfirmEmailDto` avait une expression régulière qui ne reconnaissait pas correctement six chiffres. Elle a été corrigée en `/^\\d{6}$/` et un test unitaire a été ajouté pour accepter six chiffres et refuser les formats invalides.

## Ordre d'intégration recommandé

1. Exécuter CI/build/tests et valider la correction du code e-mail.
2. Stabiliser le parcours client par e-mail sans toucher à l'interface client.
3. Définir et tester le modèle serveur des données de profil nécessaires, avec consentement et minimisation des données.
4. Ajouter un parcours backend explicite de création/activation des comptes d'épargne, puis associer chaque compte au client authentifié.
5. Construire une API client dédiée pour soumettre les demandes de dépôt/retrait ; la validation finale et l'écriture comptable restent réservées aux agents autorisés dans ADMIN.
6. Ajouter les interfaces ADMIN de gestion des caisses et des opérations, puis les tests d'intégration et d'autorisation.
7. Traiter séparément le SMS après choix et configuration d'un fournisseur ; ensuite seulement étudier le crédit et Mobikisi.

## Garde-fous

- Les opérations restent en mode simulation tant que les contrôles, tests, autorisations et obligations réglementaires applicables ne sont pas établis.
- Aucun solde local du navigateur ne doit être importé comme solde comptable officiel.
- Une opération de caisse doit être liée à un client, à un compte d'épargne actif, à une caisse ouverte et à un agent authentifié.
- Le client reste inchangé pendant cette phase.
