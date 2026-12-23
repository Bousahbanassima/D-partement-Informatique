import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ligne, lignes, schema as s, type Tx } from '../db';
import { route, zDate, zId, zIdOpt, zMotif, zOptionnel, zTexte } from '../noyau/api';
import { peut, type Utilisateur } from '../noyau/auth';
import { conflit, exiger, invalide, refus } from '../noyau/erreurs';
import { TAILLE_MAX } from '../noyau/fichiers';
import { cols, definir } from '../noyau/listes';
import { parametre } from '../noyau/parametres';
import { analyserImport } from '../services/import-etudiants';
import { semestreActif } from '../services/edt';
import { ETUDIANTS_DE } from './referentiels';

// ─── Étudiants ───────────────────────────────────────────────────────────────
definir('etudiants', {
  titre: 'Étudiants', perm: ['etudiants.consulter', 'etudiants.consulter_siens'], permExport: 'etudiants.exporter', tri: 'nom', recherche: ['matricule', 'nom', 'prenom'],
  filtres: ['promotion_id', 'groupe_id', 'niveau', 'specialite', 'statut'],
  colonnes: cols('id', 'matricule::Matricule', 'nom::Nom', 'prenom::Prénom', 'niveau::Niveau', 'specialite::Spécialité', 'groupe::Groupe', 'statut:badge:Statut', 'email::Courriel'),
  base: (u, q) => sql`select e.id, e.matricule, e.nom, e.prenom, e.email, p.niveau, p.specialite, g.code as groupe, i.statut, i.promotion_id, i.groupe_id
    from etudiants e left join lateral (select * from inscriptions where etudiant_id = e.id order by annee_id desc limit 1) i on true left join v_promotions p on p.id = i.promotion_id left join groupes g on g.id = i.groupe_id
    where ${peut(u, 'etudiants.consulter') ? (q.archives === '1' ? sql`e.archive_le is not null` : sql`e.archive_le is null`) : ETUDIANTS_DE(u.enseignantId ?? 0)}`,
});
const zEtudiant = z.object({
  matricule: z.string().trim().regex(/^[\w/-]{4,30}$/, 'Matricule : 4 à 30 caractères, sans espace.'), nom: zTexte(80), prenom: zTexte(80), nomAr: zOptionnel(80), prenomAr: zOptionnel(80),
  dateNaissance: z.union([z.literal('').transform(() => null), z.null(), zDate]).optional(), lieuNaissance: zOptionnel(100), email: z.union([z.literal('').transform(() => null), z.null(), z.email()]).optional(), telephone: zOptionnel(30),
});
async function verifierGroupe(tx: Tx, promotionId: number, groupeId: number | null) {
  const p = exiger(await ligne(tx, sql`select annee_id from promotions where id = ${promotionId}`), 'Promotion');
  if (groupeId) {
    const g = await ligne(tx, sql`select g.capacite, g.promotion_id, (select count(*) from inscriptions where groupe_id = g.id and statut in ('inscrit','redoublant')) as n from groupes g where g.id = ${groupeId}`);
    if (g?.promotion_id !== promotionId) throw invalide("Ce groupe n'appartient pas à la promotion choisie.");
    if (g!.n >= g!.capacite) throw conflit(`Ce groupe est complet (${g!.capacite} places).`);
  }
  return p.annee_id as number;
}
route('post', '/etudiants', { perm: 'etudiants.creer', resume: 'Créer un étudiant et son inscription', corps: zEtudiant.extend({ promotionId: zId, groupeId: zIdOpt }) }, async ({ tx, corps, audit }) => {
  const { promotionId, groupeId, ...x } = corps;
  const anneeId = await verifierGroupe(tx, promotionId, groupeId);
  const [e] = await tx.insert(s.etudiants).values(x).returning({ id: s.etudiants.id });
  await tx.insert(s.inscriptions).values({ etudiantId: e.id, anneeId, promotionId, groupeId });
  await audit('cree', 'etudiant', e.id, { matricule: x.matricule });
  return e;
});
async function accesEtudiant(tx: Tx, u: Utilisateur, id: number) {
  if (peut(u, 'etudiants.consulter')) return;
  if (peut(u, 'etudiants.consulter_siens') && u.enseignantId && (await ligne(tx, sql`select 1 from etudiants e where e.id = ${id} and ${ETUDIANTS_DE(u.enseignantId)}`))) return;
  throw refus();
}
route('get', '/etudiants/:id', { perm: ['etudiants.consulter', 'etudiants.consulter_siens'], resume: 'Dossier étudiant : identité, inscriptions, mouvements' }, async ({ tx, u, id }) => {
  await accesEtudiant(tx, u, id);
  const complet = peut(u, 'etudiants.consulter');
  const e = exiger(await ligne(tx, complet ? sql`select id, matricule, nom, prenom, nom_ar as "nomAr", prenom_ar as "prenomAr", date_naissance as "dateNaissance", lieu_naissance as "lieuNaissance", email, telephone, archive_le as "archiveLe" from etudiants where id = ${id}`
    : sql`select id, matricule, nom, prenom, nom_ar as "nomAr", prenom_ar as "prenomAr", email from etudiants where id = ${id}`), 'Étudiant');
  const inscriptions = await lignes(tx, sql`select i.id, a.libelle as annee, p.libelle as promotion, i.promotion_id as "promotionId", i.groupe_id as "groupeId", g.code as groupe, i.statut from inscriptions i join annees a on a.id = i.annee_id join v_promotions p on p.id = i.promotion_id left join groupes g on g.id = i.groupe_id where i.etudiant_id = ${id} order by a.libelle desc`);
  const mouvements = complet ? await lignes(tx, sql`select m.le, a.code as ancien, n.code as nouveau, m.motif, u.nom || ' ' || u.prenom as par from mouvements_groupe m join inscriptions i on i.id = m.inscription_id left join groupes a on a.id = m.ancien_groupe_id left join groupes n on n.id = m.nouveau_groupe_id join utilisateurs u on u.id = m.par where i.etudiant_id = ${id} order by m.id desc`) : [];
  const siennes = peut(u, 'absences.consulter') ? sql`true` : sql`v.enseignant_id = ${u.enseignantId}`;
  const absences = await lignes(tx, sql`select v.date, v.debut, v.module, v.type, pr.justification from presences pr join v_seances v on v.id = pr.seance_id where pr.etudiant_id = ${id} and pr.statut = 'absent' and ${siennes} order by v.date desc limit 200`);
  return { ...e, inscriptions, mouvements, absences, complet };
});
route('patch', '/etudiants/:id', { perm: 'etudiants.modifier', resume: "Modifier l'identité d'un étudiant", corps: zEtudiant }, async ({ tx, corps, id, audit }) => {
  const [avant] = await tx.select().from(s.etudiants).where(eq(s.etudiants.id, id));
  exiger(avant, 'Étudiant');
  await tx.update(s.etudiants).set(corps).where(eq(s.etudiants.id, id));
  await audit('modifie', 'etudiant', id, { champs: Object.entries(corps).filter(([k, v]) => (avant as Record<string, unknown>)[k] !== v).map(([k]) => k) });
});
route('post', '/etudiants/:id/inscription', { perm: 'etudiants.modifier', resume: 'Inscrire, réinscrire, changer de groupe ou de statut', corps: z.object({ promotionId: zId, groupeId: zIdOpt, statut: z.enum(['inscrit', 'redoublant', 'conge', 'abandon', 'exclu', 'diplome']), motif: zMotif }) }, async ({ tx, corps, id, u, audit }) => {
  const annee = exiger(await ligne(tx, sql`select annee_id from promotions where id = ${corps.promotionId}`), 'Promotion').annee_id as number;
  const [avant] = await tx.select().from(s.inscriptions).where(and(eq(s.inscriptions.etudiantId, id), eq(s.inscriptions.anneeId, annee)));
  if (avant?.groupeId !== corps.groupeId || avant?.promotionId !== corps.promotionId) await verifierGroupe(tx, corps.promotionId, corps.groupeId);
  const [i] = await tx.insert(s.inscriptions).values({ etudiantId: id, anneeId: annee, promotionId: corps.promotionId, groupeId: corps.groupeId, statut: corps.statut })
    .onConflictDoUpdate({ target: [s.inscriptions.etudiantId, s.inscriptions.anneeId], set: { promotionId: corps.promotionId, groupeId: corps.groupeId, statut: corps.statut } }).returning();
  if ((avant?.groupeId ?? null) !== corps.groupeId) await tx.insert(s.mouvementsGroupe).values({ inscriptionId: i.id, ancienGroupeId: avant?.groupeId ?? null, nouveauGroupeId: corps.groupeId, motif: corps.motif, par: u.id });
  await audit('inscription_modifiee', 'etudiant', id, { avant: avant && { promotionId: avant.promotionId, groupeId: avant.groupeId, statut: avant.statut }, apres: corps });
});
route('post', '/etudiants/:id/archiver', { perm: 'etudiants.archiver', resume: 'Archiver un dossier étudiant', corps: z.object({ motif: zMotif }) }, async ({ tx, id, corps, audit }) => {
  if (await ligne(tx, sql`select 1 from dossiers where etudiant_id = ${id} and statut not in ('clos','classe')`)) throw conflit("Une procédure en cours empêche l'archivage de ce dossier.");
  const [e] = await tx.update(s.etudiants).set({ archiveLe: new Date() }).where(eq(s.etudiants.id, id)).returning({ id: s.etudiants.id });
  exiger(e, 'Étudiant');
  await tx.update(s.utilisateurs).set({ actif: false }).where(eq(s.utilisateurs.etudiantId, id));
  await audit('archive', 'etudiant', id, corps);
});
route('post', '/etudiants/:id/restaurer', { perm: 'etudiants.archiver', resume: 'Restaurer un dossier étudiant archivé (le compte reste à réactiver)' }, async ({ tx, id, audit }) => {
  const [e] = await tx.update(s.etudiants).set({ archiveLe: null }).where(eq(s.etudiants.id, id)).returning({ id: s.etudiants.id });
  exiger(e, 'Étudiant');
  await audit('restaure', 'etudiant', id);
});
route('post', '/etudiants/import', { perm: 'etudiants.importer', formulaire: true, resume: 'Importer une liste Excel ou CSV (champs : fichier, promotionId, confirmer)' }, async ({ c, tx, u, audit }) => {
  const f = await c.req.formData();
  const fichier = f.get('fichier');
  if (!(fichier instanceof File)) throw invalide('Choisissez un fichier Excel ou CSV.');
  if (fichier.size > TAILLE_MAX) throw invalide('Le fichier dépasse 8 Mo.');
  const promotionId = zId.parse(f.get('promotionId'));
  const annee = exiger(await ligne(tx, sql`select annee_id from promotions where id = ${promotionId}`), 'Promotion').annee_id as number;
  const resultat = await analyserImport(tx, Buffer.from(await fichier.arrayBuffer()), fichier.name, promotionId);
  const bilan = { nouveaux: resultat.filter((r) => r.etat === 'nouveau').length, existants: resultat.filter((r) => r.etat === 'existant').length, erreurs: resultat.filter((r) => r.etat === 'erreur').length };
  if (f.get('confirmer') !== 'true') return { ...bilan, lignes: resultat, enregistre: false };
  for (const r of resultat.filter((x) => x.etat !== 'erreur')) {
    const [e] = await tx.insert(s.etudiants).values({ matricule: r.matricule, nom: r.nom, prenom: r.prenom, dateNaissance: r.dateNaissance, lieuNaissance: r.lieuNaissance, email: r.email })
      // Un étudiant déjà connu n'est jamais écrasé : seules les informations manquantes sont complétées.
      .onConflictDoUpdate({ target: s.etudiants.matricule, set: { archiveLe: null, dateNaissance: sql`coalesce(etudiants.date_naissance, excluded.date_naissance)`, lieuNaissance: sql`coalesce(etudiants.lieu_naissance, excluded.lieu_naissance)`, email: sql`coalesce(etudiants.email, excluded.email)` } }).returning({ id: s.etudiants.id });
    const [avant] = await tx.select().from(s.inscriptions).where(and(eq(s.inscriptions.etudiantId, e.id), eq(s.inscriptions.anneeId, annee)));
    if (avant && avant.promotionId === promotionId && (r.groupeId === null || avant.groupeId === r.groupeId)) continue;
    const [i] = await tx.insert(s.inscriptions).values({ etudiantId: e.id, anneeId: annee, promotionId, groupeId: r.groupeId }).onConflictDoUpdate({ target: [s.inscriptions.etudiantId, s.inscriptions.anneeId], set: { promotionId, groupeId: r.groupeId } }).returning();
    if (avant && avant.groupeId !== r.groupeId) await tx.insert(s.mouvementsGroupe).values({ inscriptionId: i.id, ancienGroupeId: avant.groupeId, nouveauGroupeId: r.groupeId, motif: `Import du fichier ${fichier.name}`, par: u.id });
  }
  await audit('import', 'etudiant', null, { fichier: fichier.name, promotionId, ...bilan });
  return { ...bilan, enregistre: true };
});

