import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { ligne, lignes, type Ligne, type Tx } from '../db';
import { excel, grilleExcel, grillePdf, tableauPdf } from '../documents/exports';
import { app, route, ROUTES, zDate, zIdOpt } from '../noyau/api';
import { peut, type Utilisateur } from '../noyau/auth';
import { refus } from '../noyau/erreurs';
import { reponseFichier } from '../noyau/fichiers';
import { charger, cols, LISTES, trouverListe } from '../noyau/listes';
import { aujourdhui, assurerSeances, semestreActif } from '../services/edt';
import { lireEdt } from './edt';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// ─── Listes et exports ───────────────────────────────────────────────────────
route('get', '/listes/:nom', { perm: 'connecte', resume: 'Liste paginée. Paramètres : q, page, taille, tri, sens, du, au et filtres propres à la liste' }, async ({ tx, u, q, param }) => {
  const l = trouverListe(param('nom'), u);
  return { titre: l.titre, colonnes: l.colonnes.filter((c) => !c.masquee), exportable: !!l.permExport && peut(u, l.permExport), ...(await charger(tx, l, u, q)) };
});
route('get', '/listes/:nom/export/:format', { perm: 'connecte', resume: 'Exporter une liste avec les filtres en cours (xlsx ou pdf). Export journalisé' }, async ({ tx, u, q, param, audit }) => {
  const nom = param('nom'), pdf = param('format') === 'pdf';
  const l = trouverListe(nom, u);
  if (!l.permExport || !peut(u, l.permExport)) throw refus("Vous n'avez pas le droit d'exporter cette liste.");
  const { lignes: donnees, total } = await charger(tx, l, u, q, true);
  const periode = q.du || q.au ? `Période : ${[q.du && `du ${q.du.split('-').reverse().join('/')}`, q.au && `au ${q.au.split('-').reverse().join('/')}`].filter(Boolean).join(' ')}. ` : '';
  const t = { titre: l.titre, sousTitre: `${periode}${total} ligne(s). Édité le ${aujourdhui().split('-').reverse().join('/')} par ${u.prenom} ${u.nom}.`, colonnes: l.colonnes.filter((c) => !c.masquee), lignes: donnees };
  await audit('exporte', 'liste', nom, { format: pdf ? 'pdf' : 'xlsx', lignes: total, filtres: q });
  return pdf ? reponseFichier(await tableauPdf(t), `${nom}_${aujourdhui()}.pdf`, 'application/pdf') : reponseFichier(await excel(t), `${nom}_${aujourdhui()}.xlsx`, XLSX);
});
route('get', '/edt/export/:format', { perm: 'edt.exporter', resume: "Exporter l'emploi du temps filtré (xlsx ou pdf)", q: z.object({ semestreId: zIdOpt, promotionId: zIdOpt, groupeId: zIdOpt, enseignantId: zIdOpt, salleId: zIdOpt, moduleId: zIdOpt, titre: z.string().max(150).optional() }) }, async ({ tx, u, q, param, audit }) => {
  const { titre, ...f } = q;
  const e = await lireEdt(tx, u, f);
  const g = { titre: titre || 'Emploi du temps', sousTitre: `Année universitaire ${e.semestre.annee}, semestre ${e.semestre.numero}. Édité le ${aujourdhui().split('-').reverse().join('/')}.${e.seances.some((s) => s.statut === 'brouillon') ? ' Contient des séances en brouillon.' : ''}`, creneaux: e.creneaux, seances: e.seances };
  await audit('exporte', 'edt', null, { format: param('format'), ...f });
  return param('format') === 'pdf' ? reponseFichier(await grillePdf(g), `emploi_du_temps_${aujourdhui()}.pdf`, 'application/pdf') : reponseFichier(await grilleExcel(g), `emploi_du_temps_${aujourdhui()}.xlsx`, XLSX);
});

