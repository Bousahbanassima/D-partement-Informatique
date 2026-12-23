import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ligne, lignes, schema as s, type Ligne, type Tx } from '../db';
import { route, zDate, zHeure, zId, zIdOpt, zMotif, zOptionnel, zTexte } from '../noyau/api';
import { peut, type Utilisateur } from '../noyau/auth';
import { conflit, exiger, invalide, refus } from '../noyau/erreurs';
import { cols, definir } from '../noyau/listes';
import { compteDe, notifier } from '../noyau/notifications';
import { aujourdhui, conflitsDates } from '../services/edt';

const ETUDIANTS_PFE = sql`(select string_agg(e.nom || ' ' || e.prenom, ', ' order by e.nom) from pfe_etudiants pe join etudiants e on e.id = pe.etudiant_id where pe.pfe_id = f.id)`;
const portee = (u: Utilisateur) => peut(u, 'pfe.consulter') ? sql`true`
  : u.enseignantId ? sql`(f.encadreur_id = ${u.enseignantId} or exists (select 1 from soutenances so join jurys j on j.soutenance_id = so.id where so.pfe_id = f.id and j.enseignant_id = ${u.enseignantId}))`
  : sql`exists (select 1 from pfe_etudiants pe where pe.pfe_id = f.id and pe.etudiant_id = ${u.etudiantId ?? 0})`;
definir('pfe', {
  titre: 'Projets de fin d’études', perm: ['pfe.consulter', 'pfe.consulter_siens'], permExport: 'pfe.exporter', tri: 'sujet', recherche: ['sujet', 'etudiants', 'encadreur'], filtres: ['statut', 'promotion_id', 'encadreur_id'],
  colonnes: cols('id', 'sujet::Sujet', 'etudiants::Étudiants', 'promotion::Promotion', 'encadreur::Encadreur', 'langue::Langue', 'avancement:nombre:Avancement (%)', 'statut:badge:Statut', 'date_soutenance:date:Soutenance'),
  base: (u) => sql`select f.id, f.sujet, ${ETUDIANTS_PFE} as etudiants, p.libelle as promotion, f.promotion_id, f.encadreur_id, en.nom || ' ' || en.prenom as encadreur, f.langue, f.avancement, f.statut, so.date as date_soutenance from pfe f join v_promotions p on p.id = f.promotion_id join enseignants en on en.id = f.encadreur_id left join soutenances so on so.pfe_id = f.id where f.archive_le is null and ${portee(u)}`,
});
definir('soutenances', {
  titre: 'Planning des soutenances', perm: ['pfe.consulter', 'pfe.consulter_siens'], permExport: 'pfe.exporter', tri: 'date', date: 'date', recherche: ['sujet', 'etudiants', 'jury', 'salle'], filtres: ['promotion_id'],
  colonnes: cols('id', 'date:date:Date', 'debut::Début', 'fin::Fin', 'salle::Salle', 'sujet::Sujet', 'etudiants::Étudiants', 'promotion::Promotion', 'encadreur::Encadreur', 'jury::Jury', 'pfe_id'),
  base: (u) => sql`select so.id, so.pfe_id, so.date, so.debut, so.fin, sa.code as salle, f.sujet, ${ETUDIANTS_PFE} as etudiants, p.libelle as promotion, f.promotion_id, en.nom || ' ' || en.prenom as encadreur,
    (select string_agg(e.nom || ' (' || case j.role when 'president' then 'président' else j.role::text end || ')', ', ' order by j.role) from jurys j join enseignants e on e.id = j.enseignant_id where j.soutenance_id = so.id) as jury
    from soutenances so join pfe f on f.id = so.pfe_id join v_promotions p on p.id = f.promotion_id join salles sa on sa.id = so.salle_id join enseignants en on en.id = f.encadreur_id where f.archive_le is null and ${portee(u)}`,
});

