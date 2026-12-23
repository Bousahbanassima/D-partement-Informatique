import { describe, expect, it } from 'vitest';
import { formulaire, jours, ouvre, pdf, preparer } from './outils';
const { connecter, lire } = await preparer('discipline');

describe('cloisonnement des dossiers disciplinaires', () => {
  it('un dossier non attribué est introuvable, même pour un membre du conseil ou un adjoint', async () => {
    const [non] = await lire("select id, reference from dossiers where statut = 'signale'"), [oui] = await lire("select id from dossiers where statut = 'convoque'");
    for (const qui of ['conseil', 'adjoint']) {
      const u = await connecter(qui);
      expect((await u.appel('get', `/discipline/${non.id}`)).statut).toBe(404); await u.ok('get', `/discipline/${oui.id}`);
      expect((await u.ok('get', '/listes/dossiers?taille=200')).d.lignes.map((d: { id: number }) => d.id)).not.toContain(non.id);
    }
    for (const qui of ['admin', 'filiere', 'examens', 'enseignant', 'etudiant']) expect((await (await connecter(qui)).appel('get', `/discipline/${oui.id}`)).statut).toBe(403);
  });
  it('rien ne filtre par la recherche, le tableau de bord, le journal ou les statistiques', async () => {
    const [d] = await lire("select reference from dossiers where statut = 'convoque'");
    for (const qui of ['admin', 'adjoint', 'enseignant', 'etudiant2', 'examens']) {
      const u = await connecter(qui);
      for (const ch of [`/recherche?q=${d.reference}`, '/tableau-de-bord', '/notifications']) expect((await u.ok('get', ch)).octets.toString(), `${qui} ${ch}`).not.toContain(d.reference);
    }
    expect((await (await connecter('adjoint')).ok('get', '/rapports')).d.discipline).toBeNull();
    await (await connecter('chef')).ok('get', `/discipline/${(await lire("select id from dossiers where statut = 'convoque'"))[0].id}`);
    const j = (await (await connecter('admin')).ok('get', '/listes/audit?taille=200')).d.lignes as { entite: string; entite_id: string; apercu: string }[];
    for (const l of j.filter((x) => x.entite === 'dossier')) expect(l.apercu ?? '').not.toMatch(/CD-|mesure|fraude/i);
  });
  it("l'étudiant ne voit que son dossier, une fois convoqué, sans les pièces ni noms non communiqués", async () => {
    const e2 = await connecter('etudiant2'), e1 = await connecter('etudiant'), chef = await connecter('chef');
    const [d] = await lire("select id from dossiers where statut = 'convoque'");
    await chef.ok('post', `/discipline/${d.id}/pieces`, formulaire({ type: 'Témoignages écrits', communiquee: 'false', fichier: pdf('temoin.pdf') }));
    const [secrete] = await lire('select fichier_id from dossier_pieces where dossier_id = $1 and not communiquee', d.id), [montree] = await lire('select fichier_id from dossier_pieces where dossier_id = $1 and communiquee', d.id);
    const v = await e2.ok('get', '/moi/dossiers');
    expect(v.d.dossiers).toHaveLength(1); expect(v.d.dossiers[0].pieces).toHaveLength(1);
    expect(v.octets.toString()).not.toMatch(/temoin|declarant|rapporteur/);
    await e2.ok('get', `/fichiers/${montree.fichier_id}`); expect((await e2.appel('get', `/fichiers/${secrete.fichier_id}`)).statut).toBe(404);
    expect((await e1.ok('get', '/moi/dossiers')).d.dossiers).toEqual([]); expect((await e1.appel('get', `/fichiers/${montree.fichier_id}`)).statut).toBe(404);
    expect((await e1.appel('post', `/moi/dossiers/${d.id}/observations`, formulaire({ texte: 'x' }))).statut).toBe(404);
  });
});