// ─── Enseignants ─────────────────────────────────────────────────────────────
definir('enseignants', {
  titre: 'Enseignants', perm: ['enseignants.consulter'], permExport: 'enseignants.exporter', tri: 'nom', recherche: ['nom', 'prenom', 'matricule', 'grade', 'specialite'], filtres: ['statut', 'grade'],
  colonnes: cols('id', 'matricule::Matricule', 'nom::Nom', 'prenom::Prénom', 'grade::Grade', 'specialite::Spécialité', 'statut:badge:Statut', 'email::Courriel', 'modules:nombre:Modules'),
  base: (_u, q) => sql`select e.id, e.matricule, e.nom, e.prenom, e.grade, e.specialite, e.statut, e.email, (select count(distinct a.module_id) from affectations a join semestres sa on sa.id = a.semestre_id and sa.actif where a.enseignant_id = e.id and a.archive_le is null) as modules from enseignants e where ${q.archives === '1' ? sql`e.archive_le is not null` : sql`e.archive_le is null`}`,
});
const zEnseignant = z.object({
  matricule: zTexte(30), nom: zTexte(80), prenom: zTexte(80), nomAr: zOptionnel(80), prenomAr: zOptionnel(80), grade: zTexte(60), specialite: zOptionnel(120), statut: z.enum(['permanent', 'vacataire']),
  email: z.union([z.literal('').transform(() => null), z.null(), z.email()]).optional(), telephone: zOptionnel(30), chargeStatutaire: z.union([z.literal('').transform(() => null), z.null(), z.coerce.number().min(0).max(40)]).optional(),
});
route('post', '/enseignants', { perm: 'enseignants.creer', resume: 'Créer une fiche enseignant', corps: zEnseignant }, async ({ tx, corps, audit }) => {
  const [e] = await tx.insert(s.enseignants).values(corps).returning({ id: s.enseignants.id });
  await audit('cree', 'enseignant', e.id);
  return e;
});
route('patch', '/enseignants/:id', { perm: 'enseignants.modifier', resume: 'Modifier une fiche enseignant', corps: zEnseignant }, async ({ tx, corps, id, audit }) => {
  const [avant] = await tx.select().from(s.enseignants).where(eq(s.enseignants.id, id));
  exiger(avant, 'Enseignant');
  await tx.update(s.enseignants).set(corps).where(eq(s.enseignants.id, id));
  await audit('modifie', 'enseignant', id, { champs: Object.entries(corps).filter(([k, v]) => (avant as Record<string, unknown>)[k] !== v).map(([k]) => k) });
});
route('post', '/enseignants/:id/archiver', { perm: 'enseignants.archiver', resume: 'Archiver une fiche enseignant', corps: z.object({ motif: zMotif }) }, async ({ tx, id, corps, audit }) => {
  if (await ligne(tx, sql`select 1 from edt x join semestres sa on sa.id = x.semestre_id and sa.actif where x.enseignant_id = ${id} and x.archive_le is null limit 1`)) throw conflit("Cet enseignant a encore des séances dans l'emploi du temps actif.");
  const [e] = await tx.update(s.enseignants).set({ archiveLe: new Date() }).where(eq(s.enseignants.id, id)).returning({ id: s.enseignants.id });
  exiger(e, 'Enseignant');
  await tx.update(s.utilisateurs).set({ actif: false }).where(eq(s.utilisateurs.enseignantId, id));
  await tx.execute(sql`delete from sessions where utilisateur_id in (select id from utilisateurs where enseignant_id = ${id})`);
  await audit('archive', 'enseignant', id, corps);
});
route('post', '/enseignants/:id/restaurer', { perm: 'enseignants.archiver', resume: 'Restaurer une fiche enseignant archivée (le compte reste à réactiver)' }, async ({ tx, id, audit }) => {
  const [e] = await tx.update(s.enseignants).set({ archiveLe: null }).where(eq(s.enseignants.id, id)).returning({ id: s.enseignants.id });
  exiger(e, 'Enseignant');
  await audit('restaure', 'enseignant', id);
});

