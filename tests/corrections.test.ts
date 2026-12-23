/** Non-régression des défauts corrigés après la revue de code. */
import { spawnSync } from 'node:child_process';
import PizZip from 'pizzip';
import { describe, expect, it, vi } from 'vitest';
import { formulaire, jours, ouvre, pdf, preparer } from './outils';

const envois: string[] = [];
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: async (m: { to: string }) => { if (m.to.startsWith('refuse')) throw Object.assign(new Error('550'), { code: 'EENVELOPE' }); envois.push(m.to); } }) } }));
const { app, connecter, lire, ORIGINE } = await preparer('corrections');
const chef = await connecter('chef'), adjoint = await connecter('adjoint'), admin = await connecter('admin'), examens = await connecter('examens');
const un = async (q: string, ...p: unknown[]) => (await lire(q, ...p))[0];
/** Emploi du temps hebdomadaire validé de TD, dont l'enseignant possède un compte ordinaire. */
const ligneTd = () => un("select e.*, u.email, u.id as compte, c.debut, c.fin from edt e join creneaux c on c.id = e.creneau_id join utilisateurs u on u.enseignant_id = e.enseignant_id where e.type = 'TD' and e.statut = 'valide' and e.archive_le is null and not exists (select 1 from utilisateur_roles r where r.utilisateur_id = u.id and r.role in ('chef','adjoint','filiere')) order by e.id limit 1");
const seanceTd = async (date: string) => { const e = await ligneTd(); const s = await un('insert into seances (date, creneau_id, module_id, type, promotion_id, groupe_id, enseignant_id, salle_id) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id', date, e.creneau_id, e.module_id, e.type, e.promotion_id, e.groupe_id, e.enseignant_id, e.salle_id); return { e, id: s.id as number, prof: await connecter(e.email.split('@')[0]) }; };
/** Première date, au moins `n` jours plus tard, tombant le jour voulu (0 = samedi). */
const prochain = (jour: number, n: number) => { let i = n; while ((new Date(jours(i) + 'T12:00:00Z').getUTCDay() + 1) % 7 !== jour) i++; return jours(i); };

