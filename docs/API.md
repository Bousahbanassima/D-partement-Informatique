<!-- Fichier généré par `npm run docs:generer` : ne pas modifier à la main. -->

# API REST

Toutes les routes sont sous `/api`. La description complète au format OpenAPI 3.1 est dans [openapi.json](openapi.json), et servie par l'application sur `/api/openapi.json`.

- **Session** : cookie `infodept_session` (HttpOnly, SameSite=Lax, Secure en HTTPS), obtenu par `POST /api/connexion`.
- **Écritures** : l'en-tête `Origin` doit correspondre à `URL_PUBLIQUE` (protection CSRF).
- **Réponses d'erreur** : `{ "erreur": "…", "champs": { … } }`. 401 non connecté, 403 droit insuffisant, 404 introuvable ou masqué, 409 conflit ou règle métier, 413 envoi trop volumineux, 422 saisie invalide.
- **Formulaire** : les routes marquées ◆ attendent `multipart/form-data` (8 Mo au maximum par pièce).

169 routes et 33 listes.

## Listes

Lecture : `GET /api/listes/{nom}`. Export : `GET /api/listes/{nom}/export/{xlsx|pdf}`. Paramètres communs : `q` (recherche), `page`, `taille`, `tri`, `sens`, `du`, `au`, et les filtres ci-dessous.

| Nom | Contenu | Droits | Filtres |
|---|---|---|---|
| `documents` | Registre des documents | `documents.consulter` | `categorie`, `sens`, `statut`, `confidentialite`, `annee_id` |
| `demandes` | Demandes des étudiants | `demandes.traiter` | `statut`, `type`, `source` |
| `utilisateurs` | Comptes utilisateurs | `utilisateurs.consulter` | `role`, `actif` |
| `audit` | Journal d'audit | `audit.consulter` | `action`, `entite` |
| `annees` | Années universitaires | `referentiels.consulter` |  |
| `semestres` | Semestres | `referentiels.consulter` |  |
| `niveaux` | Niveaux | `referentiels.consulter` |  |
| `specialites` | Spécialités | `referentiels.consulter` |  |
| `promotions` | Promotions | `referentiels.consulter` | `anneeId` |
| `groupes` | Groupes et sous-groupes | `referentiels.consulter` | `promotionId` |
| `modules` | Modules | `referentiels.consulter` | `niveauId`, `specialiteId`, `semestre` |
| `salles` | Salles et amphithéâtres | `referentiels.consulter` | `type` |
| `creneaux` | Créneaux horaires | `referentiels.consulter` |  |
| `feries` | Jours fériés | `referentiels.consulter` |  |
| `etudiants` | Étudiants | `etudiants.consulter`, `etudiants.consulter_siens` | `promotion_id`, `groupe_id`, `niveau`, `specialite`, `statut` |
| `enseignants` | Enseignants | `enseignants.consulter` | `statut`, `grade` |
| `affectations` | Affectations pédagogiques | `charges.consulter` | `semestre_id`, `enseignant_id`, `promotion_id`, `type` |
| `charges` | État des charges pédagogiques | `charges.consulter` | `statut` |
| `absences` | Absences des étudiants | `absences.consulter`, `absences.consulter_siennes` | `justification`, `promotion_id`, `groupe_id`, `module_id`, `type`, `etudiant_id` |
| `bilan_absences` | Bilan des absences par étudiant et module | `absences.consulter`, `absences.consulter_siennes` | `promotion_id`, `groupe_id`, `module_id`, `semestre_id` |
| `alertes` | Alertes d'absences | `justificatifs.traiter` | `etat` |
| `justificatifs` | Justificatifs d'absence | `justificatifs.consulter` | `statut`, `promotion_id`, `etudiant_id` |
| `absences_enseignants` | Absences des enseignants | `absences_ens.consulter` | `statut`, `solution`, `enseignant_id`, `type`, `module_id` |
| `bilan_absences_enseignants` | Bilan des absences par enseignant | `absences_ens.consulter` |  |
| `questionnaires` | Demandes d'explication | `questionnaires.gerer`, `questionnaires.repondre` | `etat` |
| `dossiers` | Dossiers disciplinaires | `discipline.consulter`, `discipline.membre` | `statut`, `nature`, `degre` |
| `signalements` | Mes signalements | `discipline.signaler` |  |
| `evaluations` | Évaluations et examens | `examens.consulter`, `examens.consulter_siennes` | `type`, `statut`, `promotion_id`, `semestre_id`, `module_id` |
| `absences_examens` | Absences aux évaluations | `examens.consulter` | `justification`, `promotion_id`, `type` |
| `deliberations` | Délibérations | `deliberations.gerer`, `deliberations.cloturer` | `etat` |
| `pfe` | Projets de fin d’études | `pfe.consulter`, `pfe.consulter_siens` | `statut`, `promotion_id`, `encadreur_id` |
| `soutenances` | Planning des soutenances | `pfe.consulter`, `pfe.consulter_siens` | `promotion_id` |
| `reunions` | Réunions | `reunions.consulter` | `statut`, `type` |

