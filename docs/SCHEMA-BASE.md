<!-- Fichier généré par `npm run docs:generer` : ne pas modifier à la main. -->

# Schéma de la base de données

PostgreSQL, 66 tables. La source de vérité est `src/server/db/schema.ts` ; les migrations SQL sont dans `drizzle/`. La migration `0001` ajoute les vues `v_promotions` et `v_seances`, ainsi que le déclencheur qui interdit de modifier ou de supprimer une ligne du journal d'audit.

## Relations principales

```mermaid
erDiagram
  enseignants ||--o{ absences_enseignants : ""
  seances ||--o{ absences_enseignants : ""
  semestres ||--o{ affectations : ""
  enseignants ||--o{ affectations : ""
  modules ||--o{ affectations : ""
  promotions ||--o{ affectations : ""
  groupes ||--o{ affectations : ""
  etudiants ||--o{ alertes_absence : ""
  modules ||--o{ alertes_absence : ""
  semestres ||--o{ alertes_absence : ""
  conseils ||--o{ conseil_participants : ""
  dossiers ||--o{ conseils : ""
  dossiers ||--o{ decisions : ""
  deliberations ||--o{ deliberation_decisions : ""
  etudiants ||--o{ deliberation_decisions : ""
  promotions ||--o{ deliberations : ""
  semestres ||--o{ deliberations : ""
  etudiants ||--o{ demandes : ""
  documents ||--o{ document_versions : ""
  annees ||--o{ documents : ""
  dossiers ||--o{ dossier_controles : ""
  dossiers ||--o{ dossier_evenements : ""
  dossiers ||--o{ dossier_membres : ""
  dossiers ||--o{ dossier_pieces : ""
  etudiants ||--o{ dossiers : ""
  semestres ||--o{ edt : ""
  creneaux ||--o{ edt : ""
  modules ||--o{ edt : ""
  promotions ||--o{ edt : ""
  groupes ||--o{ edt : ""
  enseignants ||--o{ edt : ""
  salles ||--o{ edt : ""
  edt ||--o{ edt_historique : ""
  evaluations ||--o{ evaluation_salles : ""
  salles ||--o{ evaluation_salles : ""
  semestres ||--o{ evaluations : ""
  modules ||--o{ evaluations : ""
  promotions ||--o{ evaluations : ""
  groupes ||--o{ evaluations : ""
  enseignants ||--o{ evaluations : ""
  promotions ||--o{ groupes : ""
  enseignants ||--o{ indisponibilites : ""
  creneaux ||--o{ indisponibilites : ""
  etudiants ||--o{ inscriptions : ""
  annees ||--o{ inscriptions : ""
  promotions ||--o{ inscriptions : ""
  groupes ||--o{ inscriptions : ""
  soutenances ||--o{ jurys : ""
  enseignants ||--o{ jurys : ""
  justificatifs ||--o{ justificatif_historique : ""
  etudiants ||--o{ justificatifs : ""
  niveaux ||--o{ modules : ""
  specialites ||--o{ modules : ""
  enseignants ||--o{ modules : ""
  inscriptions ||--o{ mouvements_groupe : ""
  groupes ||--o{ mouvements_groupe : ""
  notes ||--o{ note_historique : ""
  evaluations ||--o{ notes : ""
  etudiants ||--o{ notes : ""
  dossiers ||--o{ observations_etudiant : ""
  promotions ||--o{ pfe : ""
  enseignants ||--o{ pfe : ""
  pfe ||--o{ pfe_etudiants : ""
  etudiants ||--o{ pfe_etudiants : ""
  pfe ||--o{ pfe_suivis : ""
  presences ||--o{ presence_corrections : ""
  seances ||--o{ presences : ""
  etudiants ||--o{ presences : ""
  justificatifs ||--o{ presences : ""
  annees ||--o{ promotions : ""
  niveaux ||--o{ promotions : ""
  specialites ||--o{ promotions : ""
  enseignants ||--o{ questionnaires : ""
  dossiers ||--o{ recours : ""
  absences_enseignants ||--o{ recuperations : ""
  creneaux ||--o{ recuperations : ""
  salles ||--o{ recuperations : ""
  enseignants ||--o{ recuperations : ""
  seances ||--o{ recuperations : ""
  reunions ||--o{ reunion_participants : ""
  specialites ||--o{ reunions : ""
  roles ||--o{ role_permissions : ""
  permissions ||--o{ role_permissions : ""
  edt ||--o{ seances : ""
  creneaux ||--o{ seances : ""
  modules ||--o{ seances : ""
  promotions ||--o{ seances : ""
  groupes ||--o{ seances : ""
  enseignants ||--o{ seances : ""
  salles ||--o{ seances : ""
  annees ||--o{ semestres : ""
  pfe ||--o{ soutenances : ""
  salles ||--o{ soutenances : ""
  enseignants ||--o{ specialites : ""
  evaluations ||--o{ surveillances : ""
  enseignants ||--o{ surveillances : ""
  salles ||--o{ surveillances : ""
  roles ||--o{ utilisateur_roles : ""
  etudiants ||--o{ utilisateurs : ""
  enseignants ||--o{ utilisateurs : ""
```

