import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ligne, lignes, schema as s, type Ligne, type Tx } from '../db';
import { route, zDate, zHeure, zId, zIdOpt, zMotif, zOptionnel, zTexte } from '../noyau/api';
import { peut, type Utilisateur } from '../noyau/auth';
import { conflit, exiger, invalide, refus } from '../noyau/erreurs';
import { cols, definir } from '../noyau/listes';
import { compteDe, notifier } from '../noyau/notifications';
import { parametreValide } from '../noyau/parametres';
import { aujourdhui, conflitsDates } from '../services/edt';
import { moyenneModule, moyenneSemestre, type NoteEval, type RegleRattrapage } from '../services/notes-regles';
import { verifierCoherence } from './personnes';

/** Étudiants attendus à une évaluation. Au rattrapage, les étudiants sont ceux de la promotion ; la liste se restreint à l'émargement. */
export const convoquesA = (evaluationId: number) => sql`select e.id, e.matricule, e.nom, e.prenom, g.code as groupe from evaluations ev join inscriptions i on i.promotion_id = ev.promotion_id and i.statut in ('inscrit','redoublant') join etudiants e on e.id = i.etudiant_id and e.archive_le is null left join groupes g on g.id = i.groupe_id
  where ev.id = ${evaluationId} and (ev.groupe_id is null or i.groupe_id = ev.groupe_id or g.parent_id = ev.groupe_id)`;

definir('evaluations', {
  titre: 'Évaluations et examens', perm: ['examens.consulter', 'examens.consulter_siennes'], tri: 'date', date: 'date', recherche: ['module', 'promotion', 'responsable'], filtres: ['type', 'statut', 'promotion_id', 'semestre_id', 'module_id'],
  colonnes: cols('id', 'date:date:Date', 'debut::Début', 'fin::Fin', 'type:badge:Type', 'module::Module', 'promotion::Promotion', 'groupe::Groupe', 'salles::Salles', 'responsable::Responsable', 'saisies:nombre:Notes saisies', 'effectif:nombre:Effectif', 'statut:badge:Statut'),
  base: (u) => sql`select ev.id, ev.date, ev.debut, ev.fin, ev.type, m.intitule as module, p.libelle as promotion, g.code as groupe, ev.semestre_id, ev.promotion_id, ev.module_id, ev.statut, e.nom || ' ' || e.prenom as responsable,
    (select string_agg(sa.code, ', ' order by sa.code) from evaluation_salles es join salles sa on sa.id = es.salle_id where es.evaluation_id = ev.id) as salles, (select count(*) from notes n where n.evaluation_id = ev.id) as saisies,
    (select count(*) from inscriptions i left join groupes gi on gi.id = i.groupe_id where i.promotion_id = ev.promotion_id and i.statut in ('inscrit','redoublant') and (ev.groupe_id is null or i.groupe_id = ev.groupe_id or gi.parent_id = ev.groupe_id)) as effectif
    from evaluations ev join modules m on m.id = ev.module_id join v_promotions p on p.id = ev.promotion_id left join groupes g on g.id = ev.groupe_id join enseignants e on e.id = ev.responsable_id
    where ${peut(u, 'examens.consulter') ? sql`true` : sql`(ev.responsable_id = ${u.enseignantId ?? 0} or exists (select 1 from surveillances sv where sv.evaluation_id = ev.id and sv.enseignant_id = ${u.enseignantId ?? 0}))`}`,
});
definir('absences_examens', {
  titre: 'Absences aux évaluations', perm: ['examens.consulter'], permExport: 'examens.exporter', tri: 'date', sens: 'desc', date: 'date', recherche: ['etudiant', 'matricule', 'module'], filtres: ['justification', 'promotion_id', 'type'],
  colonnes: cols('id', 'date:date:Date', 'type:badge:Évaluation', 'module::Module', 'promotion::Promotion', 'matricule::Matricule', 'etudiant::Étudiant', 'justification:badge:Justification'),
  base: () => sql`select n.id, ev.date, ev.type, m.intitule as module, p.libelle as promotion, ev.promotion_id, e.matricule, e.nom || ' ' || e.prenom as etudiant, n.justification from notes n join evaluations ev on ev.id = n.evaluation_id join modules m on m.id = ev.module_id join v_promotions p on p.id = ev.promotion_id join etudiants e on e.id = n.etudiant_id where n.absent`,
});

