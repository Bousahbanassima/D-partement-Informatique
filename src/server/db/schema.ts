/**
 * Modèle relationnel d'InfoDept.
 * Conventions : vocabulaire métier en français, colonnes en snake_case (option `casing`),
 * suppression physique interdite par défaut (`restrict`) ; on archive avec `archive_le`.
 */
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn, boolean, check, date, index, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, text, time, timestamp, unique, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

const id = () => integer().primaryKey().generatedAlwaysAsIdentity();
const horodatage = () => timestamp({ withTimezone: true });
const creeLe = () => horodatage().notNull().defaultNow();
const vers = (c: () => AnyPgColumn, onDelete: 'restrict' | 'cascade' | 'set null' = 'restrict') => integer().references(c, { onDelete });

// ─── Énumérations ────────────────────────────────────────────────────────────
export const cycle = pgEnum('cycle', ['licence', 'master', 'ingenieur']);
export const typeSeance = pgEnum('type_seance', ['COURS', 'TD', 'TP']);
export const typeSalle = pgEnum('type_salle', ['AMPHI', 'TD', 'TP']);
export const statutInscription = pgEnum('statut_inscription', ['inscrit', 'redoublant', 'conge', 'abandon', 'exclu', 'diplome']);
export const statutEnseignant = pgEnum('statut_enseignant', ['permanent', 'vacataire']);
export const statutEdt = pgEnum('statut_edt', ['brouillon', 'valide']);
export const statutSeance = pgEnum('statut_seance', ['programmee', 'effectuee', 'non_assuree', 'annulee', 'reportee']);
export const natureSeance = pgEnum('nature_seance', ['normale', 'recuperation', 'remplacement', 'ponctuelle']);
export const statutPresence = pgEnum('statut_presence', ['present', 'absent', 'retard']);
export const etatJustification = pgEnum('etat_justification', ['non_justifiee', 'en_attente', 'justifiee']);
export const statutJustificatif = pgEnum('statut_justificatif', ['en_attente', 'complement', 'accepte', 'refuse']);
export const statutAbsenceEns = pgEnum('statut_absence_ens', ['declaree', 'constatee', 'en_verification', 'justifiee', 'non_justifiee']);
export const statutRecup = pgEnum('statut_recup', ['proposee', 'validee', 'refusee', 'effectuee']);
export const typeEvaluation = pgEnum('type_evaluation', ['CC', 'TP', 'EXAMEN', 'RATTRAPAGE']);
export const statutEvaluation = pgEnum('statut_evaluation', ['planifiee', 'validee', 'annulee']);
export const statutPfe = pgEnum('statut_pfe', ['propose', 'valide', 'en_cours', 'pret', 'soutenu', 'refuse']);
export const roleJury = pgEnum('role_jury', ['president', 'examinateur', 'encadreur', 'invite']);
export const statutReunion = pgEnum('statut_reunion', ['planifiee', 'tenue', 'reportee', 'annulee']);
export const statutDossier = pgEnum('statut_dossier', ['signale', 'instruction', 'convoque', 'decide', 'notifie', 'recours', 'clos', 'classe']);
export const natureFaits = pgEnum('nature_faits', ['tentative_fraude', 'fraude', 'perturbation', 'insubordination', 'violence', 'degradation', 'manquement', 'autre']);
export const statutRecours = pgEnum('statut_recours', ['depose', 'recevable', 'accepte', 'rejete']);
export const execution = pgEnum('execution_mesure', ['a_executer', 'en_cours', 'executee', 'suspendue', 'annulee']);
export const statutDocument = pgEnum('statut_document', ['brouillon', 'valide', 'archive']);
export const sensDocument = pgEnum('sens_document', ['entrant', 'sortant', 'interne']);
export const confidentialite = pgEnum('confidentialite', ['interne', 'restreint', 'confidentiel']);
export const statutDemande = pgEnum('statut_demande', ['recue', 'en_cours', 'prete', 'refusee']);

