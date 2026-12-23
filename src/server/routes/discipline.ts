/**
 * Conseil de discipline. Module cloisonné :
 * - accès au dossier par permission globale (chef) ou par désignation nominative ;
 * - toute consultation est journalisée comme confidentielle ;
 * - aucune mesure n'est calculée ni proposée : l'application enregistre ce que le conseil a décidé.
 */
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ligne, lignes, schema as s, type Ligne, type Tx } from '../db';
import { route, zDate, zHeure, zId, zIdOpt, zMotif, zOptionnel, zTexte } from '../noyau/api';
import { peut, type Utilisateur } from '../noyau/auth';
import { conflit, exiger, introuvable, invalide } from '../noyau/erreurs';
import { enregistrerFichier } from '../noyau/fichiers';
import { cols, definir } from '../noyau/listes';
import { AVIS_NEUTRE, avecPermission, avisDossier, compteDe, notifier } from '../noyau/notifications';
import { numeroter, parametre, parametreValide } from '../noyau/parametres';
import { aujourdhui } from '../services/edt';

const NATURES = ['tentative_fraude', 'fraude', 'perturbation', 'insubordination', 'violence', 'degradation', 'manquement', 'autre'] as const;
const visible = (u: Utilisateur) => (peut(u, 'discipline.consulter') ? sql`true` : sql`exists (select 1 from dossier_membres dm where dm.dossier_id = d.id and dm.utilisateur_id = ${u.id})`);

definir('dossiers', {
  titre: 'Dossiers disciplinaires', perm: ['discipline.consulter', 'discipline.membre'], tri: 'cree_le', sens: 'desc', date: 'date_incident', recherche: ['reference', 'etudiant', 'matricule'], filtres: ['statut', 'nature', 'degre'],
  colonnes: cols('id', 'reference::Référence', 'cree_le:moment:Ouvert le', 'etudiant::Étudiant', 'matricule::Matricule', 'nature:badge:Nature', 'degre:nombre:Degré', 'statut:badge:Statut', 'echeance:date:Échéance', 'prochaine_seance:date:Séance'),
  base: (u) => sql`select d.id, d.reference, d.cree_le, d.date_incident, e.nom || ' ' || e.prenom as etudiant, e.matricule, d.nature, d.degre, d.statut, d.echeance, (select min(date) from conseils c where c.dossier_id = d.id and c.statut = 'planifiee') as prochaine_seance from dossiers d join etudiants e on e.id = d.etudiant_id where ${visible(u)}`,
});
definir('signalements', {
  titre: 'Mes signalements', perm: ['discipline.signaler'], tri: 'cree_le', sens: 'desc', recherche: ['reference', 'etudiant'],
  // Le déclarant sait que son signalement est pris en charge, sans accéder à l'instruction.
  colonnes: cols('id', 'reference::Référence', 'cree_le:moment:Transmis le', 'etudiant::Étudiant', 'date_incident:date:Date des faits', 'etat:badge:État'),
  base: (u) => sql`select d.id, d.reference, d.cree_le, e.nom || ' ' || e.prenom as etudiant, d.date_incident, case when d.statut = 'signale' then 'transmis' else 'pris_en_charge' end as etat from dossiers d join etudiants e on e.id = d.etudiant_id where d.declarant_id = ${u.id}`,
});

const zSignalement = z.object({ etudiantId: zIdOpt, matricule: zOptionnel(30), dateIncident: zDate, heureIncident: z.union([z.literal('').transform(() => null), z.null(), zHeure]).optional(), lieu: zOptionnel(200), activite: zOptionnel(200), nature: z.enum(NATURES), natureAutre: zOptionnel(200), description: z.string().trim().min(20, 'Décrivez les faits observés (20 caractères au moins).').max(10000) })
  .refine((x) => x.nature !== 'autre' || x.natureAutre, { path: ['natureAutre'], message: 'Précisez la nature des faits.' });
