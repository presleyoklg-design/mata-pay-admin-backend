# Authentification client — état d'avancement

Branche de travail : `feature/authentification-client`

## Éléments ajoutés

- Modèles Prisma séparés : `CustomerAccount`, `CustomerEmailVerification`, `CustomerSession`.
- Migration SQL : `20261204190000_add_customer_identity`.
- Module NestJS `CustomersModule` enregistré dans `AppModule`.
- Routes : inscription, vérification e-mail, renvoi du code, connexion, profil et déconnexion.
- Garde dédiée `CustomerAuthGuard` pour le profil et la déconnexion.
- Mots de passe hachés avec scrypt et sel individuel.
- Codes de vérification aléatoires à six chiffres, HMAC, expiration de dix minutes, cinq essais maximum, délai de renvoi et plafond quotidien.
- Sessions opaques de douze heures, stockées sous forme d'empreinte SHA-256 et révocables.
- Limitation des échecs de connexion par identifiant et IP avec des compteurs hachés.
- Contrôle de majorité effectué côté serveur ; le client stable transmet désormais la date de naissance et les données de profil lors de l'inscription.
- E-mail transactionnel Brevo avec nom d'expéditeur client distinct. Aucun SMS n'est activé.

## Contrat API

Toutes les routes utilisent le préfixe global `/api/v1`.

- `POST /customers/register` — e-mail, téléphone, nom complet, mot de passe, date de naissance et champs de profil.
- `POST /customers/verify-email` — e-mail et code à six chiffres.
- `POST /customers/resend-verification` — e-mail.
- `POST /customers/login` — e-mail et mot de passe ; retourne un jeton Bearer.
- `GET /customers/me` — exige une session CLIENT valide.
- `POST /customers/logout` — exige une session CLIENT valide et révoque la session.

Les routes publiques sont explicitement exclues de la garde ADMIN globale. Les routes de profil et de déconnexion sont néanmoins protégées par la garde CLIENT dédiée. Les jetons clients ne sont pas acceptés par l'authentification administrateur.

## Configuration requise

Voir `docs/configuration-authentification-client.md` et les variables ajoutées dans `.env.example`. Les secrets Brevo et HMAC doivent être configurés dans les variables privées du backend, jamais dans GitHub ou le code client.

## État des validations et limites

- La branche de fonctionnalité est séparée de `stabilisation-preproduction`.
- La CI GitHub a été activée pour cette branche ; le dernier contrôle observé était encore en cours. Ne pas considérer la compilation, la migration ou les tests comme validés avant une conclusion verte de GitHub Actions.
- La migration n'a pas été appliquée à la base Render de préproduction.
- Aucun déploiement Render n'a été déclenché.
- Aucune inscription client réelle n'est déclarée disponible.
- Les opérations financières restent exclusivement simulées.

## Avant toute activation

1. Obtenir un résultat CI vert (Prisma validate, génération, migration sur PostgreSQL de test, build TypeScript et tests).
2. Corriger toute erreur signalée par la CI.
3. Configurer les variables privées Brevo, HMAC et CORS en préproduction.
4. Sauvegarder la base de préproduction, appliquer la migration, puis tester les six routes avec des comptes de test adultes.
5. Déployer uniquement après vérification de la compatibilité avec la branche de service Render.
