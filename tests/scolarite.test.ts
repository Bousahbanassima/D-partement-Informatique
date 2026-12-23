import { describe, expect, it } from 'vitest';
import { formulaire, jours, ouvre, preparer } from './outils';
const { connecter, lire } = await preparer('scolarite');

describe('emplois du temps', () => {
  it('refuse un conflit, propose des créneaux, exige un motif et le droit de validation', async () => {
    const chef = await connecter('chef'), adjoint = await connecter('adjoint');
    const [x] = await lire(`select id, semestre_id as "semestreId", jour, creneau_id as "creneauId", module_id as "moduleId", type, promotion_id as "promotionId", groupe_id as "groupeId", enseignant_id as "enseignantId", salle_id as "salleId", en_ligne as "enLigne" from edt where statut = 'valide' and type = 'TD' order by id limit 1`);
    const { id, ...s } = x;
    const conflit = await chef.appel('post', '/edt', s);
    expect(conflit.statut).toBe(409); expect(conflit.d.details.constats.map((c: { code: string }) => c.code)).toEqual(expect.arrayContaining(['salle', 'enseignant', 'groupe']));
    const v = await adjoint.ok('post', '/edt/verifier', s);
    expect(v.d.propositions.length).toBeGreaterThan(0);
    const p = v.d.propositions[0], nouveau = { ...s, jour: p.jour, creneauId: p.creneauId, salleId: p.salleId };
    expect((await lire('select count(*) as n from edt_historique'))[0].n).toBe(0);
    expect((await adjoint.appel('patch', `/edt/${id}`, { ...nouveau, motif: 'Demande enseignant' })).statut).toBe(403);
    expect((await chef.appel('patch', `/edt/${id}`, nouveau)).statut).toBe(422);
    const passees = async () => (await lire("select count(*) as n from seances where edt_id = $1 and date < current_date", id))[0].n, avant = await passees();
    await chef.ok('patch', `/edt/${id}`, { ...nouveau, motif: 'Demande enseignant' });
    expect(await passees()).toBe(avant);
    expect((await chef.ok('get', `/edt/${id}/historique`)).d.lignes[0].motif).toBe('Demande enseignant');
  });
  it('deux saisies simultanées sur la même salle : une seule passe', async () => {
    const chef = await connecter('chef');
    const [b] = await lire(`select id, semestre_id as "semestreId", jour, creneau_id as "creneauId", module_id as "moduleId", type, promotion_id as "promotionId", groupe_id as "groupeId", enseignant_id as "enseignantId", salle_id as "salleId", en_ligne as "enLigne" from edt where statut = 'brouillon' and type = 'TD' limit 1`);
    const { id: _i, ...s } = b, p = (await chef.ok('post', '/edt/verifier', s)).d.propositions[0], n = { ...s, jour: p.jour, creneauId: p.creneauId, salleId: p.salleId };
    expect((await Promise.all([1, 2, 3].map(() => chef.appel('post', '/edt', n)))).map((r) => r.statut).sort()).toEqual([200, 409, 409]);
  });
  it('signale la séance de TP manquante et valide la promotion en brouillon', async () => {
    const chef = await connecter('chef'), a = (await chef.ok('get', '/edt/audit')).d;
    expect(a.manques.some((m: { type: string }) => m.type === 'TP')).toBe(true); expect(a.constats.filter((c: { niveau: string }) => c.niveau === 'bloquant')).toEqual([]);
    const [b] = await lire('select semestre_id as "semestreId", promotion_id as "promotionId" from edt where statut = \'brouillon\' and archive_le is null limit 1');
    expect((await (await connecter('adjoint')).appel('post', '/edt/valider', b)).statut).toBe(403);
    await chef.ok('post', '/edt/valider', b);
  });
  it('un étudiant et un enseignant ne voient que leur grille', async () => {
    const et = (await (await connecter('etudiant')).ok('get', '/edt')).d.seances, en = await connecter('enseignant'), [moi] = await lire('select enseignant_id from utilisateurs where id = $1', en.id);
    expect(new Set(et.map((s: { promotion: string }) => s.promotion)).size).toBe(1); expect(new Set(et.map((s: { groupe: string }) => s.groupe).filter(Boolean)).size).toBe(1);
    for (const s of (await en.ok('get', `/edt?enseignantId=${moi.enseignant_id + 1}`)).d.seances) expect(s.enseignantId).toBe(moi.enseignant_id);
  });
});

