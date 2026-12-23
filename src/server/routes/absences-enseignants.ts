import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ligne, lignes, schema as s, type Ligne, type Tx } from '../db';
import { route, zDate, zId, zIdOpt, zMotif, zTexte } from '../noyau/api';
import { peut, type Utilisateur } from '../noyau/auth';
import { conflit, exiger, invalide, refus } from '../noyau/erreurs';
import { enregistrerFichier } from '../noyau/fichiers';
import { cols, definir } from '../noyau/listes';
import { avecPermission, compteDe, notifier } from '../noyau/notifications';
import { numeroter, parametre } from '../noyau/parametres';
import { aujourdhui, conflitsDates, heuresCreneau } from '../services/edt';

/** `solution` : où en est la séance perdue. Les motifs et pièces n'apparaissent jamais dans les listes. */
const BASE = sql`select a.id, a.enseignant_id, v.date, v.debut, v.enseignant, v.module, v.module_id, v.promotion, v.groupe, v.type, a.prevue, a.origine, a.statut, a.signale_le,
  case when r.statut = 'effectuee' then 'recuperee' when r.statut = 'validee' then 'programmee' when r.statut = 'proposee' then 'proposee' else 'sans_solution' end as solution, r.date as recup_date
  from absences_enseignants a join v_seances v on v.id = a.seance_id left join recuperations r on r.absence_id = a.id and r.statut <> 'refusee'`;
definir('absences_enseignants', {
  titre: 'Absences des enseignants', perm: ['absences_ens.consulter'], permExport: 'absences_ens.exporter', tri: 'date', sens: 'desc', date: 'date', recherche: ['enseignant', 'module', 'promotion'], filtres: ['statut', 'solution', 'enseignant_id', 'type', 'module_id'],
  colonnes: cols('id', 'date:date:Date', 'debut::Heure', 'enseignant::Enseignant', 'module::Module', 'promotion::Promotion', 'groupe::Groupe', 'type:badge:Type', 'origine:badge:Origine', 'statut:badge:Statut', 'solution:badge:Récupération', 'recup_date:date:Récupérée le'),
  base: () => BASE,
});
definir('bilan_absences_enseignants', {
  titre: 'Bilan des absences par enseignant', perm: ['absences_ens.consulter'], permExport: 'absences_ens.exporter', tri: 'total', sens: 'desc', recherche: ['enseignant'],
  colonnes: cols('id', 'enseignant::Enseignant', 'total:nombre:Séances manquées', 'justifiees:nombre:Justifiées', 'non_justifiees:nombre:Non justifiées', 'en_cours:nombre:À statuer', 'recuperees:nombre:Récupérées', 'sans_solution:nombre:Sans solution'),
  base: (_u, q) => sql`select enseignant_id as id, enseignant, count(*) as total, count(*) filter (where statut = 'justifiee') as justifiees, count(*) filter (where statut = 'non_justifiee') as non_justifiees, count(*) filter (where statut in ('declaree','constatee','en_verification')) as en_cours, count(*) filter (where solution = 'recuperee') as recuperees, count(*) filter (where solution = 'sans_solution') as sans_solution
    from (${BASE}) b where date >= ${q.du || '1900-01-01'}::date and date <= ${q.au || '2999-12-31'}::date group by 1, 2`,
});

