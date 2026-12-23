import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';
import { formulaire, pdf, preparer } from './outils';
const { connecter, lire } = await preparer('documents');
const texte = (docx: Buffer) => new PizZip(docx).file('word/document.xml')!.asText().replace(/<w:tab\/>/g, ' ').replace(/<[^>]+>/g, ' ');

describe('documents SMQ', () => {
  it('génère chaque modèle sans balise oubliée, avec les données attendues', async () => {
    const chef = await connecter('chef'), un = async (q: string) => (await lire(q))[0].id as number;
    const [charge] = await lire("select enseignant_id, semestre_id from edt where statut = 'valide' limit 1"), [an] = await lire('select id from annees where active');
    const [mem] = await lire("select encadreur_id from pfe where statut = 'soutenu'"), [l3] = await lire("select f.encadreur_id from pfe f join v_promotions p on p.id = f.promotion_id where p.niveau = 'L3' limit 1");
    const [propre] = await lire('select id, matricule from etudiants e where not exists (select 1 from dossiers d where d.etudiant_id = e.id) limit 1'), [ev] = await lire("select id from evaluations where type = 'EXAMEN' and statut = 'planifiee' limit 1");
    const cas: Record<string, object> = {
      'SMQ-ABC-Fr': { etudiantId: propre.id, diplome: 'Licence' }, 'SMQ-ABC-Ar': { etudiantId: propre.id, diplome: 'ليسانس' }, 'SMQ-ATTME-Fr': { enseignantId: charge.enseignant_id, anneeId: an.id }, 'SMQ-ACENS-Fr': { enseignantId: charge.enseignant_id, semestreId: charge.semestre_id },
      'SMQ-ATTMME-Fr': { enseignantId: mem.encadreur_id, anneeId: an.id }, 'DEP-ATSPFEL-Ar': { enseignantId: l3.encadreur_id, anneeId: an.id }, 'SMQ-BRCE-Bi': { evaluationId: ev.id }, 'SMQ-FPEEX-Ar': { evaluationId: ev.id },
      'SMQ-DSPFE-Ar': { pfeId: await un("select id from pfe where statut = 'pret'"), organisme: 'Entreprise' }, 'SMQ-EDT-Fr': { promotionId: await un("select promotion_id as id from edt where statut = 'valide' limit 1"), semestreId: charge.semestre_id },
      'SMQ-JAE-Bi': { justificatifId: await un('select id from justificatifs limit 1') }, 'SMQ-QST-Ar': { questionnaireId: await un('select id from questionnaires limit 1') }, 'SMQ-DTCD-Fr': { dossierId: await un("select id from dossiers where statut = 'convoque'"), autorite: 'Doyen' },
      'PROV-CONVOCATION-Fr': { conseilId: await un("select id from conseils where statut = 'planifiee'") }, 'PROV-PV-DISCIPLINE-Fr': { conseilId: await un("select id from conseils where statut = 'tenue'") }, 'PROV-PV-REUNION-Fr': { reunionId: await un("select id from reunions where statut = 'tenue'") },
    };
    const { MODELES } = await import('../src/server/documents/generer');
    // Le modèle « mémoires de licence » demande un PFE de licence soutenu : créé ici.
    await lire("insert into soutenances (pfe_id, date, debut, fin, salle_id) select f.id, current_date - 1, '08:30', '10:00', (select id from salles limit 1) from pfe f join v_promotions p on p.id = f.promotion_id where p.niveau = 'L3' and f.encadreur_id = $1", l3.encadreur_id);
    await lire("update pfe set statut = 'soutenu' where id in (select pfe_id from soutenances where date = current_date - 1)");
    cas['SMQ-ATTEML-Fr'] = { enseignantId: l3.encadreur_id, anneeId: an.id };
    expect(Object.keys(cas).sort()).toEqual(Object.keys(MODELES).sort());
    for (const [code, params] of Object.entries(cas)) { const r = await chef.ok('post', `/modeles/${code}/generer`, { params }), t = texte(r.octets); expect(t, code).not.toMatch(/[{}]|undefined|\[object/); expect(new PizZip(r.octets).file('word/media/image1.jpg') ?? new PizZip(r.octets).file(/media/)[0], code).toBeTruthy(); }
    expect(texte((await chef.ok('post', '/modeles/SMQ-ABC-Fr/generer', { params: cas['SMQ-ABC-Fr'] })).octets)).toContain(propre.matricule);
  });
  it("refuse l'attestation de bonne conduite si une mesure existe, sans rien révéler à l'adjoint", async () => {
    const [d] = await lire('select d.etudiant_id from decisions x join dossiers d on d.id = x.dossier_id'), r = await (await connecter('adjoint')).appel('post', '/modeles/SMQ-ABC-Fr/generer', { params: { etudiantId: d.etudiant_id, diplome: 'Licence' } });
    expect(r.statut).toBe(409); expect(r.d.erreur).not.toMatch(/disciplin|mesure|sanction/i);
  });
  it("un enseignant ne génère que ses propres documents", async () => {
    const p = await connecter('enseignant'), [moi] = await lire('select enseignant_id from utilisateurs where id = $1', p.id), [an] = await lire('select id from annees where active');
    await p.ok('post', '/modeles/SMQ-ATTME-Fr/generer', { params: { enseignantId: moi.enseignant_id, anneeId: an.id } });
    expect((await p.appel('post', '/modeles/SMQ-ATTME-Fr/generer', { params: { enseignantId: moi.enseignant_id + 1, anneeId: an.id } })).statut).toBe(403);
  });
  it('remplace un modèle, refuse un modèle cassé, puis rétablit celui d’origine', async () => {
    const chef = await connecter('chef'), orig = (await chef.ok('get', '/modeles/SMQ-ABC-Fr/fichier')).octets, z = new PizZip(orig);
    const casse = new PizZip(orig); casse.file('word/document.xml', casse.file('word/document.xml')!.asText().replace('{matricule}', '{matricule'));
    const envoyer = (o: Buffer) => chef.appel('post', '/modeles/SMQ-ABC-Fr', formulaire({ fichier: new File([new Uint8Array(o)], 'm.docx') }));
    expect((await envoyer(casse.generate({ type: 'nodebuffer' }))).statut).toBe(422);
    z.file('word/document.xml', z.file('word/document.xml')!.asText().replace('{matricule}', 'NOUVEAU {matricule}'));
    expect((await envoyer(z.generate({ type: 'nodebuffer' }))).statut).toBe(200);
    expect(texte((await chef.ok('get', '/modeles/SMQ-ABC-Fr/fichier')).octets)).toContain('NOUVEAU');
    await chef.ok('post', '/modeles/SMQ-ABC-Fr/retablir'); expect(texte((await chef.ok('get', '/modeles/SMQ-ABC-Fr/fichier')).octets)).not.toContain('NOUVEAU');
  });
});
describe('registre et exports', () => {
  it('protège les documents confidentiels et gère les versions', async () => {
    const chef = await connecter('chef'), adjoint = await connecter('adjoint'), ex = await connecter('examens'), [c] = await lire("select d.id, v.fichier_id from documents d join document_versions v on v.document_id = d.id where confidentialite = 'confidentiel'"), [r] = await lire("select id from documents where confidentialite = 'restreint'");
    expect((await adjoint.appel('get', `/documents/${c.id}`)).statut).toBe(404); expect((await adjoint.appel('get', `/fichiers/${c.fichier_id}`)).statut).toBe(404); expect((await ex.appel('get', `/documents/${r.id}`)).statut).toBe(404);
    expect((await adjoint.ok('get', '/recherche?q=confidentielle')).d.resultats).toEqual([]);
    const { d } = await adjoint.ok('post', '/documents', formulaire({ categorie: 'courrier', titre: 'Essai', sens: 'entrant', date: '2026-01-05', confidentialite: 'interne', correspondant: '', fichier: pdf() }));
    expect(d.reference).toMatch(/^ARR-/);
    await adjoint.ok('post', `/documents/${d.id}/versions`, formulaire({ commentaire: 'Correction', fichier: pdf('v2.pdf') }));
    await chef.ok('post', `/documents/${d.id}/statut`, { statut: 'valide' });
    expect((await adjoint.appel('post', `/documents/${d.id}/versions`, formulaire({ commentaire: 'x', fichier: pdf() }))).statut).toBe(409);
    expect((await chef.ok('get', `/documents/${d.id}`)).d.versions).toHaveLength(2);
  });
  it('exporte toutes les listes en Excel et en PDF, et journalise', async () => {
    const chef = await connecter('chef'), droits: string[] = (await chef.ok('get', '/session')).d.utilisateur.permissions, { LISTES } = await import('../src/server/noyau/listes');
    const noms = Object.entries(LISTES).filter(([, l]) => l.permExport && droits.includes(l.permExport) && l.perm.some((p) => droits.includes(p))).map(([n]) => n);
    expect(noms.length).toBeGreaterThan(20);
    const ExcelJS = (await import('exceljs')).default;
    for (const n of noms) {
      expect((await chef.ok('get', `/listes/${n}/export/pdf?q=a`)).octets.subarray(0, 5).toString(), n).toBe('%PDF-');
      const w = new ExcelJS.Workbook(); await w.xlsx.load((await chef.ok('get', `/listes/${n}/export/xlsx?q=a`)).octets as never);
      expect(w.worksheets[0].rowCount - 4, n).toBe((await chef.ok('get', `/listes/${n}?q=a&taille=1`)).d.total);
    }
    for (const f of ['pdf', 'xlsx']) { await chef.ok('get', `/edt/export/${f}`); for (const t of ['absencesParSemaine', 'resultats', 'comparaison']) await chef.ok('get', `/rapports/export/${t}/${f}`); }
    expect(Number((await lire("select count(*) as n from audit where action = 'exporte'"))[0].n)).toBeGreaterThan(noms.length);
  });
  it('décrit chaque route en OpenAPI', async () => { const d = (await (await connecter('chef')).ok('get', '/openapi.json')).d; expect(Object.keys(d.paths).length).toBeGreaterThan(90); expect(JSON.stringify(d.paths['/api/discipline'])).toContain('dateIncident'); });
});
it('importe le portail étudiant en lecture seule et sans doublon', async () => {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), 'portail-')), base = path.join(d, 'portail.db'), { DatabaseSync } = await import('node:sqlite');
  await fs.mkdir(path.join(d, 'uploads')); await fs.writeFile(path.join(d, 'uploads', 'x.pdf'), '%PDF-1.4 test');
  const b = new DatabaseSync(base), [e] = await lire('select matricule from etudiants limit 1');
  b.exec('create table demandes (id integer primary key, code text, type text, statut text, matricule text, payload text, hors_delai integer, fichier text, fichier_nom text, created_at text)');
  const i = b.prepare('insert into demandes (code, type, statut, matricule, payload, hors_delai, fichier, fichier_nom, created_at) values (?,?,?,?,?,?,?,?,?)');
  i.run('INS-1', 'inscription', 'en_traitement', e.matricule, '{}', 0, null, null, '2026-10-01T10:00:00'); i.run('JAA-2', 'justificatif_annee', 'recue', e.matricule, JSON.stringify({ date_debut: '2026-10-05', date_fin: '2026-10-06', motif: 'maladie' }), 1, 'x.pdf', 'certif.pdf', '2026-10-07T10:00:00'); i.run('INS-3', 'inscription', 'recue', 'INCONNU', '{}', 0, null, null, '2026-10-01T10:00:00');
  b.close();
  const avant = await fs.readFile(base); process.env.PORTAIL_DONNEES = d;
  const chef = await connecter('chef');
  expect((await chef.ok('post', '/portail/synchroniser')).d).toMatchObject({ demandes: 1, justificatifs: 1, matriculesInconnus: 1 });
  expect((await chef.ok('post', '/portail/synchroniser')).d).toMatchObject({ demandes: 0, justificatifs: 0, dejaImportes: 2 });
  expect((await fs.readFile(base)).equals(avant)).toBe(true);
  await fs.rm(d, { recursive: true, force: true });
});
it('sauvegarde puis restaure base et pièces dans un environnement neuf', async () => {
  const { sauvegarder, restaurer } = await import('../scripts/sauvegarde-outils'), { SERVEUR } = await import('./env'), pg = (await import('pg')).default;
  const d = await fs.mkdtemp(path.join(os.tmpdir(), 'sauvegarde-')), s = await sauvegarder(process.env.DATABASE_URL!, process.env.DOSSIER_FICHIERS!, d);
  await expect(restaurer(s.dossier, process.env.DATABASE_URL!, path.join(d, 'neuf'))).rejects.toThrow(/pas vide/);
  await lire('create database infodept_t_restauree');
  await restaurer(s.dossier, `${SERVEUR}/infodept_t_restauree`, path.join(d, 'neuf'));
  const c = new pg.Client({ connectionString: `${SERVEUR}/infodept_t_restauree` }); await c.connect();
  for (const t of ['etudiants', 'presences', 'audit', 'dossiers', 'fichiers']) expect((await c.query(`select count(*) as n from ${t}`)).rows[0].n, t).toEqual((await lire(`select count(*) as n from ${t}`))[0].n);
  await expect(c.query('delete from audit')).rejects.toThrow(/ajout seul/);
  const [f] = await lire('select id from fichiers limit 1'); expect((await fs.stat(path.join(d, 'neuf', f.id.slice(0, 2), f.id))).size).toBeGreaterThan(28);
  await c.end();
  await fs.appendFile(path.join(s.dossier, 'base.dump'), 'x'); await expect(restaurer(s.dossier, `${SERVEUR}/postgres`, path.join(d, 'x'))).rejects.toThrow(/altérée/);
  await fs.rm(d, { recursive: true, force: true });
});