Les liens vers `utilisateurs` (auteur d'une action) et `fichiers` (pièces jointes) sont omis du schéma pour le garder lisible ; ils figurent dans les tableaux.

## Tables

### absences_enseignants

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `enseignant_id` | integer | oui | enseignants |
| `seance_id` | integer | oui | seances |
| `prevue` | boolean | oui |  |
| `origine` | text | oui |  |
| `statut` | statut_absence_ens | oui |  |
| `motif_confidentiel` | text |  |  |
| `fichier_id` | uuid |  | fichiers |
| `pieces_anterieures` | jsonb | oui |  |
| `decisions_anterieures` | jsonb | oui |  |
| `signale_par` | integer | oui | utilisateurs |
| `signale_le` | timestamp with time zone | oui |  |
| `decide_par` | integer |  | utilisateurs |
| `decide_le` | timestamp with time zone |  |  |
| `decision_motif` | text |  |  |

### affectations

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `semestre_id` | integer | oui | semestres |
| `enseignant_id` | integer | oui | enseignants |
| `module_id` | integer | oui | modules |
| `type` | type_seance | oui |  |
| `promotion_id` | integer | oui | promotions |
| `groupe_id` | integer |  | groupes |
| `seances_semaine` | integer | oui |  |
| `archive_le` | timestamp with time zone |  |  |
| `cree_le` | timestamp with time zone | oui |  |

### alertes_absence

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `etudiant_id` | integer | oui | etudiants |
| `module_id` | integer | oui | modules |
| `semestre_id` | integer | oui | semestres |
| `seuil` | integer | oui |  |
| `nombre` | integer | oui |  |
| `le` | timestamp with time zone | oui |  |
| `suivi_par` | integer |  | utilisateurs |
| `suivi_le` | timestamp with time zone |  |  |
| `suivi` | text |  |  |

### annees

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `libelle` | text | oui |  |
| `debut` | date | oui |  |
| `fin` | date | oui |  |
| `active` | boolean | oui |  |
| `archive_le` | timestamp with time zone |  |  |

### audit

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `le` | timestamp with time zone | oui |  |
| `utilisateur_id` | integer |  | utilisateurs |
| `action` | text | oui |  |
| `entite` | text | oui |  |
| `entite_id` | text |  |  |
| `details` | jsonb |  |  |
| `confidentiel` | boolean | oui |  |
| `ip` | text |  |  |

### compteurs

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `cle` | text | oui |  |
| `valeur` | integer | oui |  |

### conseil_participants

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `conseil_id` | integer | oui | conseils |
| `utilisateur_id` | integer | oui | utilisateurs |
| `present` | boolean |  |  |
| `motif` | text |  |  |

### conseils

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `dossier_id` | integer | oui | dossiers |
| `date` | date | oui |  |
| `heure` | time | oui |  |
| `lieu` | text | oui |  |
| `ordre_du_jour` | text | oui |  |
| `statut` | statut_reunion | oui |  |
| `motif_report` | text |  |  |
| `convocation_envoyee_le` | date |  |  |
| `convocation_recue_le` | date |  |  |
| `mode_envoi` | text |  |  |
| `deroulement` | text |  |  |

### creneaux

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `ordre` | integer | oui |  |
| `debut` | time | oui |  |
| `fin` | time | oui |  |
| `archive_le` | timestamp with time zone |  |  |

### decisions

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `dossier_id` | integer | oui | dossiers |
| `mesure` | text | oui |  |
| `motifs` | text | oui |  |
| `date` | date | oui |  |
| `autorite` | text | oui |  |
| `enregistre_par` | integer | oui | utilisateurs |
| `enregistre_le` | timestamp with time zone | oui |  |
| `notifiee_le` | date |  |  |
| `execution` | execution_mesure | oui |  |
| `execution_le` | date |  |  |

### deliberation_decisions

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `deliberation_id` | integer | oui | deliberations |
| `etudiant_id` | integer | oui | etudiants |
| `moyenne` | numeric(4, 2) |  |  |
| `decision` | text | oui |  |
| `observation` | text |  |  |

### deliberations

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `promotion_id` | integer | oui | promotions |
| `semestre_id` | integer | oui | semestres |
| `rattrapage` | boolean | oui |  |
| `date` | date | oui |  |
| `observations` | text |  |  |
| `cloturee_le` | timestamp with time zone |  |  |
| `cloturee_par` | integer |  | utilisateurs |

### demandes

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `code` | text | oui |  |
| `etudiant_id` | integer | oui | etudiants |
| `type` | text | oui |  |
| `precisions` | text |  |  |
| `statut` | statut_demande | oui |  |
| `source` | text | oui |  |
| `reponse` | text |  |  |
| `traite_par` | integer |  | utilisateurs |
| `traite_le` | timestamp with time zone |  |  |
| `cree_le` | timestamp with time zone | oui |  |

### document_versions

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `document_id` | integer | oui | documents |
| `numero` | integer | oui |  |
| `fichier_id` | uuid | oui | fichiers |
| `commentaire` | text |  |  |
| `par` | integer | oui | utilisateurs |
| `le` | timestamp with time zone | oui |  |

### documents

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `reference` | text | oui |  |
| `categorie` | text | oui |  |
| `titre` | text | oui |  |
| `sens` | sens_document | oui |  |
| `correspondant` | text |  |  |
| `date` | date | oui |  |
| `annee_id` | integer | oui | annees |
| `confidentialite` | confidentialite | oui |  |
| `statut` | statut_document | oui |  |
| `a_archiver_le` | date |  |  |
| `cree_par` | integer | oui | utilisateurs |
| `cree_le` | timestamp with time zone | oui |  |
| `valide_par` | integer |  | utilisateurs |
| `valide_le` | timestamp with time zone |  |  |

### dossier_controles

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `dossier_id` | integer | oui | dossiers |
| `libelle` | text | oui |  |
| `fait` | boolean | oui |  |
| `par` | integer |  | utilisateurs |
| `le` | timestamp with time zone |  |  |

### dossier_evenements

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `dossier_id` | integer | oui | dossiers |
| `type` | text | oui |  |
| `detail` | text | oui |  |
| `par` | integer |  | utilisateurs |
| `le` | timestamp with time zone | oui |  |

### dossier_membres

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `dossier_id` | integer | oui | dossiers |
| `utilisateur_id` | integer | oui | utilisateurs |
| `role` | text | oui |  |
| `le` | timestamp with time zone | oui |  |

### dossier_pieces

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `dossier_id` | integer | oui | dossiers |
| `fichier_id` | uuid | oui | fichiers |
| `type` | text | oui |  |
| `communiquee` | boolean | oui |  |
| `par` | integer | oui | utilisateurs |
| `le` | timestamp with time zone | oui |  |

### dossiers

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `reference` | text | oui |  |
| `etudiant_id` | integer | oui | etudiants |
| `date_incident` | date | oui |  |
| `heure_incident` | time |  |  |
| `lieu` | text |  |  |
| `activite` | text |  |  |
| `nature` | nature_faits | oui |  |
| `nature_autre` | text |  |  |
| `description` | text | oui |  |
| `degre` | integer |  |  |
| `statut` | statut_dossier | oui |  |
| `declarant_id` | integer | oui | utilisateurs |
| `echeance` | date |  |  |
| `motif_classement` | text |  |  |
| `cree_le` | timestamp with time zone | oui |  |
| `clos_le` | timestamp with time zone |  |  |

### edt

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `semestre_id` | integer | oui | semestres |
| `jour` | integer | oui |  |
| `creneau_id` | integer | oui | creneaux |
| `module_id` | integer | oui | modules |
| `type` | type_seance | oui |  |
| `promotion_id` | integer | oui | promotions |
| `groupe_id` | integer |  | groupes |
| `enseignant_id` | integer | oui | enseignants |
| `salle_id` | integer |  | salles |
| `en_ligne` | boolean | oui |  |
| `statut` | statut_edt | oui |  |
| `valide_du` | date |  |  |
| `archive_le` | timestamp with time zone |  |  |
| `cree_le` | timestamp with time zone | oui |  |

### edt_historique

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `edt_id` | integer | oui | edt |
| `avant` | jsonb |  |  |
| `apres` | jsonb |  |  |
| `motif` | text | oui |  |
| `par` | integer | oui | utilisateurs |
| `le` | timestamp with time zone | oui |  |

### enseignants

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `matricule` | text | oui |  |
| `nom` | text | oui |  |
| `prenom` | text | oui |  |
| `nom_ar` | text |  |  |
| `prenom_ar` | text |  |  |
| `grade` | text | oui |  |
| `specialite` | text |  |  |
| `statut` | statut_enseignant | oui |  |
| `email` | text |  |  |
| `telephone` | text |  |  |
| `charge_statutaire` | numeric(5, 2) |  |  |
| `archive_le` | timestamp with time zone |  |  |
| `cree_le` | timestamp with time zone | oui |  |

### etudiants

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `matricule` | text | oui |  |
| `nom` | text | oui |  |
| `prenom` | text | oui |  |
| `nom_ar` | text |  |  |
| `prenom_ar` | text |  |  |
| `date_naissance` | date |  |  |
| `lieu_naissance` | text |  |  |
| `email` | text |  |  |
| `telephone` | text |  |  |
| `archive_le` | timestamp with time zone |  |  |
| `cree_le` | timestamp with time zone | oui |  |

### evaluation_salles

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `evaluation_id` | integer | oui | evaluations |
| `salle_id` | integer | oui | salles |

### evaluations

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `semestre_id` | integer | oui | semestres |
| `module_id` | integer | oui | modules |
| `promotion_id` | integer | oui | promotions |
| `groupe_id` | integer |  | groupes |
| `type` | type_evaluation | oui |  |
| `date` | date | oui |  |
| `debut` | time | oui |  |
| `fin` | time | oui |  |
| `poids` | numeric(4, 2) | oui |  |
| `responsable_id` | integer | oui | enseignants |
| `statut` | statut_evaluation | oui |  |
| `validee_par` | integer |  | utilisateurs |
| `validee_le` | timestamp with time zone |  |  |

### fichiers

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | uuid | oui |  |
| `nom` | text | oui |  |
| `mime` | text | oui |  |
| `taille` | integer | oui |  |
| `sha256` | text | oui |  |
| `contexte` | text | oui |  |
| `depose_par` | integer |  | utilisateurs |
| `depose_le` | timestamp with time zone | oui |  |

### groupes

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `promotion_id` | integer | oui | promotions |
| `code` | text | oui |  |
| `parent_id` | integer |  | groupes |
| `capacite` | integer | oui |  |
| `archive_le` | timestamp with time zone |  |  |

### indisponibilites

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `enseignant_id` | integer | oui | enseignants |
| `jour` | integer | oui |  |
| `creneau_id` | integer | oui | creneaux |
| `motif` | text |  |  |

### inscriptions

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `etudiant_id` | integer | oui | etudiants |
| `annee_id` | integer | oui | annees |
| `promotion_id` | integer | oui | promotions |
| `groupe_id` | integer |  | groupes |
| `statut` | statut_inscription | oui |  |
| `cree_le` | timestamp with time zone | oui |  |

### jours_feries

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `date` | date | oui |  |
| `libelle` | text | oui |  |
| `archive_le` | timestamp with time zone |  |  |

### jurys

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `soutenance_id` | integer | oui | soutenances |
| `enseignant_id` | integer | oui | enseignants |
| `role` | role_jury | oui |  |

### justificatif_historique

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `justificatif_id` | integer | oui | justificatifs |
| `statut` | statut_justificatif | oui |  |
| `motif` | text |  |  |
| `par` | integer |  | utilisateurs |
| `le` | timestamp with time zone | oui |  |

### justificatifs

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `etudiant_id` | integer | oui | etudiants |
| `du` | date | oui |  |
| `au` | date | oui |  |
| `motif` | text | oui |  |
| `commentaire` | text |  |  |
| `fichier_id` | uuid |  | fichiers |
| `statut` | statut_justificatif | oui |  |
| `hors_delai` | boolean | oui |  |
| `motif_decision` | text |  |  |
| `traite_par` | integer |  | utilisateurs |
| `traite_le` | timestamp with time zone |  |  |
| `depose_le` | timestamp with time zone | oui |  |
| `code_portail` | text |  |  |
| `pieces_anterieures` | jsonb | oui |  |

### modeles_personnalises

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `code` | text | oui |  |
| `numero` | integer | oui |  |
| `fichier_id` | uuid | oui | fichiers |
| `actif` | boolean | oui |  |
| `par` | integer | oui | utilisateurs |
| `le` | timestamp with time zone | oui |  |

### modules

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `code` | text | oui |  |
| `intitule` | text | oui |  |
| `niveau_id` | integer | oui | niveaux |
| `specialite_id` | integer | oui | specialites |
| `semestre` | integer | oui |  |
| `coefficient` | numeric(4, 1) | oui |  |
| `credits` | integer | oui |  |
| `nb_cours` | integer | oui |  |
| `nb_td` | integer | oui |  |
| `nb_tp` | integer | oui |  |
| `langue` | text | oui |  |
| `responsable_id` | integer |  | enseignants |
| `archive_le` | timestamp with time zone |  |  |

### mouvements_groupe

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `inscription_id` | integer | oui | inscriptions |
| `ancien_groupe_id` | integer |  | groupes |
| `nouveau_groupe_id` | integer |  | groupes |
| `motif` | text | oui |  |
| `par` | integer | oui | utilisateurs |
| `le` | timestamp with time zone | oui |  |

### niveaux

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `code` | text | oui |  |
| `libelle` | text | oui |  |
| `cycle` | cycle | oui |  |
| `ordre` | integer | oui |  |
| `archive_le` | timestamp with time zone |  |  |

### note_historique

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `note_id` | integer | oui | notes |
| `ancienne` | jsonb | oui |  |
| `nouvelle` | jsonb | oui |  |
| `motif` | text |  |  |
| `apres_validation` | boolean | oui |  |
| `par` | integer | oui | utilisateurs |
| `le` | timestamp with time zone | oui |  |

### notes

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `evaluation_id` | integer | oui | evaluations |
| `etudiant_id` | integer | oui | etudiants |
| `valeur` | numeric(4, 2) |  |  |
| `absent` | boolean | oui |  |
| `justification` | etat_justification |  |  |
| `saisi_par` | integer | oui | utilisateurs |
| `saisi_le` | timestamp with time zone | oui |  |

### notifications

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `utilisateur_id` | integer | oui | utilisateurs |
| `type` | text | oui |  |
| `titre` | text | oui |  |
| `corps` | text | oui |  |
| `lien` | text |  |  |
| `cree_le` | timestamp with time zone | oui |  |
| `lue_le` | timestamp with time zone |  |  |
| `courriel_le` | timestamp with time zone |  |  |
| `courriel_essais` | integer | oui |  |

### observations_etudiant

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `dossier_id` | integer | oui | dossiers |
| `texte` | text | oui |  |
| `fichier_id` | uuid |  | fichiers |
| `le` | timestamp with time zone | oui |  |

### parametres

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `cle` | text | oui |  |
| `valeur` | jsonb | oui |  |
| `libelle` | text | oui |  |
| `description` | text | oui |  |
| `reglementaire` | boolean | oui |  |
| `valide_par` | integer |  | utilisateurs |
| `valide_le` | timestamp with time zone |  |  |

### permissions

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `code` | text | oui |  |
| `module` | text | oui |  |
| `libelle` | text | oui |  |

### pfe

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `promotion_id` | integer | oui | promotions |
| `sujet` | text | oui |  |
| `description` | text |  |  |
| `encadreur_id` | integer | oui | enseignants |
| `co_encadreur` | text |  |  |
| `langue` | text | oui |  |
| `organisme` | text |  |  |
| `statut` | statut_pfe | oui |  |
| `avancement` | integer | oui |  |
| `archive_le` | timestamp with time zone |  |  |
| `cree_le` | timestamp with time zone | oui |  |

### pfe_etudiants

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `pfe_id` | integer | oui | pfe |
| `etudiant_id` | integer | oui | etudiants |

### pfe_suivis

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `pfe_id` | integer | oui | pfe |
| `avancement` | integer | oui |  |
| `commentaire` | text | oui |  |
| `par` | integer | oui | utilisateurs |
| `le` | timestamp with time zone | oui |  |

### presence_corrections

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `presence_id` | integer | oui | presences |
| `ancien` | statut_presence | oui |  |
| `nouveau` | statut_presence | oui |  |
| `motif` | text | oui |  |
| `par` | integer | oui | utilisateurs |
| `le` | timestamp with time zone | oui |  |

### presences

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `seance_id` | integer | oui | seances |
| `etudiant_id` | integer | oui | etudiants |
| `statut` | statut_presence | oui |  |
| `justification` | etat_justification |  |  |
| `justificatif_id` | integer |  | justificatifs |
| `saisi_par` | integer | oui | utilisateurs |
| `saisi_le` | timestamp with time zone | oui |  |

### promotions

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `annee_id` | integer | oui | annees |
| `niveau_id` | integer | oui | niveaux |
| `specialite_id` | integer | oui | specialites |
| `archive_le` | timestamp with time zone |  |  |

### questionnaires

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `numero` | text | oui |  |
| `enseignant_id` | integer | oui | enseignants |
| `objet` | text | oui |  |
| `emis_le` | timestamp with time zone | oui |  |
| `emis_par` | integer | oui | utilisateurs |
| `remis_le` | timestamp with time zone |  |  |
| `echeance` | timestamp with time zone |  |  |
| `reponse` | text |  |  |
| `repondu_le` | timestamp with time zone |  |  |
| `avis_responsable` | text |  |  |
| `avis_le` | timestamp with time zone |  |  |

### recours

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `dossier_id` | integer | oui | dossiers |
| `texte` | text | oui |  |
| `fichier_id` | uuid |  | fichiers |
| `statut` | statut_recours | oui |  |
| `depose_le` | timestamp with time zone | oui |  |
| `reponse` | text |  |  |
| `traite_par` | integer |  | utilisateurs |
| `traite_le` | timestamp with time zone |  |  |

### recuperations

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `absence_id` | integer | oui | absences_enseignants |
| `nature` | nature_seance | oui |  |
| `date` | date | oui |  |
| `creneau_id` | integer | oui | creneaux |
| `salle_id` | integer |  | salles |
| `enseignant_id` | integer | oui | enseignants |
| `statut` | statut_recup | oui |  |
| `seance_id` | integer |  | seances |
| `propose_par` | integer | oui | utilisateurs |
| `propose_le` | timestamp with time zone | oui |  |
| `decide_par` | integer |  | utilisateurs |
| `decide_le` | timestamp with time zone |  |  |
| `motif` | text |  |  |

### reunion_participants

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `reunion_id` | integer | oui | reunions |
| `utilisateur_id` | integer | oui | utilisateurs |
| `present` | boolean |  |  |
| `motif` | text |  |  |

### reunions

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `titre` | text | oui |  |
| `type` | text | oui |  |
| `specialite_id` | integer |  | specialites |
| `date` | date | oui |  |
| `heure` | time | oui |  |
| `lieu` | text | oui |  |
| `ordre_du_jour` | text | oui |  |
| `statut` | statut_reunion | oui |  |
| `compte_rendu` | text |  |  |
| `organisateur_id` | integer | oui | utilisateurs |
| `cree_le` | timestamp with time zone | oui |  |

### role_permissions

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `role` | text | oui | roles |
| `permission` | text | oui | permissions |

### roles

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `code` | text | oui |  |
| `libelle` | text | oui |  |
| `description` | text | oui |  |

### salles

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `code` | text | oui |  |
| `type` | type_salle | oui |  |
| `capacite` | integer | oui |  |
| `partagee` | boolean | oui |  |
| `archive_le` | timestamp with time zone |  |  |

### seances

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `edt_id` | integer |  | edt |
| `date` | date | oui |  |
| `creneau_id` | integer | oui | creneaux |
| `module_id` | integer | oui | modules |
| `type` | type_seance | oui |  |
| `promotion_id` | integer | oui | promotions |
| `groupe_id` | integer |  | groupes |
| `enseignant_id` | integer | oui | enseignants |
| `salle_id` | integer |  | salles |
| `statut` | statut_seance | oui |  |
| `nature` | nature_seance | oui |  |
| `appel_le` | timestamp with time zone |  |  |
| `appel_par` | integer |  | utilisateurs |
| `observation` | text |  |  |

### semestres

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `annee_id` | integer | oui | annees |
| `numero` | integer | oui |  |
| `debut` | date | oui |  |
| `fin` | date | oui |  |
| `actif` | boolean | oui |  |
| `archive_le` | timestamp with time zone |  |  |
| `fin_cours` | date |  |  |

### sessions

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `empreinte` | text | oui |  |
| `utilisateur_id` | integer | oui | utilisateurs |
| `cree_le` | timestamp with time zone | oui |  |
| `vue_le` | timestamp with time zone | oui |  |
| `expire_le` | timestamp with time zone | oui |  |
| `ip` | text |  |  |
| `agent` | text |  |  |

### soutenances

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `pfe_id` | integer | oui | pfe |
| `date` | date | oui |  |
| `debut` | time | oui |  |
| `fin` | time | oui |  |
| `salle_id` | integer | oui | salles |
| `note` | numeric(4, 2) |  |  |
| `observations` | text |  |  |

### specialites

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `code` | text | oui |  |
| `intitule` | text | oui |  |
| `intitule_ar` | text |  |  |
| `cycle` | cycle | oui |  |
| `responsable_id` | integer |  | enseignants |
| `archive_le` | timestamp with time zone |  |  |

### surveillances

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `evaluation_id` | integer | oui | evaluations |
| `enseignant_id` | integer | oui | enseignants |
| `salle_id` | integer | oui | salles |

### utilisateur_roles

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `utilisateur_id` | integer | oui | utilisateurs |
| `role` | text | oui | roles |

### utilisateurs

| Colonne | Type | Obligatoire | Référence |
|---|---|:-:|---|
| `id` | integer | oui |  |
| `email` | text | oui |  |
| `mot_de_passe` | text | oui |  |
| `nom` | text | oui |  |
| `prenom` | text | oui |  |
| `actif` | boolean | oui |  |
| `doit_changer_mdp` | boolean | oui |  |
| `echecs` | integer | oui |  |
| `verrouille_jusqua` | timestamp with time zone |  |  |
| `derniere_connexion` | timestamp with time zone |  |  |
| `etudiant_id` | integer |  | etudiants |
| `enseignant_id` | integer |  | enseignants |
| `cree_le` | timestamp with time zone | oui |  |