describe('évaluations et délibérations', () => {
  it('saisie par le responsable, validation, correction motivée et historisée, publication', async () => {
    const [ev] = await lire("select ev.id, u.email, ev.promotion_id, ev.module_id from evaluations ev join utilisateurs u on u.enseignant_id = ev.responsable_id where ev.statut = 'planifiee' and ev.date < current_date and not exists (select 1 from notes where evaluation_id = ev.id)");
    const prof = await connecter(ev.email.split('@')[0]), ex = await connecter('examens'), chef = await connecter('chef');
    const l = (await prof.ok('get', `/evaluations/${ev.id}`)).d.etudiants as { id: number }[];
    const note = (e: { id: number }, valeur: number | null, absent = false) => ({ etudiantId: e.id, valeur, absent });
    expect((await prof.appel('put', `/evaluations/${ev.id}/notes`, { notes: [note(l[0], 21)] })).statut).toBe(422);
    expect((await prof.appel('put', `/evaluations/${ev.id}/notes`, { notes: [note(l[0], 12, true)] })).statut).toBe(422);
    await prof.ok('put', `/evaluations/${ev.id}/notes`, { notes: l.slice(1).map((e) => note(e, 12)) });
    expect((await ex.appel('post', `/evaluations/${ev.id}/valider`)).statut).toBe(409);
    await prof.ok('put', `/evaluations/${ev.id}/notes`, { notes: [note(l[0], null, true)] });
    if (ev.email !== 'chef@demo.infodept.test') expect((await prof.appel('post', `/evaluations/${ev.id}/valider`)).statut).toBe(403);
    await ex.ok('post', `/evaluations/${ev.id}/valider`);
    expect((await prof.appel('put', `/evaluations/${ev.id}/notes`, { notes: [note(l[1], 18)] })).statut).toBe(409);
    const [n] = await lire('select id from notes where evaluation_id = $1 and etudiant_id = $2', ev.id, l[1].id);
    expect((await ex.appel('post', `/notes/${n.id}/correction`, { valeur: 14, absent: false, motif: 'Erreur de report' })).statut).toBe(403);
    expect((await chef.appel('post', `/notes/${n.id}/correction`, { valeur: 14, absent: false, motif: '' })).statut).toBe(422);
    await chef.ok('post', `/notes/${n.id}/correction`, { valeur: 14, absent: false, motif: 'Erreur de report' });
    expect(await lire('select ancienne, nouvelle, motif from note_historique where note_id = $1 and apres_validation', n.id)).toEqual([{ ancienne: { valeur: 12, absent: false }, nouvelle: { valeur: 14, absent: false }, motif: 'Erreur de report' }]);
  });
  it('un étudiant ne voit que ses notes validées', async () => {
    const et = await connecter('etudiant'), r = (await et.ok('get', '/moi/notes')).d.notes;
    const [{ n }] = await lire("select count(*) as n from notes n join evaluations e on e.id = n.evaluation_id join utilisateurs u on u.etudiant_id = n.etudiant_id where u.id = $1 and e.statut = 'validee'", et.id);
    expect(r).toHaveLength(n); expect(n).toBeGreaterThan(0);
  });
  it('délibération : décisions saisies par le jury, clôture verrouillant les notes', async () => {
    const chef = await connecter('chef'), [p] = await lire("select ev.promotion_id, ev.semestre_id from evaluations ev join v_promotions p on p.id = ev.promotion_id where p.libelle = 'M2 IL' limit 1"), [x] = await lire("select ev.promotion_id, ev.semestre_id from evaluations ev where statut = 'planifiee' limit 1");
    expect((await chef.appel('post', '/deliberations', { promotionId: x.promotion_id, semestreId: x.semestre_id, date: jours(0) })).statut).toBe(409);
    const { id } = (await chef.ok('post', '/deliberations', { promotionId: p.promotion_id, semestreId: p.semestre_id, date: jours(0) })).d;
    const t = (await chef.ok('get', `/deliberations/${id}`)).d;
    expect(t.decisions).toEqual([]); expect(t.etudiants.some((e: { moyenne: number | null }) => e.moyenne !== null)).toBe(true);
    expect((await chef.appel('post', `/deliberations/${id}/cloturer`)).statut).toBe(409);
    await chef.ok('put', `/deliberations/${id}`, { observations: '', decisions: t.etudiants.map((e: { id: number }) => ({ etudiantId: e.id, decision: 'Admis' })) });
    await chef.ok('post', `/deliberations/${id}/cloturer`);
    const [n] = await lire('select n.id from notes n join evaluations e on e.id = n.evaluation_id where e.promotion_id = $1 limit 1', p.promotion_id);
    expect((await chef.appel('post', `/notes/${n.id}/correction`, { valeur: 14, absent: false, motif: 'Trop tard' })).statut).toBe(409);
  });
});

