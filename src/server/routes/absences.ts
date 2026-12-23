import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ligne, lignes, schema as s, type Tx } from '../db';
import { route, zDate, zId, zMotif, zOptionnel, zTexte } from '../noyau/api';
import { peut, type Utilisateur } from '../noyau/auth';
import { conflit, exiger, invalide, refus } from '../noyau/erreurs';
import { enregistrerFichier } from '../noyau/fichiers';
import { cols, definir } from '../noyau/listes';
import { avecPermission, compteDe, notifier } from '../noyau/notifications';
import { parametre } from '../noyau/parametres';
import { aujourdhui, assurerSeances, semestreActif } from '../services/edt';

// ─── Séances et appel ────────────────────────────────────────────────────────
const inscritsDe = (seanceId: number) => sql`select e.id, e.matricule, e.nom, e.prenom, g.code as groupe from v_seances v join inscriptions i on i.promotion_id = v.promotion_id and i.statut in ('inscrit','redoublant') join etudiants e on e.id = i.etudiant_id and e.archive_le is null left join groupes g on g.id = i.groupe_id
  where v.id = ${seanceId} and (v.groupe_id is null or i.groupe_id = v.groupe_id or g.parent_id = v.groupe_id)`;

route('get', '/seances', { perm: ['seances.consulter', 'seances.appel'], resume: 'Séances datées sur une période', q: z.object({ du: zDate, au: zDate, enseignantId: z.coerce.number().optional() }) }, async ({ tx, u, q }) => {
  await assurerSeances(tx);
  const tout = peut(u, 'seances.consulter');
  const mien = q.enseignantId ?? (tout ? null : u.enseignantId ?? 0);
  if (!tout && mien !== u.enseignantId) throw refus();
  return { lignes: await lignes(tx, sql`select v.*, (select count(*) from presences p where p.seance_id = v.id and p.statut = 'absent') as absents, (select count(*) from presences p where p.seance_id = v.id) as appeles, a.id as absence_ens, a.statut as absence_ens_statut
    from v_seances v left join absences_enseignants a on a.seance_id = v.id where v.date between ${q.du} and ${q.au} and (${mien}::int is null or v.enseignant_id = ${mien}) order by v.date, v.debut, v.promotion limit 500`) };
});
async function seanceAccessible(tx: Tx, u: Utilisateur, id: number, ecriture = false) {
  const v = exiger(await ligne(tx, sql`select * from v_seances where id = ${id}`), 'Séance');
  if (v.enseignant_id !== u.enseignantId && !peut(u, ecriture ? 'absences.saisir_tout' : 'seances.consulter')) throw refus("Cette séance n'est pas la vôtre.");
  return v;
}
route('get', '/seances/:id', { perm: ['seances.consulter', 'seances.appel'], resume: "Séance et feuille d'appel" }, async ({ tx, u, id }) => {
  const v = await seanceAccessible(tx, u, id);
  const etudiants = await lignes(tx, sql`select l.*, p.id as "presenceId", p.statut, p.justification from (${inscritsDe(id)}) l left join presences p on p.seance_id = ${id} and p.etudiant_id = l.id
    union select e.id, e.matricule, e.nom, e.prenom, null, p.id, p.statut, p.justification from presences p join etudiants e on e.id = p.etudiant_id where p.seance_id = ${id} and e.id not in (select id from (${inscritsDe(id)}) z) order by nom, prenom`);
  const corrections = await lignes(tx, sql`select c.le, e.nom || ' ' || e.prenom as etudiant, c.ancien, c.nouveau, c.motif, u.nom || ' ' || u.prenom as par from presence_corrections c join presences p on p.id = c.presence_id join etudiants e on e.id = p.etudiant_id join utilisateurs u on u.id = c.par where p.seance_id = ${id} order by c.id desc`);
  const auteur = await ligne(tx, sql`select u.nom || ' ' || u.prenom as nom from seances x join utilisateurs u on u.id = x.appel_par where x.id = ${id}`);
  const ouverte = v.date <= aujourdhui() && ['programmee', 'effectuee'].includes(v.statut);
  return { ...v, etudiants, corrections, appel_par: auteur?.nom ?? null, modifiable: ouverte && (v.enseignant_id === u.enseignantId || peut(u, 'absences.saisir_tout')) };
});