// ─── Tableau de bord : chaque bloc n'est calculé que si le rôle y a droit ───
const n = async (tx: Tx, q: ReturnType<typeof sql>) => Number((await ligne(tx, q))?.n ?? 0);
type Indicateur = { cle: string; titre: string; valeur: number; lien: string; alerte?: boolean };
route('get', '/tableau-de-bord', { perm: 'connecte', resume: "Tableau de bord selon les droits de l'utilisateur" }, async ({ tx, u }) => {
  await assurerSeances(tx);
  const jour = aujourdhui();
  const k: Indicateur[] = [];
  const ajouter = async (cond: boolean, cle: string, titre: string, lien: string, q: () => ReturnType<typeof sql>, alerte = false) => { if (cond) k.push({ cle, titre, lien, valeur: await n(tx, q()), alerte }); };
  await ajouter(peut(u, 'etudiants.consulter'), 'etudiants', 'Étudiants inscrits', '/etudiants', () => sql`select count(*) as n from inscriptions i join annees a on a.id = i.annee_id and a.active where i.statut in ('inscrit','redoublant')`);
  await ajouter(peut(u, 'enseignants.consulter'), 'enseignants', 'Enseignants', '/enseignants', () => sql`select count(*) as n from enseignants where archive_le is null`);
  await ajouter(peut(u, 'seances.consulter'), 'seances', 'Séances du jour', '/seances', () => sql`select count(*) as n from seances where date = ${jour}`);
  await ajouter(peut(u, 'seances.consulter'), 'appels', 'Appels non faits (7 jours)', '/seances', () => sql`select count(*) as n from seances where date between ${jour}::date - 7 and ${jour}::date - 1 and statut = 'programmee' and appel_le is null`, true);
  await ajouter(peut(u, 'justificatifs.traiter'), 'justificatifs', 'Justificatifs à traiter', '/absences?onglet=justificatifs&statut=en_attente', () => sql`select count(*) as n from justificatifs where statut = 'en_attente'`, true);
  await ajouter(peut(u, 'justificatifs.traiter'), 'alertes', "Alertes d'absences à suivre", '/absences?onglet=alertes&etat=a_suivre', () => sql`select count(*) as n from alertes_absence where suivi_le is null`, true);
  await ajouter(peut(u, 'absences_ens.consulter'), 'abs_ens', "Absences d'enseignants à statuer", '/absences-enseignants', () => sql`select count(*) as n from absences_enseignants where statut in ('declaree','constatee','en_verification')`, true);
  await ajouter(peut(u, 'recuperations.valider'), 'recups', 'Récupérations à valider', '/absences-enseignants', () => sql`select count(*) as n from recuperations where statut = 'proposee'`, true);
  await ajouter(peut(u, 'demandes.traiter'), 'demandes', "Demandes d'étudiants", '/demandes?statut=recue', () => sql`select count(*) as n from demandes where statut in ('recue','en_cours')`, true);
  await ajouter(peut(u, 'examens.valider'), 'notes', 'Notes à valider', '/examens', () => sql`select count(*) as n from evaluations ev where statut = 'planifiee' and date < ${jour} and exists (select 1 from notes where evaluation_id = ev.id)`, true);
  await ajouter(peut(u, 'discipline.consulter'), 'dossiers', 'Dossiers disciplinaires ouverts', '/discipline', () => sql`select count(*) as n from dossiers where statut not in ('clos','classe')`, true);
  await ajouter(!peut(u, 'discipline.consulter') && peut(u, 'discipline.membre'), 'dossiers', 'Dossiers attribués', '/discipline', () => sql`select count(*) as n from dossiers d join dossier_membres m on m.dossier_id = d.id where m.utilisateur_id = ${u.id} and d.statut not in ('clos','classe')`, true);
  await ajouter(peut(u, 'utilisateurs.consulter'), 'comptes', 'Comptes actifs', '/utilisateurs', () => sql`select count(*) as n from utilisateurs where actif`);
  await ajouter(peut(u, 'parametres.consulter'), 'parametres', 'Paramètres à valider', '/parametres', () => sql`select count(*) as n from parametres where reglementaire and valide_le is null`, true);
  if (peut(u, 'pfe.gerer') && u.enseignantId) await ajouter(true, 'pfe', 'Sujets de PFE à valider', '/pfe?statut=propose', () => sql`select count(*) as n from pfe f join v_promotions p on p.id = f.promotion_id where f.statut = 'propose' and f.archive_le is null and p.responsable_id = ${u.enseignantId}`, true);

  const seances = u.enseignantId
    ? await lignes(tx, sql`select v.id, v.date, v.debut, v.fin, v.module, v.type, v.promotion, v.groupe, v.salle, v.statut, v.appel_le from v_seances v where v.enseignant_id = ${u.enseignantId} and v.date between ${jour}::date - 7 and ${jour}::date + 7 and (v.date >= ${jour} or v.appel_le is null and v.statut = 'programmee') order by v.date, v.debut limit 12`)
    : u.etudiantId ? await lignes(tx, sql`select v.id, v.date, v.debut, v.fin, v.module, v.type, v.salle, v.enseignant, v.statut, v.nature from v_seances v join inscriptions i on i.promotion_id = v.promotion_id and i.etudiant_id = ${u.etudiantId} left join groupes g on g.id = i.groupe_id where v.date between ${jour} and ${jour}::date + 7 and v.statut <> 'annulee' and (v.groupe_id is null or v.groupe_id = i.groupe_id or v.groupe_id = g.parent_id) order by v.date, v.debut limit 12`) : [];
  if (u.enseignantId) {
    await ajouter(true, 'mes_appels', 'Appels à faire', '/seances', () => sql`select count(*) as n from seances where enseignant_id = ${u.enseignantId} and date <= ${jour} and statut = 'programmee' and appel_le is null`, true);
    await ajouter(true, 'mes_notes', 'Évaluations à noter', '/examens', () => sql`select count(*) as n from evaluations where responsable_id = ${u.enseignantId} and statut = 'planifiee' and date < ${jour}`, true);
    await ajouter(true, 'mes_absences', 'Absences sans récupération', '/absences-enseignants', () => sql`select count(*) as n from absences_enseignants a where a.enseignant_id = ${u.enseignantId} and not exists (select 1 from recuperations r where r.absence_id = a.id and r.statut <> 'refusee')`, true);
  }
  if (u.etudiantId) {
    await ajouter(true, 'mes_abs', 'Absences non justifiées', '/mes-absences', () => sql`select count(*) as n from presences where etudiant_id = ${u.etudiantId} and statut = 'absent' and justification = 'non_justifiee'`, true);
    await ajouter(true, 'mes_just', 'Justificatifs en attente', '/mes-absences', () => sql`select count(*) as n from justificatifs where etudiant_id = ${u.etudiantId} and statut in ('en_attente','complement')`);
    await ajouter(true, 'mes_ex', 'Évaluations à venir', '/examens', () => sql`select count(*) as n from evaluations ev join inscriptions i on i.promotion_id = ev.promotion_id and i.etudiant_id = ${u.etudiantId} left join groupes g on g.id = i.groupe_id where ev.statut = 'planifiee' and ev.date >= ${jour} and (ev.groupe_id is null or ev.groupe_id = i.groupe_id or ev.groupe_id = g.parent_id)`);
  }
  return { indicateurs: k, seances, avis: await lignes(tx, sql`select id, titre, corps, lien, cree_le, lue_le from notifications where utilisateur_id = ${u.id} order by id desc limit 6`), graphiques: peut(u, 'rapports.consulter') };
});