async function lireAbsence(tx: Tx, u: Utilisateur, id: number) {
  const a = exiger(await ligne(tx, sql`select b.*, a.motif_confidentiel, a.fichier_id, a.pieces_anterieures, a.decision_motif, a.decisions_anterieures, a.decide_le, a.seance_id, f.nom as fichier_nom, v.promotion_id, v.groupe_id, v.salle from (${BASE}) b join absences_enseignants a on a.id = b.id join v_seances v on v.id = a.seance_id left join fichiers f on f.id = a.fichier_id where b.id = ${id}`), 'Absence');
  const soi = a.enseignant_id === u.enseignantId;
  if (!soi && !peut(u, 'absences_ens.consulter')) throw refus();
  if (!soi && !peut(u, 'absences_ens.confidentiel')) { a.piece_jointe = !!a.fichier_id; a.motif_confidentiel = null; a.fichier_id = null; a.fichier_nom = null; a.pieces_anterieures = []; a.decision_motif = null; a.decisions_anterieures = []; a.masque = true; }
  return a;
}
route('get', '/absences-enseignants/miennes', { perm: 'absences_ens.declarer', resume: 'Ses propres absences' }, async ({ tx, u }) => ({ lignes: await lignes(tx, sql`select * from (${BASE}) b where enseignant_id = ${u.enseignantId} order by date desc`) }));
route('get', '/absences-enseignants/:id', { perm: ['absences_ens.consulter', 'absences_ens.declarer'], resume: "Absence d'un enseignant et récupérations" }, async ({ tx, u, id }) => ({
  ...(await lireAbsence(tx, u, id)),
  recuperations: await lignes(tx, sql`select r.id, r.nature, r.date, c.debut, c.fin, sa.code as salle, e.nom || ' ' || e.prenom as enseignant, r.statut, r.motif from recuperations r join creneaux c on c.id = r.creneau_id left join salles sa on sa.id = r.salle_id join enseignants e on e.id = r.enseignant_id where r.absence_id = ${id} order by r.id desc`),
}));
async function marquerNonAssuree(tx: Tx, seanceId: number) {
  const v = exiger(await ligne(tx, sql`select * from v_seances where id = ${seanceId}`), 'Séance');
  if (v.appel_le) throw conflit("L'appel de cette séance a été fait : elle a donc été assurée.");
  if (v.statut !== 'programmee') throw conflit('Cette séance est déjà signalée, annulée ou reportée.');
  await tx.update(s.seances).set({ statut: 'non_assuree' }).where(eq(s.seances.id, seanceId));
  return v;
}
async function prevenirGroupe(tx: Tx, v: Ligne, titre: string, corps: string) {
  const l = await lignes(tx, sql`select u.id from utilisateurs u join inscriptions i on i.etudiant_id = u.etudiant_id left join groupes g on g.id = i.groupe_id where u.actif and i.promotion_id = ${v.promotion_id} and i.statut in ('inscrit','redoublant') and (${v.groupe_id}::int is null or i.groupe_id = ${v.groupe_id} or g.parent_id = ${v.groupe_id})`);
  await notifier(tx, l.map((x) => x.id), { type: 'edt', titre, corps, lien: '/edt' });
}
const fr = (d: string) => d.split('-').reverse().join('/');