describe('sécurité', () => {
  it('refuse un corps trop volumineux même sans Content-Length', async () => {
    const r = await app.request('/api/connexion', { method: 'POST', headers: { ...ORIGINE, 'content-type': 'application/json' }, body: 'x'.repeat(3 * 1024 * 1024) });
    expect(r.status).toBe(413);
    const et = await connecter('etudiant');
    expect((await et.appel('post', '/justificatifs', formulaire({ du: jours(0), au: jours(0), motif: 'Test', fichier: new File([new Uint8Array(9 * 1024 * 1024)], 'gros.pdf') }))).statut).toBe(413);
  });
  it('les données fictives exigent un accord écrit et une adresse locale', () => {
    const essai = (env: Record<string, string>) => spawnSync(process.execPath, ['--import', 'tsx', 'scripts/seed.ts', '--reinitialiser'], { env: { ...process.env, NODE_ENV: 'development', DATABASE_URL: 'postgres://personne@127.0.0.1:1/aucune', ...env }, encoding: 'utf8' });
    for (const env of [{ DEMO_AUTORISEE: '', URL_PUBLIQUE: 'http://localhost:3100' }, { DEMO_AUTORISEE: 'oui', URL_PUBLIQUE: 'https://infodept.exemple.dz' }]) { const r = essai(env); expect(r.status).toBe(1); expect(r.stderr).toContain('DEMO_AUTORISEE'); }
  });
  it("un compte créé avec un rôle sensible est signalé au chef", async () => {
    await admin.ok('post', '/utilisateurs', { nom: 'Essai', prenom: 'Sensible', email: 'sensible@demo.infodept.test', roles: ['conseil'], actif: true });
    expect((await un("select corps from notifications where utilisateur_id = $1 and type = 'securite' order by id desc limit 1", chef.id)).corps).toContain('Sensible');
  });
  it("archiver un enseignant ferme son compte ; la fiche se restaure", async () => {
    const e = await un("select u.enseignant_id as id, u.id as compte, u.email from utilisateurs u where u.enseignant_id is not null and not exists (select 1 from utilisateur_roles r where r.utilisateur_id = u.id and r.role in ('chef','adjoint','filiere')) order by u.id desc limit 1");
    const prof = await connecter(e.email.split('@')[0]);
    const retirees = await lire('update edt set archive_le = now() where enseignant_id = $1 and archive_le is null returning id', e.id);
    await chef.ok('post', `/enseignants/${e.id}/archiver`, { motif: 'Fin de contrat' });
    expect((await prof.appel('get', '/notifications')).statut).toBe(401);
    expect((await un('select actif from utilisateurs where id = $1', e.compte)).actif).toBe(false);
    await chef.ok('post', `/enseignants/${e.id}/restaurer`);
    await lire('update edt set archive_le = null where id = any($1)', retirees.map((x) => x.id)); await lire('update utilisateurs set actif = true where id = $1', e.compte);
  });
  it('une adresse refusée ne bloque pas les autres courriels', async () => {
    vi.stubEnv('SMTP_HOTE', 'test'); await lire('update notifications set courriel_le = now()');
    await lire("update utilisateurs set email = 'refuse@demo.infodept.test' where email = 'sensible@demo.infodept.test'");
    for (const m of ['refuse@demo.infodept.test', 'chef@demo.infodept.test']) await lire("insert into notifications (utilisateur_id, type, titre) select id, 'test', 'Essai' from utilisateurs where email = $1", m);
    const { envoyerCourriels } = await import('../src/server/noyau/notifications'); await envoyerCourriels(); vi.unstubAllEnvs();
    expect(envois).toEqual(['chef@demo.infodept.test']);
    expect((await un("select courriel_essais as n from notifications n join utilisateurs u on u.id = n.utilisateur_id where u.email like 'refuse%' order by n.id desc limit 1")).n).toBe(1);
  });
});