// ─── Comptes, rôles, sessions, audit ─────────────────────────────────────────
export const utilisateurs = pgTable('utilisateurs', {
  id: id(),
  email: text().notNull().unique(),
  motDePasse: text().notNull(),
  nom: text().notNull(),
  prenom: text().notNull(),
  actif: boolean().notNull().default(true),
  doitChangerMdp: boolean().notNull().default(true),
  echecs: integer().notNull().default(0),
  verrouilleJusqua: horodatage(),
  derniereConnexion: horodatage(),
  etudiantId: vers(() => etudiants.id).unique(),
  enseignantId: vers(() => enseignants.id).unique(),
  creeLe: creeLe(),
}, (t) => [check('compte_un_seul_dossier', sql`${t.etudiantId} is null or ${t.enseignantId} is null`)]);

export const roles = pgTable('roles', { code: text().primaryKey(), libelle: text().notNull(), description: text().notNull().default('') });
export const permissions = pgTable('permissions', { code: text().primaryKey(), module: text().notNull(), libelle: text().notNull() });
export const rolePermissions = pgTable('role_permissions', {
  role: text().notNull().references(() => roles.code, { onDelete: 'cascade' }),
  permission: text().notNull().references(() => permissions.code, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.role, t.permission] })]);
export const utilisateurRoles = pgTable('utilisateur_roles', {
  utilisateurId: vers(() => utilisateurs.id, 'cascade').notNull(),
  role: text().notNull().references(() => roles.code),
}, (t) => [primaryKey({ columns: [t.utilisateurId, t.role] })]);

/** Seule l'empreinte SHA-256 du jeton est conservée : une fuite de la table n'ouvre aucune session. */
export const sessions = pgTable('sessions', {
  empreinte: text().primaryKey(),
  utilisateurId: vers(() => utilisateurs.id, 'cascade').notNull(),
  creeLe: creeLe(),
  vueLe: creeLe(),
  expireLe: horodatage().notNull(),
  ip: text(),
  agent: text(),
}, (t) => [index().on(t.utilisateurId)]);

/** Journal en ajout seul : un déclencheur (migration 0001) refuse UPDATE et DELETE. */
export const audit = pgTable('audit', {
  id: id(),
  le: creeLe(),
  utilisateurId: vers(() => utilisateurs.id),
  action: text().notNull(),
  entite: text().notNull(),
  entiteId: text(),
  details: jsonb(),
  confidentiel: boolean().notNull().default(false),
  ip: text(),
}, (t) => [index().on(t.le), index().on(t.entite, t.entiteId)]);

export const parametres = pgTable('parametres', {
  cle: text().primaryKey(),
  valeur: jsonb().notNull(),
  libelle: text().notNull(),
  description: text().notNull().default(''),
  /** Un paramètre réglementaire ne produit d'effet qu'une fois validé par le responsable compétent. */
  reglementaire: boolean().notNull().default(false),
  validePar: vers(() => utilisateurs.id),
  valideLe: horodatage(),
});
export const compteurs = pgTable('compteurs', { cle: text().primaryKey(), valeur: integer().notNull() });

