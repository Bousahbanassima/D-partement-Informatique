CREATE TYPE "public"."confidentialite" AS ENUM('interne', 'restreint', 'confidentiel');--> statement-breakpoint
CREATE TYPE "public"."cycle" AS ENUM('licence', 'master', 'ingenieur');--> statement-breakpoint
CREATE TYPE "public"."etat_justification" AS ENUM('non_justifiee', 'en_attente', 'justifiee');--> statement-breakpoint
CREATE TYPE "public"."execution_mesure" AS ENUM('a_executer', 'en_cours', 'executee', 'suspendue', 'annulee');--> statement-breakpoint
CREATE TYPE "public"."nature_faits" AS ENUM('tentative_fraude', 'fraude', 'perturbation', 'insubordination', 'violence', 'degradation', 'manquement', 'autre');--> statement-breakpoint
CREATE TYPE "public"."nature_seance" AS ENUM('normale', 'recuperation', 'remplacement', 'ponctuelle');--> statement-breakpoint
CREATE TYPE "public"."role_jury" AS ENUM('president', 'examinateur', 'encadreur', 'invite');--> statement-breakpoint
CREATE TYPE "public"."sens_document" AS ENUM('entrant', 'sortant', 'interne');--> statement-breakpoint
CREATE TYPE "public"."statut_absence_ens" AS ENUM('declaree', 'constatee', 'en_verification', 'justifiee', 'non_justifiee');--> statement-breakpoint
CREATE TYPE "public"."statut_demande" AS ENUM('recue', 'en_cours', 'prete', 'refusee');--> statement-breakpoint
CREATE TYPE "public"."statut_document" AS ENUM('brouillon', 'valide', 'archive');--> statement-breakpoint
CREATE TYPE "public"."statut_dossier" AS ENUM('signale', 'instruction', 'convoque', 'decide', 'notifie', 'recours', 'clos', 'classe');--> statement-breakpoint
CREATE TYPE "public"."statut_edt" AS ENUM('brouillon', 'valide');--> statement-breakpoint
CREATE TYPE "public"."statut_enseignant" AS ENUM('permanent', 'vacataire');--> statement-breakpoint
CREATE TYPE "public"."statut_evaluation" AS ENUM('planifiee', 'validee', 'annulee');--> statement-breakpoint
CREATE TYPE "public"."statut_inscription" AS ENUM('inscrit', 'redoublant', 'conge', 'abandon', 'exclu', 'diplome');--> statement-breakpoint
CREATE TYPE "public"."statut_justificatif" AS ENUM('en_attente', 'complement', 'accepte', 'refuse');--> statement-breakpoint
CREATE TYPE "public"."statut_pfe" AS ENUM('propose', 'valide', 'en_cours', 'pret', 'soutenu', 'refuse');--> statement-breakpoint
CREATE TYPE "public"."statut_presence" AS ENUM('present', 'absent', 'retard');--> statement-breakpoint
CREATE TYPE "public"."statut_recours" AS ENUM('depose', 'recevable', 'accepte', 'rejete');--> statement-breakpoint
CREATE TYPE "public"."statut_recup" AS ENUM('proposee', 'validee', 'refusee', 'effectuee');--> statement-breakpoint
CREATE TYPE "public"."statut_reunion" AS ENUM('planifiee', 'tenue', 'reportee', 'annulee');--> statement-breakpoint
CREATE TYPE "public"."statut_seance" AS ENUM('programmee', 'effectuee', 'non_assuree', 'annulee', 'reportee');--> statement-breakpoint
CREATE TYPE "public"."type_evaluation" AS ENUM('CC', 'TP', 'EXAMEN', 'RATTRAPAGE');--> statement-breakpoint
CREATE TYPE "public"."type_salle" AS ENUM('AMPHI', 'TD', 'TP');--> statement-breakpoint
CREATE TYPE "public"."type_seance" AS ENUM('COURS', 'TD', 'TP');--> statement-breakpoint
CREATE TABLE "absences_enseignants" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "absences_enseignants_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"enseignant_id" integer NOT NULL,
	"seance_id" integer NOT NULL,
	"prevue" boolean DEFAULT false NOT NULL,
	"origine" text NOT NULL,
	"statut" "statut_absence_ens" NOT NULL,
	"motif_confidentiel" text,
	"fichier_id" uuid,
	"signale_par" integer NOT NULL,
	"signale_le" timestamp with time zone DEFAULT now() NOT NULL,
	"decide_par" integer,
	"decide_le" timestamp with time zone,
	"decision_motif" text,
	CONSTRAINT "absences_enseignants_seanceId_unique" UNIQUE("seance_id"),
	CONSTRAINT "absence_ens_origine" CHECK ("absences_enseignants"."origine" in ('declaree', 'constatee'))
);
--> statement-breakpoint
CREATE TABLE "affectations" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "affectations_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"semestre_id" integer NOT NULL,
	"enseignant_id" integer NOT NULL,
	"module_id" integer NOT NULL,
	"type" "type_seance" NOT NULL,
	"promotion_id" integer NOT NULL,
	"groupe_id" integer,
	"seances_semaine" integer DEFAULT 1 NOT NULL,
	"archive_le" timestamp with time zone,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "affectation_unique" UNIQUE NULLS NOT DISTINCT("semestre_id","enseignant_id","module_id","type","promotion_id","groupe_id"),
	CONSTRAINT "affectation_seances" CHECK ("affectations"."seances_semaine" between 1 and 10)
);
--> statement-breakpoint
CREATE TABLE "alertes_absence" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "alertes_absence_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"etudiant_id" integer NOT NULL,
	"module_id" integer NOT NULL,
	"semestre_id" integer NOT NULL,
	"seuil" integer NOT NULL,
	"nombre" integer NOT NULL,
	"le" timestamp with time zone DEFAULT now() NOT NULL,
	"suivi_par" integer,
	"suivi_le" timestamp with time zone,
	"suivi" text,
	CONSTRAINT "alertes_absence_etudiantId_moduleId_semestreId_seuil_unique" UNIQUE("etudiant_id","module_id","semestre_id","seuil")
);
--> statement-breakpoint
CREATE TABLE "annees" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "annees_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"libelle" text NOT NULL,
	"debut" date NOT NULL,
	"fin" date NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"archive_le" timestamp with time zone,
	CONSTRAINT "annees_libelle_unique" UNIQUE("libelle"),
	CONSTRAINT "annee_dates" CHECK ("annees"."fin" > "annees"."debut")
);
--> statement-breakpoint
CREATE TABLE "audit" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"le" timestamp with time zone DEFAULT now() NOT NULL,
	"utilisateur_id" integer,
	"action" text NOT NULL,
	"entite" text NOT NULL,
	"entite_id" text,
	"details" jsonb,
	"confidentiel" boolean DEFAULT false NOT NULL,
	"ip" text
);
--> statement-breakpoint
CREATE TABLE "compteurs" (
	"cle" text PRIMARY KEY NOT NULL,
	"valeur" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conseil_participants" (
	"conseil_id" integer NOT NULL,
	"utilisateur_id" integer NOT NULL,
	"present" boolean,
	"motif" text,
	CONSTRAINT "conseil_participants_conseil_id_utilisateur_id_pk" PRIMARY KEY("conseil_id","utilisateur_id")
);
--> statement-breakpoint
CREATE TABLE "conseils" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "conseils_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"dossier_id" integer NOT NULL,
	"date" date NOT NULL,
	"heure" time NOT NULL,
	"lieu" text NOT NULL,
	"ordre_du_jour" text NOT NULL,
	"statut" "statut_reunion" DEFAULT 'planifiee' NOT NULL,
	"motif_report" text,
	"convocation_envoyee_le" date,
	"convocation_recue_le" date,
	"mode_envoi" text,
	"deroulement" text
);
--> statement-breakpoint
CREATE TABLE "creneaux" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "creneaux_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"ordre" integer NOT NULL,
	"debut" time NOT NULL,
	"fin" time NOT NULL,
	"archive_le" timestamp with time zone,
	CONSTRAINT "creneaux_ordre_unique" UNIQUE("ordre"),
	CONSTRAINT "creneau_heures" CHECK ("creneaux"."fin" > "creneaux"."debut")
);
--> statement-breakpoint
CREATE TABLE "decisions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "decisions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"dossier_id" integer NOT NULL,
	"mesure" text NOT NULL,
	"motifs" text NOT NULL,
	"date" date NOT NULL,
	"autorite" text NOT NULL,
	"enregistre_par" integer NOT NULL,
	"enregistre_le" timestamp with time zone DEFAULT now() NOT NULL,
	"notifiee_le" date,
	"execution" "execution_mesure" DEFAULT 'a_executer' NOT NULL,
	"execution_le" date,
	CONSTRAINT "decisions_dossierId_unique" UNIQUE("dossier_id")
);
--> statement-breakpoint
CREATE TABLE "deliberation_decisions" (
	"deliberation_id" integer NOT NULL,
	"etudiant_id" integer NOT NULL,
	"moyenne" numeric(4, 2),
	"decision" text NOT NULL,
	"observation" text,
	CONSTRAINT "deliberation_decisions_deliberation_id_etudiant_id_pk" PRIMARY KEY("deliberation_id","etudiant_id")
);
--> statement-breakpoint
CREATE TABLE "deliberations" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "deliberations_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"promotion_id" integer NOT NULL,
	"semestre_id" integer NOT NULL,
	"rattrapage" boolean DEFAULT false NOT NULL,
	"date" date NOT NULL,
	"observations" text,
	"cloturee_le" timestamp with time zone,
	"cloturee_par" integer,
	CONSTRAINT "deliberations_promotionId_semestreId_rattrapage_unique" UNIQUE("promotion_id","semestre_id","rattrapage")
);
--> statement-breakpoint
CREATE TABLE "demandes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "demandes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"etudiant_id" integer NOT NULL,
	"type" text NOT NULL,
	"precisions" text,
	"statut" "statut_demande" DEFAULT 'recue' NOT NULL,
	"source" text DEFAULT 'infodept' NOT NULL,
	"reponse" text,
	"traite_par" integer,
	"traite_le" timestamp with time zone,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "demandes_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "document_versions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "document_versions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"document_id" integer NOT NULL,
	"numero" integer NOT NULL,
	"fichier_id" uuid NOT NULL,
	"commentaire" text,
	"par" integer NOT NULL,
	"le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_versions_documentId_numero_unique" UNIQUE("document_id","numero")
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "documents_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"reference" text NOT NULL,
	"categorie" text NOT NULL,
	"titre" text NOT NULL,
	"sens" "sens_document" DEFAULT 'interne' NOT NULL,
	"correspondant" text,
	"date" date NOT NULL,
	"annee_id" integer NOT NULL,
	"confidentialite" "confidentialite" DEFAULT 'interne' NOT NULL,
	"statut" "statut_document" DEFAULT 'brouillon' NOT NULL,
	"a_archiver_le" date,
	"cree_par" integer NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"valide_par" integer,
	"valide_le" timestamp with time zone,
	CONSTRAINT "documents_reference_unique" UNIQUE("reference")
);
--> statement-breakpoint
CREATE TABLE "dossier_controles" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "dossier_controles_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"dossier_id" integer NOT NULL,
	"libelle" text NOT NULL,
	"fait" boolean DEFAULT false NOT NULL,
	"par" integer,
	"le" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "dossier_evenements" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "dossier_evenements_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"dossier_id" integer NOT NULL,
	"type" text NOT NULL,
	"detail" text NOT NULL,
	"par" integer,
	"le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dossier_membres" (
	"dossier_id" integer NOT NULL,
	"utilisateur_id" integer NOT NULL,
	"role" text NOT NULL,
	"le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dossier_membres_dossier_id_utilisateur_id_pk" PRIMARY KEY("dossier_id","utilisateur_id")
);
--> statement-breakpoint
CREATE TABLE "dossier_pieces" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "dossier_pieces_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"dossier_id" integer NOT NULL,
	"fichier_id" uuid NOT NULL,
	"type" text NOT NULL,
	"communiquee" boolean DEFAULT false NOT NULL,
	"par" integer NOT NULL,
	"le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dossiers" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "dossiers_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"reference" text NOT NULL,
	"etudiant_id" integer NOT NULL,
	"date_incident" date NOT NULL,
	"heure_incident" time,
	"lieu" text,
	"activite" text,
	"nature" "nature_faits" NOT NULL,
	"nature_autre" text,
	"description" text NOT NULL,
	"degre" integer,
	"statut" "statut_dossier" DEFAULT 'signale' NOT NULL,
	"declarant_id" integer NOT NULL,
	"echeance" date,
	"motif_classement" text,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"clos_le" timestamp with time zone,
	CONSTRAINT "dossiers_reference_unique" UNIQUE("reference"),
	CONSTRAINT "dossier_degre" CHECK ("dossiers"."degre" in (1, 2))
);
--> statement-breakpoint
CREATE TABLE "edt" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "edt_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"semestre_id" integer NOT NULL,
	"jour" integer NOT NULL,
	"creneau_id" integer NOT NULL,
	"module_id" integer NOT NULL,
	"type" "type_seance" NOT NULL,
	"promotion_id" integer NOT NULL,
	"groupe_id" integer,
	"enseignant_id" integer NOT NULL,
	"salle_id" integer,
	"en_ligne" boolean DEFAULT false NOT NULL,
	"statut" "statut_edt" DEFAULT 'brouillon' NOT NULL,
	"valide_du" date,
	"archive_le" timestamp with time zone,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "edt_jour" CHECK ("edt"."jour" between 0 and 5),
	CONSTRAINT "edt_salle_ou_en_ligne" CHECK ("edt"."en_ligne" = ("edt"."salle_id" is null))
);
--> statement-breakpoint
CREATE TABLE "edt_historique" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "edt_historique_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"edt_id" integer NOT NULL,
	"avant" jsonb,
	"apres" jsonb,
	"motif" text NOT NULL,
	"par" integer NOT NULL,
	"le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "enseignants" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "enseignants_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"matricule" text NOT NULL,
	"nom" text NOT NULL,
	"prenom" text NOT NULL,
	"nom_ar" text,
	"prenom_ar" text,
	"grade" text NOT NULL,
	"specialite" text,
	"statut" "statut_enseignant" DEFAULT 'permanent' NOT NULL,
	"email" text,
	"telephone" text,
	"charge_statutaire" numeric(5, 2),
	"archive_le" timestamp with time zone,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "enseignants_matricule_unique" UNIQUE("matricule")
);
--> statement-breakpoint
CREATE TABLE "etudiants" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "etudiants_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"matricule" text NOT NULL,
	"nom" text NOT NULL,
	"prenom" text NOT NULL,
	"nom_ar" text,
	"prenom_ar" text,
	"date_naissance" date,
	"lieu_naissance" text,
	"email" text,
	"telephone" text,
	"archive_le" timestamp with time zone,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "etudiants_matricule_unique" UNIQUE("matricule")
);
--> statement-breakpoint
CREATE TABLE "evaluation_salles" (
	"evaluation_id" integer NOT NULL,
	"salle_id" integer NOT NULL,
	CONSTRAINT "evaluation_salles_evaluation_id_salle_id_pk" PRIMARY KEY("evaluation_id","salle_id")
);
--> statement-breakpoint
CREATE TABLE "evaluations" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "evaluations_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"semestre_id" integer NOT NULL,
	"module_id" integer NOT NULL,
	"promotion_id" integer NOT NULL,
	"groupe_id" integer,
	"type" "type_evaluation" NOT NULL,
	"date" date NOT NULL,
	"debut" time NOT NULL,
	"fin" time NOT NULL,
	"poids" numeric(4, 2) DEFAULT 1 NOT NULL,
	"responsable_id" integer NOT NULL,
	"statut" "statut_evaluation" DEFAULT 'planifiee' NOT NULL,
	"validee_par" integer,
	"validee_le" timestamp with time zone,
	CONSTRAINT "evaluation_heures" CHECK ("evaluations"."fin" > "evaluations"."debut"),
	CONSTRAINT "evaluation_poids" CHECK ("evaluations"."poids" > 0)
);
--> statement-breakpoint
CREATE TABLE "fichiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nom" text NOT NULL,
	"mime" text NOT NULL,
	"taille" integer NOT NULL,
	"sha256" text NOT NULL,
	"contexte" text NOT NULL,
	"depose_par" integer,
	"depose_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "groupes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "groupes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"promotion_id" integer NOT NULL,
	"code" text NOT NULL,
	"parent_id" integer,
	"capacite" integer DEFAULT 30 NOT NULL,
	"archive_le" timestamp with time zone,
	CONSTRAINT "groupes_promotionId_code_unique" UNIQUE("promotion_id","code")
);
--> statement-breakpoint
CREATE TABLE "indisponibilites" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "indisponibilites_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"enseignant_id" integer NOT NULL,
	"jour" integer NOT NULL,
	"creneau_id" integer NOT NULL,
	"motif" text,
	CONSTRAINT "indisponibilites_enseignantId_jour_creneauId_unique" UNIQUE("enseignant_id","jour","creneau_id")
);
--> statement-breakpoint
CREATE TABLE "inscriptions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "inscriptions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"etudiant_id" integer NOT NULL,
	"annee_id" integer NOT NULL,
	"promotion_id" integer NOT NULL,
	"groupe_id" integer,
	"statut" "statut_inscription" DEFAULT 'inscrit' NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inscriptions_etudiantId_anneeId_unique" UNIQUE("etudiant_id","annee_id")
);
--> statement-breakpoint
CREATE TABLE "jours_feries" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "jours_feries_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"date" date NOT NULL,
	"libelle" text NOT NULL,
	"archive_le" timestamp with time zone,
	CONSTRAINT "jours_feries_date_unique" UNIQUE("date")
);
--> statement-breakpoint
CREATE TABLE "jurys" (
	"soutenance_id" integer NOT NULL,
	"enseignant_id" integer NOT NULL,
	"role" "role_jury" NOT NULL,
	CONSTRAINT "jurys_soutenance_id_enseignant_id_pk" PRIMARY KEY("soutenance_id","enseignant_id")
);
--> statement-breakpoint
CREATE TABLE "justificatif_historique" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "justificatif_historique_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"justificatif_id" integer NOT NULL,
	"statut" "statut_justificatif" NOT NULL,
	"motif" text,
	"par" integer,
	"le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "justificatifs" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "justificatifs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"etudiant_id" integer NOT NULL,
	"du" date NOT NULL,
	"au" date NOT NULL,
	"motif" text NOT NULL,
	"commentaire" text,
	"fichier_id" uuid,
	"statut" "statut_justificatif" DEFAULT 'en_attente' NOT NULL,
	"hors_delai" boolean DEFAULT false NOT NULL,
	"motif_decision" text,
	"traite_par" integer,
	"traite_le" timestamp with time zone,
	"depose_le" timestamp with time zone DEFAULT now() NOT NULL,
	"code_portail" text,
	CONSTRAINT "justificatifs_codePortail_unique" UNIQUE("code_portail"),
	CONSTRAINT "justificatif_dates" CHECK ("justificatifs"."au" >= "justificatifs"."du")
);
--> statement-breakpoint
CREATE TABLE "modeles_personnalises" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "modeles_personnalises_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"numero" integer NOT NULL,
	"fichier_id" uuid NOT NULL,
	"actif" boolean DEFAULT true NOT NULL,
	"par" integer NOT NULL,
	"le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "modeles_personnalises_code_numero_unique" UNIQUE("code","numero")
);
--> statement-breakpoint
CREATE TABLE "modules" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "modules_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"intitule" text NOT NULL,
	"niveau_id" integer NOT NULL,
	"specialite_id" integer NOT NULL,
	"semestre" integer NOT NULL,
	"coefficient" numeric(4, 1) DEFAULT 1 NOT NULL,
	"credits" integer DEFAULT 0 NOT NULL,
	"nb_cours" integer DEFAULT 1 NOT NULL,
	"nb_td" integer DEFAULT 0 NOT NULL,
	"nb_tp" integer DEFAULT 0 NOT NULL,
	"langue" text DEFAULT 'Français' NOT NULL,
	"responsable_id" integer,
	"archive_le" timestamp with time zone,
	CONSTRAINT "modules_code_unique" UNIQUE("code"),
	CONSTRAINT "module_semestre" CHECK ("modules"."semestre" in (1, 2))
);
--> statement-breakpoint
CREATE TABLE "mouvements_groupe" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "mouvements_groupe_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"inscription_id" integer NOT NULL,
	"ancien_groupe_id" integer,
	"nouveau_groupe_id" integer,
	"motif" text NOT NULL,
	"par" integer NOT NULL,
	"le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "niveaux" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "niveaux_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"libelle" text NOT NULL,
	"cycle" "cycle" NOT NULL,
	"ordre" integer DEFAULT 0 NOT NULL,
	"archive_le" timestamp with time zone,
	CONSTRAINT "niveaux_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "note_historique" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "note_historique_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"note_id" integer NOT NULL,
	"ancienne" jsonb NOT NULL,
	"nouvelle" jsonb NOT NULL,
	"motif" text,
	"apres_validation" boolean NOT NULL,
	"par" integer NOT NULL,
	"le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "notes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"evaluation_id" integer NOT NULL,
	"etudiant_id" integer NOT NULL,
	"valeur" numeric(4, 2),
	"absent" boolean DEFAULT false NOT NULL,
	"justification" "etat_justification",
	"saisi_par" integer NOT NULL,
	"saisi_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notes_evaluationId_etudiantId_unique" UNIQUE("evaluation_id","etudiant_id"),
	CONSTRAINT "note_bornes" CHECK ("notes"."valeur" between 0 and 20),
	CONSTRAINT "note_ou_absence" CHECK (not ("notes"."absent" and "notes"."valeur" is not null))
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "notifications_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"utilisateur_id" integer NOT NULL,
	"type" text NOT NULL,
	"titre" text NOT NULL,
	"corps" text DEFAULT '' NOT NULL,
	"lien" text,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"lue_le" timestamp with time zone,
	"courriel_le" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "observations_etudiant" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "observations_etudiant_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"dossier_id" integer NOT NULL,
	"texte" text NOT NULL,
	"fichier_id" uuid,
	"le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parametres" (
	"cle" text PRIMARY KEY NOT NULL,
	"valeur" jsonb NOT NULL,
	"libelle" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"reglementaire" boolean DEFAULT false NOT NULL,
	"valide_par" integer,
	"valide_le" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "permissions" (
	"code" text PRIMARY KEY NOT NULL,
	"module" text NOT NULL,
	"libelle" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pfe" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "pfe_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"promotion_id" integer NOT NULL,
	"sujet" text NOT NULL,
	"description" text,
	"encadreur_id" integer NOT NULL,
	"co_encadreur" text,
	"langue" text DEFAULT 'Français' NOT NULL,
	"organisme" text,
	"statut" "statut_pfe" DEFAULT 'propose' NOT NULL,
	"avancement" integer DEFAULT 0 NOT NULL,
	"archive_le" timestamp with time zone,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pfe_avancement" CHECK ("pfe"."avancement" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "pfe_etudiants" (
	"pfe_id" integer NOT NULL,
	"etudiant_id" integer NOT NULL,
	CONSTRAINT "pfe_etudiants_pfe_id_etudiant_id_pk" PRIMARY KEY("pfe_id","etudiant_id")
);
--> statement-breakpoint
CREATE TABLE "pfe_suivis" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "pfe_suivis_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"pfe_id" integer NOT NULL,
	"avancement" integer NOT NULL,
	"commentaire" text NOT NULL,
	"par" integer NOT NULL,
	"le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "presence_corrections" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "presence_corrections_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"presence_id" integer NOT NULL,
	"ancien" "statut_presence" NOT NULL,
	"nouveau" "statut_presence" NOT NULL,
	"motif" text NOT NULL,
	"par" integer NOT NULL,
	"le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "presences" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "presences_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"seance_id" integer NOT NULL,
	"etudiant_id" integer NOT NULL,
	"statut" "statut_presence" NOT NULL,
	"justification" "etat_justification",
	"justificatif_id" integer,
	"saisi_par" integer NOT NULL,
	"saisi_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "presences_seanceId_etudiantId_unique" UNIQUE("seance_id","etudiant_id"),
	CONSTRAINT "justification_si_absent" CHECK (("presences"."statut" = 'absent') = ("presences"."justification" is not null))
);
--> statement-breakpoint
CREATE TABLE "promotions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "promotions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"annee_id" integer NOT NULL,
	"niveau_id" integer NOT NULL,
	"specialite_id" integer NOT NULL,
	"archive_le" timestamp with time zone,
	CONSTRAINT "promotions_anneeId_niveauId_specialiteId_unique" UNIQUE("annee_id","niveau_id","specialite_id")
);
--> statement-breakpoint
CREATE TABLE "questionnaires" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "questionnaires_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"numero" text NOT NULL,
	"enseignant_id" integer NOT NULL,
	"objet" text NOT NULL,
	"emis_le" timestamp with time zone DEFAULT now() NOT NULL,
	"emis_par" integer NOT NULL,
	"remis_le" timestamp with time zone,
	"echeance" timestamp with time zone,
	"reponse" text,
	"repondu_le" timestamp with time zone,
	"avis_responsable" text,
	"avis_le" timestamp with time zone,
	CONSTRAINT "questionnaires_numero_unique" UNIQUE("numero")
);
--> statement-breakpoint
CREATE TABLE "recours" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "recours_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"dossier_id" integer NOT NULL,
	"texte" text NOT NULL,
	"fichier_id" uuid,
	"statut" "statut_recours" DEFAULT 'depose' NOT NULL,
	"depose_le" timestamp with time zone DEFAULT now() NOT NULL,
	"reponse" text,
	"traite_par" integer,
	"traite_le" timestamp with time zone,
	CONSTRAINT "recours_dossierId_unique" UNIQUE("dossier_id")
);
--> statement-breakpoint
CREATE TABLE "recuperations" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "recuperations_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"absence_id" integer NOT NULL,
	"nature" "nature_seance" NOT NULL,
	"date" date NOT NULL,
	"creneau_id" integer NOT NULL,
	"salle_id" integer,
	"enseignant_id" integer NOT NULL,
	"statut" "statut_recup" DEFAULT 'proposee' NOT NULL,
	"seance_id" integer,
	"propose_par" integer NOT NULL,
	"propose_le" timestamp with time zone DEFAULT now() NOT NULL,
	"decide_par" integer,
	"decide_le" timestamp with time zone,
	"motif" text
);
--> statement-breakpoint
CREATE TABLE "reunion_participants" (
	"reunion_id" integer NOT NULL,
	"utilisateur_id" integer NOT NULL,
	"present" boolean,
	"motif" text,
	CONSTRAINT "reunion_participants_reunion_id_utilisateur_id_pk" PRIMARY KEY("reunion_id","utilisateur_id")
);
--> statement-breakpoint
CREATE TABLE "reunions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "reunions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"titre" text NOT NULL,
	"type" text NOT NULL,
	"specialite_id" integer,
	"date" date NOT NULL,
	"heure" time NOT NULL,
	"lieu" text NOT NULL,
	"ordre_du_jour" text NOT NULL,
	"statut" "statut_reunion" DEFAULT 'planifiee' NOT NULL,
	"compte_rendu" text,
	"organisateur_id" integer NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "role_permissions" (
	"role" text NOT NULL,
	"permission" text NOT NULL,
	CONSTRAINT "role_permissions_role_permission_pk" PRIMARY KEY("role","permission")
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"code" text PRIMARY KEY NOT NULL,
	"libelle" text NOT NULL,
	"description" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "salles" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "salles_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"type" "type_salle" NOT NULL,
	"capacite" integer NOT NULL,
	"partagee" boolean DEFAULT false NOT NULL,
	"archive_le" timestamp with time zone,
	CONSTRAINT "salles_code_unique" UNIQUE("code"),
	CONSTRAINT "salle_capacite" CHECK ("salles"."capacite" > 0)
);
--> statement-breakpoint
CREATE TABLE "seances" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "seances_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"edt_id" integer,
	"date" date NOT NULL,
	"creneau_id" integer NOT NULL,
	"module_id" integer NOT NULL,
	"type" "type_seance" NOT NULL,
	"promotion_id" integer NOT NULL,
	"groupe_id" integer,
	"enseignant_id" integer NOT NULL,
	"salle_id" integer,
	"statut" "statut_seance" DEFAULT 'programmee' NOT NULL,
	"nature" "nature_seance" DEFAULT 'normale' NOT NULL,
	"appel_le" timestamp with time zone,
	"appel_par" integer,
	"observation" text,
	CONSTRAINT "seances_edtId_date_unique" UNIQUE("edt_id","date")
);
--> statement-breakpoint
CREATE TABLE "semestres" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "semestres_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"annee_id" integer NOT NULL,
	"numero" integer NOT NULL,
	"debut" date NOT NULL,
	"fin" date NOT NULL,
	"actif" boolean DEFAULT false NOT NULL,
	"archive_le" timestamp with time zone,
	CONSTRAINT "semestres_anneeId_numero_unique" UNIQUE("annee_id","numero"),
	CONSTRAINT "semestre_numero" CHECK ("semestres"."numero" in (1, 2)),
	CONSTRAINT "semestre_dates" CHECK ("semestres"."fin" > "semestres"."debut")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"empreinte" text PRIMARY KEY NOT NULL,
	"utilisateur_id" integer NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"vue_le" timestamp with time zone DEFAULT now() NOT NULL,
	"expire_le" timestamp with time zone NOT NULL,
	"ip" text,
	"agent" text
);
--> statement-breakpoint
CREATE TABLE "soutenances" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "soutenances_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"pfe_id" integer NOT NULL,
	"date" date NOT NULL,
	"debut" time NOT NULL,
	"fin" time NOT NULL,
	"salle_id" integer NOT NULL,
	"note" numeric(4, 2),
	"observations" text,
	CONSTRAINT "soutenances_pfeId_unique" UNIQUE("pfe_id"),
	CONSTRAINT "soutenance_heures" CHECK ("soutenances"."fin" > "soutenances"."debut")
);
--> statement-breakpoint
CREATE TABLE "specialites" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "specialites_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"intitule" text NOT NULL,
	"intitule_ar" text,
	"cycle" "cycle" NOT NULL,
	"responsable_id" integer,
	"archive_le" timestamp with time zone,
	CONSTRAINT "specialites_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "surveillances" (
	"evaluation_id" integer NOT NULL,
	"enseignant_id" integer NOT NULL,
	"salle_id" integer NOT NULL,
	CONSTRAINT "surveillances_evaluation_id_enseignant_id_pk" PRIMARY KEY("evaluation_id","enseignant_id")
);
--> statement-breakpoint
CREATE TABLE "utilisateur_roles" (
	"utilisateur_id" integer NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "utilisateur_roles_utilisateur_id_role_pk" PRIMARY KEY("utilisateur_id","role")
);
--> statement-breakpoint
CREATE TABLE "utilisateurs" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "utilisateurs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"email" text NOT NULL,
	"mot_de_passe" text NOT NULL,
	"nom" text NOT NULL,
	"prenom" text NOT NULL,
	"actif" boolean DEFAULT true NOT NULL,
	"doit_changer_mdp" boolean DEFAULT true NOT NULL,
	"echecs" integer DEFAULT 0 NOT NULL,
	"verrouille_jusqua" timestamp with time zone,
	"derniere_connexion" timestamp with time zone,
	"etudiant_id" integer,
	"enseignant_id" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "utilisateurs_email_unique" UNIQUE("email"),
	CONSTRAINT "utilisateurs_etudiantId_unique" UNIQUE("etudiant_id"),
	CONSTRAINT "utilisateurs_enseignantId_unique" UNIQUE("enseignant_id"),
	CONSTRAINT "compte_un_seul_dossier" CHECK ("utilisateurs"."etudiant_id" is null or "utilisateurs"."enseignant_id" is null)
);
--> statement-breakpoint
ALTER TABLE "absences_enseignants" ADD CONSTRAINT "absences_enseignants_enseignant_id_enseignants_id_fk" FOREIGN KEY ("enseignant_id") REFERENCES "public"."enseignants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "absences_enseignants" ADD CONSTRAINT "absences_enseignants_seance_id_seances_id_fk" FOREIGN KEY ("seance_id") REFERENCES "public"."seances"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "absences_enseignants" ADD CONSTRAINT "absences_enseignants_fichier_id_fichiers_id_fk" FOREIGN KEY ("fichier_id") REFERENCES "public"."fichiers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "absences_enseignants" ADD CONSTRAINT "absences_enseignants_signale_par_utilisateurs_id_fk" FOREIGN KEY ("signale_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "absences_enseignants" ADD CONSTRAINT "absences_enseignants_decide_par_utilisateurs_id_fk" FOREIGN KEY ("decide_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affectations" ADD CONSTRAINT "affectations_semestre_id_semestres_id_fk" FOREIGN KEY ("semestre_id") REFERENCES "public"."semestres"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affectations" ADD CONSTRAINT "affectations_enseignant_id_enseignants_id_fk" FOREIGN KEY ("enseignant_id") REFERENCES "public"."enseignants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affectations" ADD CONSTRAINT "affectations_module_id_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."modules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affectations" ADD CONSTRAINT "affectations_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affectations" ADD CONSTRAINT "affectations_groupe_id_groupes_id_fk" FOREIGN KEY ("groupe_id") REFERENCES "public"."groupes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alertes_absence" ADD CONSTRAINT "alertes_absence_etudiant_id_etudiants_id_fk" FOREIGN KEY ("etudiant_id") REFERENCES "public"."etudiants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alertes_absence" ADD CONSTRAINT "alertes_absence_module_id_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."modules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alertes_absence" ADD CONSTRAINT "alertes_absence_semestre_id_semestres_id_fk" FOREIGN KEY ("semestre_id") REFERENCES "public"."semestres"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alertes_absence" ADD CONSTRAINT "alertes_absence_suivi_par_utilisateurs_id_fk" FOREIGN KEY ("suivi_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit" ADD CONSTRAINT "audit_utilisateur_id_utilisateurs_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conseil_participants" ADD CONSTRAINT "conseil_participants_conseil_id_conseils_id_fk" FOREIGN KEY ("conseil_id") REFERENCES "public"."conseils"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conseil_participants" ADD CONSTRAINT "conseil_participants_utilisateur_id_utilisateurs_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conseils" ADD CONSTRAINT "conseils_dossier_id_dossiers_id_fk" FOREIGN KEY ("dossier_id") REFERENCES "public"."dossiers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_dossier_id_dossiers_id_fk" FOREIGN KEY ("dossier_id") REFERENCES "public"."dossiers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_enregistre_par_utilisateurs_id_fk" FOREIGN KEY ("enregistre_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliberation_decisions" ADD CONSTRAINT "deliberation_decisions_deliberation_id_deliberations_id_fk" FOREIGN KEY ("deliberation_id") REFERENCES "public"."deliberations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliberation_decisions" ADD CONSTRAINT "deliberation_decisions_etudiant_id_etudiants_id_fk" FOREIGN KEY ("etudiant_id") REFERENCES "public"."etudiants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliberations" ADD CONSTRAINT "deliberations_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliberations" ADD CONSTRAINT "deliberations_semestre_id_semestres_id_fk" FOREIGN KEY ("semestre_id") REFERENCES "public"."semestres"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliberations" ADD CONSTRAINT "deliberations_cloturee_par_utilisateurs_id_fk" FOREIGN KEY ("cloturee_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demandes" ADD CONSTRAINT "demandes_etudiant_id_etudiants_id_fk" FOREIGN KEY ("etudiant_id") REFERENCES "public"."etudiants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demandes" ADD CONSTRAINT "demandes_traite_par_utilisateurs_id_fk" FOREIGN KEY ("traite_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_fichier_id_fichiers_id_fk" FOREIGN KEY ("fichier_id") REFERENCES "public"."fichiers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_par_utilisateurs_id_fk" FOREIGN KEY ("par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_annee_id_annees_id_fk" FOREIGN KEY ("annee_id") REFERENCES "public"."annees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_cree_par_utilisateurs_id_fk" FOREIGN KEY ("cree_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_valide_par_utilisateurs_id_fk" FOREIGN KEY ("valide_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_controles" ADD CONSTRAINT "dossier_controles_dossier_id_dossiers_id_fk" FOREIGN KEY ("dossier_id") REFERENCES "public"."dossiers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_controles" ADD CONSTRAINT "dossier_controles_par_utilisateurs_id_fk" FOREIGN KEY ("par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_evenements" ADD CONSTRAINT "dossier_evenements_dossier_id_dossiers_id_fk" FOREIGN KEY ("dossier_id") REFERENCES "public"."dossiers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_evenements" ADD CONSTRAINT "dossier_evenements_par_utilisateurs_id_fk" FOREIGN KEY ("par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_membres" ADD CONSTRAINT "dossier_membres_dossier_id_dossiers_id_fk" FOREIGN KEY ("dossier_id") REFERENCES "public"."dossiers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_membres" ADD CONSTRAINT "dossier_membres_utilisateur_id_utilisateurs_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_pieces" ADD CONSTRAINT "dossier_pieces_dossier_id_dossiers_id_fk" FOREIGN KEY ("dossier_id") REFERENCES "public"."dossiers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_pieces" ADD CONSTRAINT "dossier_pieces_fichier_id_fichiers_id_fk" FOREIGN KEY ("fichier_id") REFERENCES "public"."fichiers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_pieces" ADD CONSTRAINT "dossier_pieces_par_utilisateurs_id_fk" FOREIGN KEY ("par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossiers" ADD CONSTRAINT "dossiers_etudiant_id_etudiants_id_fk" FOREIGN KEY ("etudiant_id") REFERENCES "public"."etudiants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossiers" ADD CONSTRAINT "dossiers_declarant_id_utilisateurs_id_fk" FOREIGN KEY ("declarant_id") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edt" ADD CONSTRAINT "edt_semestre_id_semestres_id_fk" FOREIGN KEY ("semestre_id") REFERENCES "public"."semestres"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edt" ADD CONSTRAINT "edt_creneau_id_creneaux_id_fk" FOREIGN KEY ("creneau_id") REFERENCES "public"."creneaux"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edt" ADD CONSTRAINT "edt_module_id_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."modules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edt" ADD CONSTRAINT "edt_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edt" ADD CONSTRAINT "edt_groupe_id_groupes_id_fk" FOREIGN KEY ("groupe_id") REFERENCES "public"."groupes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edt" ADD CONSTRAINT "edt_enseignant_id_enseignants_id_fk" FOREIGN KEY ("enseignant_id") REFERENCES "public"."enseignants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edt" ADD CONSTRAINT "edt_salle_id_salles_id_fk" FOREIGN KEY ("salle_id") REFERENCES "public"."salles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edt_historique" ADD CONSTRAINT "edt_historique_edt_id_edt_id_fk" FOREIGN KEY ("edt_id") REFERENCES "public"."edt"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edt_historique" ADD CONSTRAINT "edt_historique_par_utilisateurs_id_fk" FOREIGN KEY ("par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation_salles" ADD CONSTRAINT "evaluation_salles_evaluation_id_evaluations_id_fk" FOREIGN KEY ("evaluation_id") REFERENCES "public"."evaluations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluation_salles" ADD CONSTRAINT "evaluation_salles_salle_id_salles_id_fk" FOREIGN KEY ("salle_id") REFERENCES "public"."salles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_semestre_id_semestres_id_fk" FOREIGN KEY ("semestre_id") REFERENCES "public"."semestres"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_module_id_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."modules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_groupe_id_groupes_id_fk" FOREIGN KEY ("groupe_id") REFERENCES "public"."groupes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_responsable_id_enseignants_id_fk" FOREIGN KEY ("responsable_id") REFERENCES "public"."enseignants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_validee_par_utilisateurs_id_fk" FOREIGN KEY ("validee_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fichiers" ADD CONSTRAINT "fichiers_depose_par_utilisateurs_id_fk" FOREIGN KEY ("depose_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "groupes" ADD CONSTRAINT "groupes_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "groupes" ADD CONSTRAINT "groupes_parent_id_groupes_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."groupes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "indisponibilites" ADD CONSTRAINT "indisponibilites_enseignant_id_enseignants_id_fk" FOREIGN KEY ("enseignant_id") REFERENCES "public"."enseignants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "indisponibilites" ADD CONSTRAINT "indisponibilites_creneau_id_creneaux_id_fk" FOREIGN KEY ("creneau_id") REFERENCES "public"."creneaux"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inscriptions" ADD CONSTRAINT "inscriptions_etudiant_id_etudiants_id_fk" FOREIGN KEY ("etudiant_id") REFERENCES "public"."etudiants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inscriptions" ADD CONSTRAINT "inscriptions_annee_id_annees_id_fk" FOREIGN KEY ("annee_id") REFERENCES "public"."annees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inscriptions" ADD CONSTRAINT "inscriptions_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inscriptions" ADD CONSTRAINT "inscriptions_groupe_id_groupes_id_fk" FOREIGN KEY ("groupe_id") REFERENCES "public"."groupes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jurys" ADD CONSTRAINT "jurys_soutenance_id_soutenances_id_fk" FOREIGN KEY ("soutenance_id") REFERENCES "public"."soutenances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jurys" ADD CONSTRAINT "jurys_enseignant_id_enseignants_id_fk" FOREIGN KEY ("enseignant_id") REFERENCES "public"."enseignants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "justificatif_historique" ADD CONSTRAINT "justificatif_historique_justificatif_id_justificatifs_id_fk" FOREIGN KEY ("justificatif_id") REFERENCES "public"."justificatifs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "justificatif_historique" ADD CONSTRAINT "justificatif_historique_par_utilisateurs_id_fk" FOREIGN KEY ("par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "justificatifs" ADD CONSTRAINT "justificatifs_etudiant_id_etudiants_id_fk" FOREIGN KEY ("etudiant_id") REFERENCES "public"."etudiants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "justificatifs" ADD CONSTRAINT "justificatifs_fichier_id_fichiers_id_fk" FOREIGN KEY ("fichier_id") REFERENCES "public"."fichiers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "justificatifs" ADD CONSTRAINT "justificatifs_traite_par_utilisateurs_id_fk" FOREIGN KEY ("traite_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modeles_personnalises" ADD CONSTRAINT "modeles_personnalises_fichier_id_fichiers_id_fk" FOREIGN KEY ("fichier_id") REFERENCES "public"."fichiers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modeles_personnalises" ADD CONSTRAINT "modeles_personnalises_par_utilisateurs_id_fk" FOREIGN KEY ("par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modules" ADD CONSTRAINT "modules_niveau_id_niveaux_id_fk" FOREIGN KEY ("niveau_id") REFERENCES "public"."niveaux"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modules" ADD CONSTRAINT "modules_specialite_id_specialites_id_fk" FOREIGN KEY ("specialite_id") REFERENCES "public"."specialites"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modules" ADD CONSTRAINT "modules_responsable_id_enseignants_id_fk" FOREIGN KEY ("responsable_id") REFERENCES "public"."enseignants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mouvements_groupe" ADD CONSTRAINT "mouvements_groupe_inscription_id_inscriptions_id_fk" FOREIGN KEY ("inscription_id") REFERENCES "public"."inscriptions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mouvements_groupe" ADD CONSTRAINT "mouvements_groupe_ancien_groupe_id_groupes_id_fk" FOREIGN KEY ("ancien_groupe_id") REFERENCES "public"."groupes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mouvements_groupe" ADD CONSTRAINT "mouvements_groupe_nouveau_groupe_id_groupes_id_fk" FOREIGN KEY ("nouveau_groupe_id") REFERENCES "public"."groupes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mouvements_groupe" ADD CONSTRAINT "mouvements_groupe_par_utilisateurs_id_fk" FOREIGN KEY ("par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_historique" ADD CONSTRAINT "note_historique_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "note_historique" ADD CONSTRAINT "note_historique_par_utilisateurs_id_fk" FOREIGN KEY ("par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_evaluation_id_evaluations_id_fk" FOREIGN KEY ("evaluation_id") REFERENCES "public"."evaluations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_etudiant_id_etudiants_id_fk" FOREIGN KEY ("etudiant_id") REFERENCES "public"."etudiants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_saisi_par_utilisateurs_id_fk" FOREIGN KEY ("saisi_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_utilisateur_id_utilisateurs_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateurs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observations_etudiant" ADD CONSTRAINT "observations_etudiant_dossier_id_dossiers_id_fk" FOREIGN KEY ("dossier_id") REFERENCES "public"."dossiers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observations_etudiant" ADD CONSTRAINT "observations_etudiant_fichier_id_fichiers_id_fk" FOREIGN KEY ("fichier_id") REFERENCES "public"."fichiers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parametres" ADD CONSTRAINT "parametres_valide_par_utilisateurs_id_fk" FOREIGN KEY ("valide_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pfe" ADD CONSTRAINT "pfe_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pfe" ADD CONSTRAINT "pfe_encadreur_id_enseignants_id_fk" FOREIGN KEY ("encadreur_id") REFERENCES "public"."enseignants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pfe_etudiants" ADD CONSTRAINT "pfe_etudiants_pfe_id_pfe_id_fk" FOREIGN KEY ("pfe_id") REFERENCES "public"."pfe"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pfe_etudiants" ADD CONSTRAINT "pfe_etudiants_etudiant_id_etudiants_id_fk" FOREIGN KEY ("etudiant_id") REFERENCES "public"."etudiants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pfe_suivis" ADD CONSTRAINT "pfe_suivis_pfe_id_pfe_id_fk" FOREIGN KEY ("pfe_id") REFERENCES "public"."pfe"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pfe_suivis" ADD CONSTRAINT "pfe_suivis_par_utilisateurs_id_fk" FOREIGN KEY ("par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presence_corrections" ADD CONSTRAINT "presence_corrections_presence_id_presences_id_fk" FOREIGN KEY ("presence_id") REFERENCES "public"."presences"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presence_corrections" ADD CONSTRAINT "presence_corrections_par_utilisateurs_id_fk" FOREIGN KEY ("par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presences" ADD CONSTRAINT "presences_seance_id_seances_id_fk" FOREIGN KEY ("seance_id") REFERENCES "public"."seances"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presences" ADD CONSTRAINT "presences_etudiant_id_etudiants_id_fk" FOREIGN KEY ("etudiant_id") REFERENCES "public"."etudiants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presences" ADD CONSTRAINT "presences_justificatif_id_justificatifs_id_fk" FOREIGN KEY ("justificatif_id") REFERENCES "public"."justificatifs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presences" ADD CONSTRAINT "presences_saisi_par_utilisateurs_id_fk" FOREIGN KEY ("saisi_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_annee_id_annees_id_fk" FOREIGN KEY ("annee_id") REFERENCES "public"."annees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_niveau_id_niveaux_id_fk" FOREIGN KEY ("niveau_id") REFERENCES "public"."niveaux"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_specialite_id_specialites_id_fk" FOREIGN KEY ("specialite_id") REFERENCES "public"."specialites"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaires" ADD CONSTRAINT "questionnaires_enseignant_id_enseignants_id_fk" FOREIGN KEY ("enseignant_id") REFERENCES "public"."enseignants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questionnaires" ADD CONSTRAINT "questionnaires_emis_par_utilisateurs_id_fk" FOREIGN KEY ("emis_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recours" ADD CONSTRAINT "recours_dossier_id_dossiers_id_fk" FOREIGN KEY ("dossier_id") REFERENCES "public"."dossiers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recours" ADD CONSTRAINT "recours_fichier_id_fichiers_id_fk" FOREIGN KEY ("fichier_id") REFERENCES "public"."fichiers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recours" ADD CONSTRAINT "recours_traite_par_utilisateurs_id_fk" FOREIGN KEY ("traite_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recuperations" ADD CONSTRAINT "recuperations_absence_id_absences_enseignants_id_fk" FOREIGN KEY ("absence_id") REFERENCES "public"."absences_enseignants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recuperations" ADD CONSTRAINT "recuperations_creneau_id_creneaux_id_fk" FOREIGN KEY ("creneau_id") REFERENCES "public"."creneaux"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recuperations" ADD CONSTRAINT "recuperations_salle_id_salles_id_fk" FOREIGN KEY ("salle_id") REFERENCES "public"."salles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recuperations" ADD CONSTRAINT "recuperations_enseignant_id_enseignants_id_fk" FOREIGN KEY ("enseignant_id") REFERENCES "public"."enseignants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recuperations" ADD CONSTRAINT "recuperations_seance_id_seances_id_fk" FOREIGN KEY ("seance_id") REFERENCES "public"."seances"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recuperations" ADD CONSTRAINT "recuperations_propose_par_utilisateurs_id_fk" FOREIGN KEY ("propose_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recuperations" ADD CONSTRAINT "recuperations_decide_par_utilisateurs_id_fk" FOREIGN KEY ("decide_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reunion_participants" ADD CONSTRAINT "reunion_participants_reunion_id_reunions_id_fk" FOREIGN KEY ("reunion_id") REFERENCES "public"."reunions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reunion_participants" ADD CONSTRAINT "reunion_participants_utilisateur_id_utilisateurs_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reunions" ADD CONSTRAINT "reunions_specialite_id_specialites_id_fk" FOREIGN KEY ("specialite_id") REFERENCES "public"."specialites"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reunions" ADD CONSTRAINT "reunions_organisateur_id_utilisateurs_id_fk" FOREIGN KEY ("organisateur_id") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_roles_code_fk" FOREIGN KEY ("role") REFERENCES "public"."roles"("code") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_permissions_code_fk" FOREIGN KEY ("permission") REFERENCES "public"."permissions"("code") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seances" ADD CONSTRAINT "seances_edt_id_edt_id_fk" FOREIGN KEY ("edt_id") REFERENCES "public"."edt"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seances" ADD CONSTRAINT "seances_creneau_id_creneaux_id_fk" FOREIGN KEY ("creneau_id") REFERENCES "public"."creneaux"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seances" ADD CONSTRAINT "seances_module_id_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."modules"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seances" ADD CONSTRAINT "seances_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seances" ADD CONSTRAINT "seances_groupe_id_groupes_id_fk" FOREIGN KEY ("groupe_id") REFERENCES "public"."groupes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seances" ADD CONSTRAINT "seances_enseignant_id_enseignants_id_fk" FOREIGN KEY ("enseignant_id") REFERENCES "public"."enseignants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seances" ADD CONSTRAINT "seances_salle_id_salles_id_fk" FOREIGN KEY ("salle_id") REFERENCES "public"."salles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seances" ADD CONSTRAINT "seances_appel_par_utilisateurs_id_fk" FOREIGN KEY ("appel_par") REFERENCES "public"."utilisateurs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "semestres" ADD CONSTRAINT "semestres_annee_id_annees_id_fk" FOREIGN KEY ("annee_id") REFERENCES "public"."annees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_utilisateur_id_utilisateurs_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateurs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soutenances" ADD CONSTRAINT "soutenances_pfe_id_pfe_id_fk" FOREIGN KEY ("pfe_id") REFERENCES "public"."pfe"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "soutenances" ADD CONSTRAINT "soutenances_salle_id_salles_id_fk" FOREIGN KEY ("salle_id") REFERENCES "public"."salles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specialites" ADD CONSTRAINT "specialites_responsable_id_enseignants_id_fk" FOREIGN KEY ("responsable_id") REFERENCES "public"."enseignants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveillances" ADD CONSTRAINT "surveillances_evaluation_id_evaluations_id_fk" FOREIGN KEY ("evaluation_id") REFERENCES "public"."evaluations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveillances" ADD CONSTRAINT "surveillances_enseignant_id_enseignants_id_fk" FOREIGN KEY ("enseignant_id") REFERENCES "public"."enseignants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveillances" ADD CONSTRAINT "surveillances_salle_id_salles_id_fk" FOREIGN KEY ("salle_id") REFERENCES "public"."salles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "utilisateur_roles" ADD CONSTRAINT "utilisateur_roles_utilisateur_id_utilisateurs_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateurs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "utilisateur_roles" ADD CONSTRAINT "utilisateur_roles_role_roles_code_fk" FOREIGN KEY ("role") REFERENCES "public"."roles"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "utilisateurs" ADD CONSTRAINT "utilisateurs_etudiant_id_etudiants_id_fk" FOREIGN KEY ("etudiant_id") REFERENCES "public"."etudiants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "utilisateurs" ADD CONSTRAINT "utilisateurs_enseignant_id_enseignants_id_fk" FOREIGN KEY ("enseignant_id") REFERENCES "public"."enseignants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "absences_enseignants_enseignant_id_index" ON "absences_enseignants" USING btree ("enseignant_id");--> statement-breakpoint
CREATE INDEX "affectations_enseignant_id_index" ON "affectations" USING btree ("enseignant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "une_seule_annee_active" ON "annees" USING btree ("active") WHERE "annees"."active";--> statement-breakpoint
CREATE INDEX "audit_le_index" ON "audit" USING btree ("le");--> statement-breakpoint
CREATE INDEX "audit_entite_entite_id_index" ON "audit" USING btree ("entite","entite_id");--> statement-breakpoint
CREATE INDEX "demandes_statut_index" ON "demandes" USING btree ("statut");--> statement-breakpoint
CREATE INDEX "documents_categorie_index" ON "documents" USING btree ("categorie");--> statement-breakpoint
CREATE INDEX "dossier_evenements_dossier_id_index" ON "dossier_evenements" USING btree ("dossier_id");--> statement-breakpoint
CREATE INDEX "dossiers_etudiant_id_index" ON "dossiers" USING btree ("etudiant_id");--> statement-breakpoint
CREATE INDEX "dossiers_statut_index" ON "dossiers" USING btree ("statut");--> statement-breakpoint
CREATE UNIQUE INDEX "edt_salle_libre" ON "edt" USING btree ("semestre_id","jour","creneau_id","salle_id") WHERE "edt"."archive_le" is null and "edt"."salle_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "edt_enseignant_libre" ON "edt" USING btree ("semestre_id","jour","creneau_id","enseignant_id") WHERE "edt"."archive_le" is null;--> statement-breakpoint
CREATE INDEX "edt_promotion_id_index" ON "edt" USING btree ("promotion_id");--> statement-breakpoint
CREATE INDEX "etudiants_nom_prenom_index" ON "etudiants" USING btree ("nom","prenom");--> statement-breakpoint
CREATE INDEX "evaluations_promotion_id_date_index" ON "evaluations" USING btree ("promotion_id","date");--> statement-breakpoint
CREATE INDEX "inscriptions_promotion_id_index" ON "inscriptions" USING btree ("promotion_id");--> statement-breakpoint
CREATE INDEX "inscriptions_groupe_id_index" ON "inscriptions" USING btree ("groupe_id");--> statement-breakpoint
CREATE INDEX "justificatifs_etudiant_id_index" ON "justificatifs" USING btree ("etudiant_id");--> statement-breakpoint
CREATE INDEX "justificatifs_statut_index" ON "justificatifs" USING btree ("statut");--> statement-breakpoint
CREATE UNIQUE INDEX "un_modele_actif" ON "modeles_personnalises" USING btree ("code") WHERE "modeles_personnalises"."actif";--> statement-breakpoint
CREATE INDEX "modules_niveau_id_specialite_id_index" ON "modules" USING btree ("niveau_id","specialite_id");--> statement-breakpoint
CREATE INDEX "notes_etudiant_id_index" ON "notes" USING btree ("etudiant_id");--> statement-breakpoint
CREATE INDEX "notifications_utilisateur_id_lue_le_index" ON "notifications" USING btree ("utilisateur_id","lue_le");--> statement-breakpoint
CREATE INDEX "pfe_promotion_id_index" ON "pfe" USING btree ("promotion_id");--> statement-breakpoint
CREATE INDEX "presences_etudiant_id_index" ON "presences" USING btree ("etudiant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "une_recuperation_active" ON "recuperations" USING btree ("absence_id") WHERE "recuperations"."statut" <> 'refusee';--> statement-breakpoint
CREATE INDEX "seances_date_index" ON "seances" USING btree ("date");--> statement-breakpoint
CREATE INDEX "seances_enseignant_id_date_index" ON "seances" USING btree ("enseignant_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "un_seul_semestre_actif" ON "semestres" USING btree ("actif") WHERE "semestres"."actif";--> statement-breakpoint
CREATE INDEX "sessions_utilisateur_id_index" ON "sessions" USING btree ("utilisateur_id");