## absences-enseignants

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/absences-enseignants/miennes` | Ses propres absences | `absences_ens.declarer` |
| GET | `/absences-enseignants/:id` | Absence d'un enseignant et récupérations | `absences_ens.consulter`, `absences_ens.declarer` |
| POST | `/absences-enseignants` ◆ | Déclarer sa propre absence (champs : seanceIds, motif, fichier) | `absences_ens.declarer` |
| POST | `/absences-enseignants/constat` | Signaler une séance non assurée | `absences_ens.constater` |
| POST | `/absences-enseignants/:id/justifier` ◆ | Apporter un motif et une pièce confidentielle (champs : motif, fichier) | `absences_ens.declarer` |
| POST | `/absences-enseignants/:id/decision` | Statuer sur l'absence | `absences_ens.valider` |
| POST | `/absences-enseignants/:id/recuperation` | Proposer une récupération ou un remplacement | `recuperations.proposer` |

## affectations

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/affectations` | Affecter un enseignement | `charges.modifier` |
| PATCH | `/affectations/:id` | Modifier une affectation | `charges.modifier` |
| POST | `/affectations/:id/archiver` | Retirer une affectation | `charges.modifier` |

## alertes

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/alertes/:id/suivi` | Consigner le suivi administratif d'une alerte | `justificatifs.traiter` |

## annees

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/annees` | Créer : année universitaire | `referentiels.modifier` |
| PATCH | `/annees/:id` | Modifier : année universitaire | `referentiels.modifier` |
| POST | `/annees/:id/archiver` | Archiver : année universitaire | `referentiels.archiver` |
| POST | `/annees/:id/restaurer` | Restaurer : année universitaire | `referentiels.archiver` |

## connexion

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/connexion` | Ouvrir une session | public |

## creneaux

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/creneaux` | Créer : créneau | `referentiels.modifier` |
| PATCH | `/creneaux/:id` | Modifier : créneau | `referentiels.modifier` |
| POST | `/creneaux/:id/archiver` | Archiver : créneau | `referentiels.archiver` |
| POST | `/creneaux/:id/restaurer` | Restaurer : créneau | `referentiels.archiver` |

## deconnexion

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/deconnexion` | Fermer la session | public |

## deliberations

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/deliberations` | Préparer une délibération | `deliberations.gerer` |
| GET | `/deliberations/:id` | Tableau de délibération | `deliberations.gerer`, `deliberations.cloturer` |
| PUT | `/deliberations/:id` | Enregistrer les décisions arrêtées par le jury | `deliberations.gerer` |
| POST | `/deliberations/:id/cloturer` | Clôturer une délibération (verrouille les notes du semestre) | `deliberations.cloturer` |

