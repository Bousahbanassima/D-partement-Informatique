import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { ligne, lignes, schema as s, type Ligne, type Tx } from '../db';
import { lireModele, MODELES, pdfDisponible, remplir, versPdf } from '../documents/generer';
import { route, zDate, zMotif, zOptionnel, zTexte } from '../noyau/api';
import { peut, type Utilisateur } from '../noyau/auth';
import { conflit, exiger, introuvable, invalide, refus } from '../noyau/erreurs';
import { BUREAUTIQUE, enregistrerFichier, enregistrerOctets, lireFichier, reponseFichier } from '../noyau/fichiers';
import { cols, definir } from '../noyau/listes';
import { avecPermission, compteDe, notifier } from '../noyau/notifications';
import { numeroter, parametre } from '../noyau/parametres';


const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const CATEGORIES = ['courrier', 'decision', 'pv', 'convocation', 'attestation', 'rapport', 'dossier', 'autre'] as const;

// ─── Registre des documents ──────────────────────────────────────────────────
/** Interne : tout lecteur du registre. Restreint : gestionnaires. Confidentiel : habilités. L'auteur voit toujours le sien. */
export const documentsVisibles = (u: Utilisateur) => sql`(d.cree_par = ${u.id} or d.confidentialite = 'interne' or (d.confidentialite = 'restreint' and ${peut(u, 'documents.creer')}) or (d.confidentialite = 'confidentiel' and ${peut(u, 'documents.confidentiel')}))`;
definir('documents', {
  titre: 'Registre des documents', perm: ['documents.consulter'], permExport: 'documents.exporter', tri: 'date', sens: 'desc', date: 'date', recherche: ['reference', 'titre', 'correspondant'], filtres: ['categorie', 'sens', 'statut', 'confidentialite', 'annee_id'],
  colonnes: cols('id', 'reference::Référence', 'date:date:Date', 'titre::Objet', 'categorie:badge:Catégorie', 'sens:badge:Sens', 'correspondant::Correspondant', 'confidentialite:badge:Accès', 'versions:nombre:Versions', 'statut:badge:Statut', 'a_archiver_le:date:À archiver le'),
  base: (u) => sql`select d.id, d.reference, d.date, d.titre, d.categorie, d.sens, d.correspondant, d.confidentialite, d.annee_id, (select count(*) from document_versions v where v.document_id = d.id) as versions, d.statut, d.a_archiver_le from documents d where ${documentsVisibles(u)}`,
});
const zDocument = z.object({ categorie: z.enum(CATEGORIES), titre: zTexte(300), sens: z.enum(['entrant', 'sortant', 'interne']), correspondant: zOptionnel(200), date: zDate, confidentialite: z.enum(['interne', 'restreint', 'confidentiel']) });
async function lireDocument(tx: Tx, u: Utilisateur, id: number): Promise<Ligne> {
  return exiger(await ligne(tx, sql`select d.*, a.libelle as annee, c.nom || ' ' || c.prenom as auteur, v.nom || ' ' || v.prenom as valideur from documents d join annees a on a.id = d.annee_id join utilisateurs c on c.id = d.cree_par left join utilisateurs v on v.id = d.valide_par where d.id = ${id} and ${documentsVisibles(u)}`), 'Document');
}
route('post', '/documents', { perm: 'documents.creer', formulaire: true, resume: 'Enregistrer un document (champs : categorie, titre, sens, correspondant, date, confidentialite, fichier)' }, async ({ c, tx, u, audit }) => {
  const f = await c.req.formData();
  const x = zDocument.parse(Object.fromEntries(['categorie', 'titre', 'sens', 'correspondant', 'date', 'confidentialite'].map((k) => [k, f.get(k)])));
  if (x.confidentialite === 'confidentiel' && !peut(u, 'documents.confidentiel')) throw refus('Vous ne pouvez pas classer un document confidentiel.');
  const fichier = await enregistrerFichier(tx, f.get('fichier'), 'document', u.id, BUREAUTIQUE);
  if (!fichier) throw invalide('Joignez le document.');
  const annee = exiger(await ligne(tx, sql`select id from annees where active`), 'Année active');
  const duree = await parametre<number>(tx, 'documents.conservation_annees');
  const aArchiverLe = duree ? `${Number(x.date.slice(0, 4)) + duree}${x.date.slice(4) === '-02-29' ? '-02-28' : x.date.slice(4)}` : null;
  const [d] = await tx.insert(s.documents).values({ ...x, anneeId: annee.id, aArchiverLe, creePar: u.id, reference: await numeroter(tx, x.sens === 'entrant' ? 'ARR' : x.sens === 'sortant' ? 'DEP' : 'DOC') }).returning();
  await tx.insert(s.documentVersions).values({ documentId: d.id, numero: 1, fichierId: fichier.id, commentaire: 'Version initiale', par: u.id });
  await audit('cree', 'document', d.id, { reference: d.reference }, x.confidentialite === 'confidentiel');
  return { id: d.id, reference: d.reference };
});
route('get', '/documents/:id', { perm: 'documents.consulter', resume: 'Document et versions' }, async ({ tx, u, id, audit }) => {
  const d = await lireDocument(tx, u, id);
  if (d.confidentialite === 'confidentiel') await audit('consulte', 'document', id, undefined, true);
  return { ...d, versions: await lignes(tx, sql`select v.numero, v.fichier_id, f.nom, f.taille, v.commentaire, v.le, us.nom || ' ' || us.prenom as par from document_versions v join fichiers f on f.id = v.fichier_id join utilisateurs us on us.id = v.par where v.document_id = ${id} order by v.numero desc`) };
});
route('patch', '/documents/:id', { perm: 'documents.creer', resume: "Modifier les informations d'un document non validé", corps: zDocument }, async ({ tx, u, id, corps, audit }) => {
  const d = await lireDocument(tx, u, id);
  if (d.statut !== 'brouillon') throw conflit('Un document validé ne se modifie plus.');
  if (corps.confidentialite === 'confidentiel' && !peut(u, 'documents.confidentiel')) throw refus('Vous ne pouvez pas classer un document confidentiel.');
  await tx.update(s.documents).set(corps).where(eq(s.documents.id, id));
  await audit('modifie', 'document', id, corps, corps.confidentialite === 'confidentiel');
});
route('post', '/documents/:id/versions', { perm: 'documents.creer', formulaire: true, resume: 'Ajouter une version (champs : fichier, commentaire)' }, async ({ c, tx, u, id, audit }) => {
  const d = await lireDocument(tx, u, id);
  if (d.statut !== 'brouillon') throw conflit('Un document validé ne reçoit plus de nouvelle version.');
  await tx.execute(sql`select 1 from documents where id = ${id} for update`);
  const f = await c.req.formData();
  const commentaire = zTexte(500).parse(f.get('commentaire'));
  const fichier = await enregistrerFichier(tx, f.get('fichier'), 'document', u.id, BUREAUTIQUE);
  if (!fichier) throw invalide('Joignez la nouvelle version.');
  const n = (await ligne(tx, sql`select max(numero) + 1 as n from document_versions where document_id = ${id}`))!.n;
  await tx.insert(s.documentVersions).values({ documentId: id, numero: n, fichierId: fichier.id, commentaire, par: u.id });
  await audit('version', 'document', id, { numero: n });
});
route('post', '/documents/:id/statut', { perm: 'documents.valider', resume: 'Valider ou archiver un document', corps: z.object({ statut: z.enum(['valide', 'archive']) }) }, async ({ tx, u, id, corps, audit }) => {
  const d = await lireDocument(tx, u, id);
  if (corps.statut === 'valide' ? d.statut !== 'brouillon' : d.statut !== 'valide') throw conflit(corps.statut === 'valide' ? 'Ce document est déjà validé ou archivé.' : 'Validez le document avant de l’archiver.');
  await tx.update(s.documents).set(corps.statut === 'valide' ? { statut: 'valide', validePar: u.id, valideLe: new Date() } : { statut: 'archive' }).where(eq(s.documents.id, id));
  await audit(corps.statut, 'document', id);
});