const zEvaluation = z.object({
  semestreId: zId, moduleId: zId, promotionId: zId, groupeId: zIdOpt, type: z.enum(['CC', 'TP', 'EXAMEN', 'RATTRAPAGE']), date: zDate, debut: zHeure, fin: zHeure, poids: z.coerce.number().positive().max(20), responsableId: zId,
  salleIds: z.array(zId).max(20), surveillants: z.array(z.object({ enseignantId: zId, salleId: zId })).max(60),
}).refine((x) => x.fin > x.debut, { path: ['fin'], message: "L'heure de fin précède l'heure de début." });
/** Session normale clôturée : seul le rattrapage reste ouvert. Rattrapage clôturé : tout est figé. */
async function verifierSessionOuverte(tx: Tx, e: { promotionId: number; semestreId: number; type: string }) {
  if (await ligne(tx, sql`select 1 from deliberations where promotion_id = ${e.promotionId} and semestre_id = ${e.semestreId} and cloturee_le is not null and (rattrapage or ${e.type} <> 'RATTRAPAGE')`))
    throw conflit('La délibération de cette session est clôturée : ses évaluations et ses notes ne changent plus dans l’application.');
}
async function controlerEvaluation(tx: Tx, x: z.output<typeof zEvaluation>, id?: number) {
  await verifierSessionOuverte(tx, x);
  await verifierCoherence(tx, { ...x, type: 'COURS' });
  if (new Set(x.surveillants.map((v) => v.enseignantId)).size !== x.surveillants.length) throw invalide('Un surveillant figure deux fois.');
  if (x.surveillants.some((v) => !x.salleIds.includes(v.salleId))) throw invalide("Un surveillant est affecté à une salle qui n'est pas retenue.");
  if (await ligne(tx, sql`select 1 from jours_feries where date = ${x.date} and archive_le is null`)) throw conflit('Cette date est un jour férié.');
  // Un contrôle continu se tient d'ordinaire pendant une séance du module : elle n'est pas un conflit.
  const propres = x.type === 'EXAMEN' || x.type === 'RATTRAPAGE' ? null : x.moduleId;
  const c = await conflitsDates(tx, { date: x.date, debut: x.debut, fin: x.fin, salleIds: x.salleIds, enseignantIds: x.surveillants.map((v) => v.enseignantId), promotionId: x.promotionId, groupeId: x.groupeId, saufEvaluation: id, saufModule: propres });
  if (c.length) throw conflit([...new Set(c)].join(' '));
  const places = (await ligne(tx, sql`select coalesce(sum(capacite), 0) as n from salles where id in (select jsonb_array_elements_text(${JSON.stringify(x.salleIds)}::jsonb)::int)`))!.n;
  const effectif = (await ligne(tx, sql`select count(*) as n from inscriptions i left join groupes g on g.id = i.groupe_id where i.promotion_id = ${x.promotionId} and i.statut in ('inscrit','redoublant') and (${x.groupeId}::int is null or i.groupe_id = ${x.groupeId} or g.parent_id = ${x.groupeId})`))!.n;
  if (x.salleIds.length && x.type !== 'RATTRAPAGE' && places < effectif) throw conflit(`Les salles retenues offrent ${places} places pour ${effectif} étudiants.`);
}
async function ecrireSalles(tx: Tx, id: number, x: z.output<typeof zEvaluation>) {
  await tx.delete(s.surveillances).where(eq(s.surveillances.evaluationId, id));
  await tx.delete(s.evaluationSalles).where(eq(s.evaluationSalles.evaluationId, id));
  if (x.salleIds.length) await tx.insert(s.evaluationSalles).values([...new Set(x.salleIds)].map((salleId) => ({ evaluationId: id, salleId })));
  if (x.surveillants.length) await tx.insert(s.surveillances).values(x.surveillants.map((v) => ({ ...v, evaluationId: id })));
}
async function convoquer(tx: Tx, id: number, x: z.output<typeof zEvaluation>, titre: string) {
  const m = (await ligne(tx, sql`select intitule from modules where id = ${x.moduleId}`))!;
  const l = await lignes(tx, sql`select u.id from utilisateurs u where u.actif and (u.etudiant_id in (select id from (${convoquesA(id)}) z) or u.enseignant_id in (select enseignant_id from surveillances where evaluation_id = ${id}))`);
  await notifier(tx, l.map((v) => v.id), { type: 'examen', titre: `${titre} : ${m.intitule}`, corps: `Le ${x.date.split('-').reverse().join('/')} de ${x.debut} à ${x.fin}.`, lien: '/examens' });
}
async function prevenirSurveillants(tx: Tx, enseignants: number[], titre: string, x: { date: string; debut: string }) {
  const comptes: (number | null)[] = [];
  for (const enseignantId of enseignants) comptes.push(await compteDe(tx, { enseignantId }));
  await notifier(tx, comptes, { type: 'examen', titre, corps: `Évaluation du ${x.date.split('-').reverse().join('/')} à ${x.debut}.`, lien: '/examens' });
}
route('post', '/evaluations', { perm: 'examens.gerer', resume: 'Programmer une évaluation (contrôle des conflits)', corps: zEvaluation }, async ({ tx, corps, audit }) => {
  await tx.execute(sql`select pg_advisory_xact_lock(7302, 0)`);
  await controlerEvaluation(tx, corps);
  const { salleIds: _s, surveillants: _v, ...x } = corps;
  const [e] = await tx.insert(s.evaluations).values(x).returning({ id: s.evaluations.id });
  await ecrireSalles(tx, e.id, corps);
  await audit('cree', 'evaluation', e.id, x);
  await convoquer(tx, e.id, corps, 'Évaluation programmée');
  return e;
});
route('patch', '/evaluations/:id', { perm: 'examens.gerer', resume: 'Modifier une évaluation non validée', corps: zEvaluation }, async ({ tx, id, corps, audit }) => {
  await tx.execute(sql`select pg_advisory_xact_lock(7302, 0)`);
  const [avant] = await tx.select().from(s.evaluations).where(eq(s.evaluations.id, id));
  exiger(avant, 'Évaluation');
  if (avant.statut !== 'planifiee') throw conflit('Une évaluation validée ou annulée ne se modifie plus.');
  if ((avant.moduleId !== corps.moduleId || avant.promotionId !== corps.promotionId || avant.groupeId !== corps.groupeId) && (await ligne(tx, sql`select 1 from notes where evaluation_id = ${id} limit 1`))) throw conflit('Des notes sont déjà saisies : le module et le public ne peuvent plus changer.');
  await verifierSessionOuverte(tx, avant);
  await controlerEvaluation(tx, corps, id);
  const sallesAvant = (await lignes(tx, sql`select salle_id from evaluation_salles where evaluation_id = ${id}`)).map((v) => v.salle_id as number).sort().join();
  const surveillantsAvant = new Map((await lignes(tx, sql`select enseignant_id, salle_id from surveillances where evaluation_id = ${id}`)).map((v) => [v.enseignant_id as number, v.salle_id as number]));
  const { salleIds: _s, surveillants: _v, ...x } = corps;
  await tx.update(s.evaluations).set(x).where(eq(s.evaluations.id, id));
  await ecrireSalles(tx, id, corps);
  await audit('modifie', 'evaluation', id, { avant, apres: x });
  // Les absences déjà saisies sont réexaminées à la nouvelle date.
  if (avant.date !== x.date) for (const n of await lignes(tx, sql`select id, etudiant_id from notes where evaluation_id = ${id} and absent`))
    await tx.update(s.notes).set({ justification: await etatAbsence(tx, n.etudiant_id, x.date) }).where(eq(s.notes.id, n.id));
  const heure = (h: string) => h.slice(0, 5), date = avant.date !== x.date || heure(avant.debut) !== heure(x.debut);
  if (date || heure(avant.fin) !== heure(x.fin) || sallesAvant !== [...new Set(corps.salleIds)].sort().join()) await convoquer(tx, id, corps, date ? 'Changement de date' : 'Évaluation modifiée');
  else await prevenirSurveillants(tx, corps.surveillants.filter((v) => surveillantsAvant.get(v.enseignantId) !== v.salleId).map((v) => v.enseignantId), 'Une surveillance vous est attribuée', corps);
  const retires = [...surveillantsAvant.keys()].filter((e) => !corps.surveillants.some((v) => v.enseignantId === e));
  await prevenirSurveillants(tx, retires, 'Vous n’assurez plus cette surveillance', corps);
});
route('post', '/evaluations/:id/annuler', { perm: 'examens.gerer', resume: 'Annuler une évaluation', corps: z.object({ motif: zMotif }) }, async ({ tx, id, corps, audit }) => {
  const [e] = await tx.update(s.evaluations).set({ statut: 'annulee' }).where(and(eq(s.evaluations.id, id), eq(s.evaluations.statut, 'planifiee'))).returning();
  if (!e) throw conflit('Seule une évaluation planifiée peut être annulée.');
  await audit('annule', 'evaluation', id, corps);
  const l = await lignes(tx, sql`select u.id from utilisateurs u where u.actif and (u.etudiant_id in (select id from (${convoquesA(id)}) z) or u.enseignant_id in (select enseignant_id from surveillances where evaluation_id = ${id}))`);
  await notifier(tx, l.map((v) => v.id), { type: 'examen', titre: 'Une évaluation est annulée', corps: corps.motif, lien: '/examens' });
});
async function evaluationVisible(tx: Tx, u: Utilisateur, id: number): Promise<Ligne> {
  const e = exiger(await ligne(tx, sql`select ev.*, m.intitule as module, p.libelle as promotion, g.code as groupe, r.nom || ' ' || r.prenom as responsable from evaluations ev join modules m on m.id = ev.module_id join v_promotions p on p.id = ev.promotion_id left join groupes g on g.id = ev.groupe_id join enseignants r on r.id = ev.responsable_id where ev.id = ${id}`), 'Évaluation');
  if (peut(u, 'examens.consulter') || (u.enseignantId && e.responsable_id === u.enseignantId)) return e;
  if (u.enseignantId && (await ligne(tx, sql`select 1 from surveillances where evaluation_id = ${id} and enseignant_id = ${u.enseignantId}`))) return { ...e, surveillantSeul: true };
  throw refus();
}
route('get', '/evaluations/:id', { perm: ['examens.consulter', 'examens.consulter_siennes'], resume: 'Évaluation : salles, surveillants, notes et historique' }, async ({ tx, u, id }) => {
  const e = await evaluationVisible(tx, u, id);
  const voitNotes = !e.surveillantSeul;
  return {
    ...e,
    salles: await lignes(tx, sql`select sa.id, sa.code, sa.capacite from evaluation_salles es join salles sa on sa.id = es.salle_id where es.evaluation_id = ${id} order by sa.code`),
    surveillants: await lignes(tx, sql`select sv.enseignant_id as "enseignantId", sv.salle_id as "salleId", e.nom || ' ' || e.prenom as nom, sa.code as salle from surveillances sv join enseignants e on e.id = sv.enseignant_id join salles sa on sa.id = sv.salle_id where sv.evaluation_id = ${id} order by sa.code, nom`),
    etudiants: voitNotes ? await lignes(tx, sql`select l.*, n.id as "noteId", n.valeur, coalesce(n.absent, false) as absent, n.justification from (${convoquesA(id)}) l left join notes n on n.evaluation_id = ${id} and n.etudiant_id = l.id order by l.nom, l.prenom`) : [],
    historique: voitNotes ? await lignes(tx, sql`select h.le, h.ancienne, h.nouvelle, h.motif, h.apres_validation, e.nom || ' ' || e.prenom as etudiant, u.nom || ' ' || u.prenom as par from note_historique h join notes n on n.id = h.note_id join etudiants e on e.id = n.etudiant_id join utilisateurs u on u.id = h.par where n.evaluation_id = ${id} order by h.id desc`) : [],
    peutNoter: e.statut === 'planifiee' && e.responsable_id === u.enseignantId && peut(u, 'examens.noter_siennes'),
  };
});
const zNote = z.object({ valeur: z.number().min(0).max(20).multipleOf(0.25, 'Les notes se saisissent au quart de point.').nullable(), absent: z.boolean() });
async function etatAbsence(tx: Tx, etudiantId: number, date: string) {
  const j = await ligne(tx, sql`select statut from justificatifs where etudiant_id = ${etudiantId} and ${date}::date between du and au and statut <> 'refuse' order by (statut = 'accepte') desc limit 1`);
  return (j?.statut === 'accepte' ? 'justifiee' : j ? 'en_attente' : 'non_justifiee') as 'justifiee' | 'en_attente' | 'non_justifiee';
}
route('put', '/evaluations/:id/notes', { perm: 'examens.noter_siennes', resume: "Saisir les notes d'une évaluation dont on est responsable", corps: z.object({ notes: z.array(zNote.extend({ etudiantId: zId })).min(1).max(600) }) }, async ({ tx, u, id, corps, audit }) => {
  const [e] = await tx.select().from(s.evaluations).where(eq(s.evaluations.id, id)).for('update');
  exiger(e, 'Évaluation');
  if (e.responsableId !== u.enseignantId) throw refus("Vous n'êtes pas responsable de cette évaluation.");
  if (e.statut !== 'planifiee') throw conflit('Les notes sont validées : toute correction passe par le responsable habilité.');
  if (e.date > aujourdhui()) throw conflit("L'évaluation n'a pas encore eu lieu.");
  const attendus = new Set((await lignes(tx, convoquesA(id))).map((x) => x.id as number));
  let ecrites = 0;
  for (const n of corps.notes) {
    if (!attendus.has(n.etudiantId)) throw invalide("Un étudiant de la liste n'est pas concerné par cette évaluation.");
    if (n.absent && n.valeur !== null) throw invalide('Un étudiant absent ne peut pas avoir de note.');
    const [avant] = await tx.select().from(s.notes).where(and(eq(s.notes.evaluationId, id), eq(s.notes.etudiantId, n.etudiantId)));
    if (avant ? avant.valeur === n.valeur && avant.absent === n.absent : n.valeur === null && !n.absent) continue;
    const justification = n.absent ? await etatAbsence(tx, n.etudiantId, e.date) : null;
    const [x] = await tx.insert(s.notes).values({ evaluationId: id, etudiantId: n.etudiantId, valeur: n.valeur, absent: n.absent, justification, saisiPar: u.id }).onConflictDoUpdate({ target: [s.notes.evaluationId, s.notes.etudiantId], set: { valeur: n.valeur, absent: n.absent, justification, saisiPar: u.id, saisiLe: new Date() } }).returning();
    if (avant) await tx.insert(s.noteHistorique).values({ noteId: x.id, ancienne: { valeur: avant.valeur, absent: avant.absent }, nouvelle: { valeur: n.valeur, absent: n.absent }, apresValidation: false, par: u.id });
    ecrites++;
  }
  await audit('notes_saisies', 'evaluation', id, { nombre: ecrites });
  return { ecrites };
});
route('post', '/evaluations/:id/valider', { perm: 'examens.valider', resume: 'Valider les notes : elles deviennent visibles des étudiants et verrouillées' }, async ({ tx, u, id, audit }) => {
  const [e] = await tx.select().from(s.evaluations).where(eq(s.evaluations.id, id)).for('update');
  exiger(e, 'Évaluation');
  if (e.statut !== 'planifiee') throw conflit('Cette évaluation est déjà validée ou annulée.');
  await verifierSessionOuverte(tx, e);
  const manquants = await lignes(tx, sql`select l.nom from (${convoquesA(id)}) l left join notes n on n.evaluation_id = ${id} and n.etudiant_id = l.id where n.id is null or (n.valeur is null and not n.absent)`);
  const notees = (await ligne(tx, sql`select count(*) as n from notes where evaluation_id = ${id}`))!.n;
  if (!notees) throw conflit('Aucune note saisie.');
  if (manquants.length && e.type !== 'RATTRAPAGE') throw conflit(`${manquants.length} étudiant(s) sans note ni absence. Complétez la saisie avant de valider.`);
  await tx.update(s.evaluations).set({ statut: 'validee', valideePar: u.id, valideeLe: new Date() }).where(eq(s.evaluations.id, id));
  await audit('valide', 'evaluation', id);
  const l = await lignes(tx, sql`select u.id from utilisateurs u join notes n on n.etudiant_id = u.etudiant_id where n.evaluation_id = ${id} and u.actif`);
  await notifier(tx, l.map((x) => x.id), { type: 'examen', titre: 'De nouvelles notes sont publiées', lien: '/mes-notes' });
});
route('post', '/notes/:id/correction', { perm: 'examens.corriger', resume: 'Corriger une note validée (motif obligatoire, historique conservé)', corps: zNote.extend({ motif: zMotif }) }, async ({ tx, u, id, corps, audit }) => {
  const [n] = await tx.select().from(s.notes).where(eq(s.notes.id, id)).for('update');
  exiger(n, 'Note');
  const [e] = await tx.select().from(s.evaluations).where(eq(s.evaluations.id, n.evaluationId));
  if (e.statut !== 'validee') throw conflit("L'évaluation n'est pas validée : l'enseignant peut encore modifier la note.");
  if ((corps.valeur === null) !== corps.absent) throw invalide('Indiquez une note, ou l’absence.');
  await verifierSessionOuverte(tx, e);
  const { motif, ...x } = corps;
  await tx.update(s.notes).set({ ...x, justification: x.absent ? await etatAbsence(tx, n.etudiantId, e.date) : null }).where(eq(s.notes.id, id));
  await tx.insert(s.noteHistorique).values({ noteId: id, ancienne: { valeur: n.valeur, absent: n.absent }, nouvelle: x, motif, apresValidation: true, par: u.id });
  await audit('note_corrigee', 'note', id, { avant: n.valeur, apres: x.valeur, motif });
  await notifier(tx, [await compteDe(tx, { etudiantId: n.etudiantId }), await compteDe(tx, { enseignantId: e.responsableId })], { type: 'examen', titre: 'Une note a été corrigée après validation', corps: motif, lien: '/examens' });
});