## demandes

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/demandes` | Demander une attestation | `demandes.deposer` |
| POST | `/demandes/:id/traiter` | Faire avancer une demande | `demandes.traiter` |

## discipline

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/discipline` | Signaler un incident (étudiant désigné par son identifiant ou son matricule) | `discipline.signaler` |
| GET | `/discipline/:id` | Dossier complet (consultation journalisée) | `discipline.consulter`, `discipline.membre` |
| POST | `/discipline/:id/ouvrir` | Ouvrir l'instruction : degré, échéance et liste de contrôle | `discipline.instruire` |
| POST | `/discipline/:id/membres` | Désigner une personne habilitée | `discipline.affecter` |
| DELETE | `/discipline/:id/membres/:utilisateur` | Retirer une habilitation | `discipline.affecter` |
| POST | `/discipline/:id/pieces` ◆ | Joindre une pièce (champs : fichier, type, communiquee) | `discipline.instruire` |
| POST | `/discipline/:id/pieces/:piece/communication` | Rendre une pièce accessible ou non à l'étudiant concerné | `discipline.instruire` |
| POST | `/discipline/:id/controles/:controle` | Cocher un point de la liste de contrôle | `discipline.instruire` |
| POST | `/discipline/:id/notes` | Consigner une note d'instruction ou une demande d'information | `discipline.instruire` |
| POST | `/discipline/:id/conseils` | Programmer une séance du conseil | `discipline.instruire` |
| POST | `/discipline/:id/conseils/:conseil/convocation` | Enregistrer l'envoi ou la réception de la convocation | `discipline.instruire` |
| POST | `/discipline/:id/conseils/:conseil/issue` | Séance tenue, reportée ou annulée ; présences et déroulement | `discipline.instruire` |
| POST | `/discipline/:id/decision` | Enregistrer la décision adoptée par le conseil | `discipline.decider` |
| POST | `/discipline/:id/notification` | Enregistrer la notification officielle de la décision à l'étudiant | `discipline.decider` |
| POST | `/discipline/:id/execution` | Suivre l'exécution de la décision | `discipline.instruire` |
| POST | `/discipline/:id/recours` | Statuer sur un recours | `discipline.decider` |
| POST | `/discipline/:id/cloture` | Clôturer le dossier, ou le classer sans suite | `discipline.cloturer` |

## documents

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/documents` ◆ | Enregistrer un document (champs : categorie, titre, sens, correspondant, date, confidentialite, fichier) | `documents.creer` |
| GET | `/documents/:id` | Document et versions | `documents.consulter` |
| PATCH | `/documents/:id` | Modifier les informations d'un document non validé | `documents.creer` |
| POST | `/documents/:id/versions` ◆ | Ajouter une version (champs : fichier, commentaire) | `documents.creer` |
| POST | `/documents/:id/statut` | Valider ou archiver un document | `documents.valider` |

## edt

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/edt` | Emploi du temps (filtres : promotion, groupe, enseignant, salle, module) | `edt.consulter`, `edt.consulter_sien` |
| POST | `/edt/verifier` | Contrôler une séance sans l’enregistrer et proposer des créneaux libres | `edt.modifier` |
| POST | `/edt` | Ajouter une séance (brouillon) | `edt.modifier` |
| PATCH | `/edt/:id` | Modifier une séance ; une séance validée exige un motif et le droit de validation | `edt.modifier` |
| POST | `/edt/:id/retirer` | Retirer une séance de l'emploi du temps | `edt.modifier` |
| GET | `/edt/audit` | Conflits, alertes et séances manquantes | `edt.modifier` |
| POST | `/edt/valider` | Valider l'emploi du temps d'une promotion et créer les séances datées | `edt.valider` |
| GET | `/edt/:id/historique` | Historique d'une séance de l'emploi du temps | `edt.modifier` |
| GET | `/edt/export/:format` | Exporter l'emploi du temps filtré (xlsx ou pdf) | `edt.exporter` |