describe('absences', () => {
  it("réviser un justificatif rétablit l'examen, sauf si un autre justificatif accepté le couvre ; la première pièce reste lisible", async () => {
    const et = await connecter('etudiant2'), { etudiant_id: e } = await un('select etudiant_id from utilisateurs where id = $1', et.id);
    const n = await un('select n.id, ev.date::text as date from notes n join evaluations ev on ev.id = n.evaluation_id where n.etudiant_id = $1 order by n.id limit 1', e);
    await lire("delete from justificatif_historique where justificatif_id in (select id from justificatifs where etudiant_id = $1)", e); await lire('update presences set justificatif_id = null where etudiant_id = $1', e); await lire('delete from justificatifs where etudiant_id = $1', e);
    await lire("update notes set absent = true, valeur = null, justification = 'non_justifiee' where id = $1", n.id);
    const deposer = async () => (await et.ok('post', '/justificatifs', formulaire({ du: n.date, au: n.date, motif: 'Raison', fichier: pdf('premiere.pdf') }))).d.id as number;
    const statuer = (id: number, statut: string) => adjoint.ok('post', `/justificatifs/${id}/decision`, { statut, motif: 'Décision de test' });
    const etat = async () => (await un('select justification from notes where id = $1', n.id)).justification;
    const a = await deposer(), b = await deposer();
    await statuer(a, 'accepte'); await statuer(b, 'accepte'); expect(await etat()).toBe('justifiee');
    await statuer(a, 'refuse'); expect(await etat()).toBe('justifiee');
    await statuer(b, 'refuse'); expect(await etat()).toBe('non_justifiee');
    await statuer(b, 'complement');
    const premiere = (await et.ok('get', `/justificatifs/${b}`)).d.fichier_id;
    await et.ok('post', `/justificatifs/${b}/complement`, formulaire({ commentaire: 'Voici la suite', fichier: pdf('seconde.pdf') }));
    expect((await et.ok('get', `/justificatifs/${b}`)).d.pieces_anterieures).toEqual([{ id: premiere, nom: 'premiere.pdf' }]);
    await adjoint.ok('get', `/fichiers/${premiere}`);
    expect((await (await connecter('etudiant')).appel('get', `/fichiers/${premiere}`)).statut).toBe(404);
  });
  it("l'adjoint ne lit pas le motif de décision ; une décision révisée garde la précédente ; pas de récupération dans le passé", async () => {
    const { id, prof } = await seanceTd(ouvre(3));
    await prof.ok('post', '/absences-enseignants', formulaire({ seanceIds: String(id), motif: 'Motif personnel' }));
    const a = await un('select id from absences_enseignants where seance_id = $1', id);
    await chef.ok('post', `/absences-enseignants/${a.id}/decision`, { statut: 'justifiee', motif: 'Certificat médical conforme' });
    await chef.ok('post', `/absences-enseignants/${a.id}/decision`, { statut: 'non_justifiee', motif: 'Révision après contrôle' });
    expect((await adjoint.ok('get', `/absences-enseignants/${a.id}`)).octets.toString()).not.toMatch(/médical|Révision/);
    expect((await chef.ok('get', `/absences-enseignants/${a.id}`)).d.decisions_anterieures).toMatchObject([{ statut: 'justifiee', motif: 'Certificat médical conforme' }]);
    const r = await un("insert into recuperations (absence_id, nature, date, creneau_id, enseignant_id, propose_par) select $1, 'recuperation', current_date - 1, creneau_id, enseignant_id, $2 from seances where id = $3 returning id", a.id, prof.id, id);
    const x = await adjoint.appel('post', `/recuperations/${r.id}/decision`, { accepter: true }); expect(x.statut).toBe(409); expect(x.d.erreur).toMatch(/passée/);
  });
});