route('post', '/absences-enseignants', { perm: 'absences_ens.declarer', formulaire: true, resume: 'Déclarer sa propre absence (champs : seanceIds, motif, fichier)' }, async ({ c, tx, u, audit }) => {
  const f = await c.req.formData();
  const ids = z.array(zId).min(1, 'Choisissez au moins une séance.').max(40).parse(String(f.get('seanceIds') ?? '').split(',').filter(Boolean));
  const motif = zMotif.parse(f.get('motif'));
  const fichier = await enregistrerFichier(tx, f.get('fichier'), 'absence_enseignant', u.id);
  for (const id of ids) {
    const v = await marquerNonAssuree(tx, id);
    if (v.enseignant_id !== u.enseignantId) throw refus("Cette séance n'est pas la vôtre.");
    const [a] = await tx.insert(s.absencesEnseignants).values({ enseignantId: v.enseignant_id, seanceId: id, prevue: v.date > aujourdhui(), origine: 'declaree', statut: 'declaree', motifConfidentiel: motif, fichierId: fichier?.id, signalePar: u.id }).returning();
    await audit('declare', 'absence_enseignant', a.id);
    await prevenirGroupe(tx, v, `Séance non assurée : ${v.module}`, `${v.type} du ${fr(v.date)} à ${v.debut}. Une récupération sera annoncée.`);
  }
  await notifier(tx, await avecPermission(tx, 'absences_ens.consulter'), { type: 'absence_ens', titre: `${ids.length} séance(s) à récupérer`, corps: `Absence déclarée par ${u.prenom} ${u.nom}.`, lien: '/absences-enseignants' });
  return { declarees: ids.length };
});
route('post', '/absences-enseignants/constat', { perm: 'absences_ens.constater', resume: 'Signaler une séance non assurée', corps: z.object({ seanceId: zId }) }, async ({ tx, u, corps, audit }) => {
  const v = await marquerNonAssuree(tx, corps.seanceId);
  if (v.date > aujourdhui()) throw conflit('Une séance à venir ne peut pas être constatée non assurée.');
  const [a] = await tx.insert(s.absencesEnseignants).values({ enseignantId: v.enseignant_id, seanceId: v.id, origine: 'constatee', statut: 'constatee', signalePar: u.id }).returning();
  await audit('constate', 'absence_enseignant', a.id);
  await notifier(tx, [await compteDe(tx, { enseignantId: v.enseignant_id })], { type: 'absence_ens', titre: 'Une séance est signalée non assurée', corps: `${v.module}, ${v.type} du ${fr(v.date)} à ${v.debut}. Vous pouvez apporter un justificatif et proposer une récupération.`, lien: `/absences-enseignants/${a.id}` });
  return a;
});
route('post', '/absences-enseignants/:id/justifier', { perm: 'absences_ens.declarer', formulaire: true, resume: 'Apporter un motif et une pièce confidentielle (champs : motif, fichier)' }, async ({ c, tx, u, id, audit }) => {
  const a = await lireAbsence(tx, u, id);
  if (a.enseignant_id !== u.enseignantId) throw refus();
  if (['justifiee', 'non_justifiee'].includes(a.statut)) throw conflit('Une décision a déjà été prise pour cette absence.');
  const f = await c.req.formData();
  const fichier = await enregistrerFichier(tx, f.get('fichier'), 'absence_enseignant', u.id);
  const anterieures = a.fichier_id ? [...a.pieces_anterieures, { id: a.fichier_id, nom: a.fichier_nom }] : a.pieces_anterieures;
  await tx.update(s.absencesEnseignants).set({ motifConfidentiel: zMotif.parse(f.get('motif')), statut: 'en_verification', ...(fichier ? { fichierId: fichier.id, piecesAnterieures: anterieures } : {}) }).where(eq(s.absencesEnseignants.id, id));
  await audit('justifie', 'absence_enseignant', id);
  await notifier(tx, await avecPermission(tx, 'absences_ens.valider'), { type: 'absence_ens', titre: "Le justificatif d'un enseignant attend une décision", lien: `/absences-enseignants/${id}` });
});
route('post', '/absences-enseignants/:id/decision', { perm: 'absences_ens.valider', resume: "Statuer sur l'absence", corps: z.object({ statut: z.enum(['en_verification', 'justifiee', 'non_justifiee']), motif: zMotif }) }, async ({ tx, u, id, corps, audit }) => {
  const a = await lireAbsence(tx, u, id);
  if (a.enseignant_id === u.enseignantId) throw refus('Vous ne pouvez pas statuer sur votre propre absence.');
  // Une décision révisée garde la précédente : le motif antérieur n'est jamais perdu.
  const [x] = await tx.select().from(s.absencesEnseignants).where(eq(s.absencesEnseignants.id, id)).for('update');
  const decisionsAnterieures = x.decideLe ? [...x.decisionsAnterieures, { statut: x.statut, motif: x.decisionMotif, le: x.decideLe.toISOString() }] : x.decisionsAnterieures;
  await tx.update(s.absencesEnseignants).set({ statut: corps.statut, decisionMotif: corps.motif, decidePar: u.id, decideLe: new Date(), decisionsAnterieures }).where(eq(s.absencesEnseignants.id, id));
  await audit('decision', 'absence_enseignant', id, { avant: a.statut, apres: corps.statut });
  await notifier(tx, [await compteDe(tx, { enseignantId: a.enseignant_id })], { type: 'absence_ens', titre: 'Une décision a été prise au sujet de votre absence', corps: `${a.module}, séance du ${fr(a.date)}.`, lien: `/absences-enseignants/${id}` });
});