// ─── Résultats et délibérations ──────────────────────────────────────────────
export async function resultats(tx: Tx, promotionId: number, semestreId: number, etudiantId?: number) {
  const regle = await parametreValide<RegleRattrapage>(tx, 'notes.regle_rattrapage');
  const seuil = await parametreValide<number>(tx, 'notes.seuil_validation');
  const modules = await lignes(tx, sql`select m.id, m.code, m.intitule, m.coefficient, m.credits from modules m join promotions p on p.niveau_id = m.niveau_id and p.specialite_id = m.specialite_id join semestres sm on sm.numero = m.semestre where p.id = ${promotionId} and sm.id = ${semestreId} and m.archive_le is null order by m.code`);
  const etudiants = await lignes(tx, sql`select e.id, e.matricule, e.nom, e.prenom, g.code as groupe from inscriptions i join etudiants e on e.id = i.etudiant_id left join groupes g on g.id = i.groupe_id where i.promotion_id = ${promotionId} and i.statut in ('inscrit','redoublant') and (${etudiantId ?? null}::int is null or e.id = ${etudiantId ?? null}) order by e.nom, e.prenom`);
  const notes = await lignes(tx, sql`select n.etudiant_id, ev.module_id, ev.id as "evaluationId", ev.type, ev.poids, n.valeur, n.absent, n.justification from notes n join evaluations ev on ev.id = n.evaluation_id where ev.promotion_id = ${promotionId} and ev.semestre_id = ${semestreId} and ev.statut = 'validee' and (${etudiantId ?? null}::int is null or n.etudiant_id = ${etudiantId ?? null})`);
  const parCle = Map.groupBy(notes, (n) => `${n.etudiant_id}-${n.module_id}`);
  return {
    seuil, modules,
    etudiants: etudiants.map((e) => {
      const moyennes = modules.map((m) => moyenneModule((parCle.get(`${e.id}-${m.id}`) ?? []) as unknown as NoteEval[], regle));
      const moyenne = moyenneSemestre(modules.map((m, i) => ({ coefficient: m.coefficient, moyenne: moyennes[i] })));
      return { ...e, moyennes, moyenne, credits: modules.reduce((t, m, i) => t + (moyennes[i] !== null && moyennes[i]! >= seuil ? m.credits : 0), 0) };
    }),
  };
}
route('get', '/resultats', { perm: ['examens.exporter', 'deliberations.gerer'], resume: "Tableau des moyennes d'une promotion", q: z.object({ promotionId: zId, semestreId: zId }) }, async ({ tx, u, q }) => {
  if (!peut(u, 'examens.consulter')) throw refus('Le tableau complet est réservé aux responsables des examens.');
  return resultats(tx, q.promotionId, q.semestreId);
});
route('get', '/moi/notes', { perm: 'justificatifs.deposer', resume: "Notes validées de l'étudiant connecté" }, async ({ tx, u }) => ({
  notes: await lignes(tx, sql`select m.intitule as module, m.coefficient, ev.type, ev.date, ev.poids, n.valeur, n.absent, n.justification, a.libelle || ', semestre ' || sm.numero as semestre from notes n join evaluations ev on ev.id = n.evaluation_id join modules m on m.id = ev.module_id join semestres sm on sm.id = ev.semestre_id join annees a on a.id = sm.annee_id where n.etudiant_id = ${u.etudiantId} and ev.statut = 'validee' order by ev.date desc`),
}));
route('get', '/moi/examens', { perm: 'justificatifs.deposer', resume: "Évaluations à venir de l'étudiant connecté" }, async ({ tx, u }) => ({
  lignes: await lignes(tx, sql`select ev.id, ev.date, ev.debut, ev.fin, ev.type, m.intitule as module, (select string_agg(sa.code, ', ' order by sa.code) from evaluation_salles es join salles sa on sa.id = es.salle_id where es.evaluation_id = ev.id) as salles from evaluations ev join modules m on m.id = ev.module_id join inscriptions i on i.promotion_id = ev.promotion_id left join groupes g on g.id = i.groupe_id where i.etudiant_id = ${u.etudiantId} and ev.statut = 'planifiee' and ev.date >= ${aujourdhui()} and (ev.groupe_id is null or ev.groupe_id = i.groupe_id or ev.groupe_id = g.parent_id) order by ev.date, ev.debut`),
}));