## enseignants

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/enseignants` | Créer une fiche enseignant | `enseignants.creer` |
| PATCH | `/enseignants/:id` | Modifier une fiche enseignant | `enseignants.modifier` |
| POST | `/enseignants/:id/archiver` | Archiver une fiche enseignant | `enseignants.archiver` |
| POST | `/enseignants/:id/restaurer` | Restaurer une fiche enseignant archivée (le compte reste à réactiver) | `enseignants.archiver` |
| GET | `/enseignants/:id` | Fiche enseignant, affectations et volumes horaires | `enseignants.consulter`, `charges.consulter_sienne` |
| PUT | `/enseignants/:id/indisponibilites` | Définir les créneaux d'indisponibilité | `enseignants.modifier`, `charges.consulter_sienne` |

## etudiants

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/etudiants` | Créer un étudiant et son inscription | `etudiants.creer` |
| GET | `/etudiants/:id` | Dossier étudiant : identité, inscriptions, mouvements | `etudiants.consulter`, `etudiants.consulter_siens` |
| PATCH | `/etudiants/:id` | Modifier l'identité d'un étudiant | `etudiants.modifier` |
| POST | `/etudiants/:id/inscription` | Inscrire, réinscrire, changer de groupe ou de statut | `etudiants.modifier` |
| POST | `/etudiants/:id/archiver` | Archiver un dossier étudiant | `etudiants.archiver` |
| POST | `/etudiants/:id/restaurer` | Restaurer un dossier étudiant archivé (le compte reste à réactiver) | `etudiants.archiver` |
| POST | `/etudiants/import` ◆ | Importer une liste Excel ou CSV (champs : fichier, promotionId, confirmer) | `etudiants.importer` |

## evaluations

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/evaluations` | Programmer une évaluation (contrôle des conflits) | `examens.gerer` |
| PATCH | `/evaluations/:id` | Modifier une évaluation non validée | `examens.gerer` |
| POST | `/evaluations/:id/annuler` | Annuler une évaluation | `examens.gerer` |
| GET | `/evaluations/:id` | Évaluation : salles, surveillants, notes et historique | `examens.consulter`, `examens.consulter_siennes` |
| PUT | `/evaluations/:id/notes` | Saisir les notes d'une évaluation dont on est responsable | `examens.noter_siennes` |
| POST | `/evaluations/:id/valider` | Valider les notes : elles deviennent visibles des étudiants et verrouillées | `examens.valider` |

## feries

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/feries` | Créer : jour férié | `referentiels.modifier` |
| PATCH | `/feries/:id` | Modifier : jour férié | `referentiels.modifier` |
| POST | `/feries/:id/archiver` | Archiver : jour férié | `referentiels.archiver` |
| POST | `/feries/:id/restaurer` | Restaurer : jour férié | `referentiels.archiver` |

## fichiers

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/fichiers/:id` | Télécharger une pièce (droit vérifié à chaque appel, téléchargement journalisé) | tout compte connecté |

## groupes

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/groupes` | Créer : groupe | `referentiels.modifier` |
| PATCH | `/groupes/:id` | Modifier : groupe | `referentiels.modifier` |
| POST | `/groupes/:id/archiver` | Archiver : groupe | `referentiels.archiver` |
| POST | `/groupes/:id/restaurer` | Restaurer : groupe | `referentiels.archiver` |

## justificatifs

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/justificatifs` ◆ | Déposer un justificatif (champs : du, au, motif, commentaire, fichier) | `justificatifs.deposer` |
| GET | `/justificatifs/:id` | Justificatif, absences concernées et historique | `justificatifs.consulter`, `justificatifs.deposer` |
| POST | `/justificatifs/:id/decision` | Accepter, refuser ou demander un complément | `justificatifs.traiter` |
| POST | `/justificatifs/:id/complement` ◆ | Répondre à une demande de complément (champs : commentaire, fichier) | `justificatifs.deposer` |

## listes

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/listes/:nom` | Liste paginée. Paramètres : q, page, taille, tri, sens, du, au et filtres propres à la liste | tout compte connecté |
| GET | `/listes/:nom/export/:format` | Exporter une liste avec les filtres en cours (xlsx ou pdf). Export journalisé | tout compte connecté |

## modeles

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/modeles` | Modèles de documents disponibles | `documents.generer`, `documents.generer_siens`, `modeles.modifier`, `discipline.instruire`, `examens.gerer` |
| POST | `/modeles/:code/generer` | Générer un document officiel rempli (Word, ou PDF si LibreOffice est configuré) | `documents.generer`, `documents.generer_siens`, `discipline.instruire`, `examens.gerer`, `questionnaires.gerer`, `reunions.gerer`, `justificatifs.consulter` |
| GET | `/modeles/:code/fichier` | Télécharger le modèle en vigueur | `modeles.modifier` |
| POST | `/modeles/:code` ◆ | Remplacer un modèle (champ : fichier) après contrôle de ses balises | `modeles.modifier` |
| POST | `/modeles/:code/retablir` | Revenir au modèle d'origine | `modeles.modifier` |

## modules

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/modules` | Créer : module | `referentiels.modifier` |
| PATCH | `/modules/:id` | Modifier : module | `referentiels.modifier` |
| POST | `/modules/:id/archiver` | Archiver : module | `referentiels.archiver` |
| POST | `/modules/:id/restaurer` | Restaurer : module | `referentiels.archiver` |