// ─── Référentiels pédagogiques ───────────────────────────────────────────────
export const annees = pgTable('annees', {
  id: id(), libelle: text().notNull().unique(), debut: date().notNull(), fin: date().notNull(), active: boolean().notNull().default(false), archiveLe: horodatage(),
}, (t) => [check('annee_dates', sql`${t.fin} > ${t.debut}`), uniqueIndex('une_seule_annee_active').on(t.active).where(sql`${t.active}`)]);
export const semestres = pgTable('semestres', {
  id: id(), anneeId: vers(() => annees.id).notNull(), numero: integer().notNull(), debut: date().notNull(), fin: date().notNull(), actif: boolean().notNull().default(false), archiveLe: horodatage(),
  /** Dernier jour des cours : au-delà, la période d'examens est libre de séances hebdomadaires. */
  finCours: date(),
}, (t) => [check('semestre_fin_cours', sql`${t.finCours} between ${t.debut} and ${t.fin}`), unique().on(t.anneeId, t.numero), check('semestre_numero', sql`${t.numero} in (1, 2)`), check('semestre_dates', sql`${t.fin} > ${t.debut}`), uniqueIndex('un_seul_semestre_actif').on(t.actif).where(sql`${t.actif}`)]);
export const niveaux = pgTable('niveaux', { id: id(), code: text().notNull().unique(), libelle: text().notNull(), cycle: cycle().notNull(), ordre: integer().notNull().default(0), archiveLe: horodatage() });
export const specialites = pgTable('specialites', {
  id: id(), code: text().notNull().unique(), intitule: text().notNull(), intituleAr: text(), cycle: cycle().notNull(), responsableId: vers(() => enseignants.id), archiveLe: horodatage(),
});
/** Une promotion = un niveau, dans une spécialité, pour une année universitaire. */
export const promotions = pgTable('promotions', {
  id: id(), anneeId: vers(() => annees.id).notNull(), niveauId: vers(() => niveaux.id).notNull(), specialiteId: vers(() => specialites.id).notNull(), archiveLe: horodatage(),
}, (t) => [unique().on(t.anneeId, t.niveauId, t.specialiteId)]);
export const groupes = pgTable('groupes', {
  id: id(), promotionId: vers(() => promotions.id).notNull(), code: text().notNull(), parentId: vers((): AnyPgColumn => groupes.id), capacite: integer().notNull().default(30), archiveLe: horodatage(),
}, (t) => [unique().on(t.promotionId, t.code)]);
export const modules = pgTable('modules', {
  id: id(), code: text().notNull().unique(), intitule: text().notNull(),
  niveauId: vers(() => niveaux.id).notNull(), specialiteId: vers(() => specialites.id).notNull(), semestre: integer().notNull(),
  coefficient: numeric({ precision: 4, scale: 1, mode: 'number' }).notNull().default(1), credits: integer().notNull().default(0),
  nbCours: integer().notNull().default(1), nbTd: integer().notNull().default(0), nbTp: integer().notNull().default(0),
  langue: text().notNull().default('Français'), responsableId: vers(() => enseignants.id), archiveLe: horodatage(),
}, (t) => [check('module_semestre', sql`${t.semestre} in (1, 2)`), index().on(t.niveauId, t.specialiteId)]);
export const salles = pgTable('salles', {
  id: id(), code: text().notNull().unique(), type: typeSalle().notNull(), capacite: integer().notNull(), partagee: boolean().notNull().default(false), archiveLe: horodatage(),
}, (t) => [check('salle_capacite', sql`${t.capacite} > 0`)]);
export const creneaux = pgTable('creneaux', {
  id: id(), ordre: integer().notNull().unique(), debut: time().notNull(), fin: time().notNull(), archiveLe: horodatage(),
}, (t) => [check('creneau_heures', sql`${t.fin} > ${t.debut}`)]);
export const joursFeries = pgTable('jours_feries', { id: id(), date: date().notNull().unique(), libelle: text().notNull(), archiveLe: horodatage() });

// ─── Étudiants ───────────────────────────────────────────────────────────────
export const etudiants = pgTable('etudiants', {
  id: id(), matricule: text().notNull().unique(), nom: text().notNull(), prenom: text().notNull(), nomAr: text(), prenomAr: text(),
  dateNaissance: date(), lieuNaissance: text(), email: text(), telephone: text(), archiveLe: horodatage(), creeLe: creeLe(),
}, (t) => [index().on(t.nom, t.prenom)]);
export const inscriptions = pgTable('inscriptions', {
  id: id(), etudiantId: vers(() => etudiants.id).notNull(), anneeId: vers(() => annees.id).notNull(), promotionId: vers(() => promotions.id).notNull(),
  groupeId: vers(() => groupes.id), statut: statutInscription().notNull().default('inscrit'), creeLe: creeLe(),
}, (t) => [unique().on(t.etudiantId, t.anneeId), index().on(t.promotionId), index().on(t.groupeId)]);
export const mouvementsGroupe = pgTable('mouvements_groupe', {
  id: id(), inscriptionId: vers(() => inscriptions.id).notNull(), ancienGroupeId: vers(() => groupes.id), nouveauGroupeId: vers(() => groupes.id),
  motif: text().notNull(), par: vers(() => utilisateurs.id).notNull(), le: creeLe(),
});