const zPeriode = z.object({ semestreId: zIdOpt, du: z.union([z.literal(''), zDate]).optional(), au: z.union([z.literal(''), zDate]).optional(), promotionId: zIdOpt });
export async function statistiques(tx: Tx, u: Utilisateur, q: z.output<typeof zPeriode>) {
  const sm = q.semestreId ? await ligne(tx, sql`select sm.*, a.libelle as annee from semestres sm join annees a on a.id = sm.annee_id where sm.id = ${q.semestreId}`) : await semestreActif(tx);
  const du = q.du || sm!.debut, au = q.au || sm!.fin;
  const dans = sql`v.date between ${du} and ${au} and (${q.promotionId}::int is null or v.promotion_id = ${q.promotionId})`;
  return {
    semestre: sm, du, au,
    absencesParSemaine: await lignes(tx, sql`select date_trunc('week', v.date + 2)::date - 2 as semaine, count(*) filter (where p.justification = 'non_justifiee') as non_justifiees, count(*) filter (where p.justification = 'justifiee') as justifiees, count(*) filter (where p.justification = 'en_attente') as en_attente from presences p join v_seances v on v.id = p.seance_id where p.statut = 'absent' and ${dans} group by 1 order by 1`),
    absencesParPromotion: await lignes(tx, sql`select v.promotion, count(*) as presences, count(*) filter (where p.statut = 'absent') as absences, round(100.0 * count(*) filter (where p.statut = 'absent') / count(*), 1) as taux from presences p join v_seances v on v.id = p.seance_id where ${dans} group by 1 order by 4 desc`),
    absencesParModule: await lignes(tx, sql`select v.module, count(*) filter (where p.statut = 'absent') as absences, round(100.0 * count(*) filter (where p.statut = 'absent') / count(*), 1) as taux from presences p join v_seances v on v.id = p.seance_id where ${dans} group by 1 having count(*) filter (where p.statut = 'absent') > 0 order by 2 desc limit 10`),
    seances: await lignes(tx, sql`select v.type, count(*) filter (where v.statut = 'effectuee') as effectuees, count(*) filter (where v.statut = 'non_assuree') as non_assurees, count(*) filter (where v.nature = 'recuperation') as recuperations from v_seances v where ${dans} group by 1 order by 1`),
    effectifs: await lignes(tx, sql`select p.libelle as promotion, count(i.id) as etudiants from v_promotions p left join inscriptions i on i.promotion_id = p.id and i.statut in ('inscrit','redoublant') where p.annee_id = ${sm!.annee_id} and p.archive_le is null group by p.id, p.libelle, p.ordre order by p.ordre, 1`),
    charges: await lignes(tx, sql`select v.enseignant, round(sum(extract(epoch from v.fin - v.debut) / 3600) filter (where v.statut in ('programmee','effectuee')), 1) as heures from v_seances v where ${dans} group by 1 order by 2 desc limit 12`),
    absencesEnseignants: peut(u, 'absences_ens.consulter') ? await lignes(tx, sql`select a.statut, count(*) as nombre from absences_enseignants a join v_seances v on v.id = a.seance_id where ${dans} group by 1 order by 2 desc`) : [],
    discipline: peut(u, 'discipline.consulter') ? await lignes(tx, sql`select statut, count(*) as nombre from dossiers where date_incident between ${du} and ${au} group by 1 order by 2 desc`) : null,
    comparaison: await lignes(tx, sql`select a.libelle || ' S' || sm.numero as semestre, count(p.id) filter (where p.statut = 'absent') as absences, round(100.0 * count(p.id) filter (where p.statut = 'absent') / nullif(count(p.id), 0), 1) as taux from semestres sm join annees a on a.id = sm.annee_id join v_seances v on v.date between sm.debut and sm.fin join presences p on p.seance_id = v.id where (${q.promotionId}::int is null or v.promotion_id = ${q.promotionId}) group by sm.id, a.libelle, sm.numero, sm.debut order by sm.debut`),
    resultats: await lignes(tx, sql`select p.libelle as promotion, m.intitule as module, count(*) filter (where not n.absent) as notes, round(avg(n.valeur) filter (where not n.absent), 2) as moyenne, round(100.0 * count(*) filter (where n.valeur >= 10) / nullif(count(*) filter (where not n.absent), 0), 1) as reussite from notes n join evaluations ev on ev.id = n.evaluation_id and ev.statut = 'validee' join modules m on m.id = ev.module_id join v_promotions p on p.id = ev.promotion_id where ev.date between ${du} and ${au} and (${q.promotionId}::int is null or ev.promotion_id = ${q.promotionId}) group by 1, 2 order by 1, 2`),
  };
}
route('get', '/rapports', { perm: 'rapports.consulter', resume: 'Statistiques du département sur une période', q: zPeriode }, ({ tx, u, q }) => statistiques(tx, u, q));
const TABLEAUX: Record<string, { titre: string; colonnes: ReturnType<typeof cols> }> = {
  absencesParSemaine: { titre: 'Absences par semaine', colonnes: cols('semaine:date:Semaine du', 'non_justifiees:nombre:Non justifiées', 'en_attente:nombre:En attente', 'justifiees:nombre:Justifiées') },
  absencesParPromotion: { titre: 'Absences par promotion', colonnes: cols('promotion::Promotion', 'presences:nombre:Présences relevées', 'absences:nombre:Absences', 'taux:nombre:Taux (%)') },
  absencesParModule: { titre: 'Absences par module', colonnes: cols('module::Module', 'absences:nombre:Absences', 'taux:nombre:Taux (%)') },
  seances: { titre: 'Séances par type', colonnes: cols('type:badge:Type', 'effectuees:nombre:Effectuées', 'non_assurees:nombre:Non assurées', 'recuperations:nombre:Récupérations') },
  effectifs: { titre: 'Effectifs par promotion', colonnes: cols('promotion::Promotion', 'etudiants:nombre:Étudiants') },
  charges: { titre: 'Heures programmées par enseignant', colonnes: cols('enseignant::Enseignant', 'heures:nombre:Heures') },
  absencesEnseignants: { titre: 'Absences des enseignants', colonnes: cols('statut:badge:Statut', 'nombre:nombre:Nombre') },
  comparaison: { titre: 'Comparaison par semestre', colonnes: cols('semestre::Semestre', 'absences:nombre:Absences', 'taux:nombre:Taux (%)') },
  resultats: { titre: 'Résultats par module', colonnes: cols('promotion::Promotion', 'module::Module', 'notes:nombre:Copies notées', 'moyenne:nombre:Moyenne', 'reussite:nombre:Notes ≥ 10 (%)') },
};
route('get', '/rapports/export/:tableau/:format', { perm: 'rapports.exporter', resume: 'Exporter un tableau statistique (xlsx ou pdf)', q: zPeriode }, async ({ tx, u, q, param, audit }) => {
  const nom = param('tableau');
  if (!Object.hasOwn(TABLEAUX, nom)) throw refus('Tableau inconnu.');
  const r = await statistiques(tx, u, q);
  const t = { ...TABLEAUX[nom], sousTitre: `Du ${r.du.split('-').reverse().join('/')} au ${r.au.split('-').reverse().join('/')}. Édité le ${aujourdhui().split('-').reverse().join('/')}.`, lignes: (r as unknown as Record<string, Ligne[]>)[nom] };
  await audit('exporte', 'rapport', nom, { format: param('format'), ...q });
  return param('format') === 'pdf' ? reponseFichier(await tableauPdf(t), `${nom}.pdf`, 'application/pdf') : reponseFichier(await excel(t), `${nom}.xlsx`, XLSX);
});

