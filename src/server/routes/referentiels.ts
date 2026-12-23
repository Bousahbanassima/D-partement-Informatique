import { eq, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { ligne, lignes, schema as s, type Tx } from '../db';
import { route, zDate, zHeure, zId, zIdOpt, zOptionnel, zTexte } from '../noyau/api';
import { peut } from '../noyau/auth';
import { conflit, exiger, introuvable, invalide } from '../noyau/erreurs';
import { cols, definir, type Liste } from '../noyau/listes';
import { nettoyerSeances } from '../services/edt';

const zCycle = z.enum(['licence', 'master', 'ingenieur']);
const zSemestre = z.coerce.number().int().min(1).max(2);
const nb = (max = 10) => z.coerce.number().int().min(0).max(max);

/** Un référentiel = une table, un schéma de saisie et une liste. Les suppressions physiques n'existent pas. */
type Ref = { table: PgTable; quoi: string; schema: z.ZodObject; liste: Omit<Liste, 'perm' | 'permExport'>; avant?: (tx: Tx, x: Record<string, unknown>, id?: number) => Promise<void>; apres?: (tx: Tx) => Promise<void> };
const actifs = sql`archive_le is null`;
const etat = (q: Record<string, string | undefined>) => (q.archives === '1' ? sql`archive_le is not null` : actifs);
const REFERENTIELS: Record<string, Ref> = {
  annees: {
    table: s.annees, quoi: 'Année universitaire', schema: z.object({ libelle: z.string().regex(/^\d{4}\/\d{4}$/, 'Format attendu : 2026/2027'), debut: zDate, fin: zDate, active: z.boolean().default(false) }),
    avant: async (tx, x) => { if (x.active) await tx.execute(sql`update annees set active = false where active`); },
    liste: { titre: 'Années universitaires', tri: 'libelle', sens: 'desc', recherche: ['libelle'], colonnes: cols('id', 'libelle::Année', 'debut:date:Début', 'fin:date:Fin', 'active:bool:Active'), base: (_u, q) => sql`select id, libelle, debut, fin, active from annees where ${etat(q)}` },
  },
  semestres: {
    table: s.semestres, quoi: 'Semestre', schema: z.object({ anneeId: zId, numero: zSemestre, debut: zDate, fin: zDate, finCours: z.union([z.literal('').transform(() => null), z.null(), zDate]).optional(), actif: z.boolean().default(false) }), apres: nettoyerSeances,
    avant: async (tx, x) => { if (x.finCours && (String(x.finCours) < String(x.debut) || String(x.finCours) > String(x.fin))) throw invalide('La fin des cours se situe entre le début et la fin du semestre.'); if (x.actif) await tx.execute(sql`update semestres set actif = false where actif`); },
    liste: { titre: 'Semestres', tri: 'debut', sens: 'desc', recherche: ['annee'], colonnes: cols('id', 'annee::Année', 'numero:nombre:Semestre', 'debut:date:Début', 'finCours:date:Fin des cours', 'fin:date:Fin', 'actif:bool:Actif'), base: (_u, q) => sql`select s.id, a.libelle as annee, s.annee_id as "anneeId", s.numero, s.debut, s.fin_cours as "finCours", s.fin, s.actif from semestres s join annees a on a.id = s.annee_id where s.${etat(q)}` },
  },
  niveaux: {
    table: s.niveaux, quoi: 'Niveau', schema: z.object({ code: zTexte(10), libelle: zTexte(80), cycle: zCycle, ordre: nb(50) }),
    liste: { titre: 'Niveaux', tri: 'ordre', recherche: ['code', 'libelle'], colonnes: cols('id', 'code::Code', 'libelle::Libellé', 'cycle:badge:Cycle', 'ordre:nombre:Ordre'), base: (_u, q) => sql`select id, code, libelle, cycle, ordre from niveaux where ${etat(q)}` },
  },
  specialites: {
    table: s.specialites, quoi: 'Spécialité', schema: z.object({ code: zTexte(15), intitule: zTexte(150), intituleAr: zOptionnel(150), cycle: zCycle, responsableId: zIdOpt }),
    liste: { titre: 'Spécialités', tri: 'code', recherche: ['code', 'intitule'], colonnes: cols('id', 'code::Code', 'intitule::Intitulé', 'intituleAr::Intitulé arabe', 'cycle:badge:Cycle', 'responsable::Responsable de filière'), base: (_u, q) => sql`select s.id, s.code, s.intitule, s.intitule_ar as "intituleAr", s.cycle, s.responsable_id as "responsableId", e.nom || ' ' || e.prenom as responsable from specialites s left join enseignants e on e.id = s.responsable_id where s.${etat(q)}` },
  },
  promotions: {
    table: s.promotions, quoi: 'Promotion', schema: z.object({ anneeId: zId, niveauId: zId, specialiteId: zId }),
    avant: async (tx, x) => { const r = await ligne(tx, sql`select n.cycle = sp.cycle as ok from niveaux n, specialites sp where n.id = ${x.niveauId} and sp.id = ${x.specialiteId}`); if (!r?.ok) throw invalide('Le niveau et la spécialité n’appartiennent pas au même cycle.'); },
    liste: { titre: 'Promotions', tri: 'ordre', recherche: ['libelle', 'annee'], filtres: ['anneeId'], colonnes: cols('id', 'libelle::Promotion', 'intitule::Spécialité', 'annee::Année', 'groupes:nombre:Groupes', 'etudiants:nombre:Étudiants', 'ordre'), base: (_u, q) => sql`select p.id, p.libelle, p.intitule, p.ordre, a.libelle as annee, p.annee_id as "anneeId", p.niveau_id as "niveauId", p.specialite_id as "specialiteId", (select count(*) from groupes g where g.promotion_id = p.id and g.archive_le is null) as groupes, (select count(*) from inscriptions i where i.promotion_id = p.id and i.statut in ('inscrit','redoublant')) as etudiants from v_promotions p join annees a on a.id = p.annee_id where p.${etat(q)}` },
  },
  groupes: {
    table: s.groupes, quoi: 'Groupe', schema: z.object({ promotionId: zId, code: zTexte(15), parentId: zIdOpt, capacite: nb(500) }),
    avant: async (tx, x, id) => {
      if (!x.parentId) return;
      if (x.parentId === id) throw invalide('Un groupe ne peut pas être son propre parent.');
      const p = await ligne(tx, sql`select promotion_id, parent_id from groupes where id = ${x.parentId}`);
      if (p?.promotion_id !== x.promotionId || p?.parent_id) throw invalide('Le groupe parent doit être un groupe principal de la même promotion.');
    },
    liste: { titre: 'Groupes et sous-groupes', tri: 'promotion', recherche: ['code', 'promotion'], filtres: ['promotionId'], colonnes: cols('id', 'promotion::Promotion', 'code::Groupe', 'parent::Sous-groupe de', 'capacite:nombre:Capacité', 'etudiants:nombre:Étudiants', 'annee::Année'), base: (_u, q) => sql`select g.id, p.libelle as promotion, g.promotion_id as "promotionId", g.code, g.parent_id as "parentId", pa.code as parent, g.capacite, a.libelle as annee, (select count(*) from inscriptions i where i.groupe_id = g.id and i.statut in ('inscrit','redoublant')) as etudiants from groupes g join v_promotions p on p.id = g.promotion_id join annees a on a.id = p.annee_id left join groupes pa on pa.id = g.parent_id where g.${etat(q)}` },
  },
  modules: {
    table: s.modules, quoi: 'Module', schema: z.object({ code: zTexte(20), intitule: zTexte(150), niveauId: zId, specialiteId: zId, semestre: zSemestre, coefficient: z.coerce.number().min(0).max(20), credits: nb(30), nbCours: nb(), nbTd: nb(), nbTp: nb(), langue: zTexte(30), responsableId: zIdOpt }),
    liste: { titre: 'Modules', tri: 'code', recherche: ['code', 'intitule', 'promotion'], filtres: ['niveauId', 'specialiteId', 'semestre'], colonnes: cols('id', 'code::Code', 'intitule::Intitulé', 'promotion::Niveau', 'semestre:nombre:Sem.', 'nbCours:nombre:Cours/sem.', 'nbTd:nombre:TD/sem.', 'nbTp:nombre:TP/sem.', 'coefficient:nombre:Coef.', 'credits:nombre:Crédits', 'langue::Langue', 'responsable::Responsable'), base: (_u, q) => sql`select m.id, m.code, m.intitule, n.code || ' ' || sp.code as promotion, m.niveau_id as "niveauId", m.specialite_id as "specialiteId", m.semestre, m.nb_cours as "nbCours", m.nb_td as "nbTd", m.nb_tp as "nbTp", m.coefficient, m.credits, m.langue, m.responsable_id as "responsableId", e.nom || ' ' || e.prenom as responsable from modules m join niveaux n on n.id = m.niveau_id join specialites sp on sp.id = m.specialite_id left join enseignants e on e.id = m.responsable_id where m.${etat(q)}` },
  },
  salles: {
    table: s.salles, quoi: 'Salle', schema: z.object({ code: zTexte(20), type: z.enum(['AMPHI', 'TD', 'TP']), capacite: z.coerce.number().int().min(1).max(1000), partagee: z.boolean().default(false) }),
    liste: { titre: 'Salles et amphithéâtres', tri: 'code', recherche: ['code'], filtres: ['type'], colonnes: cols('id', 'code::Salle', 'type:badge:Type', 'capacite:nombre:Places', 'partagee:bool:Partagée'), base: (_u, q) => sql`select id, code, type, capacite, partagee from salles where ${etat(q)}` },
  },
  creneaux: {
    table: s.creneaux, quoi: 'Créneau', schema: z.object({ ordre: z.coerce.number().int().min(1).max(12), debut: zHeure, fin: zHeure }),
    liste: { titre: 'Créneaux horaires', tri: 'ordre', recherche: ['debut'], colonnes: cols('id', 'ordre:nombre:Ordre', 'debut::Début', 'fin::Fin'), base: (_u, q) => sql`select id, ordre, debut, fin from creneaux where ${etat(q)}` },
  },
  feries: {
    table: s.joursFeries, quoi: 'Jour férié', schema: z.object({ date: zDate, libelle: zTexte(100) }), apres: nettoyerSeances,
    liste: { titre: 'Jours fériés', tri: 'date', recherche: ['libelle'], colonnes: cols('id', 'date:date:Date', 'libelle::Libellé'), base: (_u, q) => sql`select id, date, libelle from jours_feries where ${etat(q)}` },
  },
};
type TableAvecId = typeof s.salles;
const DANS_EDT: Record<string, ReturnType<typeof sql>> = { salles: sql`x.salle_id`, creneaux: sql`x.creneau_id`, modules: sql`x.module_id`, groupes: sql`x.groupe_id`, promotions: sql`x.promotion_id` };
for (const [nom, r] of Object.entries(REFERENTIELS)) {
  definir(nom, { ...r.liste, base: (u, q) => sql`select z.*, ${q.archives === '1'}::boolean as archivee from (${r.liste.base(u, q)}) z`, perm: ['referentiels.consulter'], permExport: 'referentiels.consulter' });
  const table = r.table as unknown as TableAvecId;
  route('post', `/${nom}`, { perm: 'referentiels.modifier', resume: `Créer : ${r.quoi.toLowerCase()}`, corps: r.schema }, async ({ tx, corps, audit }) => {
    await r.avant?.(tx, corps);
    const [x] = await tx.insert(table).values(corps as never).returning({ id: table.id });
    await r.apres?.(tx);
    await audit('cree', nom, x.id, corps);
    return x;
  });
  route('patch', `/${nom}/:id`, { perm: 'referentiels.modifier', resume: `Modifier : ${r.quoi.toLowerCase()}`, corps: r.schema }, async ({ tx, corps, id, audit }) => {
    const [avant] = await tx.select().from(table).where(eq(table.id, id));
    exiger(avant, r.quoi);
    await r.avant?.(tx, corps, id);
    await tx.update(table).set(corps as never).where(eq(table.id, id));
    await r.apres?.(tx);
    await audit('modifie', nom, id, { avant, apres: corps });
  });
  route('post', `/${nom}/:id/archiver`, { perm: 'referentiels.archiver', resume: `Archiver : ${r.quoi.toLowerCase()}` }, async ({ tx, id, audit }) => {
    if (nom === 'annees' && (await ligne(tx, sql`select active from annees where id = ${id}`))?.active) throw conflit("L'année active ne peut pas être archivée.");
    if (nom === 'semestres' && (await ligne(tx, sql`select actif from semestres where id = ${id}`))?.actif) throw conflit('Le semestre actif ne peut pas être archivé.');
    if (Object.hasOwn(DANS_EDT, nom) && (await ligne(tx, sql`select 1 from edt x join semestres sm on sm.id = x.semestre_id where ${DANS_EDT[nom]} = ${id} and x.archive_le is null and sm.fin >= current_date limit 1`))) throw conflit("Cet élément est utilisé dans un emploi du temps en cours : retirez d'abord les séances concernées.");
    const [x] = await tx.update(table).set({ archiveLe: new Date() }).where(eq(table.id, id)).returning({ id: table.id });
    exiger(x, r.quoi);
    await r.apres?.(tx);
    await audit('archive', nom, id);
  });
  route('post', `/${nom}/:id/restaurer`, { perm: 'referentiels.archiver', resume: `Restaurer : ${r.quoi.toLowerCase()}` }, async ({ tx, id, audit }) => {
    const [x] = await tx.update(table).set({ archiveLe: null }).where(eq(table.id, id)).returning({ id: table.id });
    exiger(x, r.quoi);
    await r.apres?.(tx);
    await audit('restaure', nom, id);
  });
}

/** Valeurs des listes déroulantes. Les étudiants n'y ont pas accès. */
route('get', '/options/:type', { perm: ['referentiels.consulter', 'utilisateurs.consulter', 'reunions.consulter', 'discipline.membre'], resume: 'Valeurs de liste déroulante' }, async ({ tx, u, q, param }) => {
  const cherche = `%${(q.q ?? '').replace(/[\\%_]/g, '\\$&')}%`;
  const options: Record<string, () => ReturnType<typeof sql>> = {
    annees: () => sql`select id, libelle, active as actif from annees where ${actifs} order by libelle desc`,
    semestres: () => sql`select s.id, a.libelle || ', semestre ' || s.numero as libelle, s.actif, s.numero, s.annee_id as "anneeId" from semestres s join annees a on a.id = s.annee_id where s.archive_le is null order by s.debut desc`,
    niveaux: () => sql`select id, code || ' : ' || libelle as libelle, cycle from niveaux where ${actifs} order by ordre`,
    specialites: () => sql`select id, code || ' : ' || intitule as libelle, cycle from specialites where ${actifs} order by code`,
    promotions: () => sql`select p.id, p.libelle || case when a.active then '' else ' (' || a.libelle || ')' end as libelle, p.niveau, p.specialite_id as "specialiteId", p.annee_id as "anneeId" from v_promotions p join annees a on a.id = p.annee_id where p.archive_le is null order by a.libelle desc, p.ordre, p.libelle`,
    groupes: () => sql`select g.id, g.code as libelle, g.promotion_id as "promotionId", g.parent_id as "parentId" from groupes g where ${actifs} order by g.code`,
    modules: () => sql`select m.id, m.code || ' : ' || m.intitule as libelle, m.niveau_id as "niveauId", m.specialite_id as "specialiteId", m.semestre, p.promotions from modules m left join lateral (select array_agg(id) as promotions from promotions where niveau_id = m.niveau_id and specialite_id = m.specialite_id) p on true where m.archive_le is null order by m.code`,
    salles: () => sql`select id, code || ' (' || case type when 'AMPHI' then 'amphi' else 'salle de ' || type end || ', ' || capacite || ' places)' as libelle, type, capacite from salles where ${actifs} order by type, code`,
    creneaux: () => sql`select id, debut || '-' || fin as libelle, ordre from (select id, ordre, to_char(debut, 'HH24:MI') as debut, to_char(fin, 'HH24:MI') as fin from creneaux where ${actifs}) c order by ordre`,
    enseignants: () => sql`select id, nom || ' ' || prenom as libelle, grade from enseignants where ${actifs} order by nom, prenom`,
  };
  if (peut(u, 'utilisateurs.consulter', 'reunions.gerer', 'discipline.affecter', 'discipline.instruire'))
    options.utilisateurs = () => sql`select u.id, u.nom || ' ' || u.prenom as libelle, (select array_agg(role) from utilisateur_roles where utilisateur_id = u.id) as roles from utilisateurs u where u.actif and u.etudiant_id is null order by u.nom`;
  if (peut(u, 'etudiants.consulter', 'utilisateurs.consulter'))
    options.etudiants = () => sql`select e.id, e.nom || ' ' || e.prenom || ' (' || e.matricule || ')' as libelle from etudiants e where e.archive_le is null and unaccent(e.nom || ' ' || e.prenom || ' ' || e.matricule) ilike unaccent(${cherche}) order by e.nom, e.prenom limit 30`;
  else if (peut(u, 'etudiants.consulter_siens') && u.enseignantId)
    options.etudiants = () => sql`select e.id, e.nom || ' ' || e.prenom || ' (' || e.matricule || ')' as libelle from etudiants e where ${ETUDIANTS_DE(u.enseignantId!)} and unaccent(e.nom || ' ' || e.prenom || ' ' || e.matricule) ilike unaccent(${cherche}) order by e.nom, e.prenom limit 30`;
  const type = param('type');
  if (!Object.hasOwn(options, type)) throw introuvable('Liste de valeurs');
  return { options: await lignes(tx, options[type]()) };
});

/** Restreint « e » (etudiants) au public des enseignements d'un enseignant pour le semestre actif. */
export const ETUDIANTS_DE = (enseignantId: number) => sql`e.archive_le is null and exists (
  select 1 from inscriptions i join edt x on x.promotion_id = i.promotion_id and x.archive_le is null join semestres sa on sa.id = x.semestre_id and sa.actif left join groupes g on g.id = i.groupe_id
  where i.etudiant_id = e.id and x.enseignant_id = ${enseignantId} and (x.groupe_id is null or x.groupe_id = i.groupe_id or x.groupe_id = g.parent_id))`;