// ─── Téléchargement : l'accès dépend de l'objet auquel le fichier est rattaché ───
async function droitFichier(tx: Tx, u: Utilisateur, id: string): Promise<{ ok: boolean; confidentiel: boolean }> {
  const j = await ligne(tx, sql`select etudiant_id from justificatifs where fichier_id = ${id} or pieces_anterieures @> ${JSON.stringify([{ id }])}::jsonb`);
  if (j) return { ok: j.etudiant_id === u.etudiantId || peut(u, 'justificatifs.consulter'), confidentiel: true };
  const a = await ligne(tx, sql`select enseignant_id from absences_enseignants where fichier_id = ${id} or pieces_anterieures @> ${JSON.stringify([{ id }])}::jsonb limit 1`);
  if (a) return { ok: a.enseignant_id === u.enseignantId || peut(u, 'absences_ens.confidentiel'), confidentiel: true };
  const d = await ligne(tx, sql`select d.id, d.etudiant_id, x.communiquee from dossiers d join (
    select dossier_id, communiquee from dossier_pieces where fichier_id = ${id} union all select dossier_id, true from observations_etudiant where fichier_id = ${id} union all select dossier_id, true from recours where fichier_id = ${id}) x on x.dossier_id = d.id`);
  if (d) {
    const membre = await ligne(tx, sql`select 1 from dossier_membres where dossier_id = ${d.id} and utilisateur_id = ${u.id}`);
    const interesse = !!u.etudiantId && d.etudiant_id === u.etudiantId && d.communiquee
      && !!(await ligne(tx, sql`select 1 from dossiers d where d.id = ${d.id} and (exists (select 1 from conseils c where c.dossier_id = d.id and c.convocation_envoyee_le is not null) or exists (select 1 from decisions x where x.dossier_id = d.id and x.notifiee_le is not null))`));
    return { ok: peut(u, 'discipline.consulter') || !!membre || interesse, confidentiel: true };
  }
  const doc = await ligne(tx, sql`select d.confidentialite, (${peut(u, 'documents.consulter')} and ${documentsVisibles(u)}) as ok from documents d join document_versions v on v.document_id = d.id where v.fichier_id = ${id}`);
  if (doc) return { ok: doc.ok, confidentiel: doc.confidentialite === 'confidentiel' };
  if (await ligne(tx, sql`select 1 from modeles_personnalises where fichier_id = ${id}`)) return { ok: peut(u, 'modeles.modifier', 'documents.generer'), confidentiel: false };
  return { ok: false, confidentiel: true };
}
route('get', '/fichiers/:id', { perm: 'connecte', resume: 'Télécharger une pièce (droit vérifié à chaque appel, téléchargement journalisé)' }, async ({ tx, u, param, audit }) => {
  const id = param('id');
  if (!z.uuid().safeParse(id).success) throw introuvable('Fichier');
  const { ok, confidentiel } = await droitFichier(tx, u, id);
  if (!ok) { await audit('telechargement_refuse', 'fichier', id, undefined, true); throw introuvable('Fichier'); }
  const f = await lireFichier(tx, id);
  await audit('telecharge', 'fichier', id, undefined, confidentiel);
  return reponseFichier(f.octets, f.nom, f.mime);
});