// ─── Récupérations et remplacements ──────────────────────────────────────────
const zRecup = z.object({ nature: z.enum(['recuperation', 'remplacement']), date: zDate, creneauId: zId, salleId: zIdOpt, enseignantId: zIdOpt });
async function verifierRecup(tx: Tx, a: { seance_id: number; promotion_id: number; groupe_id: number | null; type: string }, x: { date: string; creneauId: number; salleId: number | null; enseignantId: number }) {
  if (x.date < aujourdhui()) throw conflit('La date proposée est passée : proposez-en une nouvelle.');
  await tx.execute(sql`select pg_advisory_xact_lock(7302, 0)`);
  const h = await heuresCreneau(tx, x.creneauId);
  if (await ligne(tx, sql`select 1 from jours_feries where date = ${x.date} and archive_le is null`)) throw conflit('Cette date est un jour férié.');
  if (x.salleId) {
    const sa = exiger(await ligne(tx, sql`select type, capacite from salles where id = ${x.salleId}`), 'Salle');
    if ((a.type === 'TP') !== (sa.type === 'TP')) throw conflit(a.type === 'TP' ? 'Un TP doit se tenir dans une salle de TP.' : 'Cette séance ne peut pas se tenir dans une salle de TP.');
    const effectif = (await ligne(tx, sql`select count(*) as n from inscriptions i left join groupes g on g.id = i.groupe_id where i.promotion_id = ${a.promotion_id} and i.statut in ('inscrit','redoublant') and (${a.groupe_id}::int is null or i.groupe_id = ${a.groupe_id} or g.parent_id = ${a.groupe_id})`))!.n;
    if (sa.capacite < effectif) throw conflit(`Cette salle offre ${sa.capacite} places pour ${effectif} étudiants.`);
  }
  const c = await conflitsDates(tx, { date: x.date, debut: h.debut, fin: h.fin, salleIds: x.salleId ? [x.salleId] : [], enseignantIds: [x.enseignantId], promotionId: a.promotion_id, groupeId: a.groupe_id });
  if (c.length) throw conflit(c.join(' '));
}
route('post', '/absences-enseignants/:id/recuperation', { perm: 'recuperations.proposer', resume: 'Proposer une récupération ou un remplacement', corps: zRecup }, async ({ tx, u, id, corps, audit }) => {
  const a = await lireAbsence(tx, u, id);
  if (corps.date < aujourdhui()) throw invalide('Choisissez une date à venir.');
  if (corps.nature === 'remplacement' && (!corps.enseignantId || corps.enseignantId === a.enseignant_id)) throw invalide('Choisissez l’enseignant remplaçant.');
  const enseignantId = corps.nature === 'remplacement' ? corps.enseignantId! : (a.enseignant_id as number);
  await verifierRecup(tx, a as never, { ...corps, enseignantId });
  const [r] = await tx.insert(s.recuperations).values({ ...corps, enseignantId, absenceId: id, proposePar: u.id }).returning();
  await audit('propose', 'recuperation', r.id, corps);
  await notifier(tx, (await avecPermission(tx, 'recuperations.valider')).filter((x) => x !== u.id), { type: 'absence_ens', titre: 'Une récupération attend votre validation', corps: `${a.module}, le ${fr(corps.date)}.`, lien: `/absences-enseignants/${id}` });
  return r;
});
route('post', '/recuperations/:id/decision', { perm: 'recuperations.valider', resume: 'Valider (crée la séance) ou refuser une récupération', corps: z.object({ accepter: z.boolean(), motif: z.string().trim().max(500).optional() }) }, async ({ tx, u, id, corps, audit }) => {
  const [r] = await tx.select().from(s.recuperations).where(eq(s.recuperations.id, id)).for('update');
  exiger(r, 'Récupération');
  if (r.statut !== 'proposee') throw conflit('Cette proposition a déjà été traitée.');
  const a = await lireAbsence(tx, u, r.absenceId);
  let seanceId: number | null = null;
  if (corps.accepter) {
    await verifierRecup(tx, a as never, r);
    const o = (await ligne(tx, sql`select * from seances where id = ${a.seance_id}`))!;
    [{ id: seanceId }] = await tx.insert(s.seances).values({ date: r.date, creneauId: r.creneauId, moduleId: o.module_id, type: o.type, promotionId: o.promotion_id, groupeId: o.groupe_id, enseignantId: r.enseignantId, salleId: r.salleId, nature: r.nature }).returning({ id: s.seances.id });
    const h = await heuresCreneau(tx, r.creneauId);
    await prevenirGroupe(tx, a as never, `${r.nature === 'remplacement' ? 'Remplacement' : 'Récupération'} : ${a.module}`, `${a.type} le ${fr(r.date)} de ${h.debut} à ${h.fin}.`);
  } else if (!corps.motif || corps.motif.length < 5) throw invalide('Indiquez le motif du refus.');
  await tx.update(s.recuperations).set({ statut: corps.accepter ? 'validee' : 'refusee', motif: corps.motif, decidePar: u.id, decideLe: new Date(), seanceId }).where(eq(s.recuperations.id, id));
  await audit(corps.accepter ? 'valide' : 'refuse', 'recuperation', id, { motif: corps.motif });
  await notifier(tx, [await compteDe(tx, { enseignantId: a.enseignant_id }), await compteDe(tx, { enseignantId: r.enseignantId })], { type: 'absence_ens', titre: corps.accepter ? 'Récupération validée' : 'Récupération refusée', corps: `${a.module}, le ${fr(r.date)}. ${corps.motif ?? ''}`.trim(), lien: `/absences-enseignants/${r.absenceId}` });
});