it('parcours complet : signalement → instruction → séance → décision → recours → clôture', async () => {
  const chef = await connecter('chef'), prof = await connecter('enseignant'), conseil = await connecter('conseil'), et = await connecter('etudiant');
  const [e] = await lire('select e.id, e.matricule, e.nom from etudiants e join utilisateurs u on u.etudiant_id = e.id where u.id = $1', et.id);
  const { d } = await prof.ok('post', '/discipline', { matricule: e.matricule, dateIncident: jours(-3), nature: 'fraude', description: 'Faits fictifs de test, décrits avec précision.' });
  expect(d.reference).toMatch(/^CD-\d{4}-\d{4}$/);
  const avis = await lire("select titre, corps from notifications where lien = $1", `/discipline/${d.id}`);
  expect(avis.length).toBeGreaterThan(0); expect(JSON.stringify(avis)).not.toMatch(new RegExp(`${e.nom}|fraude|disciplin`, 'i'));
  expect((await prof.appel('get', `/discipline/${d.id}`)).statut).toBe(403);
  const ch = `/discipline/${d.id}`;
  await chef.ok('post', `${ch}/ouvrir`, { degre: 1, echeance: jours(20) });
  expect((await chef.appel('post', `${ch}/decision`, { mesure: 'Blâme (exemple)', motifs: 'Motivation suffisamment longue.', date: jours(0), autorite: 'Conseil' })).statut).toBe(409);
  expect((await chef.appel('post', `${ch}/conseils`, { date: ouvre(5), heure: '10:00', lieu: 'Salle', ordreDuJour: 'Examen', participants: [conseil.id] })).statut).toBe(409);
  expect((await chef.appel('post', `${ch}/membres`, { utilisateurId: prof.id, role: 'membre' })).statut).toBe(409);
  await chef.ok('post', `${ch}/membres`, { utilisateurId: conseil.id, role: 'president' });
  const c = (await chef.ok('post', `${ch}/conseils`, { date: ouvre(5), heure: '10:00', lieu: 'Salle', ordreDuJour: 'Examen', participants: [conseil.id] })).d.id;
  expect((await et.ok('get', '/moi/dossiers')).d.dossiers).toEqual([]);
  await chef.ok('post', `${ch}/conseils/${c}/convocation`, { envoyeeLe: jours(-1), recueLe: '', mode: 'Remise' });
  await et.ok('post', `/moi${ch.replace('discipline', 'dossiers')}/observations`, formulaire({ texte: 'Mes observations.' }));
  expect((await chef.appel('post', `${ch}/conseils/${c}/issue`, { statut: 'tenue', deroulement: 'x', presents: [conseil.id] })).statut).toBe(409);
  await lire('update conseils set date = $1 where id = $2', jours(-1), c);
  await chef.ok('post', `${ch}/conseils/${c}/issue`, { statut: 'tenue', deroulement: 'Audition.', presents: [conseil.id] });
  const decision = { mesure: 'Blâme (exemple)', motifs: 'Motivation suffisamment longue.', date: jours(0), autorite: 'Conseil' };
  expect((await chef.appel('post', `${ch}/decision`, { ...decision, mesure: 'Mesure inventée' })).statut).toBe(422);
  expect((await chef.appel('post', `${ch}/decision`, { ...decision, mesure: 'Exclusion temporaire (exemple)' })).statut).toBe(422);
  await conseil.ok('post', `${ch}/decision`, decision);
  expect((await et.ok('get', '/moi/dossiers')).octets.toString()).not.toContain('Blâme');
  await chef.ok('post', `${ch}/notification`, { date: jours(0) });
  expect((await et.ok('get', '/moi/dossiers')).d.dossiers[0].decision.mesure).toContain('Blâme');
  await et.ok('post', `/moi/dossiers/${d.id}/recours`, formulaire({ texte: 'Je conteste.', fichier: pdf() }));
  expect((await et.appel('post', `/moi/dossiers/${d.id}/recours`, formulaire({ texte: 'Encore.' }))).statut).toBe(409);
  await chef.ok('post', `${ch}/recours`, { statut: 'rejete', reponse: 'Réponse motivée.' });
  expect((await chef.appel('post', `${ch}/cloture`, { classer: false, motif: 'Terminé' })).statut).toBe(409);
  await chef.ok('post', `${ch}/execution`, { execution: 'executee' });
  await chef.ok('post', `${ch}/cloture`, { classer: false, motif: 'Terminé' });
  expect((await chef.appel('post', `${ch}/notes`, { type: 'note', detail: 'Trop tard' })).statut).toBe(409);
  const v = (await chef.ok('get', ch)).d;
  expect(v.statut).toBe('clos'); expect(v.evenements.length).toBeGreaterThan(9);
  expect(Number((await lire("select count(*) as n from audit where entite = 'dossier' and entite_id = $1 and confidentiel", String(d.id)))[0].n)).toBeGreaterThan(9);
});
it('sans liste de mesures validée, aucune décision ne peut être enregistrée', async () => {
  const chef = await connecter('chef'), [d] = await lire("select d.id, c.id as conseil from dossiers d join conseils c on c.dossier_id = d.id where d.statut = 'convoque'");
  await lire("update conseils set date = $1, statut = 'tenue' where id = $2", jours(-1), d.conseil);
  await chef.ok('put', '/parametres/discipline.mesures', { valeur: [{ degre: 1, libelle: 'Autre' }] });
  const r = await chef.appel('post', `/discipline/${d.id}/decision`, { mesure: 'Autre', motifs: 'Motivation suffisamment longue.', date: jours(0), autorite: 'Conseil' });
  expect(r.statut).toBe(409); expect(r.d.erreur).toContain('validé');
});