// ─── Modèles SMQ ─────────────────────────────────────────────────────────────
route('get', '/modeles', { perm: ['documents.generer', 'documents.generer_siens', 'modeles.modifier', 'discipline.instruire', 'examens.gerer'], resume: 'Modèles de documents disponibles' }, async ({ tx, u }) => {
  const perso = new Map((await lignes(tx, sql`select code, numero, le, fichier_id from modeles_personnalises where actif`)).map((x) => [x.code, x]));
  return {
    pdf: pdfDisponible(),
    lignes: Object.entries(MODELES).filter(([, m]) => peut(u, ...m.perm) || peut(u, 'modeles.modifier')).map(([code, m]) => ({ code, titre: m.titre, provisoire: !!m.provisoire, champs: Object.keys(m.schema.shape), generable: peut(u, ...m.perm), version: perso.get(code)?.numero ?? 0, remplaceLe: perso.get(code)?.le ?? null })),
  };
});
const modele = (code: string) => { const m = Object.hasOwn(MODELES, code) ? MODELES[code] : undefined; if (!m) throw introuvable('Modèle'); return m; };
route('post', '/modeles/:code/generer', { perm: ['documents.generer', 'documents.generer_siens', 'discipline.instruire', 'examens.gerer', 'questionnaires.gerer', 'reunions.gerer', 'justificatifs.consulter'], resume: 'Générer un document officiel rempli (Word, ou PDF si LibreOffice est configuré)', corps: z.object({ params: z.record(z.string(), z.unknown()), format: z.enum(['docx', 'pdf']).default('docx') }) }, async ({ tx, u, param, corps, audit }) => {
  const code = param('code'), m = modele(code);
  if (!peut(u, ...m.perm)) throw refus();
  const p = m.schema.parse(corps.params);
  const { nom, valeurs } = await m.donnees(tx, u, p);
  const docx = remplir(await lireModele(tx, code), valeurs);
  await audit('document_genere', 'modele', code, { ...p, format: corps.format }, !!m.confidentiel);
  const propre = `${code}_${nom}`.replace(/[^\p{L}\p{N}_-]+/gu, '_');
  return corps.format === 'pdf' ? reponseFichier(await versPdf(docx), `${propre}.pdf`, 'application/pdf') : reponseFichier(docx, `${propre}.docx`, DOCX);
});
route('get', '/modeles/:code/fichier', { perm: 'modeles.modifier', resume: 'Télécharger le modèle en vigueur' }, async ({ tx, param }) => {
  modele(param('code'));
  return reponseFichier(await lireModele(tx, param('code')), `${param('code')}.docx`, DOCX);
});
route('post', '/modeles/:code', { perm: 'modeles.modifier', formulaire: true, resume: 'Remplacer un modèle (champ : fichier) après contrôle de ses balises' }, async ({ c, tx, u, param, audit }) => {
  const code = param('code'); modele(code);
  const f = (await c.req.formData()).get('fichier');
  if (!(f instanceof File) || !f.size) throw invalide('Joignez le modèle Word.');
  const octets = Buffer.from(await f.arrayBuffer());
  try { remplir(octets, {}); } catch { throw invalide('Ce modèle contient des balises incorrectes : vérifiez les accolades { }.'); }
  const fichier = await enregistrerOctets(tx, octets, f.name, 'modele', u.id, [DOCX]);
  const n = (await ligne(tx, sql`select coalesce(max(numero), 0) + 1 as n from modeles_personnalises where code = ${code}`))!.n;
  await tx.update(s.modelesPersonnalises).set({ actif: false }).where(eq(s.modelesPersonnalises.code, code));
  await tx.insert(s.modelesPersonnalises).values({ code, numero: n, fichierId: fichier.id, par: u.id });
  await audit('modele_remplace', 'modele', code, { version: n });
});
route('post', '/modeles/:code/retablir', { perm: 'modeles.modifier', resume: "Revenir au modèle d'origine" }, async ({ tx, param, audit }) => {
  modele(param('code'));
  await tx.update(s.modelesPersonnalises).set({ actif: false }).where(and(eq(s.modelesPersonnalises.code, param('code')), eq(s.modelesPersonnalises.actif, true)));
  await audit('modele_retabli', 'modele', param('code'));
});