route('post', '/discipline', { perm: 'discipline.signaler', resume: 'Signaler un incident (étudiant désigné par son identifiant ou son matricule)', corps: zSignalement }, async ({ tx, u, corps, audit }) => {
  if (corps.dateIncident > aujourdhui()) throw invalide('La date des faits est dans le futur.');
  const { matricule, etudiantId, ...x } = corps;
  const e = await ligne(tx, sql`select id from etudiants where (${etudiantId}::int is not null and id = ${etudiantId}) or (${etudiantId}::int is null and matricule = ${matricule})`);
  if (!e) throw invalide('Étudiant introuvable. Vérifiez le matricule.');
  const [d] = await tx.insert(s.dossiers).values({ ...x, etudiantId: e.id, reference: await numeroter(tx, 'CD'), declarantId: u.id }).returning();
  await evenement(tx, d.id, 'signalement', 'Incident signalé', u.id);
  await audit('signale', 'dossier', d.id, undefined, true);
  await notifier(tx, (await avecPermission(tx, 'discipline.consulter')).filter((i) => i !== u.id), avisDossier(d.id));
  return { id: d.id, reference: d.reference };
});

const evenement = (tx: Tx, dossierId: number, type: string, detail: string, par: number | null) => tx.insert(s.dossierEvenements).values({ dossierId, type, detail, par });
/** Un dossier non attribué répond « introuvable » : son existence même est confidentielle. */
async function dossier(tx: Tx, u: Utilisateur, id: number): Promise<Ligne> {
  return exiger(await ligne(tx, sql`select d.*, e.nom || ' ' || e.prenom as etudiant, e.matricule, de.nom || ' ' || de.prenom as declarant from dossiers d join etudiants e on e.id = d.etudiant_id join utilisateurs de on de.id = d.declarant_id where d.id = ${id} and ${visible(u)}`), 'Dossier');
}
const membresDe = async (tx: Tx, id: number) => (await lignes(tx, sql`select utilisateur_id from dossier_membres where dossier_id = ${id}`)).map((m) => m.utilisateur_id as number);
function exigerStatut(d: Ligne, ...permis: string[]) {
  if (!permis.includes(d.statut)) throw conflit(`Action impossible à l'étape actuelle du dossier.`, { statut: d.statut, attendu: permis });
}
const OUVERT = ['signale', 'instruction', 'convoque', 'decide', 'notifie', 'recours'];