describe('emplois du temps et référentiels', () => {
  it('un conflit est vu au-delà de trois semaines, un jour férié retire les séances déjà créées', async () => {
    const e = await ligneTd(); await lire("update semestres set fin = greatest(fin, current_date + 60), fin_cours = null where id = $1", e.semestre_id);
    const date = prochain(e.jour, 30); await lire('delete from jours_feries where date = $1', date);
    const [y] = await lire("select id from salles where type = 'AMPHI' order by capacite desc limit 1");
    const ev = { semestreId: e.semestre_id, moduleId: e.module_id, promotionId: e.promotion_id, groupeId: null, type: 'EXAMEN', date, debut: e.debut.slice(0, 5), fin: e.fin.slice(0, 5), poids: 1, responsableId: e.enseignant_id, salleIds: [y.id], surveillants: [{ enseignantId: e.enseignant_id, salleId: y.id }] };
    const r = await examens.appel('post', '/evaluations', ev); expect(r.statut).toBe(409); expect(r.d.erreur).toMatch(/déjà/);
    await lire('insert into seances (edt_id, date, creneau_id, module_id, type, promotion_id, groupe_id, enseignant_id, salle_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict do nothing', e.id, date, e.creneau_id, e.module_id, e.type, e.promotion_id, e.groupe_id, e.enseignant_id, e.salle_id);
    await chef.ok('post', '/feries', { date, libelle: 'Fête de test' });
    expect(await lire('select 1 from seances where edt_id is not null and date = $1', date)).toEqual([]);
  });
  it("un créneau utilisé ne s'archive pas ; un élément archivé se retrouve et se restaure", async () => {
    const e = await ligneTd();
    for (const c of [`/creneaux/${e.creneau_id}`, `/modules/${e.module_id}`, `/groupes/${e.groupe_id}`, `/promotions/${e.promotion_id}`]) expect((await chef.appel('post', `${c}/archiver`)).statut, c).toBe(409);
    const { id } = (await chef.ok('post', '/salles', { code: 'ESSAI 99', type: 'TD', capacite: 20 })).d, codes = async (q = '') => JSON.stringify((await chef.ok('get', `/listes/salles?q=ESSAI${q}`)).d.lignes);
    await chef.ok('post', `/salles/${id}/archiver`); expect(await codes()).not.toContain('ESSAI 99'); expect(await codes('&archives=1')).toContain('ESSAI 99');
    await chef.ok('post', `/salles/${id}/restaurer`); expect(await codes()).toContain('ESSAI 99');
  });
  it("l'import restaure un étudiant archivé, annonce un changement de promotion et respecte la capacité", async () => {
    const p = await un("select id from v_promotions where libelle = 'M1 ISI' and archive_le is null"), a = await un("select e.id, e.matricule from etudiants e join inscriptions i on i.etudiant_id = e.id join promotions q on q.id = i.promotion_id join annees n on n.id = q.annee_id and n.active where i.promotion_id <> $1 and not exists (select 1 from dossiers where etudiant_id = e.id) limit 1", p.id);
    const g = await un('select id, code from groupes where promotion_id = $1 and parent_id is null order by code limit 1', p.id);
    await lire("update groupes set capacite = (select count(*) + 1 from inscriptions where groupe_id = $1 and statut in ('inscrit','redoublant')) where id = $1", g.id);
    await chef.ok('post', `/etudiants/${a.id}/archiver`, { motif: 'Erreur de test' });
    const envoyer = (confirmer: string) => chef.ok('post', '/etudiants/import', formulaire({ promotionId: String(p.id), confirmer, fichier: new File([`Matricule;Nom;Prénom;Groupe\n${a.matricule};Retour;Test;${g.code}\nTROP0001;De;Trop;${g.code}\n`], 'l.csv') }));
    const l = (await envoyer('false')).d.lignes; expect(l[0].avertissements.join()).toMatch(/restauré.*Quittera/); expect(l[1].erreurs.join()).toMatch(/complet/);
    await envoyer('true'); expect((await un('select archive_le from etudiants where id = $1', a.id)).archive_le).toBeNull();
  });
});

describe('examens', () => {
  it('les surveillants sont prévenus d’une annulation ; la liste de présence ne perd personne', async () => {
    const ev = await un("select id, promotion_id from evaluations where type = 'EXAMEN' and statut = 'planifiee' limit 1"), prof = await un('select u.id, u.enseignant_id from utilisateurs u where u.enseignant_id is not null and u.actif order by u.id desc limit 1');
    const salle = await un("insert into salles (code, type, capacite) values ('PETITE', 'TD', 2) returning id");
    await lire('delete from surveillances where evaluation_id = $1', ev.id); await lire('delete from evaluation_salles where evaluation_id = $1', ev.id);
    await lire('insert into evaluation_salles (evaluation_id, salle_id) values ($1, $2)', ev.id, salle.id); await lire('insert into surveillances (evaluation_id, enseignant_id, salle_id) values ($1, $2, $3)', ev.id, prof.enseignant_id, salle.id);
    const t = new PizZip((await chef.ok('post', '/modeles/SMQ-FPEEX-Ar/generer', { params: { evaluationId: ev.id } })).octets).file('word/document.xml')!.asText();
    const attendus = (await examens.ok('get', `/evaluations/${ev.id}`)).d.etudiants as { nom: string; prenom: string }[];
    expect(attendus.length).toBeGreaterThan(2); expect(attendus.filter((x) => !t.includes(`${x.nom} ${x.prenom}`))).toEqual([]);
    await examens.ok('post', `/evaluations/${ev.id}/annuler`, { motif: 'Salle indisponible' });
    expect(await lire("select titre from notifications where utilisateur_id = $1 and titre = 'Une évaluation est annulée'", prof.id)).toHaveLength(1);
  });
  it('session close : plus aucune évaluation normale, le rattrapage reste ouvert', async () => {
    const e = await un("select ev.* from evaluations ev where ev.statut = 'planifiee' limit 1");
    await lire("insert into deliberations (promotion_id, semestre_id, date, rattrapage, cloturee_le, cloturee_par) values ($1, $2, current_date, false, now(), $3) on conflict do nothing", e.promotion_id, e.semestre_id, chef.id);
    const corps = { semestreId: e.semestre_id, moduleId: e.module_id, promotionId: e.promotion_id, groupeId: null, date: ouvre(12), debut: '18:00', fin: '19:00', poids: 1, responsableId: e.responsable_id, salleIds: [], surveillants: [] };
    const cc = await examens.appel('post', '/evaluations', { ...corps, type: 'CC' }); expect(cc.statut).toBe(409); expect(cc.d.erreur).toMatch(/clôturée/);
    expect((await examens.appel('post', `/evaluations/${e.id}/valider`)).statut).toBe(409);
    await examens.ok('post', '/evaluations', { ...corps, type: 'RATTRAPAGE' });
  });
});