/** État initial d'une absence : une période déjà justifiée, ou en cours d'examen, est prise en compte. */
async function etatInitial(tx: Tx, etudiantId: number, date: string) {
  const j = await ligne(tx, sql`select id, statut from justificatifs where etudiant_id = ${etudiantId} and ${date}::date between du and au and statut <> 'refuse' order by (statut = 'accepte') desc, id desc limit 1`);
  return { justification: (j?.statut === 'accepte' ? 'justifiee' : j ? 'en_attente' : 'non_justifiee') as 'justifiee' | 'en_attente' | 'non_justifiee', justificatifId: (j?.id as number) ?? null };
}
/** Compare les absences aux seuils validés. Une alerte informe ; elle ne déclenche aucune mesure. */
export async function verifierSeuils(tx: Tx, etudiantId: number, moduleId: number) {
  const seuils = await parametre<number[]>(tx, 'absences.seuils');
  if (!seuils?.length) return;
  const sem = await semestreActif(tx);
  const compter = await parametre<boolean>(tx, 'absences.compter_justifiees');
  const { n } = (await ligne(tx, sql`select count(*) as n from presences p join seances x on x.id = p.seance_id where p.etudiant_id = ${etudiantId} and x.module_id = ${moduleId} and p.statut = 'absent' and x.date between ${sem.debut} and ${sem.fin} and (${compter ?? false} or p.justification <> 'justifiee')`))!;
  const seuil = seuils.filter((x) => n >= x).sort((a, b) => b - a)[0];
  if (!seuil) return;
  const [a] = await tx.insert(s.alertesAbsence).values({ etudiantId, moduleId, semestreId: sem.id, seuil, nombre: n }).onConflictDoNothing().returning();
  if (!a) return;
  const m = await ligne(tx, sql`select intitule from modules where id = ${moduleId}`);
  const e = await ligne(tx, sql`select nom || ' ' || prenom as nom from etudiants where id = ${etudiantId}`);
  await notifier(tx, [await compteDe(tx, { etudiantId })], { type: 'absence', titre: `Vous avez ${n} absences en ${m!.intitule}`, corps: 'Déposez vos justificatifs si nécessaire, ou contactez le département.', lien: '/mes-absences' });
  await notifier(tx, await avecPermission(tx, 'justificatifs.traiter'), { type: 'absence', titre: `Seuil de ${seuil} absences atteint`, corps: `${e!.nom}, ${m!.intitule} : ${n} absences.`, lien: '/absences?onglet=alertes' });
}
const zStatut = z.enum(['present', 'absent', 'retard']);
route('post', '/seances/:id/appel', { perm: ['seances.appel', 'absences.saisir_tout'], resume: "Enregistrer l'appel complet d'une séance", corps: z.object({ presences: z.array(z.object({ etudiantId: zId, statut: zStatut })).min(1).max(600), observation: zOptionnel(500) }) }, async ({ tx, u, id, corps, audit }) => {
  const v = await seanceAccessible(tx, u, id, true);
  await tx.execute(sql`select 1 from seances where id = ${id} for update`);
  const etat = (await ligne(tx, sql`select statut, appel_le from seances where id = ${id}`))!;
  if (v.date > aujourdhui()) throw conflit("L'appel ne peut pas être fait avant la séance.");
  if (etat.appel_le) throw conflit("L'appel a déjà été enregistré. Corrigez les lignes concernées en indiquant un motif.");
  if (etat.statut !== 'programmee') throw conflit('Cette séance est déclarée non assurée, annulée ou reportée : l’appel serait incohérent.');
  const attendus = new Set((await lignes(tx, inscritsDe(id))).map((e) => e.id as number));
  const recus = new Set(corps.presences.map((p) => p.etudiantId));
  if (recus.size !== corps.presences.length) throw invalide('Un étudiant figure deux fois dans la liste.');
  if ([...recus].some((e) => !attendus.has(e))) throw invalide("Un étudiant de la liste n'appartient pas à ce groupe.");
  if (recus.size !== attendus.size) throw invalide(`L'appel doit couvrir les ${attendus.size} étudiants du groupe.`);
  for (const p of corps.presences) {
    const j = p.statut === 'absent' ? await etatInitial(tx, p.etudiantId, v.date) : { justification: null, justificatifId: null };
    await tx.insert(s.presences).values({ seanceId: id, etudiantId: p.etudiantId, statut: p.statut, saisiPar: u.id, ...j });
  }
  await tx.update(s.seances).set({ statut: 'effectuee', appelLe: new Date(), appelPar: u.id, observation: corps.observation }).where(eq(s.seances.id, id));
  await tx.execute(sql`update recuperations set statut = 'effectuee' where seance_id = ${id} and statut = 'validee'`);
  const absents = corps.presences.filter((p) => p.statut === 'absent');
  const comptes = await lignes(tx, sql`select id from utilisateurs where etudiant_id in (select jsonb_array_elements_text(${JSON.stringify(absents.map((a) => a.etudiantId))}::jsonb)::int)`);
  await notifier(tx, comptes.map((c) => c.id), { type: 'absence', titre: `Absence enregistrée : ${v.module}`, corps: `${v.type} du ${v.date.split('-').reverse().join('/')} à ${v.debut}.`, lien: '/mes-absences' });
  for (const a of absents) await verifierSeuils(tx, a.etudiantId, v.module_id);
  await audit('appel', 'seance', id, { presents: corps.presences.length - absents.length, absents: absents.length });
  return { absents: absents.length };
});
route('patch', '/presences/:id', { perm: ['seances.appel', 'absences.corriger'], resume: 'Corriger une présence (motif obligatoire, historique conservé)', corps: z.object({ statut: zStatut, motif: zMotif }) }, async ({ tx, u, id, corps, audit }) => {
  const [p] = await tx.select().from(s.presences).where(eq(s.presences.id, id));
  exiger(p, 'Présence');
  const v = (await ligne(tx, sql`select * from v_seances where id = ${p.seanceId}`))!;
  if (v.enseignant_id !== u.enseignantId && !peut(u, 'absences.corriger')) throw refus("Cette séance n'est pas la vôtre.");
  if (p.statut === corps.statut) throw conflit('Aucun changement à enregistrer.');
  const j = corps.statut === 'absent' ? await etatInitial(tx, p.etudiantId, v.date) : { justification: null, justificatifId: null };
  await tx.update(s.presences).set({ statut: corps.statut, ...j }).where(eq(s.presences.id, id));
  await tx.insert(s.presenceCorrections).values({ presenceId: id, ancien: p.statut, nouveau: corps.statut, motif: corps.motif, par: u.id });
  await audit('corrige', 'presence', id, { ancien: p.statut, nouveau: corps.statut, motif: corps.motif });
  await notifier(tx, [await compteDe(tx, { etudiantId: p.etudiantId })], { type: 'absence', titre: 'Votre relevé de présence a été corrigé', corps: `${v.module}, séance du ${v.date.split('-').reverse().join('/')}.`, lien: '/mes-absences' });
  if (corps.statut === 'absent') await verifierSeuils(tx, p.etudiantId, v.module_id);
});

