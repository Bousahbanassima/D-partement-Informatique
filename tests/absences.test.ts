import { describe, expect, it } from 'vitest';
import { formulaire, jours, ouvre, pdf, preparer } from './outils';
const { connecter, lire } = await preparer('absences');

/** Séance passée sans appel de l'enseignant, créée pour le test. */
async function seance(enseignant: number, date = jours(-1)) {
  const [m] = await lire("select e.module_id, e.promotion_id, e.groupe_id, e.enseignant_id, e.salle_id, e.creneau_id, e.type from edt e join groupes g on g.id = e.groupe_id where e.enseignant_id = $1 and e.statut = 'valide' and e.type = 'TD' limit 1", enseignant);
  const [s] = await lire('insert into seances (date, creneau_id, module_id, type, promotion_id, groupe_id, enseignant_id, salle_id) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id', date, m.creneau_id, m.module_id, m.type, m.promotion_id, m.groupe_id, m.enseignant_id, m.salle_id);
  return { ...m, id: s.id } as { id: number; module_id: number; groupe_id: number };
}
const avecTd = async () => (await lire("select u.email, e.enseignant_id from edt e join utilisateurs u on u.enseignant_id = e.enseignant_id where e.type = 'TD' and e.statut = 'valide' and not exists (select 1 from utilisateur_roles r where r.utilisateur_id = u.id and r.role in ('chef','adjoint')) group by 1, 2 order by 2"));

describe('absences des étudiants', () => {
  it("fait l'appel une seule fois, corrige avec motif et garde la trace", async () => {
    const [p1, p2] = await avecTd(), prof = await connecter(p1.email.split('@')[0]), autre = await connecter(p2.email.split('@')[0]);
    const s = await seance(p1.enseignant_id);
    expect((await autre.appel('get', `/seances/${s.id}`)).statut).toBe(403);
    const { d } = await prof.ok('get', `/seances/${s.id}`);
    const presences = d.etudiants.map((e: { id: number }, i: number) => ({ etudiantId: e.id, statut: i === 0 ? 'absent' : i === 1 ? 'retard' : 'present' }));
    expect((await prof.appel('post', `/seances/${s.id}/appel`, { presences: presences.slice(1) })).statut).toBe(422);
    expect((await prof.appel('post', `/seances/${s.id}/appel`, { presences: [presences[0], ...presences] })).statut).toBe(422);
    expect((await prof.ok('post', `/seances/${s.id}/appel`, { presences })).d.absents).toBe(1);
    expect((await prof.appel('post', `/seances/${s.id}/appel`, { presences })).statut).toBe(409);
    const [a] = await lire("select id from presences where seance_id = $1 and statut = 'absent'", s.id);
    expect((await prof.appel('patch', `/presences/${a.id}`, { statut: 'present', motif: '' })).statut).toBe(422);
    await prof.ok('patch', `/presences/${a.id}`, { statut: 'present', motif: 'Erreur de saisie' });
    expect(await lire('select ancien, nouveau, motif from presence_corrections where presence_id = $1', a.id)).toEqual([{ ancien: 'absent', nouveau: 'present', motif: 'Erreur de saisie' }]);
  });
  it('deux appels simultanés : un seul est enregistré', async () => {
    const [p] = await avecTd(), prof = await connecter(p.email.split('@')[0]), s = await seance(p.enseignant_id);
    const presences = (await prof.ok('get', `/seances/${s.id}`)).d.etudiants.map((e: { id: number }) => ({ etudiantId: e.id, statut: 'present' }));
    const r = await Promise.all([1, 2, 3].map(() => prof.appel('post', `/seances/${s.id}/appel`, { presences })));
    expect(r.map((x) => x.statut).sort()).toEqual([200, 409, 409]);
  });
  it("alerte une seule fois au seuil validé, sans aucune sanction ; n'alerte pas si le seuil n'est pas validé", async () => {
    const [p] = await avecTd(), prof = await connecter(p.email.split('@')[0]);
    const un = async () => { const s = await seance(p.enseignant_id), l = (await prof.ok('get', `/seances/${s.id}`)).d.etudiants; await prof.ok('post', `/seances/${s.id}/appel`, { presences: l.map((e: { id: number }, i: number) => ({ etudiantId: e.id, statut: i === 0 ? 'absent' : 'present' })) }); return { e: l[0].id, m: s.module_id }; };
    const { e, m } = await un();
    await lire('delete from alertes_absence where etudiant_id = $1', e);
    await lire("update parametres set valide_le = null where cle = 'absences.seuils'");
    for (let i = 0; i < 3; i++) await un();
    expect(await lire('select 1 from alertes_absence where etudiant_id = $1 and module_id = $2', e, m)).toEqual([]);
    await lire("update parametres set valide_le = now() where cle = 'absences.seuils'");
    await un(); await un();
    const l = await lire('select seuil from alertes_absence where etudiant_id = $1 and module_id = $2 order by 1', e, m);
    expect(l.length).toBeGreaterThan(0); expect(new Set(l.map((x) => x.seuil)).size).toBe(l.length);
    expect(await lire('select 1 from dossiers where etudiant_id = $1', e)).toEqual([]);
    expect((await lire('select statut from inscriptions where etudiant_id = $1 order by id desc limit 1', e))[0].statut).toBe('inscrit');
  });
  it('un justificatif accepté justifie les absences de la période ; la pièce reste privée', async () => {
    const et = await connecter('etudiant'), adjoint = await connecter('adjoint'), autre = await connecter('etudiant2'), prof = await connecter('enseignant');
    await lire("update presences p set statut = 'absent', justification = 'non_justifiee', justificatif_id = null from utilisateurs u where u.id = $1 and p.id = (select max(q.id) from presences q join seances v on v.id = q.seance_id where q.etudiant_id = u.etudiant_id and v.date not in (select du from justificatifs j where j.etudiant_id = u.etudiant_id))", et.id);
    const [abs] = await lire("select p.id, v.date::text as date from presences p join seances v on v.id = p.seance_id join utilisateurs u on u.etudiant_id = p.etudiant_id where u.id = $1 and p.statut = 'absent' and p.justification = 'non_justifiee' order by p.id desc limit 1", et.id);
    const champs = { du: abs.date, au: abs.date, motif: 'Raison médicale' };
    expect((await et.appel('post', '/justificatifs', formulaire({ ...champs, fichier: new File(['<html>'], 'faux.pdf') }))).statut).toBe(422);
    expect((await et.appel('post', '/justificatifs', formulaire(champs))).statut).toBe(422);
    const { d } = await et.ok('post', '/justificatifs', formulaire({ ...champs, fichier: pdf() }));
    const etat = async () => (await lire('select justification from presences where id = $1', abs.id))[0].justification;
    expect(await etat()).toBe('en_attente');
    const f = (await et.ok('get', `/justificatifs/${d.id}`)).d.fichier_id;
    expect((await et.ok('get', `/fichiers/${f}`)).octets.toString()).toContain('%PDF');
    for (const x of [autre, prof]) expect((await x.appel('get', `/fichiers/${f}`)).statut).toBe(404);
    expect((await autre.appel('get', `/justificatifs/${d.id}`)).statut).toBe(403);
    expect((await et.appel('post', `/justificatifs/${d.id}/decision`, { statut: 'accepte', motif: 'Moi-même' })).statut).toBe(403);
    await adjoint.ok('post', `/justificatifs/${d.id}/decision`, { statut: 'accepte', motif: 'Pièce conforme' });
    expect(await etat()).toBe('justifiee');
    await adjoint.ok('post', `/justificatifs/${d.id}/decision`, { statut: 'refuse', motif: 'Révision après contrôle' });
    expect(await etat()).toBe('non_justifiee');
  });
  it('la pièce jointe est chiffrée sur le disque', async () => {
    const fs = await import('node:fs/promises'), path = await import('node:path');
    const [f] = await lire("select id from fichiers where contexte = 'justificatif' limit 1");
    expect((await fs.readFile(path.join(process.env.DOSSIER_FICHIERS!, f.id.slice(0, 2), f.id))).includes('%PDF')).toBe(false);
  });
});