// ─── Enseignants et charges ──────────────────────────────────────────────────
export const enseignants = pgTable('enseignants', {
  id: id(), matricule: text().notNull().unique(), nom: text().notNull(), prenom: text().notNull(), nomAr: text(), prenomAr: text(),
  grade: text().notNull(), specialite: text(), statut: statutEnseignant().notNull().default('permanent'), email: text(), telephone: text(),
  chargeStatutaire: numeric({ precision: 5, scale: 2, mode: 'number' }), archiveLe: horodatage(), creeLe: creeLe(),
});
export const indisponibilites = pgTable('indisponibilites', {
  id: id(), enseignantId: vers(() => enseignants.id, 'cascade').notNull(), jour: integer().notNull(), creneauId: vers(() => creneaux.id).notNull(), motif: text(),
}, (t) => [unique().on(t.enseignantId, t.jour, t.creneauId)]);
export const affectations = pgTable('affectations', {
  id: id(), semestreId: vers(() => semestres.id).notNull(), enseignantId: vers(() => enseignants.id).notNull(), moduleId: vers(() => modules.id).notNull(),
  type: typeSeance().notNull(), promotionId: vers(() => promotions.id).notNull(), groupeId: vers(() => groupes.id),
  seancesSemaine: integer().notNull().default(1), archiveLe: horodatage(), creeLe: creeLe(),
}, (t) => [
  unique('affectation_unique').on(t.semestreId, t.enseignantId, t.moduleId, t.type, t.promotionId, t.groupeId).nullsNotDistinct(),
  check('affectation_seances', sql`${t.seancesSemaine} between 1 and 10`), index().on(t.enseignantId),
]);

// ─── Emplois du temps et séances datées ──────────────────────────────────────
/** Jour : 0 = samedi, 1 = dimanche … 5 = jeudi (semaine universitaire algérienne). */
export const edt = pgTable('edt', {
  id: id(), semestreId: vers(() => semestres.id).notNull(), jour: integer().notNull(), creneauId: vers(() => creneaux.id).notNull(),
  moduleId: vers(() => modules.id).notNull(), type: typeSeance().notNull(), promotionId: vers(() => promotions.id).notNull(), groupeId: vers(() => groupes.id),
  enseignantId: vers(() => enseignants.id).notNull(), salleId: vers(() => salles.id), enLigne: boolean().notNull().default(false),
  statut: statutEdt().notNull().default('brouillon'),
  /** Première date à laquelle cette ligne produit des séances (évite tout historique rétroactif). */
  valideDu: date(), archiveLe: horodatage(), creeLe: creeLe(),
}, (t) => [
  check('edt_jour', sql`${t.jour} between 0 and 5`),
  check('edt_salle_ou_en_ligne', sql`${t.enLigne} = (${t.salleId} is null)`),
  // Dernier rempart contre deux saisies simultanées : la base refuse elle-même le doublon.
  uniqueIndex('edt_salle_libre').on(t.semestreId, t.jour, t.creneauId, t.salleId).where(sql`${t.archiveLe} is null and ${t.salleId} is not null`),
  uniqueIndex('edt_enseignant_libre').on(t.semestreId, t.jour, t.creneauId, t.enseignantId).where(sql`${t.archiveLe} is null`),
  index().on(t.promotionId),
]);
export const edtHistorique = pgTable('edt_historique', {
  id: id(), edtId: vers(() => edt.id).notNull(), avant: jsonb(), apres: jsonb(), motif: text().notNull(), par: vers(() => utilisateurs.id).notNull(), le: creeLe(),
});
export const seances = pgTable('seances', {
  id: id(), edtId: vers(() => edt.id), date: date().notNull(), creneauId: vers(() => creneaux.id).notNull(), moduleId: vers(() => modules.id).notNull(),
  type: typeSeance().notNull(), promotionId: vers(() => promotions.id).notNull(), groupeId: vers(() => groupes.id), enseignantId: vers(() => enseignants.id).notNull(),
  salleId: vers(() => salles.id), statut: statutSeance().notNull().default('programmee'), nature: natureSeance().notNull().default('normale'),
  appelLe: horodatage(), appelPar: vers(() => utilisateurs.id), observation: text(),
}, (t) => [unique().on(t.edtId, t.date), index().on(t.date), index().on(t.enseignantId, t.date)]);