## moi

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/moi/demandes` | Demandes de l'étudiant connecté | `demandes.deposer` |
| GET | `/moi/absences` | Relevé d'absences et justificatifs de l'étudiant connecté | `justificatifs.deposer` |
| GET | `/moi/dossiers` | Communications officielles adressées à l'étudiant | `justificatifs.deposer` |
| POST | `/moi/dossiers/:id/observations` ◆ | Présenter ses observations (champs : texte, fichier) | `justificatifs.deposer` |
| POST | `/moi/dossiers/:id/recours` ◆ | Former un recours (champs : texte, fichier) | `justificatifs.deposer` |
| GET | `/moi/notes` | Notes validées de l'étudiant connecté | `justificatifs.deposer` |
| GET | `/moi/examens` | Évaluations à venir de l'étudiant connecté | `justificatifs.deposer` |

## mot-de-passe

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/mot-de-passe` | Changer son mot de passe | tout compte connecté |

## niveaux

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/niveaux` | Créer : niveau | `referentiels.modifier` |
| PATCH | `/niveaux/:id` | Modifier : niveau | `referentiels.modifier` |
| POST | `/niveaux/:id/archiver` | Archiver : niveau | `referentiels.archiver` |
| POST | `/niveaux/:id/restaurer` | Restaurer : niveau | `referentiels.archiver` |

## notes

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/notes/:id/correction` | Corriger une note validée (motif obligatoire, historique conservé) | `examens.corriger` |

## notifications

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/notifications` | Ses notifications | tout compte connecté |
| POST | `/notifications/lues` | Marquer des notifications comme lues | tout compte connecté |

## openapi

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/openapi.json` | Description OpenAPI de l'interface | tout compte connecté |

## options

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/options/:type` | Valeurs de liste déroulante | `referentiels.consulter`, `utilisateurs.consulter`, `reunions.consulter`, `discipline.membre` |

## parametres

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/parametres` | Paramètres de la plateforme | `parametres.consulter` |
| PUT | `/parametres/:cle` | Modifier un paramètre (un paramètre réglementaire repasse « à valider ») | `parametres.modifier` |
| POST | `/parametres/:cle/valider` | Valider un paramètre réglementaire | `parametres.valider` |

## pfe

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/pfe` | Proposer un sujet de PFE | `pfe.proposer` |
| GET | `/pfe/:id` | PFE : étudiants, suivi, soutenance et jury | `pfe.consulter`, `pfe.consulter_siens` |
| PATCH | `/pfe/:id` | Modifier un PFE | `pfe.proposer` |
| POST | `/pfe/:id/statut` | Faire avancer un PFE (validation, refus, autorisation de soutenir) | `pfe.gerer`, `pfe.gerer_tout` |
| POST | `/pfe/:id/suivi` | Consigner l'avancement | `pfe.proposer` |
| PUT | `/pfe/:id/soutenance` | Planifier ou déplacer une soutenance (contrôle salle et jury) | `pfe.gerer`, `pfe.gerer_tout` |
| POST | `/pfe/:id/resultat` | Enregistrer le résultat de la soutenance | `pfe.gerer`, `pfe.gerer_tout` |

## portail

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/portail` | État de la liaison avec le portail étudiant | `portail.synchroniser` |
| POST | `/portail/synchroniser` | Importer les nouvelles demandes et les justificatifs du portail étudiant | `portail.synchroniser` |

## presences

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| PATCH | `/presences/:id` | Corriger une présence (motif obligatoire, historique conservé) | `seances.appel`, `absences.corriger` |

