import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ligne, lignes, schema as s, type Tx } from '../db';
import { route, zId, zIdOpt } from '../noyau/api';
import { peut, type Utilisateur } from '../noyau/auth';
import { conflit, exiger, invalide, refus } from '../noyau/erreurs';
import { notifier } from '../noyau/notifications';
import { analyser, proposer, type Creneau } from '../services/edt-regles';
import { aujourdhui, auditerEdt, chargerMonde, materialiser, reprogrammer, semestreActif } from '../services/edt';
import { verifierCoherence } from './personnes';

/** Filtre appliqué côté serveur : un enseignant ne voit que ses séances, un étudiant que celles de son groupe. */
export async function porteeEdt(tx: Tx, u: Utilisateur, semestreId: number) {
  if (peut(u, 'edt.consulter')) return sql`true`;
  if (u.enseignantId) return sql`x.enseignant_id = ${u.enseignantId} and x.statut = 'valide'`;
  if (u.etudiantId) {
    const i = await ligne(tx, sql`select i.promotion_id, i.groupe_id, g.parent_id from inscriptions i join semestres sm on sm.annee_id = i.annee_id left join groupes g on g.id = i.groupe_id where i.etudiant_id = ${u.etudiantId} and sm.id = ${semestreId}`);
    if (!i) return sql`false`;
    return sql`x.statut = 'valide' and x.promotion_id = ${i.promotion_id} and (x.groupe_id is null or x.groupe_id in (${i.groupe_id}, ${i.parent_id}))`;
  }
  return sql`false`;
}
const zFiltresEdt = z.object({ semestreId: zIdOpt, promotionId: zIdOpt, groupeId: zIdOpt, enseignantId: zIdOpt, salleId: zIdOpt, moduleId: zIdOpt });
export async function lireEdt(tx: Tx, u: Utilisateur, q: z.output<typeof zFiltresEdt>) {
  const sem = q.semestreId ? exiger(await ligne(tx, sql`select sm.*, a.libelle as annee from semestres sm join annees a on a.id = sm.annee_id where sm.id = ${q.semestreId}`), 'Semestre') : await semestreActif(tx);
  const cond = [sql`x.semestre_id = ${sem.id}`, sql`x.archive_le is null`, await porteeEdt(tx, u, sem.id)];
  if (q.promotionId) cond.push(sql`x.promotion_id = ${q.promotionId}`);
  if (q.groupeId) cond.push(sql`(x.groupe_id is null and x.promotion_id = (select promotion_id from groupes where id = ${q.groupeId}) or x.groupe_id = ${q.groupeId} or x.groupe_id = (select parent_id from groupes where id = ${q.groupeId}) or x.groupe_id in (select id from groupes where parent_id = ${q.groupeId}))`);
  if (q.enseignantId) cond.push(sql`x.enseignant_id = ${q.enseignantId}`);
  if (q.salleId) cond.push(sql`x.salle_id = ${q.salleId}`);
  if (q.moduleId) cond.push(sql`x.module_id = ${q.moduleId}`);
  const seances = await lignes(tx, sql`select x.id, x.jour, x.creneau_id as "creneauId", c.ordre, x.type, x.statut, x.en_ligne as "enLigne", x.module_id as "moduleId", x.promotion_id as "promotionId", x.groupe_id as "groupeId", x.enseignant_id as "enseignantId", x.salle_id as "salleId",
    m.code as "moduleCode", m.intitule as module, p.libelle as promotion, g.code as groupe, e.nom || ' ' || left(e.prenom, 1) || '.' as enseignant, coalesce(sa.code, 'En ligne') as salle
    from edt x join creneaux c on c.id = x.creneau_id join modules m on m.id = x.module_id join v_promotions p on p.id = x.promotion_id join enseignants e on e.id = x.enseignant_id left join groupes g on g.id = x.groupe_id left join salles sa on sa.id = x.salle_id
    where ${sql.join(cond, sql` and `)} order by x.jour, c.ordre, p.libelle, g.code nulls first`);
  return { semestre: sem, creneaux: await lignes(tx, sql`select id, ordre, debut, fin from creneaux where archive_le is null order by ordre`), seances };
}
route('get', '/edt', { perm: ['edt.consulter', 'edt.consulter_sien'], resume: 'Emploi du temps (filtres : promotion, groupe, enseignant, salle, module)', q: zFiltresEdt }, ({ tx, u, q }) => lireEdt(tx, u, q));