// ─── Absences des étudiants ──────────────────────────────────────────────────
export const presences = pgTable('presences', {
  id: id(), seanceId: vers(() => seances.id).notNull(), etudiantId: vers(() => etudiants.id).notNull(), statut: statutPresence().notNull(),
  justification: etatJustification(), justificatifId: vers(() => justificatifs.id), saisiPar: vers(() => utilisateurs.id).notNull(), saisiLe: creeLe(),
}, (t) => [unique().on(t.seanceId, t.etudiantId), index().on(t.etudiantId), check('justification_si_absent', sql`(${t.statut} = 'absent') = (${t.justification} is not null)`)]);
export const presenceCorrections = pgTable('presence_corrections', {
  id: id(), presenceId: vers(() => presences.id).notNull(), ancien: statutPresence().notNull(), nouveau: statutPresence().notNull(), motif: text().notNull(),
  par: vers(() => utilisateurs.id).notNull(), le: creeLe(),
});
export const justificatifs = pgTable('justificatifs', {
  id: id(), etudiantId: vers(() => etudiants.id).notNull(), du: date().notNull(), au: date().notNull(), motif: text().notNull(), commentaire: text(),
  fichierId: uuid().references(() => fichiers.id), statut: statutJustificatif().notNull().default('en_attente'), horsDelai: boolean().notNull().default(false),
  motifDecision: text(), traitePar: vers(() => utilisateurs.id), traiteLe: horodatage(), deposeLe: creeLe(),
  /** Code de suivi d'origine lorsque la demande vient du portail étudiant : garantit un import sans doublon. */
  codePortail: text().unique(),
  /** Pièces remplacées lors d'un complément : elles restent consultables. */
  piecesAnterieures: jsonb().$type<{ id: string; nom: string }[]>().notNull().default([]),
}, (t) => [check('justificatif_dates', sql`${t.au} >= ${t.du}`), index().on(t.etudiantId), index().on(t.statut)]);
export const justificatifHistorique = pgTable('justificatif_historique', {
  id: id(), justificatifId: vers(() => justificatifs.id).notNull(), statut: statutJustificatif().notNull(), motif: text(), par: vers(() => utilisateurs.id), le: creeLe(),
});
/** Une alerte par étudiant, module, semestre et seuil : pas de notification répétée. */
export const alertesAbsence = pgTable('alertes_absence', {
  id: id(), etudiantId: vers(() => etudiants.id).notNull(), moduleId: vers(() => modules.id).notNull(), semestreId: vers(() => semestres.id).notNull(),
  seuil: integer().notNull(), nombre: integer().notNull(), le: creeLe(), suiviPar: vers(() => utilisateurs.id), suiviLe: horodatage(), suivi: text(),
}, (t) => [unique().on(t.etudiantId, t.moduleId, t.semestreId, t.seuil)]);

// ─── Absences des enseignants ────────────────────────────────────────────────
export const absencesEnseignants = pgTable('absences_enseignants', {
  id: id(), enseignantId: vers(() => enseignants.id).notNull(), seanceId: vers(() => seances.id).notNull().unique(), prevue: boolean().notNull().default(false),
  origine: text().notNull(), statut: statutAbsenceEns().notNull(),
  /** Champs confidentiels : exposés seulement à l'intéressé et aux titulaires de `absences_ens.confidentiel`. */
  motifConfidentiel: text(), fichierId: uuid().references(() => fichiers.id), piecesAnterieures: jsonb().$type<{ id: string; nom: string }[]>().notNull().default([]),
  decisionsAnterieures: jsonb().$type<{ statut: string; motif: string | null; le: string }[]>().notNull().default([]),
  signalePar: vers(() => utilisateurs.id).notNull(), signaleLe: creeLe(), decidePar: vers(() => utilisateurs.id), decideLe: horodatage(), decisionMotif: text(),
}, (t) => [index().on(t.enseignantId), check('absence_ens_origine', sql`${t.origine} in ('declaree', 'constatee')`)]);
export const recuperations = pgTable('recuperations', {
  id: id(), absenceId: vers(() => absencesEnseignants.id).notNull(), nature: natureSeance().notNull(), date: date().notNull(), creneauId: vers(() => creneaux.id).notNull(),
  salleId: vers(() => salles.id), enseignantId: vers(() => enseignants.id).notNull(), statut: statutRecup().notNull().default('proposee'), seanceId: vers(() => seances.id),
  proposePar: vers(() => utilisateurs.id).notNull(), proposeLe: creeLe(), decidePar: vers(() => utilisateurs.id), decideLe: horodatage(), motif: text(),
}, (t) => [uniqueIndex('une_recuperation_active').on(t.absenceId).where(sql`${t.statut} <> 'refusee'`)]);
/** Demande d'explication (formulaire SMQ-QST-Ar, « استفسار »). */
export const questionnaires = pgTable('questionnaires', {
  id: id(), numero: text().notNull().unique(), enseignantId: vers(() => enseignants.id).notNull(), objet: text().notNull(), emisLe: creeLe(), emisPar: vers(() => utilisateurs.id).notNull(),
  remisLe: horodatage(), echeance: horodatage(), reponse: text(), reponduLe: horodatage(), avisResponsable: text(), avisLe: horodatage(),
});