## promotions

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/promotions` | Créer : promotion | `referentiels.modifier` |
| PATCH | `/promotions/:id` | Modifier : promotion | `referentiels.modifier` |
| POST | `/promotions/:id/archiver` | Archiver : promotion | `referentiels.archiver` |
| POST | `/promotions/:id/restaurer` | Restaurer : promotion | `referentiels.archiver` |

## questionnaires

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/questionnaires` | Émettre une demande d'explication | `questionnaires.gerer` |
| GET | `/questionnaires/:id` | Demande d'explication (le délai court dès l'ouverture par l'intéressé) | `questionnaires.gerer`, `questionnaires.repondre` |
| POST | `/questionnaires/:id/reponse` | Répondre à une demande d'explication | `questionnaires.repondre` |
| POST | `/questionnaires/:id/avis` | Donner l'avis du responsable direct | `questionnaires.gerer` |

## rapports

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/rapports` | Statistiques du département sur une période | `rapports.consulter` |
| GET | `/rapports/export/:tableau/:format` | Exporter un tableau statistique (xlsx ou pdf) | `rapports.exporter` |

## recherche

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/recherche` | Recherche globale | tout compte connecté |

## recuperations

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/recuperations/:id/decision` | Valider (crée la séance) ou refuser une récupération | `recuperations.valider` |

## resultats

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/resultats` | Tableau des moyennes d'une promotion | `examens.exporter`, `deliberations.gerer` |

## reunions

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/reunions` | Organiser une réunion et convoquer les participants | `reunions.gerer` |
| GET | `/reunions/:id` | Réunion, participants et compte rendu | `reunions.consulter` |
| POST | `/reunions/:id/issue` | Tenue (présences et compte rendu), report ou annulation | `reunions.gerer` |

## roles

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/roles` | Matrice des rôles et permissions | `roles.gerer`, `utilisateurs.consulter` |
| PUT | `/roles/:role` | Remplacer les permissions d'un rôle | `roles.gerer` |

## salles

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/salles` | Créer : salle | `referentiels.modifier` |
| PATCH | `/salles/:id` | Modifier : salle | `referentiels.modifier` |
| POST | `/salles/:id/archiver` | Archiver : salle | `referentiels.archiver` |
| POST | `/salles/:id/restaurer` | Restaurer : salle | `referentiels.archiver` |

## seances

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/seances` | Séances datées sur une période | `seances.consulter`, `seances.appel` |
| GET | `/seances/:id` | Séance et feuille d'appel | `seances.consulter`, `seances.appel` |
| POST | `/seances/:id/appel` | Enregistrer l'appel complet d'une séance | `seances.appel`, `absences.saisir_tout` |

## semestres

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/semestres` | Créer : semestre | `referentiels.modifier` |
| PATCH | `/semestres/:id` | Modifier : semestre | `referentiels.modifier` |
| POST | `/semestres/:id/archiver` | Archiver : semestre | `referentiels.archiver` |
| POST | `/semestres/:id/restaurer` | Restaurer : semestre | `referentiels.archiver` |

## session

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/session` | Utilisateur connecté, rôles et permissions | public |

## specialites

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/specialites` | Créer : spécialité | `referentiels.modifier` |
| PATCH | `/specialites/:id` | Modifier : spécialité | `referentiels.modifier` |
| POST | `/specialites/:id/archiver` | Archiver : spécialité | `referentiels.archiver` |
| POST | `/specialites/:id/restaurer` | Restaurer : spécialité | `referentiels.archiver` |

## tableau-de-bord

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| GET | `/tableau-de-bord` | Tableau de bord selon les droits de l'utilisateur | tout compte connecté |

## utilisateurs

| Méthode | Chemin | Rôle de la route | Droits |
|---|---|---|---|
| POST | `/utilisateurs` | Créer un compte (mot de passe provisoire affiché une seule fois) | `utilisateurs.gerer` |
| PATCH | `/utilisateurs/:id` | Modifier un compte et ses rôles | `utilisateurs.gerer` |
| POST | `/utilisateurs/:id/reinitialiser` | Attribuer un nouveau mot de passe provisoire | `utilisateurs.gerer` |