// ─── Demandes des étudiants ──────────────────────────────────────────────────
const TYPES = ['inscription', 'bonne_conduite', 'moi', 'stage', 'autre'] as const;
definir('demandes', {
  titre: 'Demandes des étudiants', perm: ['demandes.traiter'], permExport: 'demandes.traiter', tri: 'cree_le', sens: 'desc', recherche: ['code', 'etudiant', 'matricule'], filtres: ['statut', 'type', 'source'],
  colonnes: cols('id', 'code::Code', 'cree_le:moment:Reçue le', 'etudiant::Étudiant', 'matricule::Matricule', 'type:badge:Demande', 'precisions::Précisions', 'source::Origine', 'statut:badge:Statut'),
  base: () => sql`select d.id, d.code, d.cree_le, d.etudiant_id, e.nom || ' ' || e.prenom as etudiant, e.matricule, d.type, d.precisions, case d.source when 'portail' then 'Portail étudiant' else 'InfoDept' end as source, d.statut, d.reponse from demandes d join etudiants e on e.id = d.etudiant_id`,
});
route('post', '/demandes', { perm: 'demandes.deposer', resume: 'Demander une attestation', corps: z.object({ type: z.enum(TYPES), precisions: zOptionnel(1000) }) }, async ({ tx, u, corps, audit }) => {
  if (!u.etudiantId) throw refus();
  if (corps.type === 'autre' && !corps.precisions) throw invalide('Précisez votre demande.');
  if (await ligne(tx, sql`select 1 from demandes where etudiant_id = ${u.etudiantId} and type = ${corps.type} and type <> 'autre' and statut in ('recue','en_cours')`)) throw conflit('Une demande identique est déjà en cours.');
  const [d] = await tx.insert(s.demandes).values({ ...corps, etudiantId: u.etudiantId, code: await numeroter(tx, 'DEM') }).returning();
  await audit('cree', 'demande', d.id);
  await notifier(tx, await avecPermission(tx, 'demandes.traiter'), { type: 'demande', titre: "Nouvelle demande d'étudiant", corps: d.code, lien: '/demandes' });
  return { id: d.id, code: d.code };
});
route('get', '/moi/demandes', { perm: 'demandes.deposer', resume: "Demandes de l'étudiant connecté" }, async ({ tx, u }) => ({
  lignes: await lignes(tx, sql`select id, code, type, precisions, statut, reponse, cree_le, traite_le from demandes where etudiant_id = ${u.etudiantId} order by id desc`),
}));
route('post', '/demandes/:id/traiter', { perm: 'demandes.traiter', resume: 'Faire avancer une demande', corps: z.object({ statut: z.enum(['en_cours', 'prete', 'refusee']), reponse: zOptionnel(1000) }) }, async ({ tx, u, id, corps, audit }) => {
  const [d] = await tx.select().from(s.demandes).where(eq(s.demandes.id, id)).for('update');
  exiger(d, 'Demande');
  if (['prete', 'refusee'].includes(d.statut)) throw conflit('Cette demande est déjà traitée.');
  if (corps.statut === 'refusee') zMotif.parse(corps.reponse);
  await tx.update(s.demandes).set({ ...corps, traitePar: u.id, traiteLe: new Date() }).where(eq(s.demandes.id, id));
  await audit('traite', 'demande', id, corps);
  await notifier(tx, [await compteDe(tx, { etudiantId: d.etudiantId })], { type: 'demande', titre: { en_cours: 'Votre demande est en cours de traitement', prete: 'Votre document est prêt au secrétariat', refusee: 'Votre demande est refusée' }[corps.statut], corps: `${d.code}${corps.reponse ? ` : ${corps.reponse}` : ''}`, lien: '/mes-demandes' });
});