// ─── Évaluations, notes, délibérations ───────────────────────────────────────
export const evaluations = pgTable('evaluations', {
  id: id(), semestreId: vers(() => semestres.id).notNull(), moduleId: vers(() => modules.id).notNull(), promotionId: vers(() => promotions.id).notNull(), groupeId: vers(() => groupes.id),
  type: typeEvaluation().notNull(), date: date().notNull(), debut: time().notNull(), fin: time().notNull(), poids: numeric({ precision: 4, scale: 2, mode: 'number' }).notNull().default(1),
  responsableId: vers(() => enseignants.id).notNull(), statut: statutEvaluation().notNull().default('planifiee'), valideePar: vers(() => utilisateurs.id), valideeLe: horodatage(),
}, (t) => [check('evaluation_heures', sql`${t.fin} > ${t.debut}`), check('evaluation_poids', sql`${t.poids} > 0`), index().on(t.promotionId, t.date)]);
export const evaluationSalles = pgTable('evaluation_salles', {
  evaluationId: vers(() => evaluations.id, 'cascade').notNull(), salleId: vers(() => salles.id).notNull(),
}, (t) => [primaryKey({ columns: [t.evaluationId, t.salleId] })]);
export const surveillances = pgTable('surveillances', {
  evaluationId: vers(() => evaluations.id, 'cascade').notNull(), enseignantId: vers(() => enseignants.id).notNull(), salleId: vers(() => salles.id).notNull(),
}, (t) => [primaryKey({ columns: [t.evaluationId, t.enseignantId] })]);
export const notes = pgTable('notes', {
  id: id(), evaluationId: vers(() => evaluations.id).notNull(), etudiantId: vers(() => etudiants.id).notNull(), valeur: numeric({ precision: 4, scale: 2, mode: 'number' }),
  absent: boolean().notNull().default(false), justification: etatJustification(), saisiPar: vers(() => utilisateurs.id).notNull(), saisiLe: creeLe(),
}, (t) => [unique().on(t.evaluationId, t.etudiantId), index().on(t.etudiantId), check('note_bornes', sql`${t.valeur} between 0 and 20`), check('note_ou_absence', sql`not (${t.absent} and ${t.valeur} is not null)`)]);
export const noteHistorique = pgTable('note_historique', {
  id: id(), noteId: vers(() => notes.id).notNull(), ancienne: jsonb().notNull(), nouvelle: jsonb().notNull(), motif: text(), apresValidation: boolean().notNull(), par: vers(() => utilisateurs.id).notNull(), le: creeLe(),
});
export const deliberations = pgTable('deliberations', {
  id: id(), promotionId: vers(() => promotions.id).notNull(), semestreId: vers(() => semestres.id).notNull(), rattrapage: boolean().notNull().default(false), date: date().notNull(),
  observations: text(), clotureeLe: horodatage(), clotureePar: vers(() => utilisateurs.id),
}, (t) => [unique().on(t.promotionId, t.semestreId, t.rattrapage)]);
export const deliberationDecisions = pgTable('deliberation_decisions', {
  deliberationId: vers(() => deliberations.id, 'cascade').notNull(), etudiantId: vers(() => etudiants.id).notNull(), moyenne: numeric({ precision: 4, scale: 2, mode: 'number' }), decision: text().notNull(), observation: text(),
}, (t) => [primaryKey({ columns: [t.deliberationId, t.etudiantId] })]);

