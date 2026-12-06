# MATA-PAY ADMIN — compte temporaire de test

## Objectif

Permettre au développeur de vérifier l'authentification et les écrans administratifs sans utiliser le compte du propriétaire et sans créer le premier compte SA.

Ce compte est temporaire, distinct des huit rôles métier et du rôle SA. Il ne doit jamais être présenté comme un compte de production ni être utilisé pour des opérations financières réelles.

## Prérequis non négociable : environnement isolé

Le compte de test ne doit pas être créé dans la base Neon `production` utilisée par l'API de production.

Avant d'ajouter une procédure exécutable, créer et vérifier :
1. une branche/base Neon de test distincte de `production` ;
2. une API Render de préproduction connectée exclusivement à cette base ;
3. une URL d'administration de préproduction distincte de l'URL de production ;
4. un environnement GitHub protégé `mata-pay-admin-test`, avec les secrets propres à la préproduction listés ci-dessous.

Ne jamais réutiliser le secret `DATABASE_URL` de l'environnement de provisionnement SA ou de l'API de production pour ce compte.

## Secrets à configurer dans GitHub\n\nDans `Settings > Environments > mata-pay-admin-test`, créer uniquement ces secrets :\n- `DATABASE_URL` : chaîne de connexion de la base Neon `mata_pay_admin_test` du projet `mata-pay-admin-test` ; ne jamais utiliser la base de production.\n- `MFA_ENCRYPTION_KEY` : clé de chiffrement dédiée à la préproduction, distincte de toutes les clés de production.\n- `MATA_PAY_TEST_IDENTIFIER` : identifiant professionnel temporaire choisi pour le compte de test.\n- `MATA_PAY_TEST_INITIAL_PASSWORD` : mot de passe initial temporaire, fort, unique et jamais partagé dans la conversation.\n\nNe pas ajouter ces valeurs dans les fichiers du dépôt. Le workflow utilise l'environnement protégé et exige une confirmation manuelle.\n\n## Droits prévus

Le rôle technique temporaire `TEST` sera créé hors du catalogue des huit rôles métier. Il ne sera jamais un alias du rôle `SA`.

Attributions initiales strictement limitées :
- `admin.profile.read` : consulter son propre profil ;
- `admin.sa.overview.read` : consulter les indicateurs agrégés du tableau de bord technique déjà protégé par cette permission.

Aucune autre permission ne sera attribuée. En particulier, aucun accès à :
- la création, la suspension ou la gestion d'autres comptes ;
- l'attribution ou au retrait de rôles et permissions ;
- la configuration de sécurité ou la gestion des secrets ;
- la consultation de dossiers individuels ;
- la gestion des caisses, opérations ou écritures financières.

Le mode financier doit rester `simulation-only`.

## Création et sécurité

La future procédure de provisionnement devra :
- être déclenchée manuellement depuis GitHub Actions ;
- être limitée à la branche de travail et à l'environnement protégé de test ;
- lire uniquement les secrets propres à la préproduction ;
- exiger une confirmation explicite dédiée au compte TEST ;
- imposer un mot de passe initial fort et la 2FA ;
- créer le compte et ses deux seules permissions dans une transaction sérialisable ;
- refuser tout doublon de compte TEST ;
- écrire un événement d'audit sans consigner de secret.

Aucun mot de passe, secret MFA, code TOTP ou code de récupération ne doit être envoyé dans une conversation ou ajouté au dépôt.

## Fin des tests

Une procédure séparée devra désactiver le compte TEST, révoquer ses sessions et journaliser l'action. La désactivation sera effectuée avant la remise du système.

Le compte SA du propriétaire sera provisionné séparément, dans l'environnement de production, uniquement au moment de la remise officielle et avec des identifiants choisis par le propriétaire.

## Limites fonctionnelles connues

À ce stade, le catalogue de permissions ne constitue pas une matrice d'autorisations opérationnelle : les permissions ne sont pas automatiquement attribuées aux rôles. Le répertoire global des comptes est volontairement désactivé et les écrans de prototype ne sont pas tous reliés aux endpoints backend.

Par conséquent, ce compte TEST permettra d'abord de valider la connexion, la 2FA, le profil personnel et le tableau de bord technique agrégé. Il ne donnera pas artificiellement accès à des modules qui ne sont pas encore autorisés ou connectés.