route('get', '/discipline/:id', { perm: ['discipline.consulter', 'discipline.membre'], resume: 'Dossier complet (consultation journalisée)' }, async ({ tx, u, id, audit }) => {
  const d = await dossier(tx, u, id);
  await audit('consulte', 'dossier', id, undefined, true);
  const conseils = await lignes(tx, sql`select * from conseils where dossier_id = ${id} order by id desc`);
  const participants = await lignes(tx, sql`select cp.conseil_id, cp.utilisateur_id, u.nom || ' ' || u.prenom as nom, cp.present, cp.motif from conseil_participants cp join conseils c on c.id = cp.conseil_id join utilisateurs u on u.id = cp.utilisateur_id where c.dossier_id = ${id} order by nom`);
  return {
    ...d,
    inscription: await ligne(tx, sql`select p.libelle as promotion, g.code as groupe from inscriptions i join v_promotions p on p.id = i.promotion_id left join groupes g on g.id = i.groupe_id where i.etudiant_id = ${d.etudiant_id} order by i.annee_id desc limit 1`),
    membres: await lignes(tx, sql`select m.utilisateur_id, u.nom || ' ' || u.prenom as nom, m.role, m.le from dossier_membres m join utilisateurs u on u.id = m.utilisateur_id where m.dossier_id = ${id} order by nom`),
    pieces: await lignes(tx, sql`select p.id, p.fichier_id, f.nom, p.type, p.communiquee, p.le, u.nom || ' ' || u.prenom as par from dossier_pieces p join fichiers f on f.id = p.fichier_id join utilisateurs u on u.id = p.par where p.dossier_id = ${id} order by p.id`),
    controles: await lignes(tx, sql`select id, libelle, fait, le from dossier_controles where dossier_id = ${id} order by id`),
    evenements: await lignes(tx, sql`select v.le, v.type, v.detail, u.nom || ' ' || u.prenom as par from dossier_evenements v left join utilisateurs u on u.id = v.par where v.dossier_id = ${id} order by v.id desc`),
    conseils: conseils.map((c) => ({ ...c, participants: participants.filter((p) => p.conseil_id === c.id) })),
    observations: await lignes(tx, sql`select o.id, o.texte, o.le, o.fichier_id, f.nom as fichier_nom from observations_etudiant o left join fichiers f on f.id = o.fichier_id where o.dossier_id = ${id} order by o.id`),
    decision: await ligne(tx, sql`select * from decisions where dossier_id = ${id}`),
    recours: await ligne(tx, sql`select r.*, f.nom as fichier_nom from recours r left join fichiers f on f.id = r.fichier_id where r.dossier_id = ${id}`),
    mesures: (await parametre<unknown[]>(tx, 'discipline.mesures')) ?? null,
  };
});
route('post', '/discipline/:id/ouvrir', { perm: 'discipline.instruire', resume: "Ouvrir l'instruction : degré, échéance et liste de contrôle", corps: z.object({ degre: z.union([z.literal(1), z.literal(2), z.null()]), echeance: z.union([z.literal('').transform(() => null), z.null(), zDate]) }) }, async ({ tx, u, id, corps, audit }) => {
  const d = await dossier(tx, u, id);
  exigerStatut(d, 'signale');
  await tx.update(s.dossiers).set({ ...corps, statut: 'instruction' }).where(eq(s.dossiers.id, id));
  const pieces = (await parametre<string[]>(tx, 'discipline.pieces_requises')) ?? [];
  if (pieces.length) await tx.insert(s.dossierControles).values(pieces.map((libelle) => ({ dossierId: id, libelle })));
  await evenement(tx, id, 'instruction', 'Instruction ouverte', u.id);
  await audit('instruction', 'dossier', id, corps, true);
});
route('post', '/discipline/:id/membres', { perm: 'discipline.affecter', resume: 'Désigner une personne habilitée', corps: z.object({ utilisateurId: zId, role: z.enum(['rapporteur', 'membre', 'president', 'secretaire']) }) }, async ({ tx, u, id, corps, audit }) => {
  const d = await dossier(tx, u, id);
  const x = exiger(await ligne(tx, sql`select u.etudiant_id, exists (select 1 from utilisateur_roles ur join role_permissions rp on rp.role = ur.role where ur.utilisateur_id = u.id and rp.permission in ('discipline.membre','discipline.consulter')) as habilite from utilisateurs u where u.id = ${corps.utilisateurId} and u.actif`), 'Compte');
  if (!x.habilite) throw conflit("Cette personne n'a pas de rôle donnant accès aux dossiers disciplinaires.");
  if (x.etudiant_id === d.etudiant_id) throw conflit("L'étudiant concerné ne peut pas être désigné.");
  await tx.insert(s.dossierMembres).values({ dossierId: id, ...corps }).onConflictDoUpdate({ target: [s.dossierMembres.dossierId, s.dossierMembres.utilisateurId], set: { role: corps.role } });
  await evenement(tx, id, 'affectation', `Désignation d'une personne habilitée (${corps.role})`, u.id);
  await audit('affecte', 'dossier', id, corps, true);
  await notifier(tx, [corps.utilisateurId], avisDossier(id));
});
route('delete', '/discipline/:id/membres/:utilisateur', { perm: 'discipline.affecter', resume: 'Retirer une habilitation' }, async ({ tx, u, id, param, audit }) => {
  await dossier(tx, u, id);
  const utilisateurId = zId.parse(param('utilisateur'));
  await tx.delete(s.dossierMembres).where(and(eq(s.dossierMembres.dossierId, id), eq(s.dossierMembres.utilisateurId, utilisateurId)));
  await evenement(tx, id, 'affectation', "Retrait d'une habilitation", u.id);
  await audit('retire_habilitation', 'dossier', id, { utilisateurId }, true);
});
route('post', '/discipline/:id/pieces', { perm: 'discipline.instruire', formulaire: true, resume: 'Joindre une pièce (champs : fichier, type, communiquee)' }, async ({ c, tx, u, id, audit }) => {
  exigerStatut(await dossier(tx, u, id), ...OUVERT);
  const f = await c.req.formData();
  const fichier = await enregistrerFichier(tx, f.get('fichier'), 'discipline', u.id);
  if (!fichier) throw invalide('Choisissez un fichier.');
  const [p] = await tx.insert(s.dossierPieces).values({ dossierId: id, fichierId: fichier.id, type: zTexte(100).parse(f.get('type')), communiquee: f.get('communiquee') === 'true', par: u.id }).returning();
  await evenement(tx, id, 'piece', `Pièce jointe : ${p.type}`, u.id);
  await audit('piece_ajoutee', 'dossier', id, { piece: p.id }, true);
});
route('post', '/discipline/:id/pieces/:piece/communication', { perm: 'discipline.instruire', resume: "Rendre une pièce accessible ou non à l'étudiant concerné", corps: z.object({ communiquee: z.boolean() }) }, async ({ tx, u, id, param, corps, audit }) => {
  await dossier(tx, u, id);
  const [p] = await tx.update(s.dossierPieces).set(corps).where(and(eq(s.dossierPieces.id, zId.parse(param('piece'))), eq(s.dossierPieces.dossierId, id))).returning();
  exiger(p, 'Pièce');
  await evenement(tx, id, 'piece', `${corps.communiquee ? "Pièce communiquée à l'étudiant" : 'Communication retirée'} : ${p.type}`, u.id);
  await audit('piece_communication', 'dossier', id, { piece: p.id, ...corps }, true);
});
route('post', '/discipline/:id/controles/:controle', { perm: 'discipline.instruire', resume: 'Cocher un point de la liste de contrôle', corps: z.object({ fait: z.boolean() }) }, async ({ tx, u, id, param, corps }) => {
  exigerStatut(await dossier(tx, u, id), ...OUVERT);
  const [x] = await tx.update(s.dossierControles).set({ fait: corps.fait, par: u.id, le: new Date() }).where(and(eq(s.dossierControles.id, zId.parse(param('controle'))), eq(s.dossierControles.dossierId, id))).returning();
  exiger(x, 'Point de contrôle');
});
route('post', '/discipline/:id/notes', { perm: 'discipline.instruire', resume: "Consigner une note d'instruction ou une demande d'information", corps: z.object({ type: z.enum(['note', 'demande_information']), detail: zTexte(5000) }) }, async ({ tx, u, id, corps, audit }) => {
  exigerStatut(await dossier(tx, u, id), ...OUVERT);
  await evenement(tx, id, corps.type, corps.detail, u.id);
  await audit('note', 'dossier', id, { type: corps.type }, true);
});

