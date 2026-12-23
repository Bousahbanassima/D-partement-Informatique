/** Remplissage des modèles Word officiels. Chaque modèle déclare ses droits, ses paramètres et ses données. */
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { sql } from 'drizzle-orm';
import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';
import { z, type ZodObject } from 'zod';
import { ligne, lignes, type Ligne, type Tx } from '../db';
import { zDate, zId, zIdOpt, zOptionnel, zTexte } from '../noyau/api';
import { peut, type Utilisateur } from '../noyau/auth';
import { conflit, ErreurMetier, exiger, invalide, refus } from '../noyau/erreurs';
import { lireFichier } from '../noyau/fichiers';
import { parametre } from '../noyau/parametres';
import type { Permission } from '../noyau/permissions';
import { aujourdhui } from '../services/edt';
import { JOURS } from '../services/edt-regles';

export const fr = (d: string | null | undefined) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
export const moment = (d: Date | string | null) => (d ? new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Algiers', dateStyle: 'short', timeStyle: 'short' }).format(new Date(d)) : '');
type Modele = {
  titre: string; perm: Permission[]; provisoire?: boolean; confidentiel?: boolean; schema: ZodObject;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  donnees: (tx: Tx, u: Utilisateur, p: any) => Promise<{ nom: string; valeurs: Ligne }>;
};

const GENERAL: Permission[] = ['documents.generer'];
const AVEC_SOI: Permission[] = ['documents.generer', 'documents.generer_siens'];
async function enseignant(tx: Tx, u: Utilisateur, id: number) {
  if (u.enseignantId !== id && !peut(u, 'documents.generer')) throw refus('Vous ne pouvez générer que vos propres documents.');
  const e = exiger(await ligne(tx, sql`select * from enseignants where id = ${id}`), 'Enseignant');
  return { ...e, complet: `${e.nom} ${e.prenom}`, completAr: e.nom_ar && e.prenom_ar ? `${e.nom_ar} ${e.prenom_ar}` : `${e.nom} ${e.prenom}` } as Ligne;
}
async function etudiant(tx: Tx, id: number) {
  const e = exiger(await ligne(tx, sql`select e.*, p.libelle as promotion, p.niveau, p.intitule, p.intitule_ar, p.cycle, g.code as groupe from etudiants e left join lateral (select * from inscriptions where etudiant_id = e.id order by annee_id desc limit 1) i on true left join v_promotions p on p.id = i.promotion_id left join groupes g on g.id = i.groupe_id where e.id = ${id}`), 'Étudiant');
  return { ...e, complet: `${e.nom} ${e.prenom}`, completAr: e.nom_ar && e.prenom_ar ? `${e.nom_ar} ${e.prenom_ar}` : `${e.nom} ${e.prenom}` } as Ligne;
}
const annee = async (tx: Tx, id: number) => exiger(await ligne(tx, sql`select libelle from annees where id = ${id}`), 'Année').libelle as string;
const HEURES_MODELE = ['08:30-10:00', '10:00-11:30', '12:00-13:30', '13:30-15:00', '15:00-16:30'];
/** Les colonnes horaires des modèles SMQ sont imprimées : elles doivent correspondre aux créneaux paramétrés. */
async function colonnes(tx: Tx) {
  const c = await lignes(tx, sql`select id, debut, fin from creneaux where archive_le is null order by ordre`);
  const libelles = c.map((x) => `${x.debut}-${x.fin}`);
  if (libelles.join() !== HEURES_MODELE.join()) throw conflit('Les créneaux paramétrés diffèrent des horaires imprimés sur le modèle SMQ. Utilisez l’export PDF ou Excel, ou déposez un modèle adapté.');
  return c.map((x) => x.id as number);
}
const cellule = (l: Ligne[], avec: 'enseignant' | 'promotion') => l.map((x) => `${x.type} ${x.module}\n${avec === 'promotion' ? `${x.promotion}${x.groupe ? ` ${x.groupe}` : ''}` : x.enseignant}\n${x.salle}`).join('\n');
const SEANCES = sql`select x.jour, x.creneau_id, x.type, m.intitule as module, m.langue, p.libelle as promotion, x.promotion_id, x.groupe_id, g.code as groupe, e.nom as enseignant, x.enseignant_id, x.semestre_id, coalesce(s.code, 'En ligne') as salle from edt x join modules m on m.id = x.module_id join v_promotions p on p.id = x.promotion_id join enseignants e on e.id = x.enseignant_id left join groupes g on g.id = x.groupe_id left join salles s on s.id = x.salle_id where x.archive_le is null and x.statut = 'valide'`;
const LANGUES_AR: Record<string, string> = { licence: 'ليسانس', master: 'ماستر', ingenieur: 'مهندس دولة' };

async function dossierVisible(tx: Tx, u: Utilisateur, id: number) {
  return exiger(await ligne(tx, sql`select d.*, u.nom || ' ' || u.prenom as declarant from dossiers d join utilisateurs u on u.id = d.declarant_id where d.id = ${id} and (${peut(u, 'discipline.consulter')} or exists (select 1 from dossier_membres m where m.dossier_id = d.id and m.utilisateur_id = ${u.id}))`), 'Dossier');
}
async function bonneConduite(tx: Tx, u: Utilisateur, p: { etudiantId: number; diplome: string }, ar: boolean) {
  const e = await etudiant(tx, p.etudiantId);
  const sanction = await ligne(tx, sql`select 1 from decisions x join dossiers d on d.id = x.dossier_id where d.etudiant_id = ${p.etudiantId} and x.mesure <> 'Aucune mesure' and x.execution <> 'annulee'`);
  // L'attestation affirme l'absence de sanction. Le message reste neutre pour qui n'a pas accès aux dossiers.
  if (sanction) throw conflit(peut(u, 'discipline.consulter') ? 'Une mesure disciplinaire figure au dossier de cet étudiant : l’attestation ne peut pas être établie.' : 'Cette attestation doit être établie par le chef du département.');
  if (!e.date_naissance || !e.lieu_naissance) throw invalide('Complétez la date et le lieu de naissance dans la fiche étudiant.');
  return { nom: `Bonne_conduite_${e.matricule}`, valeurs: { etudiant: ar ? e.completAr : e.complet, naissance: fr(e.date_naissance), lieu: e.lieu_naissance, diplome: p.diplome, matricule: e.matricule, date: fr(aujourdhui()) } };
}
async function memoires(tx: Tx, u: Utilisateur, p: { enseignantId: number; anneeId: number }, cycle: string) {
  const e = await enseignant(tx, u, p.enseignantId);
  const l = await lignes(tx, sql`select f.sujet, f.langue, so.date, (select string_agg(e.nom || ' ' || e.prenom, ', ' order by e.nom) from pfe_etudiants pe join etudiants e on e.id = pe.etudiant_id where pe.pfe_id = f.id) as etudiants from pfe f join v_promotions p on p.id = f.promotion_id join soutenances so on so.pfe_id = f.id where f.encadreur_id = ${p.enseignantId} and p.annee_id = ${p.anneeId} and p.cycle = ${cycle} and f.statut = 'soutenu' order by so.date`);
  if (!l.length) throw conflit('Aucun mémoire soutenu pour cet enseignant durant cette année.');
  return { nom: `Memoires_${cycle}_${e.nom}`, valeurs: { enseignant: e.complet, grade: e.grade, annee: await annee(tx, p.anneeId), date: fr(aujourdhui()), lignes: l.map((x) => ({ ...x, dateSoutenance: fr(x.date) })) } };
}
const zEnsAnnee = z.object({ enseignantId: zId, anneeId: zId });
const zEtudiantDiplome = z.object({ etudiantId: zId, diplome: zTexte(200) });
async function evaluation(tx: Tx, u: Utilisateur, id: number) {
  const e = exiger(await ligne(tx, sql`select ev.*, m.intitule as module, p.libelle as promotion, p.niveau, p.intitule, a.libelle as annee, sm.numero, g.code as groupe, r.nom || ' ' || r.prenom as responsable from evaluations ev join modules m on m.id = ev.module_id join v_promotions p on p.id = ev.promotion_id join semestres sm on sm.id = ev.semestre_id join annees a on a.id = sm.annee_id left join groupes g on g.id = ev.groupe_id join enseignants r on r.id = ev.responsable_id where ev.id = ${id}`), 'Évaluation');
  if (e.responsable_id !== u.enseignantId && !peut(u, 'documents.generer', 'examens.gerer')) throw refus();
  return e;
}
async function conseilComplet(tx: Tx, u: Utilisateur, id: number) {
  const c = exiger(await ligne(tx, sql`select * from conseils where id = ${id}`), 'Séance');
  const d = await dossierVisible(tx, u, c.dossier_id);
  const e = await etudiant(tx, d.etudiant_id);
  return { c, d, e, base: { reference: d.reference, etudiant: e.complet, matricule: e.matricule, niveau: `${e.promotion ?? ''} ${e.groupe ?? ''}`.trim(), dateSeance: fr(c.date), heure: c.heure, lieu: c.lieu, ordre: c.ordre_du_jour, date: fr(aujourdhui()) } };
}

export const MODELES: Record<string, Modele> = {
  'SMQ-ABC-Fr': { titre: 'Attestation de bonne conduite (français)', perm: GENERAL, schema: zEtudiantDiplome, donnees: (tx, u, p) => bonneConduite(tx, u, p, false) },
  'SMQ-ABC-Ar': { titre: 'Attestation de bonne conduite (arabe)', perm: GENERAL, schema: zEtudiantDiplome, donnees: (tx, u, p) => bonneConduite(tx, u, p, true) },
  'SMQ-ATTME-Fr': {
    titre: 'Attestation de modules enseignés', perm: AVEC_SOI, schema: zEnsAnnee, donnees: async (tx, u, p) => {
      const e = await enseignant(tx, u, p.enseignantId);
      const l = await lignes(tx, sql`select m.intitule as module, p.libelle as niveau, string_agg(distinct a.type::text, '-' order by a.type::text) as type, 'Semestre ' || sm.numero as periode, m.langue from affectations a join modules m on m.id = a.module_id join v_promotions p on p.id = a.promotion_id join semestres sm on sm.id = a.semestre_id where a.enseignant_id = ${p.enseignantId} and sm.annee_id = ${p.anneeId} and a.archive_le is null group by 1, 2, 4, 5 order by 4, 1`);
      if (!l.length) throw conflit('Aucune affectation pour cet enseignant durant cette année.');
      const an = await annee(tx, p.anneeId);
      return { nom: `Modules_enseignes_${e.nom}`, valeurs: { enseignant: e.complet, grade: e.grade, date: fr(aujourdhui()), lignes: l.map((x) => ({ ...x, periode: `${x.periode}, ${an}` })) } };
    },
  },
  'SMQ-ACENS-Fr': {
    titre: "Affectation de la charge d'enseignement", perm: AVEC_SOI, schema: z.object({ enseignantId: zId, semestreId: zId }), donnees: async (tx, u, p) => {
      const e = await enseignant(tx, u, p.enseignantId);
      const c = await colonnes(tx);
      const l = await lignes(tx, sql`select * from (${SEANCES}) z where enseignant_id = ${p.enseignantId} and semestre_id = ${p.semestreId}`);
      const sm = exiger(await ligne(tx, sql`select sm.numero, a.libelle from semestres sm join annees a on a.id = sm.annee_id where sm.id = ${p.semestreId}`), 'Semestre');
      if (!l.length) throw conflit("Aucune séance validée pour cet enseignant durant ce semestre.");
      const jours = [...new Set(l.map((x) => x.jour as number))].sort();
      return { nom: `Charge_${e.nom}_S${sm.numero}`, valeurs: { semestre: String(sm.numero), annee: sm.libelle, enseignant: e.complet, grade: e.grade, statut: e.statut, statutaire: e.charge_statutaire ?? '', affectee: String(l.length * 1.5).replace('.', ','), lignes: jours.map((j) => ({ jour: JOURS[j], ...Object.fromEntries(c.map((id, i) => [`c${i + 1}`, cellule(l.filter((x) => x.jour === j && x.creneau_id === id), 'promotion')])) })) } };
    },
  },
  'SMQ-ATTEML-Fr': { titre: 'Attestation d’encadrement de mémoires de licence', perm: AVEC_SOI, schema: zEnsAnnee, donnees: (tx, u, p) => memoires(tx, u, p, 'licence') },
  'SMQ-ATTMME-Fr': { titre: 'Attestation de mémoires de master encadrés', perm: AVEC_SOI, schema: zEnsAnnee, donnees: (tx, u, p) => memoires(tx, u, p, 'master') },
  'DEP-ATSPFEL-Ar': {
    titre: 'Attestation de suivi des PFE de 3e année licence (arabe)', perm: AVEC_SOI, schema: zEnsAnnee, donnees: async (tx, u, p) => {
      const e = await enseignant(tx, u, p.enseignantId);
      if (!(await ligne(tx, sql`select 1 from pfe f join v_promotions p on p.id = f.promotion_id where p.niveau = 'L3' and p.annee_id = ${p.anneeId} and (f.encadreur_id = ${p.enseignantId} or p.responsable_id = ${p.enseignantId})`))) throw conflit('Cet enseignant n’a suivi aucun PFE de L3 durant cette année.');
      return { nom: `Suivi_PFE_${e.nom}`, valeurs: { enseignant: e.completAr, grade: e.grade, annee: await annee(tx, p.anneeId), ville: 'الشلف', date: fr(aujourdhui()) } };
    },
  },
  'SMQ-BRCE-Bi': {
    titre: 'Bordereau de remise des copies d’examen', perm: [...AVEC_SOI, 'examens.gerer'], schema: z.object({ evaluationId: zId }), donnees: async (tx, u, p) => {
      const e = await evaluation(tx, u, p.evaluationId);
      const n = (await ligne(tx, sql`select count(*) filter (where not absent) as n from notes where evaluation_id = ${e.id}`))!.n;
      return { nom: `Bordereau_${e.promotion}_${e.date}`, valeurs: { enseignant: e.responsable, module: e.module, section: `${e.promotion} ${e.groupe ?? ''}`.trim(), annee: e.annee, session: e.type === 'RATTRAPAGE' ? '☐ Normale / ☑ Rattrapage' : '☑ Normale / ☐ Rattrapage', date: fr(e.date), copies: n ? String(n) : '................' } };
    },
  },
  'SMQ-FPEEX-Ar': {
    titre: 'Liste de présence des étudiants à l’examen (émargement)', perm: [...AVEC_SOI, 'examens.gerer'], schema: z.object({ evaluationId: zId, salleId: zIdOpt }), donnees: async (tx, u, p) => {
      const e = await evaluation(tx, u, p.evaluationId);
      const salles = await lignes(tx, sql`select s.id, s.code, s.capacite from evaluation_salles es join salles s on s.id = es.salle_id where es.evaluation_id = ${e.id} order by s.code`);
      const inscrits = await lignes(tx, sql`select x.nom || ' ' || x.prenom as nom from inscriptions i join etudiants x on x.id = i.etudiant_id left join groupes g on g.id = i.groupe_id where i.promotion_id = ${e.promotion_id} and i.statut in ('inscrit','redoublant') and x.archive_le is null and (${e.groupe_id}::int is null or i.groupe_id = ${e.groupe_id} or g.parent_id = ${e.groupe_id}) order by x.nom, x.prenom`);
      // Répartition alphabétique : chaque salle est remplie jusqu'à sa capacité avant la suivante.
      let debut = 0, liste = inscrits;
      const salle = p.salleId ? salles.find((x) => x.id === p.salleId) : salles.length === 1 ? salles[0] : null;
      if (p.salleId && !salle) throw invalide("Cette salle n'est pas retenue pour l'évaluation.");
      // La dernière salle reçoit tous les étudiants restants : aucun nom n'est omis, même au-delà des places prévues.
      if (salle) for (const [i, x] of salles.entries()) { if (x.id === salle.id) { liste = i === salles.length - 1 ? inscrits.slice(debut) : inscrits.slice(debut, debut + x.capacite); break; } debut += x.capacite; }
      const demi = Math.ceil(liste.length / 2), num = (i: number) => String(debut + i + 1).padStart(2, '0');
      return { nom: `Emargement_${e.promotion}_${e.date}`, valeurs: { impair: e.numero === 1 ? '☑' : '☐', pair: e.numero === 2 ? '☑' : '☐', normale: e.type === 'RATTRAPAGE' ? '☐' : '☑', rattrapage: e.type === 'RATTRAPAGE' ? '☑' : '☐', date: fr(e.date), debut: e.debut, fin: e.fin, salle: salle?.code ?? salles.map((x) => x.code).join(', '), specialite: e.intitule, niveau: e.niveau, module: e.module, lignes: Array.from({ length: demi }, (_, i) => ({ a: num(i), nomA: liste[i].nom, b: liste[demi + i] ? num(demi + i) : '', nomB: liste[demi + i]?.nom ?? '' })) } };
    },
  },
  'SMQ-DSPFE-Ar': {
    titre: 'Demande de stage de fin d’études (arabe)', perm: AVEC_SOI, schema: z.object({ pfeId: zId, organisme: zOptionnel(200) }), donnees: async (tx, u, p) => {
      const f = exiger(await ligne(tx, sql`select f.*, p.cycle, p.intitule, p.intitule_ar, (select string_agg(e.nom || ' ' || e.prenom, '، ' order by e.nom) from pfe_etudiants pe join etudiants e on e.id = pe.etudiant_id where pe.pfe_id = f.id) as etudiants, p.responsable_id from pfe f join v_promotions p on p.id = f.promotion_id where f.id = ${p.pfeId}`), 'PFE');
      if (!peut(u, 'documents.generer') && f.encadreur_id !== u.enseignantId && f.responsable_id !== u.enseignantId) throw refus();
      const organisme = p.organisme ?? f.organisme;
      if (!organisme) throw invalide("Indiquez l'organisme d'accueil.");
      return { nom: `Demande_stage_${f.id}`, valeurs: { date: fr(aujourdhui()), organisme, diplome: LANGUES_AR[f.cycle], specialite: f.intitule_ar ?? f.intitule, sujet: f.sujet, etudiants: f.etudiants ?? '' } };
    },
  },
  'SMQ-EDT-Fr': {
    titre: 'Emploi du temps du semestre', perm: AVEC_SOI, schema: z.object({ promotionId: zId, semestreId: zId }), donnees: async (tx, _u, p) => {
      const c = await colonnes(tx);
      const l = await lignes(tx, sql`select * from (${SEANCES}) z where promotion_id = ${p.promotionId} and semestre_id = ${p.semestreId}`);
      if (!l.length) throw conflit("L'emploi du temps de cette promotion n'est pas encore validé.");
      const pr = exiger(await ligne(tx, sql`select p.*, a.libelle as annee, sm.numero from v_promotions p join annees a on a.id = p.annee_id join semestres sm on sm.id = ${p.semestreId} where p.id = ${p.promotionId}`), 'Promotion');
      const groupes = await lignes(tx, sql`select id, code, parent_id from groupes where promotion_id = ${p.promotionId} and archive_le is null and parent_id is null order by code`);
      const sous = new Map((await lignes(tx, sql`select id, parent_id from groupes where promotion_id = ${p.promotionId} and parent_id is not null`)).map((g) => [g.id, g.parent_id]));
      const jours = [...new Set(l.map((x) => x.jour as number))].sort();
      return { nom: `EDT_${pr.libelle}_S${pr.numero}`, valeurs: { semestre: String(pr.numero), annee: pr.annee, specialite: pr.intitule, niveau: pr.niveau, lignes: jours.flatMap((j) => groupes.map((g, k) => ({ jour: k ? '' : JOURS[j], groupe: g.code, pause: '', ...Object.fromEntries(c.map((id, i) => [`c${i + 1}`, cellule(l.filter((x) => x.jour === j && x.creneau_id === id && (x.groupe_id === null || x.groupe_id === g.id || sous.get(x.groupe_id) === g.id)), 'enseignant')])) }))) } };
    },
  },
  'SMQ-JAE-Bi': {
    titre: 'Justification d’absence d’un étudiant', perm: ['justificatifs.consulter'], schema: z.object({ justificatifId: zId }), donnees: async (tx, _u, p) => {
      const j = exiger(await ligne(tx, sql`select * from justificatifs where id = ${p.justificatifId}`), 'Justificatif');
      const e = await etudiant(tx, j.etudiant_id);
      return { nom: `Justification_${e.matricule}_${j.du}`, valeurs: { etudiant: e.complet, matricule: e.matricule, specialite: e.intitule ?? '', niveau: e.niveau ?? '', section: e.promotion ?? '', groupe: e.groupe ?? '', du: fr(j.du), au: fr(j.au), depose: moment(j.depose_le), avis: j.statut === 'accepte' ? `Accepté. ${j.motif_decision}` : j.statut === 'refuse' ? `Refusé. ${j.motif_decision}` : '' } };
    },
  },
  'SMQ-QST-Ar': {
    titre: 'Demande d’explication (questionnaire)', perm: ['questionnaires.gerer'], schema: z.object({ questionnaireId: zId }), donnees: async (tx, _u, p) => {
      const q = exiger(await ligne(tx, sql`select q.*, e.nom, e.prenom, e.nom_ar, e.prenom_ar, e.grade from questionnaires q join enseignants e on e.id = q.enseignant_id where q.id = ${p.questionnaireId}`), 'Demande');
      return { nom: q.numero, valeurs: { numero: q.numero, date: fr(aujourdhui()), enseignant: q.nom_ar ? `${q.nom_ar} ${q.prenom_ar ?? ''}` : `${q.nom} ${q.prenom}`, grade: q.grade, objet: q.objet, reponse: q.reponse ?? '', avis: q.avis_responsable ?? '' } };
    },
  },
  'SMQ-DTCD-Fr': {
    titre: 'Demande de traduction en conseil de discipline', perm: ['discipline.instruire'], confidentiel: true, schema: z.object({ dossierId: zId, autorite: zTexte(200) }), donnees: async (tx, u, p) => {
      const d = await dossierVisible(tx, u, p.dossierId);
      const e = await etudiant(tx, d.etudiant_id);
      const pieces = (await lignes(tx, sql`select distinct type from dossier_pieces where dossier_id = ${d.id}`)).map((x) => x.type as string);
      const types = ['Rapport circonstancié', 'Témoignages écrits', 'Éléments matériels'];
      const N = ['tentative_fraude', 'fraude', 'perturbation', 'insubordination', 'violence', 'degradation', 'manquement', 'autre'];
      const autres = pieces.filter((x) => !types.includes(x));
      return { nom: d.reference, valeurs: {
        autorite: p.autorite, demandeur: d.declarant, etudiant: e.complet, matricule: e.matricule, faculte: (await parametre<string>(tx, 'departement.faculte')) ?? '', departement: 'Informatique', specialite: e.intitule ?? '', niveau: `${e.niveau ?? ''} ${e.groupe ?? ''}`,
        dateFaits: fr(d.date_incident), heure: d.heure_incident ?? '', lieu: d.lieu ?? '', activite: d.activite ?? '', natureAutre: d.nature_autre ?? '', description: d.description, ville: (await parametre<string>(tx, 'departement.ville')) ?? '', date: fr(aujourdhui()),
        ...Object.fromEntries(N.map((n, i) => [`n${i + 1}`, d.nature === n ? '☑' : '☐'])), ...Object.fromEntries(types.map((t, i) => [`p${i + 1}`, pieces.includes(t) ? '☑' : '☐'])), p4: autres.length ? '☑' : '☐', piecesAutres: autres.join(', '),
      } };
    },
  },
  'PROV-CONVOCATION-Fr': { titre: 'Convocation devant le conseil de discipline', provisoire: true, perm: ['discipline.instruire'], confidentiel: true, schema: z.object({ conseilId: zId }), donnees: async (tx, u, p) => { const x = await conseilComplet(tx, u, p.conseilId); return { nom: `Convocation_${x.d.reference}`, valeurs: x.base }; } },
  'PROV-PV-DISCIPLINE-Fr': {
    titre: 'Procès-verbal du conseil de discipline', provisoire: true, perm: ['discipline.instruire'], confidentiel: true, schema: z.object({ conseilId: zId }), donnees: async (tx, u, p) => {
      const x = await conseilComplet(tx, u, p.conseilId);
      if (x.c.statut !== 'tenue') throw conflit("Le procès-verbal s'établit après la séance.");
      const l = await lignes(tx, sql`select u.nom || ' ' || u.prenom as nom, cp.present, cp.motif from conseil_participants cp join utilisateurs u on u.id = cp.utilisateur_id where cp.conseil_id = ${p.conseilId} order by 1`);
      const y = await ligne(tx, sql`select * from decisions where dossier_id = ${x.d.id}`);
      return { nom: `PV_${x.d.reference}`, valeurs: { ...x.base, presents: l.filter((m) => m.present).map((m) => m.nom).join(', '), absents: l.filter((m) => !m.present).map((m) => m.nom + (m.motif ? ` (${m.motif})` : '')).join(', ') || 'Aucun', deroulement: x.c.deroulement, decision: y ? `${y.mesure} (${fr(y.date)}, ${y.autorite})` : 'Non enregistrée', motifs: y?.motifs ?? '' } };
    },
  },
  'PROV-PV-REUNION-Fr': {
    titre: 'Procès-verbal de réunion', provisoire: true, perm: ['reunions.gerer'], schema: z.object({ reunionId: zId }), donnees: async (tx, u, p) => {
      const r = exiger(await ligne(tx, sql`select * from reunions r where id = ${p.reunionId} and (organisateur_id = ${u.id} or ${u.roles.includes('chef')})`), 'Réunion');
      if (r.statut !== 'tenue') throw conflit("Le procès-verbal s'établit après la réunion.");
      const l = await lignes(tx, sql`select u.nom || ' ' || u.prenom as nom, p.present from reunion_participants p join utilisateurs u on u.id = p.utilisateur_id where p.reunion_id = ${r.id} order by 1`);
      return { nom: `PV_reunion_${r.date}`, valeurs: { titre: r.titre, dateReunion: fr(r.date), heure: r.heure, lieu: r.lieu, ordre: r.ordre_du_jour, compteRendu: r.compte_rendu, presents: l.filter((m) => m.present).map((m) => m.nom).join(', '), absents: l.filter((m) => !m.present).map((m) => m.nom).join(', ') || 'Aucun', date: fr(aujourdhui()) } };
    },
  },
};


export function remplir(modele: Buffer, valeurs: Ligne): Buffer {
  const d = new Docxtemplater(new PizZip(modele), { paragraphLoop: true, linebreaks: true, nullGetter: () => '' });
  d.render(valeurs);
  return d.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}
export async function lireModele(tx: Tx, code: string): Promise<Buffer> {
  const m = await ligne(tx, sql`select fichier_id from modeles_personnalises where code = ${code} and actif`);
  return m ? (await lireFichier(tx, m.fichier_id)).octets : fs.readFile(path.join(process.cwd(), 'modeles', `${code}.docx`));
}
const sofficePresent = () => process.env.SOFFICE_CHEMIN || (process.platform === 'linux' ? 'soffice' : '');
export const pdfDisponible = () => !!process.env.SOFFICE_CHEMIN;
export async function versPdf(docx: Buffer): Promise<Buffer> {
  if (!pdfDisponible()) throw new ErreurMetier(501, 'La conversion en PDF demande LibreOffice (variable SOFFICE_CHEMIN). Téléchargez le document Word.');
  const d = await fs.mkdtemp(path.join(/*turbopackIgnore: true*/ os.tmpdir(), 'infodept-'));
  try {
    await fs.writeFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ d, 'x.docx'), docx);
    await promisify(execFile)(sofficePresent(), ['--headless', `-env:UserInstallation=file:///${d.replace(/\\/g, '/').replace(/^\//, '')}/profil`, '--convert-to', 'pdf', '--outdir', d, path.join(/*turbopackIgnore: true*/ d, 'x.docx')], { timeout: 60_000 });
    return await fs.readFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ d, 'x.pdf'));
  } finally { await fs.rm(d, { recursive: true, force: true }); }
}
