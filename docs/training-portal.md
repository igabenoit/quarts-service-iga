# Portail des formations SST

Le lien existant `/sst#equipment_training` ouvre le suivi des travailleurs. La direction retrouve le registre complet derrière « Registre détaillé ». Les gérants utilisent le même lien, avec uniquement les travailleurs et formations de leurs départements actuels. Les droits des autres sections SST restent ceux de la version existante.

## Mise en service

1. Dans le catalogue, la direction définit les formations obligatoires à partir des fiches de référence existantes : équipement, tâche, département, délai et fréquence des rappels. Les valeurs proposées sont 7 jours et un rappel tous les 3 jours; elles sont modifiables avant l'enregistrement. Aucune obligation n'est inventée au déploiement.
2. Activer une règle attribue cette formation aux travailleurs actifs du département marqués `onboarding_new`. Cela inclut les nouvelles embauches déjà enregistrées avant l'activation. Les travailleurs historiques non marqués ne sont pas inscrits automatiquement. La synchronisation s'effectue aussi chaque minute, sans visite du portail.
3. Vérifier l'adresse du travailleur et le courriel du gérant pour les retards. Une adresse absente apparaît dans le suivi. « Courriel / renouveler le lien » change le destinataire, révoque les anciens liens et programme une nouvelle invitation.
4. Le gérant remplit la fiche et recueille la signature du formateur, puis enregistre le brouillon. Le travailleur consulte les faits consignés et ajoute uniquement sa propre signature par son lien individuel. Les deux signatures peuvent également être recueillies sur place par le formulaire existant.

Les formulaires existants sont réutilisés par identité de travailleur, équipement et tâche. Aucune preuve historique ni signature n'est générée par l'attribution. Les résultats pratiques restent distincts de l'état « Terminée » du formulaire. L'accueil général SST reste dans le parcours d'embauche et est accessible depuis le catalogue.

## Courriels

Réutilise `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (ou `RESEND_FROM` / `EMAIL_FROM`), `SESSION_SECRET` et `PUBLIC_BASE_URL` (ou `RENDER_EXTERNAL_URL`). Sans configuration, aucun courriel n'est envoyé et le portail l'indique.

Une invitation est envoyée après attribution si une adresse est disponible. Le premier rappel est programmé après l'échéance, puis selon la fréquence de la règle. Le gérant reçoit un lien de connexion au suivi, jamais le lien individuel du travailleur. Les fiches terminées, les départs, les changements de département, les équipements archivés et les règles suspendues arrêtent les envois. Une erreur est réessayée après une heure, avec la même clé d'idempotence du fournisseur.

Les liens individuels utilisent un HMAC, sont transmis dans le fragment de l'URL, expirent après 30 jours et sont révocables par renouvellement. Le serveur revalide l'affectation et la version de la fiche lors de la signature. Les appels ne permettent pas au travailleur de modifier les observations ou la signature du formateur.

## Données et vérification

Deux nouvelles tables : `sst_training_rules` et `sst_training_assignments`. Les formulaires restent dans l'historique immuable `sst_training_entries`. La sauvegarde SST inclut les règles et affectations. Pas de nouvelle dépendance.

Tests avec base locale isolée, adresses fictives et envoi simulé :

```sh
node --test --test-concurrency=1 test/training-portal.test.js test/equipment-training.test.js test/training-form-ui.test.js test/manager-access.test.js test/sst.test.js test/onboarding-case.test.js
node scripts/check.mjs
```

La refonte générale des autres sections SST est une étape ultérieure. Ce changement porte sur le portail de formations et son accès par les gérants.

## Exécution sur Vercel

La construction vérifie la base privée et son marqueur existant avant de créer les deux tables de façon additive et idempotente. Aucun changement aux dossiers existants. Le planificateur `quart-periodique` exécute la réconciliation et les courriels chaque minute; aucun minuteur persistant ne démarre dans les fonctions Web Vercel.