describe('PFE et réunions', () => {
  it('le responsable ne gère que sa filière ; la soutenance contrôle jury et salle', async () => {
    const fil = await connecter('filiere'), [sien] = await lire("select f.id, f.encadreur_id from pfe f join v_promotions p on p.id = f.promotion_id join utilisateurs u on u.enseignant_id = p.responsable_id where u.id = $1 and f.statut = 'pret'", fil.id), [autre] = await lire("select f.id from pfe f join v_promotions p on p.id = f.promotion_id where p.libelle = 'M2 RFIA' limit 1");
    expect((await fil.appel('post', `/pfe/${autre.id}/statut`, { statut: 'pret' })).statut).toBe(403);
    const profs = (await lire('select id from enseignants where id <> $1 order by id desc limit 2', sien.encadreur_id)).map((x) => x.id), [salle] = await lire("select id from salles where code = 'TD 06'");
    const s = { date: ouvre(15), debut: '16:30', fin: '18:00', salleId: salle.id, jury: [{ enseignantId: sien.encadreur_id, role: 'president' }, { enseignantId: profs[0], role: 'examinateur' }] };
    expect((await fil.appel('put', `/pfe/${sien.id}/soutenance`, s)).statut).toBe(422);
    await fil.ok('put', `/pfe/${sien.id}/soutenance`, { ...s, jury: [{ enseignantId: profs[1], role: 'president' }, { enseignantId: profs[0], role: 'examinateur' }] });
    const [p2] = await lire("select f.id from pfe f join v_promotions p on p.id = f.promotion_id join utilisateurs u on u.enseignant_id = p.responsable_id where u.id = $1 and f.statut = 'en_cours'", fil.id);
    await fil.ok('post', `/pfe/${p2.id}/statut`, { statut: 'pret' });
    const c = await fil.appel('put', `/pfe/${p2.id}/soutenance`, { ...s, jury: [{ enseignantId: profs[1], role: 'president' }, { enseignantId: profs[0], role: 'examinateur' }] });
    expect(c.statut).toBe(409); expect(c.d.erreur).toMatch(/Salle déjà occupée/);
  });
  it('une réunion est visible de ses seuls participants', async () => {
    const [r] = await lire('select id from reunions limit 1');
    await (await connecter('enseignant')).ok('get', `/reunions/${r.id}`); expect((await (await connecter('conseil')).appel('get', `/reunions/${r.id}`)).statut).toBe(404);
  });
});

it("importe une liste CSV : aperçu sans écriture, doublons signalés, puis enregistrement", async () => {
  const chef = await connecter('chef'), [p] = await lire("select id from v_promotions where libelle = 'M1 ISI' and archive_le is null"), [ex] = await lire('select matricule from etudiants limit 1');
  const csv = `Matricule;Nom;Prénom;Groupe\nTEST0001;Essai;Un;G01\nTEST0002;Essai;Deux;G02\nTEST0002;Essai;Doublon;G01\n${ex.matricule};Deja;Present;G01\nTEST0003;;SansNom;G01\n`;
  const envoyer = (confirmer: string) => chef.ok('post', '/etudiants/import', formulaire({ promotionId: String(p.id), confirmer, fichier: new File([csv], 'liste.csv', { type: 'text/csv' }) }));
  const n = async () => Number((await lire("select count(*) as n from etudiants where matricule like 'TEST%'"))[0].n);
  const apercu = (await envoyer('false')).d; expect(await n()).toBe(0); expect(JSON.stringify(apercu)).toMatch(/TEST0002/);
  await envoyer('true'); expect(await n()).toBeGreaterThanOrEqual(1); expect(await lire("select 1 from etudiants where matricule = 'TEST0003'")).toEqual([]);
});
