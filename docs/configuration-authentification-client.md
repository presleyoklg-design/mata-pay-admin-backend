# Configuration du module d'authentification client

Le module client utilise le fournisseur e-mail transactionnel Brevo déjà retenu pour l'écosystème MATA-PAY. Il n'utilise pas Textbee et ne propose pas de vérification SMS dans cette version.

Variables nécessaires dans l'environnement du backend :

- `BREVO_API_KEY` : clé API privée Brevo.
- `BREVO_SENDER_EMAIL` : adresse expéditrice vérifiée dans Brevo.
- `BREVO_SENDER_NAME` : nom affiché, par exemple `MATA-PAY`.
- `CUSTOMER_EMAIL_VERIFICATION_PEPPER` : secret aléatoire d'au moins 32 caractères, réservé au hachage HMAC des codes clients.
- `CORS_ALLOWED_ORIGINS` : liste séparée par des virgules des origines exactes du client et des portails autorisés.

Ne jamais placer ces secrets dans le dépôt Git, dans le code HTML, dans une capture d'écran ou dans une conversation. Les configurer uniquement dans les variables d'environnement privées du service backend.

Génération locale d'un secret (ne pas partager la valeur) :

```bash
openssl rand -hex 32
```

## Règles de sécurité implémentées

- Inscription réservée aux personnes majeures, contrôlée côté serveur à partir de la date de naissance.
- Mot de passe haché avec scrypt et sel individuel.
- Code e-mail aléatoire à six chiffres, durée de vie de dix minutes, empreinte HMAC et cinq essais maximum.
- Renvoi soumis à un délai minimal et à un plafond quotidien.
- Session client opaque de 12 heures ; seule son empreinte SHA-256 est enregistrée.
- Révocation côté serveur à la déconnexion.
- Limitation des échecs de connexion par identifiant et IP.
- Séparation stricte entre `CustomerAccount` et `AdminAccount`.
- Les routes de profil et de déconnexion sont publiques vis-à-vis de la garde ADMIN globale, mais protégées par la garde CLIENT dédiée.
- Aucune route d'opération financière réelle n'est ajoutée.

## Avant la mise en service

La CI doit valider le schéma Prisma, appliquer les migrations sur sa base de test, générer le client Prisma, compiler le projet et exécuter les tests. En préproduction, configurer les variables ci-dessus, appliquer les migrations après sauvegarde, puis effectuer des tests API réels avant d'activer le parcours.
