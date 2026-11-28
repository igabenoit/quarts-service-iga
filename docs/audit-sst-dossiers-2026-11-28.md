# Révision SST et dossiers employés — 28 novembre 2026

## Version de départ et conservation

Les deux adresses du magasin sont desservies par le même projet Vercel `quart-service-production`, région `yul1` (Montréal). Déploiement de départ : `dpl_DDukK9AbPWd96zrPskYBPuK5Fhi5`, commit `3dee45c`, branche `codex/portail-formations-production`, PR 92. Le code de cette branche correspond aux fichiers sources du déploiement; comparaison des empreintes, avec vérification des octets Git pour les trois écarts de fins de ligne Windows.

Base partagée horaires/SST : projet Supabase `ebjudimwsftswgaoqtci`, schéma `quart_service`. Coffre RH distinct : projet `ndtwqtcsfnjcddounvqb`, schéma `employee_files_private`. Les deux projets sont au Canada central. Les schémas de répétition et d’essai ne sont pas la production. Cette révision ne change ni les bases, ni les permissions, ni les originaux signés. Les consultations de production ont été en lecture seule; les créations et signatures d’essai utilisent deux bases PGlite temporaires, des personnes fictives et un transport de courriel simulé.

## Problèmes reproduits et corrections

1. Une fiche simple entièrement remplie était refusée à la finalisation parce que le serveur exigeait encore la description supprimée de l’interface. La validation serveur accepte maintenant les cases et signatures sans description libre.
2. Reprendre un brouillon par le portail exigeait un motif réservé aux corrections de fiches terminées. Les deux chemins partagent maintenant la même règle : reprise du brouillon sans motif; correction d’un original terminé avec motif et historique.
3. Les formations historiques et les feuilles papier étaient absentes du suivi principal et du dossier employé. Elles sont maintenant consultables dans les deux modules; les preuves restent rattachées à leur original SST. Les documents et les guides sont contrôlés selon les droits du lecteur.
4. Une formation future était présentée comme « En cours ». Elle est maintenant « Planifiée » dans les deux modules. Sa date future ne permet pas de la finaliser.
5. Les filtres du registre détaillé déclenchaient le gestionnaire du portail parent et remplaçaient l’écran. Les événements sont maintenant limités à leur propre zone. Le retour au portail relit les compteurs.
6. Des réponses lentes pouvaient remplacer une nouvelle section dans Dossiers employés. Les réponses de l’ancienne navigation sont ignorées et un état de chargement accompagne le changement de section. Un double clic ne déclenche qu’une écriture pendant l’opération.
7. Le dossier n’affichait pas les obligations avant un passage dans SST ou le prochain passage automatique. Il déclenche maintenant la même réconciliation à son ouverture, sans envoi de courriel depuis cette lecture.
8. Les volets d’une même fiche répétaient les lignes et les preuves. Ils sont regroupés en une ligne par fiche; les tâches, la date, l’état et l’original restent identiques.
9. Un correctif créé depuis un incident perdait le département et l’employé. Il les reprend maintenant; le dossier d’origine est cliquable depuis le correctif. Les informations principales restent ouvertes lorsqu’aucun original ou rapport détaillé ne les précède.
10. Les filtres utilisaient des états génériques sans rapport avec la section. Ils reprennent maintenant les libellés du type de dossier. Le répertoire SST mène directement aux formations et preuves du dossier employé; ses anciens compteurs partiels ne sont plus présentés comme un total des formations.

## Inventaire et couverture