definir('deliberations', {
  titre: 'Délibérations', perm: ['deliberations.gerer', 'deliberations.cloturer'], tri: 'date', sens: 'desc', recherche: ['promotion'], filtres: ['etat'],
  colonnes: cols('id', 'date:date:Date', 'promotion::Promotion', 'semestre::Semestre', 'session::Session', 'decisions:nombre:Décisions', 'etat:badge:État'),
  base: () => sql`select d.id, d.date, p.libelle as promotion, a.libelle || ', S' || sm.numero as semestre, case when d.rattrapage then 'Rattrapage' else 'Normale' end as session, (select count(*) from deliberation_decisions x where x.deliberation_id = d.id) as decisions, case when d.cloturee_le is null then 'ouverte' else 'cloturee' end as etat from deliberations d join v_promotions p on p.id = d.promotion_id join semestres sm on sm.id = d.semestre_id join annees a on a.id = sm.annee_id`,
});
route('post', '/deliberations', { perm: 'deliberations.gerer', resume: 'Préparer une délibération', corps: z.object({ promotionId: zId, semestreId: zId, rattrapage: z.boolean().default(false), date: zDate }) }, async ({ tx, corps, audit }) => {
  const enCours = await lignes(tx, sql`select m.intitule from evaluations ev join modules m on m.id = ev.module_id where ev.promotion_id = ${corps.promotionId} and ev.semestre_id = ${corps.semestreId} and ev.statut = 'planifiee' and (${corps.rattrapage} or ev.type <> 'RATTRAPAGE')`);
  if (enCours.length) throw conflit(`${enCours.length} évaluation(s) ne sont pas encore validées.`);
  const [d] = await tx.insert(s.deliberations).values(corps).returning();
  await audit('cree', 'deliberation', d.id, corps);
  return { id: d.id };
});
route('get', '/deliberations/:id', { perm: ['deliberations.gerer', 'deliberations.cloturer'], resume: 'Tableau de délibération' }, async ({ tx, id }) => {
  const d = exiger(await ligne(tx, sql`select d.*, p.libelle as promotion, a.libelle || ', semestre ' || sm.numero as semestre from deliberations d join v_promotions p on p.id = d.promotion_id join semestres sm on sm.id = d.semestre_id join annees a on a.id = sm.annee_id where d.id = ${id}`), 'Délibération');
  return { ...d, ...(await resultats(tx, d.promotion_id, d.semestre_id)), decisions: await lignes(tx, sql`select etudiant_id, moyenne, decision, observation from deliberation_decisions where deliberation_id = ${id}`) };
});
route('put', '/deliberations/:id', { perm: 'deliberations.gerer', resume: 'Enregistrer les décisions arrêtées par le jury', corps: z.object({ observations: zOptionnel(5000), decisions: z.array(z.object({ etudiantId: zId, decision: zTexte(60), observation: zOptionnel(500) })).max(600) }) }, async ({ tx, id, corps, audit }) => {
  const [d] = await tx.select().from(s.deliberations).where(eq(s.deliberations.id, id)).for('update');
  exiger(d, 'Délibération');
  if (d.clotureeLe) throw conflit('Cette délibération est clôturée.');
  const r = new Map((await resultats(tx, d.promotionId, d.semestreId)).etudiants.map((e) => [(e as Ligne).id as number, e.moyenne]));
  if (corps.decisions.some((x) => !r.has(x.etudiantId))) throw invalide("Un étudiant n'appartient pas à cette promotion.");
  await tx.update(s.deliberations).set({ observations: corps.observations }).where(eq(s.deliberations.id, id));
  await tx.delete(s.deliberationDecisions).where(eq(s.deliberationDecisions.deliberationId, id));
  if (corps.decisions.length) await tx.insert(s.deliberationDecisions).values(corps.decisions.map((x) => ({ ...x, deliberationId: id, moyenne: r.get(x.etudiantId) ?? null })));
  await audit('decisions', 'deliberation', id, { nombre: corps.decisions.length });
});
route('post', '/deliberations/:id/cloturer', { perm: 'deliberations.cloturer', resume: 'Clôturer une délibération (verrouille les notes du semestre)' }, async ({ tx, u, id, audit }) => {
  const [d] = await tx.select().from(s.deliberations).where(eq(s.deliberations.id, id)).for('update');
  exiger(d, 'Délibération');
  if (d.clotureeLe) throw conflit('Cette délibération est déjà clôturée.');
  const manque = (await ligne(tx, sql`select count(*) as n from inscriptions i where i.promotion_id = ${d.promotionId} and i.statut in ('inscrit','redoublant') and not exists (select 1 from deliberation_decisions x where x.deliberation_id = ${id} and x.etudiant_id = i.etudiant_id)`))!.n;
  if (manque) throw conflit(`${manque} étudiant(s) sans décision.`);
  await tx.update(s.deliberations).set({ clotureeLe: new Date(), clotureePar: u.id }).where(eq(s.deliberations.id, id));
  await audit('cloture', 'deliberation', id);
});