const zSeance = z.object({ semestreId: zId, jour: z.coerce.number().int().min(0).max(5), creneauId: zId, moduleId: zId, type: z.enum(['COURS', 'TD', 'TP']), promotionId: zId, groupeId: zIdOpt, enseignantId: zId, salleId: zIdOpt, enLigne: z.boolean().default(false) });
type Saisie = z.output<typeof zSeance>;
async function evaluer(tx: Tx, x: Saisie, id = 0) {
  const c = exiger(await ligne(tx, sql`select ordre from creneaux where id = ${x.creneauId} and archive_le is null`), 'Créneau');
  const m = await chargerMonde(tx, x.semestreId);
  const cible: Creneau = { ...x, id, ordre: c.ordre };
  return { constats: analyser(cible, m), cible, monde: m };
}
route('post', '/edt/verifier', { perm: 'edt.modifier', resume: 'Contrôler une séance sans l’enregistrer et proposer des créneaux libres', corps: zSeance.extend({ id: zIdOpt }) }, async ({ tx, corps }) => {
  const { constats, cible, monde } = await evaluer(tx, corps, corps.id ?? 0);
  const creneaux = await lignes(tx, sql`select id, ordre from creneaux where archive_le is null order by ordre`);
  const idDe = new Map(creneaux.map((c) => [c.ordre, c.id]));
  return { constats, propositions: constats.length ? proposer(cible, monde, creneaux.map((c) => c.ordre)).map((p) => ({ ...p, creneauId: idDe.get(p.ordre) })) : [] };
});
/** Une seule préparation d'emploi du temps à la fois par semestre : deux saisies simultanées ne peuvent pas se croiser. */
const verrou = (tx: Tx, semestreId: number) => tx.execute(sql`select pg_advisory_xact_lock(7301, ${semestreId})`);
async function controler(tx: Tx, x: Saisie, id = 0) {
  if (x.enLigne) x.salleId = null;
  else if (!x.salleId) throw invalide('Choisissez une salle, ou indiquez que la séance est en ligne.');
  await verifierCoherence(tx, x);
  const { constats } = await evaluer(tx, x, id);
  const bloquants = constats.filter((c) => c.niveau === 'bloquant');
  if (bloquants.length) throw conflit(bloquants.map((b) => b.message).join(' '), { constats });
  return constats;
}
async function prevenir(tx: Tx, x: { promotionId: number; groupeId: number | null; enseignantId: number }, corps: string) {
  const ids = await lignes(tx, sql`select u.id from utilisateurs u where u.actif and (u.enseignant_id = ${x.enseignantId} or u.etudiant_id in (select i.etudiant_id from inscriptions i left join groupes g on g.id = i.groupe_id where i.promotion_id = ${x.promotionId} and (${x.groupeId}::int is null or i.groupe_id = ${x.groupeId} or g.parent_id = ${x.groupeId})))`);
  await notifier(tx, ids.map((i) => i.id), { type: 'edt', titre: 'Votre emploi du temps a changé', corps, lien: '/edt' });
}
route('post', '/edt', { perm: 'edt.modifier', resume: 'Ajouter une séance (brouillon)', corps: zSeance }, async ({ tx, corps, u, audit }) => {
  await verrou(tx, corps.semestreId);
  const alertes = await controler(tx, corps);
  const [x] = await tx.insert(s.edt).values(corps).returning();
  await tx.insert(s.edtHistorique).values({ edtId: x.id, avant: null, apres: corps, motif: 'Création', par: u.id });
  await audit('cree', 'edt', x.id, corps);
  return { id: x.id, alertes };
});
route('patch', '/edt/:id', { perm: 'edt.modifier', resume: 'Modifier une séance ; une séance validée exige un motif et le droit de validation', corps: zSeance.extend({ motif: z.string().trim().max(500).optional() }) }, async ({ tx, corps, id, u, audit }) => {
  const { motif, ...x } = corps;
  await verrou(tx, x.semestreId);
  const [avant] = await tx.select().from(s.edt).where(eq(s.edt.id, id));
  exiger(avant && !avant.archiveLe ? avant : null, 'Séance');
  if (avant.semestreId !== x.semestreId) throw invalide('Une séance ne change pas de semestre.');
  if (avant.statut === 'valide') {
    if (!peut(u, 'edt.valider')) throw refus("Cet emploi du temps est validé : seul un responsable habilité peut le modifier.");
    if (!motif || motif.length < 5) throw invalide('Indiquez le motif de cette modification.');
  }
  const alertes = await controler(tx, x, id);
  const demain = new Date(Date.parse(aujourdhui()) + 864e5).toISOString().slice(0, 10);
  if (avant.statut === 'valide') await reprogrammer(tx, id);
  await tx.update(s.edt).set({ ...x, ...(avant.statut === 'valide' ? { valideDu: demain } : {}) }).where(eq(s.edt.id, id));
  await tx.insert(s.edtHistorique).values({ edtId: id, avant, apres: x, motif: motif || 'Préparation', par: u.id });
  await audit('modifie', 'edt', id, { avant: { jour: avant.jour, creneauId: avant.creneauId, salleId: avant.salleId, enseignantId: avant.enseignantId }, apres: x, motif });
  if (avant.statut === 'valide') {
    await prevenir(tx, avant, 'Une séance a été déplacée ou modifiée. Consultez la nouvelle grille.');
    if (avant.enseignantId !== x.enseignantId) await prevenir(tx, x, 'Une séance vous a été attribuée.');
  }
  return { alertes };
});
route('post', '/edt/:id/retirer', { perm: 'edt.modifier', resume: "Retirer une séance de l'emploi du temps", corps: z.object({ motif: z.string().trim().min(5, 'Précisez le motif.').max(500) }) }, async ({ tx, id, corps, u, audit }) => {
  const [x] = await tx.select().from(s.edt).where(eq(s.edt.id, id));
  exiger(x && !x.archiveLe ? x : null, 'Séance');
  if (x.statut === 'valide' && !peut(u, 'edt.valider')) throw refus("Cet emploi du temps est validé : seul un responsable habilité peut le modifier.");
  if (x.statut === 'valide') await reprogrammer(tx, id);
  await tx.update(s.edt).set({ archiveLe: new Date() }).where(eq(s.edt.id, id));
  await tx.insert(s.edtHistorique).values({ edtId: id, avant: x, apres: null, motif: corps.motif, par: u.id });
  await audit('retire', 'edt', id, corps);
  if (x.statut === 'valide') await prevenir(tx, x, "Une séance a été retirée de l'emploi du temps.");
});
route('get', '/edt/audit', { perm: 'edt.modifier', resume: 'Conflits, alertes et séances manquantes', q: z.object({ semestreId: zIdOpt }) }, async ({ tx, q }) => auditerEdt(tx, q.semestreId ?? (await semestreActif(tx)).id));
route('post', '/edt/valider', { perm: 'edt.valider', resume: "Valider l'emploi du temps d'une promotion et créer les séances datées", corps: z.object({ semestreId: zId, promotionId: zId }) }, async ({ tx, corps, u, audit }) => {
  await verrou(tx, corps.semestreId);
  const sem = exiger(await ligne(tx, sql`select * from semestres where id = ${corps.semestreId}`), 'Semestre');
  const { constats } = await auditerEdt(tx, corps.semestreId);
  const siennes = new Set((await lignes(tx, sql`select id from edt where semestre_id = ${corps.semestreId} and promotion_id = ${corps.promotionId} and archive_le is null and statut = 'brouillon'`)).map((l) => l.id));
  if (!siennes.size) throw conflit('Aucune séance en brouillon pour cette promotion.');
  const bloquants = constats.filter((c) => c.niveau === 'bloquant' && siennes.has(c.edtId));
  if (bloquants.length) throw conflit(`${bloquants.length} conflit(s) à résoudre avant la validation.`, { constats: bloquants });
  // Dans les deux premières semaines, les séances couvrent le semestre entier ; ensuite, elles ne démarrent qu'aujourd'hui.
  const recent = Date.parse(aujourdhui()) <= Date.parse(sem.debut) + 14 * 864e5;
  await tx.execute(sql`update edt set statut = 'valide', valide_du = ${recent ? sem.debut : aujourdhui()} where semestre_id = ${corps.semestreId} and promotion_id = ${corps.promotionId} and statut = 'brouillon' and archive_le is null`);
  for (const id of siennes) await tx.insert(s.edtHistorique).values({ edtId: id, avant: { statut: 'brouillon' }, apres: { statut: 'valide' }, motif: 'Validation', par: u.id });
  await materialiser(tx, corps.semestreId, new Date(Date.now() + 21 * 864e5).toISOString().slice(0, 10));
  await audit('valide', 'edt', corps.promotionId, { seances: siennes.size });
  const profs = await lignes(tx, sql`select distinct enseignant_id from edt where semestre_id = ${corps.semestreId} and promotion_id = ${corps.promotionId} and archive_le is null`);
  const comptes = await lignes(tx, sql`select id from utilisateurs where actif and (enseignant_id in (select jsonb_array_elements_text(${JSON.stringify(profs.map((p) => p.enseignant_id))}::jsonb)::int) or etudiant_id in (select etudiant_id from inscriptions where promotion_id = ${corps.promotionId}))`);
  await notifier(tx, comptes.map((c) => c.id), { type: 'edt', titre: "L'emploi du temps est publié", corps: 'Consultez votre grille du semestre.', lien: '/edt' });
  return { validees: siennes.size };
});
route('get', '/edt/:id/historique', { perm: 'edt.modifier', resume: "Historique d'une séance de l'emploi du temps" }, async ({ tx, id }) => ({ lignes: await lignes(tx, sql`select h.le, h.motif, h.avant, h.apres, u.nom || ' ' || u.prenom as par from edt_historique h join utilisateurs u on u.id = h.par where h.edt_id = ${id} order by h.id desc`) }));