describe('PFE, réunions et discipline', () => {
  it('remettre un PFE en cours annule sa soutenance, avec motif', async () => {
    const f = await un("select id from pfe where statut = 'pret' limit 1");
    await lire("insert into soutenances (pfe_id, date, debut, fin, salle_id) select $1, current_date + 9, '16:30', '18:00', min(id) from salles on conflict do nothing", f.id);
    expect((await chef.appel('post', `/pfe/${f.id}/statut`, { statut: 'en_cours' })).statut).toBe(422);
    await chef.ok('post', `/pfe/${f.id}/statut`, { statut: 'en_cours', motif: 'Corrections demandées' });
    expect(await lire('select 1 from soutenances where pfe_id = $1', f.id)).toEqual([]);
  });
  it('un compte rendu publié ne change qu’avec un motif, et l’ancien est conservé', async () => {
    const r = await un("select id, compte_rendu from reunions where statut = 'tenue' limit 1"), corps = { statut: 'tenue', compteRendu: 'Nouveau texte', presents: [] };
    expect((await chef.appel('post', `/reunions/${r.id}/issue`, corps)).statut).toBe(422);
    await chef.ok('post', `/reunions/${r.id}/issue`, { ...corps, motif: 'Oubli corrigé' });
    expect((await un("select details from audit where action = 'compte_rendu_remplace' and entite_id = $1", String(r.id))).details.ancien).toBe(r.compte_rendu);
  });
  it('pas de convocation à une séance annulée, pas de clôture avant la fin du délai de recours', async () => {
    const d = await un("select d.id, c.id as conseil from dossiers d join conseils c on c.dossier_id = d.id where d.statut = 'convoque' limit 1"), ch = `/discipline/${d.id}`;
    await lire("update conseils set statut = 'annulee' where id = $1", d.conseil);
    expect((await chef.appel('post', `${ch}/conseils/${d.conseil}/convocation`, { envoyeeLe: jours(0), recueLe: '', mode: '' })).statut).toBe(409);
    await lire("insert into decisions (dossier_id, mesure, motifs, date, autorite, notifiee_le, enregistre_par) values ($1, 'Aucune mesure', 'Motif de test', current_date, 'Conseil', current_date, $2)", d.id, chef.id); await lire("update dossiers set statut = 'notifie' where id = $1", d.id);
    const clore = (recoursExpire = false) => chef.appel('post', `${ch}/cloture`, { classer: false, motif: 'Terminé', recoursExpire });
    expect((await clore()).d.erreur).toMatch(/Aucun délai/);
    await lire("update parametres set valeur = '10', valide_le = now(), valide_par = $1 where cle = 'discipline.delai_recours_jours'", chef.id);
    expect((await clore(true)).d.erreur).toMatch(/recours jusqu'au/);
    await lire('update decisions set notifiee_le = current_date - 11 where dossier_id = $1', d.id); expect((await clore()).statut).toBe(200);
  });
});
