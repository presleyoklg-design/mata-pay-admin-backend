# Déploiement de MATA-PAY ADMIN — environnement de prototype

> Cette procédure prépare un environnement de démonstration. Les offres gratuites ne constituent pas une infrastructure adaptée à des opérations financières réelles. Ne jamais y enregistrer de données de clients ou d'opérations financières réelles.

## Architecture retenue

- API NestJS : Render, service Web gratuit, région Frankfurt.
- Base PostgreSQL : Neon, plan Free, projet dédié à MATA-PAY ADMIN.
- Interface : GitHub Pages, déployée séparément depuis le dossier `prototype/`.
- Branche de déploiement : `refonte-professionnelle`.
- Blueprint Render : `render.yaml`.

## Limites à connaître

- Render Free met en veille le service Web après 15 minutes sans trafic. Le premier réveil peut prendre environ une minute.
- Render Free dispose de limites d'heures d'instance, de bande passante et de minutes de build.
- Neon Free prévoit notamment 100 CU-heures par projet et par mois, 1 Go de stockage PostgreSQL par projet et une mise en veille du calcul après 5 minutes d'inactivité.
- Les offres, limites et conditions peuvent changer. Vérifier les pages officielles avant activation.
- Cet environnement est réservé au développement, aux essais et à la démonstration. Il ne doit pas être utilisé pour des comptes clients réels, des dépôts, des prêts ou des paiements.

## Préparation du compte Neon

Un adulte responsable doit créer et gérer le compte du fournisseur.

1. Ouvrir https://neon.com/ et créer un projet avec le plan Free.
2. Nommer le projet `mata-pay-admin-prototype`.
3. Choisir une région européenne proche de Frankfurt si elle est proposée.
4. Créer ou conserver la base PostgreSQL proposée.
5. Depuis le tableau de bord Neon, ouvrir la connexion à la base et copier la chaîne de connexion PostgreSQL **directe** (pas une URL contenant un mot de passe dans un document partagé).
6. Conserver cette chaîne uniquement pour la saisir dans les variables secrètes Render. Ne pas l'envoyer dans un chat, une issue ou un commit.

## Préparation du service Render

1. Ouvrir https://render.com/ et se connecter au compte géré par l'adulte responsable.
2. Choisir la création d'un Blueprint et relier le dépôt GitHub `presleyoklg-design/mata-pay-admin-backend`.
3. Sélectionner la branche `refonte-professionnelle`. Render doit détecter le fichier `render.yaml`.
4. Vérifier que le service `mata-pay-admin-api` est bien sur le plan Free et dans la région Frankfurt.
5. Renseigner les variables secrètes demandées dans le tableau de bord Render :
   - `DATABASE_URL` : chaîne PostgreSQL directe fournie par Neon.
   - `MFA_ENCRYPTION_KEY` : clé aléatoire de 32 octets encodée en base64.
   - `EMAIL_VERIFICATION_PEPPER` : secret aléatoire long, distinct de la clé MFA.
6. Ne pas publier ces valeurs et ne pas les placer dans GitHub.
7. Déclencher le déploiement et consulter les journaux de build et de démarrage.

Les variables Brevo ne sont nécessaires que lorsque l'envoi réel des courriels de vérification sera configuré. Ne pas inventer ni partager de clé API.

## Vérification après déploiement

Lorsque Render affiche le service comme déployé, ouvrir :

`https://<nom-du-service>.onrender.com/api/v1/health`

Le résultat attendu pour que l'API soit prête à recevoir des requêtes est notamment :
- `status: "ok"`
- `readiness: "ready"`
- `database: "connected"`
- `financialMode: "simulation-only"`

Si la base est indisponible, ne pas connecter l'interface. Examiner les journaux Render et vérifier la variable `DATABASE_URL` sans la copier dans un message.

## Sécurité et gouvernance

- Ne créer aucun compte administrateur ou mot de passe par défaut.
- Ne jamais envoyer de secrets ou de mots de passe dans le chat.
- Le provisionnement du premier compte administrateur doit suivre une procédure contrôlée et être fait seulement après validation du déploiement et de la configuration MFA.
- La matrice effective des rôles et permissions doit être approuvée avant d'activer des droits.
- Le prototype d'interface utilise encore du stockage local navigateur : il n'est pas encore connecté à l'API.
- Ne pas utiliser ce déploiement gratuit en production ni pour traiter de l'argent réel.