// ─── Suivi des absences ──────────────────────────────────────────────────────
const portee = (u: Utilisateur) => (peut(u, 'absences.consulter') ? sql`true` : sql`v.enseignant_id = ${u.enseignantId ?? 0}`);
definir('absences', {
  titre: 'Absences des étudiants', perm: ['absences.consulter', 'absences.consulter_siennes'], permExport: 'absences.exporter', tri: 'date', sens: 'desc', date: 'date',
  recherche: ['etudiant', 'matricule', 'module', 'enseignant'], filtres: ['justification', 'promotion_id', 'groupe_id', 'module_id', 'type', 'etudiant_id'],
  colonnes: cols('id', 'date:date:Date', 'debut::Heure', 'matricule::Matricule', 'etudiant::Étudiant', 'promotion::Promotion', 'groupe::Groupe', 'module::Module', 'type:badge:Type', 'enseignant::Enseignant', 'justification:badge:Justification'),
  base: (u) => sql`select p.id, v.date, v.debut, e.matricule, e.nom || ' ' || e.prenom as etudiant, v.promotion, coalesce(g.code, v.groupe) as groupe, v.module, v.type, v.enseignant, p.justification, v.promotion_id, i.groupe_id, v.module_id, e.id as etudiant_id, v.id as seance_id
    from presences p join v_seances v on v.id = p.seance_id join etudiants e on e.id = p.etudiant_id left join inscriptions i on i.etudiant_id = e.id and i.promotion_id = v.promotion_id left join groupes g on g.id = i.groupe_id where p.statut = 'absent' and ${portee(u)}`,
});
definir('bilan_absences', {
  titre: 'Bilan des absences par étudiant et module', perm: ['absences.consulter', 'absences.consulter_siennes'], permExport: 'absences.exporter', tri: 'non_justifiees', sens: 'desc',
  recherche: ['etudiant', 'matricule', 'module'], filtres: ['promotion_id', 'groupe_id', 'module_id', 'semestre_id'],
  colonnes: cols('id', 'matricule::Matricule', 'etudiant::Étudiant', 'promotion::Promotion', 'groupe::Groupe', 'module::Module', 'seances:nombre:Séances', 'total:nombre:Absences', 'non_justifiees:nombre:Non justifiées', 'en_attente:nombre:En attente', 'justifiees:nombre:Justifiées', 'taux:nombre:Taux (%)'),
  base: (u) => sql`select e.id || '-' || v.module_id || '-' || sm.id as id, e.id as etudiant_id, e.matricule, e.nom || ' ' || e.prenom as etudiant, v.promotion, g.code as groupe, v.module, v.promotion_id, i.groupe_id, v.module_id, sm.id as semestre_id, count(*) as seances,
    count(*) filter (where p.statut = 'absent') as total, count(*) filter (where p.justification = 'non_justifiee') as non_justifiees, count(*) filter (where p.justification = 'en_attente') as en_attente, count(*) filter (where p.justification = 'justifiee') as justifiees,
    round(100.0 * count(*) filter (where p.statut = 'absent') / count(*), 1) as taux
    from presences p join v_seances v on v.id = p.seance_id join semestres sm on v.date between sm.debut and sm.fin join etudiants e on e.id = p.etudiant_id left join inscriptions i on i.etudiant_id = e.id and i.promotion_id = v.promotion_id left join groupes g on g.id = i.groupe_id
    where ${portee(u)} group by e.id, v.promotion, g.code, v.module, v.promotion_id, i.groupe_id, v.module_id, sm.id having count(*) filter (where p.statut = 'absent') > 0`,
});
definir('alertes', {
  titre: "Alertes d'absences", perm: ['justificatifs.traiter'], permExport: 'absences.exporter', tri: 'le', sens: 'desc', recherche: ['etudiant', 'matricule', 'module'], filtres: ['etat'],
  colonnes: cols('id', 'le:moment:Date', 'matricule::Matricule', 'etudiant::Étudiant', 'module::Module', 'seuil:nombre:Seuil', 'nombre:nombre:Absences', 'etat:badge:Suivi', 'suivi::Observation'),
  base: () => sql`select a.id, a.le, e.id as etudiant_id, e.matricule, e.nom || ' ' || e.prenom as etudiant, m.intitule as module, a.seuil, a.nombre, case when a.suivi_le is null then 'a_suivre' else 'suivi' end as etat, a.suivi from alertes_absence a join etudiants e on e.id = a.etudiant_id join modules m on m.id = a.module_id`,
});
route('post', '/alertes/:id/suivi', { perm: 'justificatifs.traiter', resume: "Consigner le suivi administratif d'une alerte", corps: z.object({ suivi: zTexte(1000) }) }, async ({ tx, u, id, corps, audit }) => {
  const [a] = await tx.update(s.alertesAbsence).set({ suivi: corps.suivi, suiviPar: u.id, suiviLe: new Date() }).where(eq(s.alertesAbsence.id, id)).returning({ id: s.alertesAbsence.id });
  exiger(a, 'Alerte');
  await audit('suivi', 'alerte_absence', id, corps);
});