const zConseil = z.object({ date: zDate, heure: zHeure, lieu: zTexte(200), ordreDuJour: zTexte(5000), participants: z.array(zId).min(1, 'Choisissez au moins un participant.').max(30) });
route('post', '/discipline/:id/conseils', { perm: 'discipline.instruire', resume: 'Programmer une séance du conseil', corps: zConseil }, async ({ tx, u, id, corps, audit }) => {
  const d = await dossier(tx, u, id);
  exigerStatut(d, 'instruction', 'convoque');
  if (corps.date < aujourdhui()) throw invalide('Choisissez une date à venir.');
  if (await ligne(tx, sql`select 1 from conseils where dossier_id = ${id} and statut = 'planifiee'`)) throw conflit('Une séance est déjà programmée. Reportez-la ou annulez-la avant d’en créer une autre.');
  const membres = new Set(await membresDe(tx, id));
  const { participants, ...x } = corps;
  if (participants.some((p) => !membres.has(p))) throw conflit('Seules les personnes habilitées sur ce dossier peuvent participer. Désignez-les d’abord.');
  const [c] = await tx.insert(s.conseils).values({ ...x, dossierId: id }).returning();
  await tx.insert(s.conseilParticipants).values([...new Set(participants)].map((utilisateurId) => ({ conseilId: c.id, utilisateurId })));
  await tx.update(s.dossiers).set({ statut: 'convoque' }).where(eq(s.dossiers.id, id));
  await evenement(tx, id, 'seance', `Séance programmée le ${x.date.split('-').reverse().join('/')} à ${x.heure}`, u.id);
  await audit('seance_programmee', 'dossier', id, { conseil: c.id }, true);
  await notifier(tx, participants.filter((p) => p !== u.id), avisDossier(id));
  return { id: c.id };
});
async function conseil(tx: Tx, u: Utilisateur, id: number, conseilId: number) {
  const d = await dossier(tx, u, id);
  return { d, c: exiger(await ligne(tx, sql`select * from conseils where id = ${conseilId} and dossier_id = ${id}`), 'Séance') };
}
route('post', '/discipline/:id/conseils/:conseil/convocation', { perm: 'discipline.instruire', resume: "Enregistrer l'envoi ou la réception de la convocation", corps: z.object({ envoyeeLe: z.union([z.literal('').transform(() => null), z.null(), zDate]), recueLe: z.union([z.literal('').transform(() => null), z.null(), zDate]), mode: zOptionnel(100) }) }, async ({ tx, u, id, param, corps, audit }) => {
  const { d, c } = await conseil(tx, u, id, zId.parse(param('conseil')));
  if (corps.recueLe && (!corps.envoyeeLe || corps.recueLe < corps.envoyeeLe)) throw invalide("La réception ne peut pas précéder l'envoi.");
  if (corps.envoyeeLe && !['planifiee', 'tenue'].includes(c.statut)) throw conflit('Cette séance est annulée ou reportée : convoquez pour la nouvelle séance.');
  await tx.update(s.conseils).set({ convocationEnvoyeeLe: corps.envoyeeLe, convocationRecueLe: corps.recueLe, modeEnvoi: corps.mode }).where(eq(s.conseils.id, c.id));
  await evenement(tx, id, 'convocation', corps.recueLe ? 'Réception de la convocation enregistrée' : 'Envoi de la convocation enregistré', u.id);
  await audit('convocation', 'dossier', id, corps, true);
  if (corps.envoyeeLe && !c.convocation_envoyee_le) await notifier(tx, [await compteDe(tx, { etudiantId: d.etudiant_id })], AVIS_NEUTRE);
});
route('post', '/discipline/:id/conseils/:conseil/issue', { perm: 'discipline.instruire', resume: 'Séance tenue, reportée ou annulée ; présences et déroulement', corps: z.object({ statut: z.enum(['tenue', 'reportee', 'annulee']), motif: zOptionnel(1000), deroulement: zOptionnel(20000), presents: z.array(zId).default([]), absences: z.record(z.string(), z.string().max(300)).default({}) }) }, async ({ tx, u, id, param, corps, audit }) => {
  const { d, c } = await conseil(tx, u, id, zId.parse(param('conseil')));
  if (c.statut !== 'planifiee') throw conflit("L'issue de cette séance est déjà enregistrée.");
  if (corps.statut === 'tenue') {
    if (c.date > aujourdhui()) throw conflit('Cette séance n’a pas encore eu lieu.');
    if (!corps.deroulement) throw invalide('Décrivez le déroulement de la séance.');
    if (!corps.presents.length) throw invalide('Indiquez les membres présents.');
  } else if (!corps.motif) throw invalide('Indiquez le motif.');
  await tx.update(s.conseils).set({ statut: corps.statut, motifReport: corps.motif, deroulement: corps.deroulement }).where(eq(s.conseils.id, c.id));
  if (corps.statut === 'tenue') for (const p of await lignes(tx, sql`select utilisateur_id from conseil_participants where conseil_id = ${c.id}`))
    await tx.update(s.conseilParticipants).set({ present: corps.presents.includes(p.utilisateur_id), motif: corps.absences[p.utilisateur_id] ?? null }).where(and(eq(s.conseilParticipants.conseilId, c.id), eq(s.conseilParticipants.utilisateurId, p.utilisateur_id)));
  else await tx.update(s.dossiers).set({ statut: 'instruction' }).where(eq(s.dossiers.id, id));
  await evenement(tx, id, 'seance', { tenue: 'Séance tenue', reportee: `Séance reportée : ${corps.motif}`, annulee: `Séance annulée : ${corps.motif}` }[corps.statut], u.id);
  await audit('seance_issue', 'dossier', id, { conseil: c.id, statut: corps.statut }, true);
  if (corps.statut !== 'tenue') await notifier(tx, [...(await membresDe(tx, id)), c.convocation_envoyee_le ? await compteDe(tx, { etudiantId: d.etudiant_id }) : null].filter((x) => x !== u.id), { ...AVIS_NEUTRE, lien: '/notifications' });
});
route('post', '/discipline/:id/decision', { perm: 'discipline.decider', resume: 'Enregistrer la décision adoptée par le conseil', corps: z.object({ mesure: zTexte(300), motifs: z.string().trim().min(20, 'Motivez la décision (20 caractères au moins).').max(10000), date: zDate, autorite: zTexte(200) }) }, async ({ tx, u, id, corps, audit }) => {
  const d = await dossier(tx, u, id);
  exigerStatut(d, 'convoque');
  const tenue = await ligne(tx, sql`select date from conseils where dossier_id = ${id} and statut = 'tenue' order by id desc limit 1`);
  if (!tenue) throw conflit("Aucune séance tenue : la décision ne peut pas être enregistrée.");
  if (corps.date < tenue.date || corps.date > aujourdhui()) throw invalide('La date de décision doit suivre la séance du conseil, sans être future.');
  const mesures = await parametreValide<{ degre: number; libelle: string }[]>(tx, 'discipline.mesures');
  const m = mesures.find((x) => x.libelle === corps.mesure);
  if (corps.mesure !== 'Aucune mesure' && !m) throw invalide('Cette mesure ne figure pas dans la liste validée.');
  if (m && d.degre && m.degre > d.degre) throw invalide('Cette mesure correspond à un degré supérieur à celui du dossier.');
  await tx.insert(s.decisions).values({ ...corps, dossierId: id, enregistrePar: u.id });
  await tx.update(s.dossiers).set({ statut: 'decide' }).where(eq(s.dossiers.id, id));
  await evenement(tx, id, 'decision', 'Décision du conseil enregistrée', u.id);
  await audit('decision', 'dossier', id, { mesure: corps.mesure }, true);
});
route('post', '/discipline/:id/notification', { perm: 'discipline.decider', resume: "Enregistrer la notification officielle de la décision à l'étudiant", corps: z.object({ date: zDate }) }, async ({ tx, u, id, corps, audit }) => {
  const d = await dossier(tx, u, id);
  exigerStatut(d, 'decide');
  const x = (await ligne(tx, sql`select date from decisions where dossier_id = ${id}`))!;
  if (corps.date < x.date || corps.date > aujourdhui()) throw invalide('La notification suit la décision et ne peut pas être future.');
  await tx.update(s.decisions).set({ notifieeLe: corps.date }).where(eq(s.decisions.dossierId, id));
  await tx.update(s.dossiers).set({ statut: 'notifie' }).where(eq(s.dossiers.id, id));
  await evenement(tx, id, 'notification', "Décision notifiée à l'étudiant", u.id);
  await audit('notifie', 'dossier', id, corps, true);
  await notifier(tx, [await compteDe(tx, { etudiantId: d.etudiant_id })], AVIS_NEUTRE);
});
route('post', '/discipline/:id/execution', { perm: 'discipline.instruire', resume: "Suivre l'exécution de la décision", corps: z.object({ execution: z.enum(['a_executer', 'en_cours', 'executee', 'suspendue', 'annulee']) }) }, async ({ tx, u, id, corps, audit }) => {
  exigerStatut(await dossier(tx, u, id), 'notifie', 'recours');
  await tx.update(s.decisions).set({ execution: corps.execution, executionLe: aujourdhui() }).where(eq(s.decisions.dossierId, id));
  await evenement(tx, id, 'execution', `Exécution : ${corps.execution.replace('_', ' ')}`, u.id);
  await audit('execution', 'dossier', id, corps, true);
});
route('post', '/discipline/:id/recours', { perm: 'discipline.decider', resume: 'Statuer sur un recours', corps: z.object({ statut: z.enum(['recevable', 'accepte', 'rejete']), reponse: zTexte(5000) }) }, async ({ tx, u, id, corps, audit }) => {
  const d = await dossier(tx, u, id);
  exigerStatut(d, 'recours');
  await tx.update(s.recours).set({ ...corps, traitePar: u.id, traiteLe: new Date() }).where(eq(s.recours.dossierId, id));
  if (corps.statut !== 'recevable') await tx.update(s.dossiers).set({ statut: 'notifie' }).where(eq(s.dossiers.id, id));
  await evenement(tx, id, 'recours', `Recours : ${{ recevable: 'déclaré recevable', accepte: 'accepté', rejete: 'rejeté' }[corps.statut]}`, u.id);
  await audit('recours_statue', 'dossier', id, { statut: corps.statut }, true);
  await notifier(tx, [await compteDe(tx, { etudiantId: d.etudiant_id })], AVIS_NEUTRE);
});
route('post', '/discipline/:id/cloture', { perm: 'discipline.cloturer', resume: 'Clôturer le dossier, ou le classer sans suite', corps: z.object({ classer: z.boolean(), motif: zMotif, recoursExpire: z.boolean().default(false) }) }, async ({ tx, u, id, corps, audit }) => {
  const d = await dossier(tx, u, id);
  if (corps.classer) exigerStatut(d, 'signale', 'instruction');
  else {
    exigerStatut(d, 'notifie');
    const x = (await ligne(tx, sql`select execution, mesure, notifiee_le from decisions where dossier_id = ${id}`))!;
    if (x.mesure !== 'Aucune mesure' && !['executee', 'annulee'].includes(x.execution)) throw conflit("L'exécution de la décision n'est pas terminée.");
    // Clore un dossier éteint le droit de recours : jamais avant la fin du délai, sauf recours déjà tranché.
    if (!(await ligne(tx, sql`select 1 from recours where dossier_id = ${id}`))) {
      const delai = await parametre<number>(tx, 'discipline.delai_recours_jours');
      const limite = delai ? new Date(Date.parse(x.notifiee_le) + delai * 864e5).toISOString().slice(0, 10) : null;
      if (limite && aujourdhui() <= limite) throw conflit(`L'étudiant peut encore former un recours jusqu'au ${limite.split('-').reverse().join('/')}.`);
      if (!limite && !corps.recoursExpire) throw conflit("Aucun délai de recours n'est configuré : confirmez que l'étudiant ne peut plus contester la décision.");
    }
  }
  await tx.update(s.dossiers).set({ statut: corps.classer ? 'classe' : 'clos', motifClassement: corps.motif, closLe: new Date() }).where(eq(s.dossiers.id, id));
  await evenement(tx, id, 'cloture', `${corps.classer ? 'Classé sans suite' : 'Dossier clos'} : ${corps.motif}`, u.id);
  await audit(corps.classer ? 'classe' : 'cloture', 'dossier', id, undefined, true);
});