// ─── Technique ───────────────────────────────────────────────────────────────
app.get('/sante', async (c) => {
  try { const { db } = await import('../db'); await db().execute(sql`select 1`); return c.json({ etat: 'ok' }); } catch { return c.json({ etat: 'base indisponible' }, 503); }
});
export function openapi() {
  const chemins: Record<string, Record<string, unknown>> = {};
  for (const r of ROUTES) {
    const params = [...r.chemin.matchAll(/:(\w+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
    const json = (x: z.ZodType) => { const { $schema: _s, ...v } = z.toJSONSchema(x, { io: 'input', unrepresentable: 'any' }) as Ligne; return v; };
    const requete = r.q ? Object.entries((json(r.q).properties ?? {}) as Ligne).map(([name, schema]) => ({ name, in: 'query', schema })) : [];
    (chemins['/api' + r.chemin.replace(/:(\w+)/g, '{$1}')] ??= {})[r.methode] = {
      summary: r.resume, tags: [r.chemin.split('/')[1]], 'x-permission': r.perm, parameters: [...params, ...requete],
      ...(r.corps ? { requestBody: { required: true, content: { 'application/json': { schema: json(r.corps) } } } } : r.formulaire ? { requestBody: { content: { 'multipart/form-data': { schema: { type: 'object' } } } } } : {}),
      responses: { 200: { description: 'Succès' }, 401: { description: 'Non connecté' }, 403: { description: 'Droit insuffisant' }, 409: { description: 'Conflit ou règle métier' }, 422: { description: 'Saisie invalide' } },
      ...(r.perm === 'public' ? {} : { security: [{ session: [] }] }),
    };
  }
  return { openapi: '3.1.0', info: { title: 'InfoDept', version: '1.0.0', description: `Listes disponibles sous /api/listes/{nom} : ${Object.keys(LISTES).join(', ')}.` }, components: { securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: 'infodept_session' } } }, paths: chemins };
}
route('get', '/openapi.json', { perm: 'connecte', resume: "Description OpenAPI de l'interface" }, async () => openapi());
