# GO Service dans le parcours d’accueil

Les nouvelles embauches actives (`onboarding_new`) reçoivent un parcours obligatoire GO Service lorsqu’elles ouvrent leur portail, lorsque la direction ouvre les dossiers ou consulte leur fiche. La seule présence de documents administratifs chez un employé ancien ne déclenche pas d’attribution. Les parcours GO Service déjà attribués restent visibles et obligatoires. Le module utilise les tables privées `training_lists`, `training_plans` et `training_events` existantes, sans migration.

- Service : « Formation GO Service - Rayon du Service »; autres départements : « Formation GO Service ».
- Échéance du dossier d’accueil si déjà définie, sinon sept jours. Les échéances existantes ne sont pas remplacées.
- Un parcours GO Service existant est repris, même terminé, sans réécriture des statuts, preuves, notes ou événements. La reconnaissance repose sur le type Campus et le titre exact, pas sur le nom de l’employé.
- Un verrou transactionnel par employé et les identifiants stables évitent les attributions concurrentes en double.
- Les employés inactifs ne reçoivent pas de nouvelle attribution. Les droits du dossier et le lien d’accueil individuel protègent l’accès; la page d’aide publique ne contient aucun identifiant personnel ni mot de passe.
- La lecture ou l’attribution automatique ne prépare aucun courriel. La préparation des accès et leur envoi conservent le processus existant réservé à la direction.
- Le statut Campus reste confirmé par la gestion dans le suivi existant. Il n’y a pas de synchronisation automatique avec Sobeys et aucune signature de formulaire n’est assimilée à une formation terminée.

La carte « GO Service · Campus Sobeys » se trouve dans la fiche employé et dans son lien personnel d’accueil. Elle ouvre Campus, le guide illustré et, pour la gestion, le parcours exact permettant de déposer une preuve et mettre le suivi à jour. Le guide est `/campus-guide/go-service.html` (`?rayon=service` pour le Service).

Vérification : test intégré `test/go-service-onboarding.test.js` sur deux bases PGlite isolées; attribution sans matricule, ancien parcours terminé, rechargements concurrents, droits gérant, lien personnel, révocation, guide, confirmation et redémarrage. Aucun courriel réel ni dossier réel utilisés dans les tests.

La direction dispose du bouton Envoyer la procédure par courriel directement dans la carte GO Service. Il ouvre la préparation existante des accès Campus, sans envoyer automatiquement. Le dossier et le parcours affichent séparément l’état du courriel destiné à cet employé (les tests sont exclus) et le résultat de la formation. Envoi confirmé signifie accepté par le fournisseur, pas lu. Le résultat Campus reste validé par la gestion avec date et preuve; aucune synchronisation automatique Sobeys n’est revendiquée.