/** Un responsable de filière n'agit que sur les spécialités dont il a la charge. */
async function peutGerer(tx: Tx, u: Utilisateur, promotionId: number) {
  if (peut(u, 'pfe.gerer_tout')) return true;
  return peut(u, 'pfe.gerer') && !!u.enseignantId && !!(await ligne(tx, sql`select 1 from v_promotions where id = ${promotionId} and responsable_id = ${u.enseignantId}`));
}
async function lirePfe(tx: Tx, u: Utilisateur, id: number): Promise<Ligne> {
  const f = exiger(await ligne(tx, sql`select f.*, p.libelle as promotion, en.nom || ' ' || en.prenom as encadreur from pfe f join v_promotions p on p.id = f.promotion_id join enseignants en on en.id = f.encadreur_id where f.id = ${id} and f.archive_le is null and ${portee(u)}`), 'PFE');
  return { ...f, peutGerer: await peutGerer(tx, u, f.promotion_id), estEncadreur: !!u.enseignantId && f.encadreur_id === u.enseignantId };
}
const zPfe = z.object({ promotionId: zId, sujet: zTexte(400), description: zOptionnel(5000), encadreurId: zIdOpt, coEncadreur: zOptionnel(150), langue: zTexte(30), organisme: zOptionnel(200), etudiantIds: z.array(zId).max(4) });
async function controlerPfe(tx: Tx, x: z.output<typeof zPfe>, id = 0) {
  const p = exiger(await ligne(tx, sql`select niveau from v_promotions where id = ${x.promotionId}`), 'Promotion');
  if (!['L3', 'M2'].includes(p.niveau)) throw invalide('Les PFE concernent les niveaux L3 et M2.');
  for (const e of x.etudiantIds) {
    if (!(await ligne(tx, sql`select 1 from inscriptions where etudiant_id = ${e} and promotion_id = ${x.promotionId}`))) throw invalide("Un étudiant choisi n'est pas inscrit dans cette promotion.");
    const autre = await ligne(tx, sql`select f.sujet from pfe f join pfe_etudiants pe on pe.pfe_id = f.id where pe.etudiant_id = ${e} and f.id <> ${id} and f.promotion_id = ${x.promotionId} and f.statut <> 'refuse' and f.archive_le is null`);
    if (autre) throw conflit(`Un étudiant choisi est déjà rattaché au sujet « ${autre.sujet} ».`);
  }
}
const ecrireEtudiants = async (tx: Tx, id: number, ids: number[]) => {
  await tx.delete(s.pfeEtudiants).where(eq(s.pfeEtudiants.pfeId, id));
  if (ids.length) await tx.insert(s.pfeEtudiants).values([...new Set(ids)].map((etudiantId) => ({ pfeId: id, etudiantId })));
};
route('post', '/pfe', { perm: 'pfe.proposer', resume: 'Proposer un sujet de PFE', corps: zPfe }, async ({ tx, u, corps, audit }) => {
  const gere = await peutGerer(tx, u, corps.promotionId);
  const encadreurId = gere ? (corps.encadreurId ?? u.enseignantId) : u.enseignantId;
  if (!encadreurId) throw invalide("Choisissez l'encadreur.");
  await controlerPfe(tx, corps);
  const { etudiantIds, ...x } = corps;
  const [f] = await tx.insert(s.pfe).values({ ...x, encadreurId }).returning({ id: s.pfe.id });
  await ecrireEtudiants(tx, f.id, etudiantIds);
  await audit('cree', 'pfe', f.id);
  const r = await ligne(tx, sql`select responsable_id from v_promotions where id = ${corps.promotionId}`);
  if (r?.responsable_id && r.responsable_id !== u.enseignantId) await notifier(tx, [await compteDe(tx, { enseignantId: r.responsable_id })], { type: 'pfe', titre: 'Un sujet de PFE attend votre validation', corps: corps.sujet, lien: `/pfe/${f.id}` });
  return f;
});
route('get', '/pfe/:id', { perm: ['pfe.consulter', 'pfe.consulter_siens'], resume: 'PFE : étudiants, suivi, soutenance et jury' }, async ({ tx, u, id }) => {
  const f = await lirePfe(tx, u, id);
  const so = await ligne(tx, sql`select so.*, sa.code as salle from soutenances so join salles sa on sa.id = so.salle_id where so.pfe_id = ${id}`);
  // La note n'est communiquée à l'étudiant qu'une fois le PFE déclaré soutenu.
  if (so && u.etudiantId && f.statut !== 'soutenu') { so.note = null; so.observations = null; }
  return {
    ...f, soutenance: so ?? null,
    etudiants: await lignes(tx, sql`select e.id, e.matricule, e.nom || ' ' || e.prenom as nom from pfe_etudiants pe join etudiants e on e.id = pe.etudiant_id where pe.pfe_id = ${id} order by e.nom`),
    suivis: await lignes(tx, sql`select v.le, v.avancement, v.commentaire, us.nom || ' ' || us.prenom as par from pfe_suivis v join utilisateurs us on us.id = v.par where v.pfe_id = ${id} order by v.id desc`),
    jury: so ? await lignes(tx, sql`select j.enseignant_id as "enseignantId", j.role, e.nom || ' ' || e.prenom as nom, e.grade from jurys j join enseignants e on e.id = j.enseignant_id where j.soutenance_id = ${so.id} order by j.role`) : [],
  };
});
route('patch', '/pfe/:id', { perm: 'pfe.proposer', resume: 'Modifier un PFE', corps: zPfe }, async ({ tx, u, id, corps, audit }) => {
  const f = await lirePfe(tx, u, id);
  if (!f.peutGerer && !(f.estEncadreur && f.statut === 'propose')) throw refus('Ce sujet est validé : seul le responsable de filière peut le modifier.');
  if (corps.promotionId !== f.promotion_id && !(await peutGerer(tx, u, corps.promotionId))) throw refus();
  if (f.statut === 'soutenu') throw conflit('Un PFE soutenu ne se modifie plus.');
  await controlerPfe(tx, corps, id);
  const { etudiantIds, encadreurId, ...x } = corps;
  await tx.update(s.pfe).set({ ...x, encadreurId: f.peutGerer ? (encadreurId ?? f.encadreur_id) : f.encadreur_id }).where(eq(s.pfe.id, id));
  await ecrireEtudiants(tx, id, etudiantIds);
  await audit('modifie', 'pfe', id, { avant: { sujet: f.sujet }, apres: x });
});
route('post', '/pfe/:id/statut', { perm: ['pfe.gerer', 'pfe.gerer_tout'], resume: "Faire avancer un PFE (validation, refus, autorisation de soutenir)", corps: z.object({ statut: z.enum(['valide', 'en_cours', 'pret', 'refuse']), motif: zOptionnel(1000) }) }, async ({ tx, u, id, corps, audit }) => {
  const f = await lirePfe(tx, u, id);
  if (!f.peutGerer) throw refus("Ce PFE relève d'une autre filière.");
  const suites: Record<string, string[]> = { propose: ['valide', 'refuse'], valide: ['en_cours', 'refuse'], en_cours: ['pret'], pret: ['en_cours'], refuse: ['valide'], soutenu: [] };
  if (!suites[f.statut].includes(corps.statut)) throw conflit("Ce changement d'état n'est pas possible.");
  if (corps.statut === 'refuse' && !corps.motif) throw invalide('Indiquez le motif du refus.');
  // Retrait de l'autorisation : la soutenance prévue est annulée pour libérer la salle et le jury.
  const so = f.statut === 'pret' ? await ligne(tx, sql`select id, date, debut, fin from soutenances where pfe_id = ${id}`) : null;
  if (so) {
    if (!corps.motif) throw invalide('Une soutenance est planifiée : indiquez le motif de son annulation.');
    await prevenir(tx, id, 'Soutenance annulée', corps.motif);
    await tx.delete(s.jurys).where(eq(s.jurys.soutenanceId, so.id));
    await tx.delete(s.soutenances).where(eq(s.soutenances.id, so.id));
    await audit('annule', 'soutenance', so.id, { pfe: id, date: so.date, debut: so.debut, fin: so.fin, motif: corps.motif });
  }
  if (corps.statut === 'en_cours' && !(await ligne(tx, sql`select 1 from pfe_etudiants where pfe_id = ${id}`))) throw conflit('Affectez au moins un étudiant avant de démarrer.');
  await tx.update(s.pfe).set({ statut: corps.statut }).where(eq(s.pfe.id, id));
  await tx.insert(s.pfeSuivis).values({ pfeId: id, avancement: f.avancement, commentaire: `État : ${corps.statut.replace('_', ' ')}${corps.motif ? `. ${corps.motif}` : ''}`, par: u.id });
  await audit('statut', 'pfe', id, { avant: f.statut, apres: corps.statut });
  await prevenir(tx, id, 'Votre PFE a changé d’état', f.sujet);
});
async function prevenir(tx: Tx, id: number, titre: string, corps: string) {
  const l = await lignes(tx, sql`select u.id from utilisateurs u where u.actif and (u.etudiant_id in (select etudiant_id from pfe_etudiants where pfe_id = ${id}) or u.enseignant_id in (select encadreur_id from pfe where id = ${id} union select j.enseignant_id from jurys j join soutenances so on so.id = j.soutenance_id where so.pfe_id = ${id}))`);
  await notifier(tx, l.map((x) => x.id), { type: 'pfe', titre, corps, lien: `/pfe/${id}` });
}
route('post', '/pfe/:id/suivi', { perm: 'pfe.proposer', resume: "Consigner l'avancement", corps: z.object({ avancement: z.coerce.number().int().min(0).max(100), commentaire: zTexte(3000) }) }, async ({ tx, u, id, corps, audit }) => {
  const f = await lirePfe(tx, u, id);
  if (!f.estEncadreur && !f.peutGerer) throw refus();
  if (!['valide', 'en_cours', 'pret'].includes(f.statut)) throw conflit("Ce PFE n'est pas en cours.");
  await tx.insert(s.pfeSuivis).values({ ...corps, pfeId: id, par: u.id });
  await tx.update(s.pfe).set({ avancement: corps.avancement }).where(eq(s.pfe.id, id));
  await audit('suivi', 'pfe', id, { avancement: corps.avancement });
});
const zSoutenance = z.object({ date: zDate, debut: zHeure, fin: zHeure, salleId: zId, jury: z.array(z.object({ enseignantId: zId, role: z.enum(['president', 'examinateur', 'encadreur', 'invite']) })).min(2, 'Le jury compte au moins deux membres.').max(8) }).refine((x) => x.fin > x.debut, { path: ['fin'], message: "L'heure de fin précède l'heure de début." });
route('put', '/pfe/:id/soutenance', { perm: ['pfe.gerer', 'pfe.gerer_tout'], resume: 'Planifier ou déplacer une soutenance (contrôle salle et jury)', corps: zSoutenance }, async ({ tx, u, id, corps, audit }) => {
  await tx.execute(sql`select pg_advisory_xact_lock(7302, 0)`);
  const f = await lirePfe(tx, u, id);
  if (!f.peutGerer) throw refus("Ce PFE relève d'une autre filière.");
  if (f.statut !== 'pret') throw conflit("Le PFE doit d'abord être déclaré prêt à soutenir.");
  if (corps.date < aujourdhui()) throw invalide('Choisissez une date à venir.');
  if (corps.jury.filter((j) => j.role === 'president').length !== 1) throw invalide('Le jury compte un président, et un seul.');
  if (new Set(corps.jury.map((j) => j.enseignantId)).size !== corps.jury.length) throw invalide('Un membre figure deux fois dans le jury.');
  if (corps.jury.some((j) => j.role === 'president' && j.enseignantId === f.encadreur_id)) throw invalide("L'encadreur ne peut pas présider le jury.");
  if (await ligne(tx, sql`select 1 from jours_feries where date = ${corps.date} and archive_le is null`)) throw conflit('Cette date est un jour férié.');
  const avant = await ligne(tx, sql`select id from soutenances where pfe_id = ${id}`);
  const c = await conflitsDates(tx, { date: corps.date, debut: corps.debut, fin: corps.fin, salleIds: [corps.salleId], enseignantIds: corps.jury.map((j) => j.enseignantId), promotionId: null, saufSoutenance: avant?.id });
  if (c.length) throw conflit([...new Set(c)].join(' '));
  const { jury, ...x } = corps;
  const [so] = await tx.insert(s.soutenances).values({ ...x, pfeId: id }).onConflictDoUpdate({ target: s.soutenances.pfeId, set: x }).returning({ id: s.soutenances.id });
  await tx.delete(s.jurys).where(eq(s.jurys.soutenanceId, so.id));
  await tx.insert(s.jurys).values(jury.map((j) => ({ ...j, soutenanceId: so.id })));
  await audit(avant ? 'deplace' : 'planifie', 'soutenance', so.id, x);
  await prevenir(tx, id, avant ? 'Soutenance déplacée' : 'Soutenance planifiée', `Le ${x.date.split('-').reverse().join('/')} de ${x.debut} à ${x.fin}.`);
  return so;
});
route('post', '/pfe/:id/resultat', { perm: ['pfe.gerer', 'pfe.gerer_tout'], resume: 'Enregistrer le résultat de la soutenance', corps: z.object({ note: z.coerce.number().min(0).max(20), observations: zOptionnel(3000) }) }, async ({ tx, u, id, corps, audit }) => {
  const f = await lirePfe(tx, u, id);
  if (!f.peutGerer) throw refus();
  if (f.statut !== 'pret') throw conflit("Ce PFE n'attend pas de résultat.");
  const [so] = await tx.update(s.soutenances).set(corps).where(and(eq(s.soutenances.pfeId, id), sql`date <= ${aujourdhui()}`)).returning();
  if (!so) throw conflit("La soutenance n'a pas encore eu lieu.");
  await tx.update(s.pfe).set({ statut: 'soutenu', avancement: 100 }).where(eq(s.pfe.id, id));
  await audit('resultat', 'soutenance', so.id, { note: corps.note });
  await prevenir(tx, id, 'Le résultat de la soutenance est enregistré', f.sujet);
});