| Zone parcourue | Fonctions recensées | Vérification |
|---|---|---|
| Accueil SST | Actions courantes, suivis en retard, derniers dossiers | Navigation et listes à l’écran |
| Portail formations | Obligations, départements, recherche, états, invitations, liens individuels, brouillons, signatures, catalogue | HTTP + base, tests de navigateur, rôles direction/gérant/employé |
| Registre équipements | Affectations, guides, procédures, preuves, observations, historique, fiches uniques, finalisation papier | Tests ciblés, filtres et navigation à l’écran, originaux et accès privés |
| Accueil SST et autres formations | Formulaire général, formations consignées, impression | Tests existants de validation, persistance, signatures et impression |
| Répertoire SST / dossiers | Répertoire commun, dossiers historiques, liens croisés | Création depuis Dossiers employés, consultation depuis les deux modules |
| Incidents et enquêtes | Rapport en trois parties, brouillon, correctifs, signatures, regroupement, preuves, courriel, impression | Rapport fictif enregistré et relu après actualisation; aller-retour correctif/incident; tests HTTP et base |
| Premiers soins | PDF vierge remplissable, courriel, classement du registre rempli | Écran et liens recensés; transport et pièces couverts par les tests communs |
| Inspections et suivis | Modèles de grille, saisie d’inspection, supervision, visites, correctifs, échéances | Écrans parcourus; tests d’import, supervision, validation et sauvegarde |
| Documents et équipements | Bibliothèque, appareil, références, prévention, tâches, Sobeys, classement, téléchargement, archivage | Écrans parcourus; tests des fichiers, empreintes, autorisations, déplacements, historique et reprise des dépôts |
| Comité et historique | Calendrier annuel, rencontres, comptes rendus, liens, journal, export | Écrans parcourus; tests calendrier, journal et export |
| Dossiers employés | Création, recherche/département, retour liste, dossier, fichiers, horaire par courriel, preuves SST, impression/export | Création fictive et lecture avec trois rôles; tests HTTP des fichiers, droits et répertoire partagé |
| Embauche et mises à jour | Sept documents d’accueil, lien personnel, rappels, signatures, originaux, modèles et campagnes | Écrans recensés; tests complets du parcours d’accueil, reprise, courriels simulés et PDFs |
| Mesures disciplinaires | Brouillon, PDF, approbation, historique, périmètres | Écran parcouru; suite existante des permissions, versions et pièces |
| Formulaires / rapprochements | Modèles versionnés, publication, formulaires vierges, CSV, matricules ambigus | Écrans parcourus; tests des modèles, signatures et rapprochements |
| Administration RH | Droits, EFVP, registre de confidentialité, politique, impressions | Écrans parcourus en direction; tests des droits et de la conservation; aucune décision organisationnelle modifiée |

Les tests globaux couvrent aussi les horaires, congés, publications, accès employés, notifications et autres fonctions utilisant le même serveur. L’inventaire à l’écran ne signifie pas que chaque combinaison de champs a été saisie manuellement : les scénarios de mutation supplémentaires passent dans les tests HTTP et base isolés.

## Règles d’attribution réellement configurées

Au 28 novembre, quatre règles actives, toutes en charcuterie (département 8), tâche déclenchante « Utilisation » :

- Couteaux · charcuterie.
- Emballeuse manuelle · charcuterie.
- Trancheur automatique DEKO 834EPB STACKER · charcuterie.
- Trancheur manuel Bizerba GSP H 33 · charcuterie.

Délai : sept jours après attribution. Rappels : tous les trois jours après l’échéance. Le catalogue n’a pas d’autres règles obligatoires actives. La fiche unique rassemble les volets couverts par le guide, dont nettoyage et, pour le trancheur automatique, produit déplacé ou coincé. L’attribution n’est jamais une preuve de formation donnée.

L’employé doit être actif, appartenir au département et être identifié comme nouvelle embauche (`onboarding_new`). La création par Dossiers employés positionne ce repère. Le moteur vérifie les obligations lors de la lecture du portail ou du suivi dans le dossier, à l’activation d’une règle et par la tâche planifiée. La contrainte unique règle/employé évite les doubles attributions. Le courriel du dossier d’accueil est prioritaire, avec repli sur celui du répertoire; un courriel manquant n’efface pas l’obligation.

Le gérant doit donner la formation, vérifier la compréhension, cocher les points effectivement transmis et faire signer l’employé et le formateur, ou classer et vérifier l’original papier signé correspondant. Les documents généraux d’embauche suivent leur parcours distinct : la direction choisit et transmet le lien. Aucun nouveau droit d’envoi n’a été accordé aux gérants.

Deux départements donnent accès à l’union des règles admissibles. Un départ désactive les attributions et rappels, sans effacer les preuves. Un transfert retire l’accès de l’ancien département; la direction conserve l’historique. **Règle existante conservée :** un employé historique qui n’est pas identifié « nouvelle embauche » n’est pas automatiquement réinscrit à toutes les formations de son nouveau département. Ce choix d’affaires n’a pas été changé pendant la révision.

## Limites de validation

- Petit écran vérifié à 393 × 852 : portail, fiche, signatures et dossier sans débordement global. Il s’agit d’un navigateur redimensionné, pas d’un appareil iPhone/Safari physique.
- Courriels testés avec transport simulé, erreurs et répétitions; aucun courriel d’essai envoyé à un vrai employé.
- Les originaux PDF et les impressions sont couverts par les tests de génération et de conservation; aucun tirage sur imprimante physique.
- Les ressources externes Sobeys exigent la connexion de l’utilisateur; cette révision ne remplace pas leur contenu ni leur contrôle d’accès.
- Les décisions EFVP, rétention et approbation de politiques restent celles du magasin; aucune validation juridique n’est affirmée.