// ─── Espace de l'étudiant concerné ───────────────────────────────────────────
/** L'étudiant ne voit son dossier qu'une fois convoqué, et seulement les éléments qui lui sont officiellement communiqués. */
const SIEN = (u: Utilisateur) => sql`d.etudiant_id = ${u.etudiantId ?? 0} and (exists (select 1 from conseils c where c.dossier_id = d.id and c.convocation_envoyee_le is not null) or exists (select 1 from decisions x where x.dossier_id = d.id and x.notifiee_le is not null))`;
route('get', '/moi/dossiers', { perm: 'justificatifs.deposer', resume: "Communications officielles adressées à l'étudiant" }, async ({ tx, u, audit }) => {
  const l = await lignes(tx, sql`select d.id, d.reference, d.date_incident, d.nature, d.statut from dossiers d where ${SIEN(u)} order by d.id desc`);
  if (l.length) await audit('consulte_par_interesse', 'dossier', null, { nombre: l.length }, true);
  const delai = await parametre<number>(tx, 'discipline.delai_recours_jours');
  return {
    dossiers: await Promise.all(l.map(async (d) => {
      const decision = await ligne(tx, sql`select mesure, motifs, date, notifiee_le, execution from decisions where dossier_id = ${d.id} and notifiee_le is not null`);
      const limite = decision && delai ? new Date(Date.parse(decision.notifiee_le) + delai * 864e5).toISOString().slice(0, 10) : null;
      return {
        ...d, statut: undefined, decision, limiteRecours: limite,
        convocations: await lignes(tx, sql`select date, heure, lieu, ordre_du_jour, statut, convocation_envoyee_le from conseils where dossier_id = ${d.id} and convocation_envoyee_le is not null order by id desc`),
        pieces: await lignes(tx, sql`select p.fichier_id, f.nom, p.type from dossier_pieces p join fichiers f on f.id = p.fichier_id where p.dossier_id = ${d.id} and p.communiquee`),
        observations: await lignes(tx, sql`select texte, le from observations_etudiant where dossier_id = ${d.id} order by id`),
        recours: await ligne(tx, sql`select texte, statut, depose_le, reponse from recours where dossier_id = ${d.id}`),
        peutObserver: ['instruction', 'convoque'].includes(d.statut),
        peutContester: d.statut === 'notifie' && !!decision && (!limite || aujourdhui() <= limite) && !(await ligne(tx, sql`select 1 from recours where dossier_id = ${d.id}`)),
      };
    })),
  };
});
async function sien(tx: Tx, u: Utilisateur, id: number) {
  const d = await ligne(tx, sql`select d.* from dossiers d where d.id = ${id} and ${SIEN(u)}`);
  if (!d) throw introuvable('Dossier');
  return d;
}
route('post', '/moi/dossiers/:id/observations', { perm: 'justificatifs.deposer', formulaire: true, resume: 'Présenter ses observations (champs : texte, fichier)' }, async ({ c, tx, u, id, audit }) => {
  const d = await sien(tx, u, id);
  exigerStatut(d, 'instruction', 'convoque');
  const f = await c.req.formData();
  const fichier = await enregistrerFichier(tx, f.get('fichier'), 'discipline', u.id);
  await tx.insert(s.observationsEtudiant).values({ dossierId: id, texte: zTexte(10000).parse(f.get('texte')), fichierId: fichier?.id });
  await evenement(tx, id, 'observations', "Observations de l'étudiant reçues", u.id);
  await audit('observations', 'dossier', id, undefined, true);
  await notifier(tx, [...(await membresDe(tx, id)), ...(await avecPermission(tx, 'discipline.consulter'))], avisDossier(id));
});
route('post', '/moi/dossiers/:id/recours', { perm: 'justificatifs.deposer', formulaire: true, resume: 'Former un recours (champs : texte, fichier)' }, async ({ c, tx, u, id, audit }) => {
  const d = await sien(tx, u, id);
  exigerStatut(d, 'notifie');
  if (await ligne(tx, sql`select 1 from recours where dossier_id = ${id}`)) throw conflit('Un recours a déjà été déposé.');
  const delai = await parametre<number>(tx, 'discipline.delai_recours_jours');
  const x = (await ligne(tx, sql`select notifiee_le from decisions where dossier_id = ${id}`))!;
  if (delai && Date.parse(aujourdhui()) > Date.parse(x.notifiee_le) + delai * 864e5) throw conflit('Le délai de recours est dépassé.');
  const f = await c.req.formData();
  const fichier = await enregistrerFichier(tx, f.get('fichier'), 'discipline', u.id);
  await tx.insert(s.recours).values({ dossierId: id, texte: zTexte(10000).parse(f.get('texte')), fichierId: fichier?.id });
  await tx.update(s.dossiers).set({ statut: 'recours' }).where(eq(s.dossiers.id, id));
  await evenement(tx, id, 'recours', 'Recours déposé', u.id);
  await audit('recours_depose', 'dossier', id, undefined, true);
  await notifier(tx, [...(await membresDe(tx, id)), ...(await avecPermission(tx, 'discipline.consulter'))], avisDossier(id));
});