// ─── Justificatifs ───────────────────────────────────────────────────────────
definir('justificatifs', {
  titre: "Justificatifs d'absence", perm: ['justificatifs.consulter'], permExport: 'absences.exporter', tri: 'depose_le', sens: 'desc', date: 'du', recherche: ['etudiant', 'matricule', 'motif', 'code_portail'], filtres: ['statut', 'promotion_id', 'etudiant_id'],
  colonnes: cols('id', 'depose_le:moment:Déposé le', 'matricule::Matricule', 'etudiant::Étudiant', 'promotion::Promotion', 'du:date:Du', 'au:date:Au', 'motif::Motif', 'absences:nombre:Absences', 'hors_delai:bool:Hors délai', 'statut:badge:Statut', 'origine::Origine'),
  base: () => sql`select j.id, j.depose_le, e.matricule, e.nom || ' ' || e.prenom as etudiant, p.libelle as promotion, j.du, j.au, j.motif, j.hors_delai, j.statut, j.etudiant_id, i.promotion_id, j.code_portail, case when j.code_portail is null then 'InfoDept' else 'Portail ' || j.code_portail end as origine,
    (select count(*) from presences pr join seances x on x.id = pr.seance_id where pr.etudiant_id = j.etudiant_id and pr.statut = 'absent' and x.date between j.du and j.au) as absences
    from justificatifs j join etudiants e on e.id = j.etudiant_id left join lateral (select promotion_id from inscriptions where etudiant_id = e.id order by annee_id desc limit 1) i on true left join v_promotions p on p.id = i.promotion_id`,
});
/** Répercute la décision sur les absences de la période (séances et évaluations). */
async function appliquer(tx: Tx, j: { id: number; etudiantId: number; du: string; au: string }, etat: 'justifiee' | 'en_attente' | 'non_justifiee') {
  // Une absence déjà couverte par un autre justificatif accepté n'est pas dégradée par un refus.
  const garde = etat === 'justifiee' ? sql`true` : sql`p.justification <> 'justifiee'`;
  const autre = etat === 'non_justifiee' ? sql`not exists (select 1 from justificatifs k where k.etudiant_id = ${j.etudiantId} and k.id <> ${j.id} and k.statut in ('en_attente','complement') and x.date between k.du and k.au)` : sql`true`;
  const r = await lignes(tx, sql`update presences p set justification = ${etat}, justificatif_id = ${j.id} from seances x where x.id = p.seance_id and p.etudiant_id = ${j.etudiantId} and p.statut = 'absent' and x.date between ${j.du} and ${j.au} and ${garde} and ${autre} returning x.module_id`);
  await tx.execute(sql`update notes p set justification = ${etat} from evaluations x where x.id = p.evaluation_id and p.etudiant_id = ${j.etudiantId} and p.absent and x.date between ${j.du} and ${j.au} and ${garde} and ${autre}`);
  return r;
}
export async function creerJustificatif(tx: Tx, x: { etudiantId: number; du: string; au: string; motif: string; commentaire: string | null; fichierId: string | null; codePortail?: string; horsDelai?: boolean; par: number | null }) {
  const delai = await parametre<number>(tx, 'justificatifs.delai_jours');
  const horsDelai = x.horsDelai ?? (delai !== null && Date.parse(aujourdhui()) > Date.parse(x.au) + delai * 864e5);
  const [j] = await tx.insert(s.justificatifs).values({ etudiantId: x.etudiantId, du: x.du, au: x.au, motif: x.motif, commentaire: x.commentaire, fichierId: x.fichierId, codePortail: x.codePortail, horsDelai }).returning();
  await tx.insert(s.justificatifHistorique).values({ justificatifId: j.id, statut: 'en_attente', motif: x.codePortail ? `Importé du portail étudiant (${x.codePortail})` : 'Dépôt', par: x.par });
  await appliquer(tx, j, 'en_attente');
  await notifier(tx, await avecPermission(tx, 'justificatifs.traiter'), { type: 'justificatif', titre: 'Un justificatif attend une décision', corps: `Période du ${x.du.split('-').reverse().join('/')} au ${x.au.split('-').reverse().join('/')}.`, lien: `/justificatifs/${j.id}` });
  return j;
}
const zDepot = z.object({ du: zDate, au: zDate, motif: zTexte(200), commentaire: zOptionnel(1000) }).refine((x) => x.au >= x.du, { path: ['au'], message: 'La date de fin précède la date de début.' });
route('post', '/justificatifs', { perm: 'justificatifs.deposer', formulaire: true, resume: 'Déposer un justificatif (champs : du, au, motif, commentaire, fichier)' }, async ({ c, tx, u, audit }) => {
  if (!u.etudiantId) throw refus();
  const f = await c.req.formData();
  const x = zDepot.parse(Object.fromEntries(['du', 'au', 'motif', 'commentaire'].map((k) => [k, f.get(k)])));
  if (x.du > aujourdhui()) throw invalide('La période doit avoir commencé.');
  if (Date.parse(x.au) - Date.parse(x.du) > 120 * 864e5) throw invalide('La période ne peut pas dépasser 120 jours.');
  const fichier = await enregistrerFichier(tx, f.get('fichier'), 'justificatif', u.id);
  if (!fichier) throw invalide('Joignez la pièce justificative (PDF, PNG ou JPEG).');
  const j = await creerJustificatif(tx, { ...x, etudiantId: u.etudiantId, fichierId: fichier.id, par: u.id });
  await audit('depose', 'justificatif', j.id);
  return { id: j.id, horsDelai: j.horsDelai };
});
async function lireJustificatif(tx: Tx, u: Utilisateur, id: number) {
  const j = exiger(await ligne(tx, sql`select j.*, e.nom || ' ' || e.prenom as etudiant, e.matricule, f.nom as fichier_nom, us.nom || ' ' || us.prenom as traite_par_nom from justificatifs j join etudiants e on e.id = j.etudiant_id left join fichiers f on f.id = j.fichier_id left join utilisateurs us on us.id = j.traite_par where j.id = ${id}`), 'Justificatif');
  if (j.etudiant_id !== u.etudiantId && !peut(u, 'justificatifs.consulter')) throw refus();
  return j;
}
route('get', '/justificatifs/:id', { perm: ['justificatifs.consulter', 'justificatifs.deposer'], resume: 'Justificatif, absences concernées et historique' }, async ({ tx, u, id }) => {
  const j = await lireJustificatif(tx, u, id);
  return {
    ...j, absences: await lignes(tx, sql`select v.date, v.debut, v.module, v.type, p.justification from presences p join v_seances v on v.id = p.seance_id where p.etudiant_id = ${j.etudiant_id} and p.statut = 'absent' and v.date between ${j.du} and ${j.au} order by v.date, v.debut`),
    historique: await lignes(tx, sql`select h.le, h.statut, h.motif, ${peut(u, 'justificatifs.consulter') ? sql`u.nom || ' ' || u.prenom` : sql`null::text`} as par from justificatif_historique h left join utilisateurs u on u.id = h.par where h.justificatif_id = ${id} order by h.id`),
  };
});
route('post', '/justificatifs/:id/decision', { perm: 'justificatifs.traiter', resume: 'Accepter, refuser ou demander un complément', corps: z.object({ statut: z.enum(['accepte', 'refuse', 'complement']), motif: zMotif }) }, async ({ tx, u, id, corps, audit }) => {
  const [j] = await tx.select().from(s.justificatifs).where(eq(s.justificatifs.id, id)).for('update');
  exiger(j, 'Justificatif');
  if (j.statut === corps.statut) throw conflit('Cette décision est déjà enregistrée.');
  await tx.update(s.justificatifs).set({ statut: corps.statut, motifDecision: corps.motif, traitePar: u.id, traiteLe: new Date() }).where(eq(s.justificatifs.id, id));
  await tx.insert(s.justificatifHistorique).values({ justificatifId: id, statut: corps.statut, motif: corps.motif, par: u.id });
  // Révision d'une acceptation : les absences qu'elle couvrait redeviennent à statuer.
  // Celles qu'un autre justificatif accepté couvre aussi restent justifiées.
  if (j.statut === 'accepte') {
    const seulAppui = sql`p.etudiant_id = ${j.etudiantId} and p.justification = 'justifiee' and x.date between ${j.du} and ${j.au} and not exists (select 1 from justificatifs k where k.etudiant_id = ${j.etudiantId} and k.id <> ${id} and k.statut = 'accepte' and x.date between k.du and k.au)`;
    await tx.execute(sql`update presences p set justification = 'en_attente' from seances x where x.id = p.seance_id and ${seulAppui}`);
    await tx.execute(sql`update notes p set justification = 'en_attente' from evaluations x where x.id = p.evaluation_id and ${seulAppui}`);
  }
  const touchees = await appliquer(tx, j, corps.statut === 'accepte' ? 'justifiee' : corps.statut === 'refuse' ? 'non_justifiee' : 'en_attente');
  if (corps.statut === 'refuse') for (const m of new Set(touchees.map((t) => t.module_id as number))) await verifierSeuils(tx, j.etudiantId, m);
  await audit('decision', 'justificatif', id, { avant: j.statut, apres: corps.statut });
  const titre = { accepte: 'Votre justificatif est accepté', refuse: 'Votre justificatif est refusé', complement: 'Un complément est demandé pour votre justificatif' }[corps.statut];
  await notifier(tx, [await compteDe(tx, { etudiantId: j.etudiantId })], { type: 'justificatif', titre, corps: corps.motif, lien: `/justificatifs/${id}` });
  return { absences: touchees.length };
});
route('post', '/justificatifs/:id/complement', { perm: 'justificatifs.deposer', formulaire: true, resume: 'Répondre à une demande de complément (champs : commentaire, fichier)' }, async ({ c, tx, u, id, audit }) => {
  const j = await lireJustificatif(tx, u, id);
  if (j.etudiant_id !== u.etudiantId) throw refus();
  if (j.statut !== 'complement') throw conflit("Aucun complément n'est attendu pour ce justificatif.");
  const f = await c.req.formData();
  const commentaire = zTexte(1000).parse(f.get('commentaire'));
  const fichier = await enregistrerFichier(tx, f.get('fichier'), 'justificatif', u.id);
  const anterieures = j.fichier_id ? [...j.pieces_anterieures, { id: j.fichier_id, nom: j.fichier_nom }] : j.pieces_anterieures;
  await tx.update(s.justificatifs).set({ statut: 'en_attente', commentaire, ...(fichier ? { fichierId: fichier.id, piecesAnterieures: anterieures } : {}) }).where(eq(s.justificatifs.id, id));
  await tx.insert(s.justificatifHistorique).values({ justificatifId: id, statut: 'en_attente', motif: `Complément : ${commentaire}`, par: u.id });
  await audit('complement', 'justificatif', id);
  await notifier(tx, await avecPermission(tx, 'justificatifs.traiter'), { type: 'justificatif', titre: 'Un complément a été déposé', lien: `/justificatifs/${id}` });
});

// ─── Espace étudiant ─────────────────────────────────────────────────────────
route('get', '/moi/absences', { perm: 'justificatifs.deposer', resume: "Relevé d'absences et justificatifs de l'étudiant connecté" }, async ({ tx, u }) => ({
  absences: await lignes(tx, sql`select p.id, v.date, v.debut, v.module, v.type, p.justification from presences p join v_seances v on v.id = p.seance_id where p.etudiant_id = ${u.etudiantId} and p.statut = 'absent' order by v.date desc, v.debut desc`),
  parModule: await lignes(tx, sql`select v.module, count(*) as total, count(*) filter (where p.justification = 'non_justifiee') as non_justifiees from presences p join v_seances v on v.id = p.seance_id join semestres sm on sm.actif and v.date between sm.debut and sm.fin where p.etudiant_id = ${u.etudiantId} and p.statut = 'absent' group by 1 order by 2 desc`),
  justificatifs: await lignes(tx, sql`select id, du, au, motif, statut, motif_decision, depose_le, hors_delai from justificatifs where etudiant_id = ${u.etudiantId} order by id desc`),
  delai: await parametre<number>(tx, 'justificatifs.delai_jours'),
}));