// ─── Réunions ────────────────────────────────────────────────────────────────
const TYPES = ['equipe_formation', 'comite_pedagogique', 'conseil_departement', 'coordination', 'autre'] as const;
const participe = (u: Utilisateur) => sql`(r.organisateur_id = ${u.id} or exists (select 1 from reunion_participants rp where rp.reunion_id = r.id and rp.utilisateur_id = ${u.id}) or ${u.roles.includes('chef')})`;
definir('reunions', {
  titre: 'Réunions', perm: ['reunions.consulter'], tri: 'date', sens: 'desc', date: 'date', recherche: ['titre', 'lieu'], filtres: ['statut', 'type'],
  colonnes: cols('id', 'date:date:Date', 'heure::Heure', 'titre::Objet', 'type:badge:Type', 'specialite::Filière', 'lieu::Lieu', 'participants:nombre:Participants', 'statut:badge:Statut'),
  base: (u) => sql`select r.id, r.date, r.heure, r.titre, r.type, sp.code as specialite, r.lieu, r.statut, (select count(*) from reunion_participants x where x.reunion_id = r.id) as participants from reunions r left join specialites sp on sp.id = r.specialite_id where ${participe(u)}`,
});
const zReunion = z.object({ titre: zTexte(200), type: z.enum(TYPES), specialiteId: zIdOpt, date: zDate, heure: zHeure, lieu: zTexte(200), ordreDuJour: zTexte(5000), participants: z.array(zId).min(1, 'Choisissez au moins un participant.').max(100) });
route('post', '/reunions', { perm: 'reunions.gerer', resume: 'Organiser une réunion et convoquer les participants', corps: zReunion }, async ({ tx, u, corps, audit }) => {
  const { participants, ...x } = corps;
  if (x.date < aujourdhui()) throw invalide('Choisissez une date à venir.');
  const [r] = await tx.insert(s.reunions).values({ ...x, organisateurId: u.id }).returning({ id: s.reunions.id });
  await tx.insert(s.reunionParticipants).values([...new Set(participants)].map((utilisateurId) => ({ reunionId: r.id, utilisateurId })));
  await audit('cree', 'reunion', r.id);
  await notifier(tx, participants, { type: 'reunion', titre: `Convocation : ${x.titre}`, corps: `Le ${x.date.split('-').reverse().join('/')} à ${x.heure}, ${x.lieu}.`, lien: `/reunions/${r.id}` });
  return r;
});
async function lireReunion(tx: Tx, u: Utilisateur, id: number): Promise<Ligne> {
  const r = exiger(await ligne(tx, sql`select r.*, sp.intitule as specialite, o.nom || ' ' || o.prenom as organisateur from reunions r left join specialites sp on sp.id = r.specialite_id join utilisateurs o on o.id = r.organisateur_id where r.id = ${id} and ${participe(u)}`), 'Réunion');
  return { ...r, modifiable: peut(u, 'reunions.gerer') && (r.organisateur_id === u.id || u.roles.includes('chef')) };
}
route('get', '/reunions/:id', { perm: 'reunions.consulter', resume: 'Réunion, participants et compte rendu' }, async ({ tx, u, id }) => ({
  ...(await lireReunion(tx, u, id)),
  participants: await lignes(tx, sql`select p.utilisateur_id as id, us.nom || ' ' || us.prenom as nom, p.present, p.motif from reunion_participants p join utilisateurs us on us.id = p.utilisateur_id where p.reunion_id = ${id} order by nom`),
}));
route('post', '/reunions/:id/issue', { perm: 'reunions.gerer', resume: 'Tenue (présences et compte rendu), report ou annulation', corps: z.object({ statut: z.enum(['tenue', 'reportee', 'annulee']), compteRendu: zOptionnel(30000), presents: z.array(zId).default([]), motif: zOptionnel(500), date: z.union([z.literal('').transform(() => null), z.null(), zDate]).optional(), heure: z.union([z.literal('').transform(() => null), z.null(), zHeure]).optional() }) }, async ({ tx, u, id, corps, audit }) => {
  const r = await lireReunion(tx, u, id);
  if (!r.modifiable) throw refus("Seul l'organisateur peut modifier cette réunion.");
  if (r.statut === 'annulee') throw conflit('Cette réunion est annulée.');
  const l = (await lignes(tx, sql`select utilisateur_id as id from reunion_participants where reunion_id = ${id}`)).map((x) => x.id as number);
  if (corps.statut === 'tenue') {
    if (r.date > aujourdhui()) throw conflit("Cette réunion n'a pas encore eu lieu.");
    if (!corps.compteRendu) throw invalide('Rédigez le compte rendu.');
    if (r.statut === 'tenue') {
      zMotif.parse(corps.motif);
      await audit('compte_rendu_remplace', 'reunion', id, { motif: corps.motif, ancien: r.compte_rendu }, true);
    }
    await tx.update(s.reunions).set({ statut: 'tenue', compteRendu: corps.compteRendu }).where(eq(s.reunions.id, id));
    for (const p of l) await tx.update(s.reunionParticipants).set({ present: corps.presents.includes(p) }).where(and(eq(s.reunionParticipants.reunionId, id), eq(s.reunionParticipants.utilisateurId, p)));
  } else {
    if (r.statut === 'tenue') throw conflit('Cette réunion a déjà eu lieu.');
    zMotif.parse(corps.motif);
    // Un report avec une nouvelle date laisse la réunion planifiée ; sans date, elle attend une reprogrammation.
    if (corps.date && corps.date < aujourdhui()) throw invalide('La nouvelle date est passée.');
    await tx.update(s.reunions).set(corps.statut === 'reportee' && corps.date ? { statut: 'planifiee', date: corps.date, heure: corps.heure ?? r.heure } : { statut: corps.statut }).where(eq(s.reunions.id, id));
  }
  await audit(corps.statut, 'reunion', id, { motif: corps.motif, date: corps.date });
  await notifier(tx, l.filter((x) => x !== u.id), { type: 'reunion', titre: `${{ tenue: 'Compte rendu disponible', reportee: 'Réunion reportée', annulee: 'Réunion annulée' }[corps.statut]} : ${r.titre}`, corps: corps.date && corps.statut === 'reportee' ? `Nouvelle date : ${corps.date.split('-').reverse().join('/')}.` : (corps.motif ?? ''), lien: `/reunions/${id}` });
});
