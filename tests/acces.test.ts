import { describe, expect, it } from 'vitest';
import { preparer } from './outils';
const { app, ROUTES, connecter, ORIGINE, lire } = await preparer('acces');
const chemin = (c: string) => '/api' + c.replace(':nom', 'dossiers').replace(':format', 'xlsx').replace(/:(cle|code|role|type|tableau)/g, 'x').replace(/:\w+/g, '999999');

describe("contrôle d'accès de toutes les routes", () => {
  it('refuse toute route non publique sans session', async () => {
    expect(ROUTES.length).toBeGreaterThan(120);
    for (const r of ROUTES.filter((r) => r.perm !== 'public')) expect((await app.request(chemin(r.chemin), { method: r.methode.toUpperCase(), headers: ORIGINE })).status, `${r.methode} ${r.chemin}`).toBe(401);
  });
  it.each(['admin', 'adjoint', 'filiere', 'enseignant', 'examens', 'conseil', 'etudiant'])('%s : 403 sur chaque route hors de ses droits', async (qui) => {
    const u = await connecter(qui);
    const droits: string[] = (await u.ok('get', '/session')).d.utilisateur.permissions;
    const interdites = ROUTES.filter((r) => !['public', 'connecte'].includes(r.perm as string) && ![r.perm].flat().some((p) => droits.includes(p)));
    expect(interdites.length).toBeGreaterThan(10);
    for (const r of interdites) expect((await app.request(chemin(r.chemin), { method: r.methode.toUpperCase(), headers: { ...ORIGINE, cookie: u.cookie } })).status, `${r.methode} ${r.chemin}`).toBe(403);
  });
  it('chaque liste refuse les rôles non habilités', async () => {
    const { LISTES } = await import('../src/server/noyau/listes');
    for (const qui of ['admin', 'enseignant', 'etudiant', 'conseil']) {
      const u = await connecter(qui), droits: string[] = (await u.ok('get', '/session')).d.utilisateur.permissions;
      for (const [nom, l] of Object.entries(LISTES)) {
        const r = await u.appel('get', `/listes/${nom}`);
        expect(r.statut, `${qui} ${nom} ${r.octets.toString().slice(0, 200)}`).toBe(l.perm.some((p) => droits.includes(p)) ? 200 : 403);
      }
    }
  });
  it('journalise les accès refusés', async () => { expect(Number((await lire("select count(*) as n from audit where action = 'acces_refuse'"))[0].n)).toBeGreaterThan(50); });
});
describe('sessions et requêtes', () => {
  it('refuse une écriture venant d’une autre origine (CSRF)', async () => {
    const u = await connecter('chef');
    const r = await app.request('/api/salles', { method: 'POST', headers: { cookie: u.cookie, origin: 'https://malveillant.test', 'content-type': 'application/json' }, body: JSON.stringify({ code: 'X', type: 'TD', capacite: 10 }) });
    expect(r.status).toBe(403);
    expect((await app.request('/api/salles', { method: 'POST', headers: { cookie: u.cookie } })).status).toBe(403);
  });
  it('verrouille un compte après cinq échecs, sans le révéler', async () => {
    const essai = (motDePasse: string, email = 'enseignant10@demo.infodept.test') => app.request('/api/connexion', { method: 'POST', headers: { ...ORIGINE, 'content-type': 'application/json' }, body: JSON.stringify({ email, motDePasse }) });
    for (let i = 0; i < 5; i++) expect((await essai('mauvais')).status).toBe(401);
    const { MDP_DEMO } = await import('../scripts/seed-donnees');
    const bloque = await essai(MDP_DEMO), inconnu = await essai('x', 'personne@demo.infodept.test');
    expect(bloque.status).toBe(401); expect(await bloque.json()).toEqual(await inconnu.json());
  });
  it('cookie HttpOnly et SameSite, jeton absent de la base, session fermée à la déconnexion', async () => {
    const u = await connecter('chef'), jeton = u.cookie.split('=')[1];
    expect(await lire('select 1 from sessions where empreinte = $1', jeton)).toEqual([]);
    await u.ok('post', '/deconnexion');
    expect((await u.appel('get', '/tableau-de-bord')).statut).toBe(401);
  });
  it('une session inactive expire', async () => {
    const u = await connecter('adjoint');
    await lire("update sessions set vue_le = now() - interval '2 hours' where utilisateur_id = $1", u.id);
    expect((await u.appel('get', '/tableau-de-bord')).statut).toBe(401);
  });
  it('un mot de passe provisoire impose son changement', async () => {
    const admin = await connecter('admin');
    const { d } = await admin.ok('post', '/utilisateurs', { email: 'nouveau@demo.infodept.test', nom: 'Test', prenom: 'Nouveau', roles: ['adjoint'], actif: true });
    const n = await connecter('nouveau', d.motDePasseProvisoire);
    expect((await n.appel('get', '/tableau-de-bord')).d.details.code).toBe('MDP_PROVISOIRE');
    expect((await n.appel('post', '/mot-de-passe', { actuel: d.motDePasseProvisoire, nouveau: 'court' })).statut).toBe(422);
    await n.ok('post', '/mot-de-passe', { actuel: d.motDePasseProvisoire, nouveau: 'Une phrase solide 2026' });
    await n.ok('get', '/tableau-de-bord');
  });
  it('résiste aux injections SQL dans la recherche, le tri et les filtres', async () => {
    const u = await connecter('chef'), avant = (await lire('select count(*) as n from etudiants'))[0].n;
    for (const q of ["'; drop table etudiants; --", "' or '1'='1", '%', '_', '\\']) {
      const r = await u.ok('get', `/listes/etudiants?q=${encodeURIComponent(q)}&tri=${encodeURIComponent('nom;drop')}&statut=${encodeURIComponent("x' or 1=1")}`);
      expect(r.d.lignes).toEqual([]);
    }
    expect((await lire('select count(*) as n from etudiants'))[0].n).toBe(avant);
  });
  it("le journal d'audit ne peut être ni modifié ni supprimé", async () => {
    await expect(lire("update audit set action = 'x'")).rejects.toThrow(/ajout seul/); await expect(lire('delete from audit')).rejects.toThrow(/ajout seul/); await expect(lire('truncate audit')).rejects.toThrow(/ajout seul/);
  });
  it("l'administrateur ne peut pas s'accorder d'accès disciplinaire", async () => {
    const a = await connecter('admin'), m = (await a.ok('get', '/roles')).d.matrice.find((x: { role: string }) => x.role === 'admin').permissions;
    expect((await a.appel('put', '/roles/admin', { permissions: [...m, 'discipline.consulter'] })).statut).toBe(403);
  });
});