// ─── PFE, soutenances, réunions ──────────────────────────────────────────────
export const pfe = pgTable('pfe', {
  id: id(), promotionId: vers(() => promotions.id).notNull(), sujet: text().notNull(), description: text(), encadreurId: vers(() => enseignants.id).notNull(), coEncadreur: text(),
  langue: text().notNull().default('Français'), organisme: text(), statut: statutPfe().notNull().default('propose'), avancement: integer().notNull().default(0), archiveLe: horodatage(), creeLe: creeLe(),
}, (t) => [check('pfe_avancement', sql`${t.avancement} between 0 and 100`), index().on(t.promotionId)]);
export const pfeEtudiants = pgTable('pfe_etudiants', {
  pfeId: vers(() => pfe.id, 'cascade').notNull(), etudiantId: vers(() => etudiants.id).notNull(),
}, (t) => [primaryKey({ columns: [t.pfeId, t.etudiantId] })]);
export const pfeSuivis = pgTable('pfe_suivis', {
  id: id(), pfeId: vers(() => pfe.id).notNull(), avancement: integer().notNull(), commentaire: text().notNull(), par: vers(() => utilisateurs.id).notNull(), le: creeLe(),
});
export const soutenances = pgTable('soutenances', {
  id: id(), pfeId: vers(() => pfe.id).notNull().unique(), date: date().notNull(), debut: time().notNull(), fin: time().notNull(), salleId: vers(() => salles.id).notNull(),
  note: numeric({ precision: 4, scale: 2, mode: 'number' }), observations: text(),
}, (t) => [check('soutenance_heures', sql`${t.fin} > ${t.debut}`)]);
export const jurys = pgTable('jurys', {
  soutenanceId: vers(() => soutenances.id, 'cascade').notNull(), enseignantId: vers(() => enseignants.id).notNull(), role: roleJury().notNull(),
}, (t) => [primaryKey({ columns: [t.soutenanceId, t.enseignantId] })]);
export const reunions = pgTable('reunions', {
  id: id(), titre: text().notNull(), type: text().notNull(), specialiteId: vers(() => specialites.id), date: date().notNull(), heure: time().notNull(), lieu: text().notNull(),
  ordreDuJour: text().notNull(), statut: statutReunion().notNull().default('planifiee'), compteRendu: text(), organisateurId: vers(() => utilisateurs.id).notNull(), creeLe: creeLe(),
});
export const reunionParticipants = pgTable('reunion_participants', {
  reunionId: vers(() => reunions.id, 'cascade').notNull(), utilisateurId: vers(() => utilisateurs.id).notNull(), present: boolean(), motif: text(),
}, (t) => [primaryKey({ columns: [t.reunionId, t.utilisateurId] })]);

// ─── Conseil de discipline (cloisonné) ───────────────────────────────────────
export const dossiers = pgTable('dossiers', {
  id: id(), reference: text().notNull().unique(), etudiantId: vers(() => etudiants.id).notNull(), dateIncident: date().notNull(), heureIncident: time(), lieu: text(), activite: text(),
  nature: natureFaits().notNull(), natureAutre: text(), description: text().notNull(), degre: integer(), statut: statutDossier().notNull().default('signale'),
  declarantId: vers(() => utilisateurs.id).notNull(), echeance: date(), motifClassement: text(), creeLe: creeLe(), closLe: horodatage(),
}, (t) => [check('dossier_degre', sql`${t.degre} in (1, 2)`), index().on(t.etudiantId), index().on(t.statut)]);
export const dossierMembres = pgTable('dossier_membres', {
  dossierId: vers(() => dossiers.id, 'cascade').notNull(), utilisateurId: vers(() => utilisateurs.id).notNull(), role: text().notNull(), le: creeLe(),
}, (t) => [primaryKey({ columns: [t.dossierId, t.utilisateurId] })]);
export const dossierPieces = pgTable('dossier_pieces', {
  id: id(), dossierId: vers(() => dossiers.id).notNull(), fichierId: uuid().notNull().references(() => fichiers.id), type: text().notNull(), communiquee: boolean().notNull().default(false),
  par: vers(() => utilisateurs.id).notNull(), le: creeLe(),
});
export const dossierControles = pgTable('dossier_controles', {
  id: id(), dossierId: vers(() => dossiers.id).notNull(), libelle: text().notNull(), fait: boolean().notNull().default(false), par: vers(() => utilisateurs.id), le: horodatage(),
});
export const dossierEvenements = pgTable('dossier_evenements', {
  id: id(), dossierId: vers(() => dossiers.id).notNull(), type: text().notNull(), detail: text().notNull(), par: vers(() => utilisateurs.id), le: creeLe(),
}, (t) => [index().on(t.dossierId)]);
export const conseils = pgTable('conseils', {
  id: id(), dossierId: vers(() => dossiers.id).notNull(), date: date().notNull(), heure: time().notNull(), lieu: text().notNull(), ordreDuJour: text().notNull(),
  statut: statutReunion().notNull().default('planifiee'), motifReport: text(), convocationEnvoyeeLe: date(), convocationRecueLe: date(), modeEnvoi: text(), deroulement: text(),
});
export const conseilParticipants = pgTable('conseil_participants', {
  conseilId: vers(() => conseils.id, 'cascade').notNull(), utilisateurId: vers(() => utilisateurs.id).notNull(), present: boolean(), motif: text(),
}, (t) => [primaryKey({ columns: [t.conseilId, t.utilisateurId] })]);
export const observationsEtudiant = pgTable('observations_etudiant', {
  id: id(), dossierId: vers(() => dossiers.id).notNull(), texte: text().notNull(), fichierId: uuid().references(() => fichiers.id), le: creeLe(),
});
export const decisions = pgTable('decisions', {
  id: id(), dossierId: vers(() => dossiers.id).notNull().unique(), mesure: text().notNull(), motifs: text().notNull(), date: date().notNull(), autorite: text().notNull(),
  enregistrePar: vers(() => utilisateurs.id).notNull(), enregistreLe: creeLe(), notifieeLe: date(), execution: execution().notNull().default('a_executer'), executionLe: date(),
});
export const recours = pgTable('recours', {
  id: id(), dossierId: vers(() => dossiers.id).notNull().unique(), texte: text().notNull(), fichierId: uuid().references(() => fichiers.id), statut: statutRecours().notNull().default('depose'),
  deposeLe: creeLe(), reponse: text(), traitePar: vers(() => utilisateurs.id), traiteLe: horodatage(),
});