/** Volumes horaires : prévu (affectations × semaines), effectué (séances assurées), restant. Une séance dure ce que dure son créneau. */
const VOLUMES = (semestreId: number) => sql`
  select e.id as enseignant_id,
    coalesce(a.hebdo, 0) as seances_semaine, round(coalesce(a.heures, 0), 2) as prevu, round(coalesce(f.heures, 0), 2) as effectue, round(greatest(coalesce(a.heures, 0) - coalesce(f.heures, 0), 0), 2) as restant,
    coalesce(f.recuperees, 0) as recuperees, coalesce(f.manquees, 0) as non_assurees
  from enseignants e
  left join (
    select a.enseignant_id, sum(a.seances_semaine) as hebdo, sum(a.seances_semaine * d.h * ceil((sm.fin - sm.debut + 1) / 7.0)) as heures
    from affectations a join semestres sm on sm.id = a.semestre_id cross join (select avg(extract(epoch from (fin - debut)) / 3600) as h from creneaux where archive_le is null) d
    where a.semestre_id = ${semestreId} and a.archive_le is null group by 1
  ) a on a.enseignant_id = e.id
  left join (
    select v.enseignant_id, sum(extract(epoch from (v.fin - v.debut)) / 3600) filter (where v.statut = 'effectuee') as heures, count(*) filter (where v.statut = 'effectuee' and v.nature = 'recuperation') as recuperees, count(*) filter (where v.statut = 'non_assuree') as manquees
    from v_seances v join semestres sm on sm.id = ${semestreId} and v.date between sm.debut and sm.fin group by 1
  ) f on f.enseignant_id = e.id`;