// ─── Demandes d'explication (SMQ-QST-Ar) ─────────────────────────────────────
definir('questionnaires', {
  titre: "Demandes d'explication", perm: ['questionnaires.gerer', 'questionnaires.repondre'], tri: 'emis_le', sens: 'desc', recherche: ['numero', 'enseignant', 'objet'], filtres: ['etat'],
  colonnes: cols('id', 'numero::Numéro', 'emis_le:moment:Émise le', 'enseignant::Enseignant', 'objet::Objet', 'echeance:moment:Échéance', 'etat:badge:État'),
  base: (u) => sql`select q.id, q.numero, q.emis_le, e.nom || ' ' || e.prenom as enseignant, q.objet, q.echeance, q.enseignant_id, case when q.avis_le is not null then 'clos' when q.repondu_le is not null then 'repondu' when q.echeance < now() then 'en_retard' else 'attendu' end as etat from questionnaires q join enseignants e on e.id = q.enseignant_id where ${peut(u, 'questionnaires.gerer') ? sql`true` : sql`q.enseignant_id = ${u.enseignantId ?? 0}`}`,
});
route('post', '/questionnaires', { perm: 'questionnaires.gerer', resume: "Émettre une demande d'explication", corps: z.object({ enseignantId: zId, objet: zTexte(3000) }) }, async ({ tx, u, corps, audit }) => {
  const heures = (await parametre<number>(tx, 'questionnaires.delai_heures')) ?? 24;
  const compte = await compteDe(tx, { enseignantId: corps.enseignantId });
  const [q] = await tx.insert(s.questionnaires).values({ ...corps, numero: await numeroter(tx, 'QST'), emisPar: u.id }).returning();
  await audit('emet', 'questionnaire', q.id);
  await notifier(tx, [compte], { type: 'officiel', titre: 'Une demande d’explication vous est adressée', corps: `Vous disposez de ${heures} heures à compter de son ouverture.`, lien: `/questionnaires/${q.id}` });
  return { id: q.id, compte: !!compte };
});
route('get', '/questionnaires/:id', { perm: ['questionnaires.gerer', 'questionnaires.repondre'], resume: "Demande d'explication (le délai court dès l'ouverture par l'intéressé)" }, async ({ tx, u, id, audit }) => {
  const lire = () => ligne(tx, sql`select q.*, e.nom || ' ' || e.prenom as enseignant, e.grade from questionnaires q join enseignants e on e.id = q.enseignant_id where q.id = ${id}`);
  const q = exiger(await lire(), 'Demande');
  const soi = q.enseignant_id === u.enseignantId;
  if (!soi && !peut(u, 'questionnaires.gerer')) throw refus();
  if (soi && !q.remis_le) {
    const heures = (await parametre<number>(tx, 'questionnaires.delai_heures')) ?? 24;
    await tx.execute(sql`update questionnaires set remis_le = now(), echeance = now() + ${heures + ' hours'}::interval where id = ${id} and remis_le is null`);
    await audit('remis', 'questionnaire', id);
    return { ...(await lire()), soi };
  }
  return { ...q, soi };
});
route('post', '/questionnaires/:id/reponse', { perm: 'questionnaires.repondre', resume: "Répondre à une demande d'explication", corps: z.object({ reponse: zTexte(5000) }) }, async ({ tx, u, id, corps, audit }) => {
  const [q] = await tx.select().from(s.questionnaires).where(eq(s.questionnaires.id, id));
  exiger(q, 'Demande');
  if (q.enseignantId !== u.enseignantId) throw refus();
  if (q.reponduLe) throw conflit('Vous avez déjà répondu.');
  await tx.update(s.questionnaires).set({ reponse: corps.reponse, reponduLe: new Date() }).where(eq(s.questionnaires.id, id));
  await audit('repond', 'questionnaire', id);
  await notifier(tx, [q.emisPar], { type: 'officiel', titre: `Réponse reçue : ${q.numero}`, lien: `/questionnaires/${id}` });
});
route('post', '/questionnaires/:id/avis', { perm: 'questionnaires.gerer', resume: "Donner l'avis du responsable direct", corps: z.object({ avis: zTexte(5000) }) }, async ({ tx, id, corps, audit }) => {
  if (await ligne(tx, sql`select 1 from questionnaires where id = ${id} and avis_le is not null`)) throw conflit('Un avis a déjà été donné sur cette demande.');
  const [q] = await tx.update(s.questionnaires).set({ avisResponsable: corps.avis, avisLe: new Date() }).where(eq(s.questionnaires.id, id)).returning();
  exiger(q, 'Demande');
  await audit('avis', 'questionnaire', id);
});
