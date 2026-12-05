# Checklist de validation avant ouverture de l'inscription MATA-PAY

## Avant fusion de la branche déployée

- [ ] CI verte : validation Prisma, génération Prisma, migration PostgreSQL de test, compilation, tests HTTP e2e et tests unitaires.
- [ ] Les tests HTTP e2e vérifient le contrat de la route d'inscription et la validation DTO ; ils utilisent un service simulé et ne remplacent pas les tests réels PostgreSQL/Brevo.
- [ ] Revue du diff de migration `20261204120000_add_customer_profile_fields`.
- [ ] Sauvegarde Neon confirmée avant migration de production.
- [ ] Vérifier côté Render les variables privées `DATABASE_URL`, `EMAIL_VERIFICATION_PEPPER`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `CORS_ALLOWED_ORIGINS`.
- [ ] Ne jamais afficher ni copier leurs valeurs dans un chat, une issue ou un commit.
- [ ] Confirmer que l'origine exacte du Client figure dans `CORS_ALLOWED_ORIGINS`.

## Tests fonctionnels après déploiement

1. Contrôler `GET /api/v1/health` : `database=connected`, `readiness=ready`.
2. Créer un compte adulte avec des données de test contrôlées.
3. Vérifier qu'un âge inférieur à 18 ans est refusé côté serveur.
4. Vérifier que le code e-mail est envoyé, expire après 10 minutes et ne peut être utilisé qu'une seule fois.
5. Vérifier que cinq codes erronés bloquent la vérification.
6. Confirmer l'e-mail et vérifier que le compte passe de `PENDING` à `ACTIVE`.
7. Se connecter, appeler `GET /customers/me`, puis se déconnecter.
8. Vérifier que la session est révoquée et que le jeton n'est pas conservé dans le stockage navigateur.
9. Vérifier que l'ADMIN affiche uniquement les indicateurs consolidés si `admin.statistics.read` est accordée.
10. Vérifier qu'un compte sans permission ne peut pas accéder aux statistiques.

## Ce qui reste volontairement désactivé

- Pas d'accès global aux dossiers clients individuels.
- Pas de téléversement de pièces d'identité ou de documents KYC.
- Pas de dépôt, retrait, paiement, transfert, carte réelle ou prêt réel.
- Pas de validation de prêt ni d'activité financière réelle.
- Pas d'ouverture publique tant que la revue de sécurité, les obligations réglementaires et la politique de confidentialité ne sont pas validées.