describe('absences des enseignants', () => {
  it('motif et pièce réservés, décision par le chef, récupération sans conflit créant une séance', async () => {
    const [p] = await avecTd(), prof = await connecter(p.email.split('@')[0]), chef = await connecter('chef'), adjoint = await connecter('adjoint');
    const s = await seance(p.enseignant_id, ouvre(2));
    await prof.ok('post', '/absences-enseignants', formulaire({ seanceIds: String(s.id), motif: 'Motif strictement confidentiel', fichier: pdf() }));
    const [a] = await lire('select id, fichier_id from absences_enseignants where seance_id = $1', s.id);
    const vuAdjoint = await adjoint.ok('get', `/absences-enseignants/${a.id}`), vuChef = await chef.ok('get', `/absences-enseignants/${a.id}`);
    expect(vuAdjoint.octets.toString()).not.toContain('strictement confidentiel'); expect(vuChef.octets.toString()).toContain('strictement confidentiel');
    expect((await adjoint.appel('get', `/fichiers/${a.fichier_id}`)).statut).toBe(404); await chef.ok('get', `/fichiers/${a.fichier_id}`);
    expect((await adjoint.appel('post', `/absences-enseignants/${a.id}/decision`, { statut: 'justifiee', motif: 'Conforme' })).statut).toBe(403);
    await chef.ok('post', `/absences-enseignants/${a.id}/decision`, { statut: 'justifiee', motif: 'Conforme' });
    const cr = await lire('select id from creneaux order by ordre'), sa = await lire("select id from salles where type = 'TD'");
    let r; for (const n of [5, 6, 7, 8, 9, 10]) for (const c of cr) for (const x of sa) if (r?.statut !== 200) r = await prof.appel('post', `/absences-enseignants/${a.id}/recuperation`, { nature: 'recuperation', date: ouvre(n), creneauId: c.id, salleId: x.id });
    expect(r!.statut, r!.octets.toString()).toBe(200);
    const [rec] = await lire("select id from recuperations where absence_id = $1 and statut = 'proposee'", a.id);
    await adjoint.ok('post', `/recuperations/${rec.id}/decision`, { accepter: true });
    expect(await lire('select nature from seances where id = (select seance_id from recuperations where id = $1)', rec.id)).toEqual([{ nature: 'recuperation' }]);
  });
  it("le délai d'une demande d'explication court dès son ouverture par l'intéressé", async () => {
    const prof = await connecter('enseignant'), [q] = await lire('select id from questionnaires limit 1');
    await (await connecter('chef')).ok('get', `/questionnaires/${q.id}`);
    expect((await lire('select echeance from questionnaires where id = $1', q.id))[0].echeance).toBeNull();
    await prof.ok('get', `/questionnaires/${q.id}`);
    const [x] = await lire('select extract(epoch from echeance - remis_le) / 3600 as h from questionnaires where id = $1', q.id);
    expect(Number(x.h)).toBe(24);
    await prof.ok('post', `/questionnaires/${q.id}/reponse`, { reponse: 'توضيح' });
  });
});
