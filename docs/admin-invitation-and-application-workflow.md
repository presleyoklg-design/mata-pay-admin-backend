# MATA-PAY ADMIN — Invitations et candidatures professionnelles

**État : modèle de données initial ajouté. Les routes API, l'envoi des invitations et l'attribution des rôles ne sont pas encore activés.**

## Parcours obligatoire

1. Une personne crée d'abord un compte client ordinaire et confirme les coordonnées exigées.
2. Un responsable habilité émet une invitation nominative vers l'adresse e-mail du compte. Le rôle, le service et le périmètre sont fixés côté serveur par l'émetteur.
3. L'invitation est personnelle, à usage unique et limitée dans le temps. La base conserve uniquement l'empreinte SHA-256 du jeton, jamais le jeton brut.
4. Après acceptation, le titulaire remplit une candidature professionnelle : identité, téléphone de contact, fonction, service, résumé professionnel et références vers les pièces justificatives stockées dans un espace protégé.
5. La candidature passe par une vérification indépendante. Le demandeur, le candidat et le réviseur ne peuvent pas se confondre lorsque cela créerait un conflit d'intérêts.
6. Seule une décision APPROVED, suivie d'une opération serveur contrôlée et auditée, pourra conduire à l'activation du profil et des permissions correspondant exactement à l'invitation.

## Garanties

- Aucun formulaire public de création d'administrateur.
- Aucun choix libre de rôle ou de niveau de privilège par le candidat.
- L'acceptation d'une invitation ne donne aucun droit administratif.
- Une invitation expirée, révoquée ou déjà consommée ne peut pas être réutilisée.
- Une candidature ne peut exister qu'une seule fois par invitation et par compte client.
- Les références de documents sont stockées, pas les fichiers sensibles eux-mêmes.
- Les contrôles d'émetteur, de périmètre, d'approbateur indépendant, de statut et d'expiration devront être refaits côté serveur au moment de chaque transition.
- Les événements d'émission, acceptation, refus, révocation, examen et décision devront être consignés dans l'audit append-only.

## Schéma ajouté

- `AdminInvitation` : adresse ciblée, rôle prédéfini, service, périmètre, empreinte du jeton, expiration, statut et émetteur.
- `AdminApplication` : informations professionnelles, références de pièces, statut, réviseur et décision.
- Les relations relient l'invitation au compte client, au rôle et au compte administrateur émetteur; la candidature au compte client et au réviseur.

## Étapes restantes avant activation

- Implémenter les routes et DTO validés.
- Implémenter l'autorisation d'émission par rôle et périmètre.
- Implémenter l'acceptation sécurisée et la soumission de candidature.
- Implémenter la revue indépendante et les transitions atomiques.
- Relier proprement l'identité client existante au profil administratif sans créer un second compte ni dupliquer le mot de passe.
- Ajouter les notifications e-mail via un fournisseur configuré, sans exposer les jetons dans les journaux.
- Ajouter les tests de sécurité, d'expiration, de réutilisation, de séparation des tâches et de concurrence.

**Important :** cette migration constitue la structure persistante initiale. Elle ne crée pas de compte administrateur et ne confère aucun privilège.