route('get', '/enseignants/:id', { perm: ['enseignants.consulter', 'charges.consulter_sienne'], resume: 'Fiche enseignant, affectations et volumes horaires' }, async ({ tx, u, id }) => {
  const soi = u.enseignantId === id;
  if (!soi && !peut(u, 'enseignants.consulter')) throw refus();
  const e = exiger(await ligne(tx, sql`select id, matricule, nom, prenom, nom_ar as "nomAr", prenom_ar as "prenomAr", grade, specialite, statut, email, telephone, charge_statutaire as "chargeStatutaire", archive_le as "archiveLe" from enseignants where id = ${id}`), 'Enseignant');
  if (!soi && !peut(u, 'charges.consulter')) return { ...e, telephone: undefined, chargeStatutaire: undefined, affectations: [], volumes: null, indisponibilites: [], historique: [] };
  const sem = await semestreActif(tx);
  const affectations = await lignes(tx, sql`select a.id, a.type, m.code, m.intitule as module, p.libelle as promotion, g.code as groupe, a.seances_semaine as "seancesSemaine", sm.numero as semestre, an.libelle as annee, sm.actif, m.langue from affectations a join modules m on m.id = a.module_id join v_promotions p on p.id = a.promotion_id join semestres sm on sm.id = a.semestre_id join annees an on an.id = sm.annee_id left join groupes g on g.id = a.groupe_id where a.enseignant_id = ${id} and a.archive_le is null order by an.libelle desc, sm.numero desc, m.code, a.type`);
  const volumes = await ligne(tx, sql`select * from (${VOLUMES(sem.id)}) v where enseignant_id = ${id}`);
  const equivalences = await parametre<Record<string, number>>(tx, 'charges.equivalences');
  const parType = await lignes(tx, sql`select a.type, sum(a.seances_semaine * d.h) as heures from affectations a cross join (select avg(extract(epoch from (fin - debut)) / 3600) as h from creneaux where archive_le is null) d where a.enseignant_id = ${id} and a.semestre_id = ${sem.id} and a.archive_le is null group by 1`);
  const heuresSemaine = parType.reduce((t, x) => t + Number(x.heures), 0);
  const equivalentTd = equivalences ? parType.reduce((t, x) => t + Number(x.heures) * equivalences[x.type], 0) : null;
  const statutaire = e.chargeStatutaire as number | null;
  return {
    ...e, affectations,
    volumes: { ...volumes, heuresSemaine, equivalentTd, supplementaires: equivalentTd !== null && statutaire !== null ? Math.max(equivalentTd - statutaire, 0) : null },
    indisponibilites: await lignes(tx, sql`select i.id, i.jour, c.ordre, c.debut, c.fin, i.creneau_id as "creneauId", i.motif from indisponibilites i join creneaux c on c.id = i.creneau_id where i.enseignant_id = ${id} order by i.jour, c.ordre`),
    historique: await lignes(tx, sql`select a.le, a.action, a.details, us.nom || ' ' || us.prenom as par from audit a left join utilisateurs us on us.id = a.utilisateur_id where a.entite = 'affectation' and (a.details->>'enseignantId')::int = ${id} order by a.id desc limit 50`),
  };
});
route('put', '/enseignants/:id/indisponibilites', { perm: ['enseignants.modifier', 'charges.consulter_sienne'], resume: "Définir les créneaux d'indisponibilité", corps: z.object({ creneaux: z.array(z.object({ jour: z.number().int().min(0).max(5), creneauId: zId })).max(72) }) }, async ({ tx, u, id, corps, audit }) => {
  if (u.enseignantId !== id && !peut(u, 'enseignants.modifier')) throw refus();
  await tx.delete(s.indisponibilites).where(eq(s.indisponibilites.enseignantId, id));
  if (corps.creneaux.length) await tx.insert(s.indisponibilites).values(corps.creneaux.map((c) => ({ ...c, enseignantId: id }))).onConflictDoNothing();
  await audit('indisponibilites_modifiees', 'enseignant', id, { nombre: corps.creneaux.length });
});