// ─── Documents, demandes, fichiers, notifications ────────────────────────────
export const fichiers = pgTable('fichiers', {
  id: uuid().primaryKey().defaultRandom(), nom: text().notNull(), mime: text().notNull(), taille: integer().notNull(), sha256: text().notNull(),
  contexte: text().notNull(), deposePar: vers(() => utilisateurs.id), deposeLe: creeLe(),
});
export const documents = pgTable('documents', {
  id: id(), reference: text().notNull().unique(), categorie: text().notNull(), titre: text().notNull(), sens: sensDocument().notNull().default('interne'), correspondant: text(),
  date: date().notNull(), anneeId: vers(() => annees.id).notNull(), confidentialite: confidentialite().notNull().default('interne'), statut: statutDocument().notNull().default('brouillon'),
  aArchiverLe: date(), creePar: vers(() => utilisateurs.id).notNull(), creeLe: creeLe(), validePar: vers(() => utilisateurs.id), valideLe: horodatage(),
}, (t) => [index().on(t.categorie)]);
export const documentVersions = pgTable('document_versions', {
  id: id(), documentId: vers(() => documents.id).notNull(), numero: integer().notNull(), fichierId: uuid().notNull().references(() => fichiers.id), commentaire: text(), par: vers(() => utilisateurs.id).notNull(), le: creeLe(),
}, (t) => [unique().on(t.documentId, t.numero)]);
/** Remplacement d'un modèle livré dans `modeles/` par une version déposée depuis l'application. */
export const modelesPersonnalises = pgTable('modeles_personnalises', {
  id: id(), code: text().notNull(), numero: integer().notNull(), fichierId: uuid().notNull().references(() => fichiers.id), actif: boolean().notNull().default(true), par: vers(() => utilisateurs.id).notNull(), le: creeLe(),
}, (t) => [unique().on(t.code, t.numero), uniqueIndex('un_modele_actif').on(t.code).where(sql`${t.actif}`)]);
export const demandes = pgTable('demandes', {
  id: id(), code: text().notNull().unique(), etudiantId: vers(() => etudiants.id).notNull(), type: text().notNull(), precisions: text(), statut: statutDemande().notNull().default('recue'),
  source: text().notNull().default('infodept'), reponse: text(), traitePar: vers(() => utilisateurs.id), traiteLe: horodatage(), creeLe: creeLe(),
}, (t) => [index().on(t.statut)]);
export const notifications = pgTable('notifications', {
  id: id(), utilisateurId: vers(() => utilisateurs.id, 'cascade').notNull(), type: text().notNull(), titre: text().notNull(), corps: text().notNull().default(''), lien: text(),
  creeLe: creeLe(), lueLe: horodatage(), courrielLe: horodatage(), courrielEssais: integer().notNull().default(0),
}, (t) => [index().on(t.utilisateurId, t.lueLe)]);