// ─── Charges pédagogiques ────────────────────────────────────────────────────
definir('affectations', {
  titre: 'Affectations pédagogiques', perm: ['charges.consulter'], permExport: 'charges.exporter', tri: 'enseignant', recherche: ['enseignant', 'module', 'promotion'], filtres: ['semestre_id', 'enseignant_id', 'promotion_id', 'type'],
  colonnes: cols('id', 'enseignant::Enseignant', 'statut:badge:Statut', 'module::Module', 'promotion::Promotion', 'groupe::Groupe', 'type:badge:Type', 'seances_semaine:nombre:Séances/sem.', 'placees:nombre:Placées dans l’EDT'),
  base: () => sql`select a.id, e.nom || ' ' || e.prenom as enseignant, e.statut, m.code || ' : ' || m.intitule as module, p.libelle as promotion, coalesce(g.code, 'Promotion') as groupe, a.type, a.seances_semaine, a.semestre_id, a.enseignant_id, a.promotion_id, a.module_id, a.groupe_id,
    (select count(*) from edt x where x.semestre_id = a.semestre_id and x.enseignant_id = a.enseignant_id and x.module_id = a.module_id and x.type = a.type and x.promotion_id = a.promotion_id and x.groupe_id is not distinct from a.groupe_id and x.archive_le is null) as placees
    from affectations a join enseignants e on e.id = a.enseignant_id join modules m on m.id = a.module_id join v_promotions p on p.id = a.promotion_id left join groupes g on g.id = a.groupe_id where a.archive_le is null`,
});
definir('charges', {
  titre: 'État des charges pédagogiques', perm: ['charges.consulter'], permExport: 'charges.exporter', tri: 'enseignant', recherche: ['enseignant', 'grade'], filtres: ['statut'],
  colonnes: cols('id', 'enseignant::Enseignant', 'grade::Grade', 'statut:badge:Statut', 'seances_semaine:nombre:Séances/sem.', 'prevu:nombre:Heures prévues', 'effectue:nombre:Heures effectuées', 'restant:nombre:Heures restantes', 'recuperees:nombre:Récupérées', 'non_assurees:nombre:Non assurées'),
  base: (_u, q) => sql`select e.id, e.nom || ' ' || e.prenom as enseignant, e.grade, e.statut, v.* from (${VOLUMES(Number(q.semestre_id) || 0)}) v join enseignants e on e.id = v.enseignant_id where e.archive_le is null`,
});
const zAffectation = z.object({ semestreId: zId, enseignantId: zId, moduleId: zId, type: z.enum(['COURS', 'TD', 'TP']), promotionId: zId, groupeId: zIdOpt, seancesSemaine: z.coerce.number().int().min(1).max(10) });
export async function verifierCoherence(tx: Tx, x: { semestreId: number; moduleId: number; promotionId: number; groupeId: number | null; type: string }) {
  const r = await ligne(tx, sql`select m.niveau_id = p.niveau_id and m.specialite_id = p.specialite_id as module_ok, m.semestre = sm.numero as semestre_ok, p.annee_id = sm.annee_id as annee_ok, (${x.groupeId}::int is null or exists (select 1 from groupes where id = ${x.groupeId} and promotion_id = p.id)) as groupe_ok
    from modules m, promotions p, semestres sm where m.id = ${x.moduleId} and p.id = ${x.promotionId} and sm.id = ${x.semestreId}`);
  exiger(r, 'Module, promotion ou semestre');
  if (!r!.module_ok) throw invalide("Ce module n'est pas au programme de cette promotion.");
  if (!r!.semestre_ok) throw invalide("Ce module n'est pas enseigné durant ce semestre.");
  if (!r!.annee_ok) throw invalide("La promotion n'appartient pas à l'année de ce semestre.");
  if (!r!.groupe_ok) throw invalide("Ce groupe n'appartient pas à cette promotion.");
  if (x.type !== 'COURS' && !x.groupeId) throw invalide('Un TD ou un TP s’adresse à un groupe : choisissez-le.');
}
route('post', '/affectations', { perm: 'charges.modifier', resume: 'Affecter un enseignement', corps: zAffectation }, async ({ tx, corps, audit }) => {
  await verifierCoherence(tx, corps);
  // Une affectation archivée identique est réactivée, ce qui conserve son historique.
  const [a] = await tx.insert(s.affectations).values(corps).onConflictDoUpdate({
    target: [s.affectations.semestreId, s.affectations.enseignantId, s.affectations.moduleId, s.affectations.type, s.affectations.promotionId, s.affectations.groupeId],
    set: { archiveLe: null, seancesSemaine: corps.seancesSemaine }, setWhere: sql`affectations.archive_le is not null`,
  }).returning({ id: s.affectations.id });
  if (!a) throw conflit('Cette affectation existe déjà.');
  await audit('cree', 'affectation', a.id, corps);
  return a;
});
route('patch', '/affectations/:id', { perm: 'charges.modifier', resume: 'Modifier une affectation', corps: zAffectation }, async ({ tx, corps, id, audit }) => {
  await verifierCoherence(tx, corps);
  const [avant] = await tx.select().from(s.affectations).where(eq(s.affectations.id, id));
  exiger(avant, 'Affectation');
  await tx.update(s.affectations).set(corps).where(eq(s.affectations.id, id));
  await audit('modifie', 'affectation', id, { enseignantId: corps.enseignantId, avant, apres: corps });
});
route('post', '/affectations/:id/archiver', { perm: 'charges.modifier', resume: 'Retirer une affectation' }, async ({ tx, id, audit }) => {
  const [a] = await tx.update(s.affectations).set({ archiveLe: new Date() }).where(eq(s.affectations.id, id)).returning();
  exiger(a, 'Affectation');
  await audit('archive', 'affectation', id, { enseignantId: a.enseignantId });
});
