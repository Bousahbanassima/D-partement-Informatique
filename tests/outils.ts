import pg from 'pg';
import { afterAll } from 'vitest';
import { configurer, MODELE, SERVEUR } from './env';

export async function preparer(nom: string) {
  const base = `infodept_t_${nom}`, c = new pg.Client({ connectionString: `${SERVEUR}/postgres` });
  await c.connect();
  await c.query(`drop database if exists ${base} with (force)`);
  // La copie d'un même modèle ne peut pas être faite deux fois en même temps.
  await c.query('select pg_advisory_lock(99)');
  await c.query(`create database ${base} template ${MODELE}`);
  await c.end();
  configurer(base);
  const { app, ROUTES } = await import('../src/server');
  const { pool } = await import('../src/server/db');
  const { MDP_DEMO } = await import('../scripts/seed-donnees');
  afterAll(() => pool().end());
  const ORIGINE = { origin: 'http://localhost:3100' };
  const lire = async (sql: string, ...p: unknown[]) => (await pool().query(sql, p)).rows;
  async function connecter(qui: string, mdp = MDP_DEMO) {
    const r = await app.request('/api/connexion', { method: 'POST', headers: { ...ORIGINE, 'content-type': 'application/json' }, body: JSON.stringify({ email: `${qui}@demo.infodept.test`, motDePasse: mdp }) });
    if (r.status !== 200) throw new Error(`Connexion ${qui} : ${r.status} ${await r.text()}`);
    const cookie = r.headers.get('set-cookie')!.split(';')[0];
    const appel = async (methode: string, chemin: string, corps?: unknown) => {
      const f = corps instanceof FormData;
      const r = await app.request('/api' + chemin, { method: methode.toUpperCase(), headers: { ...ORIGINE, cookie, ...(corps && !f ? { 'content-type': 'application/json' } : {}) }, body: corps ? (f ? corps : JSON.stringify(corps)) : undefined });
      const type = r.headers.get('content-type') ?? '';
      const octets = Buffer.from(await r.arrayBuffer());
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return { statut: r.status, type, octets, d: (type.includes('json') ? JSON.parse(octets.toString()) : null) as any };
    };
    const ok = async (m: string, ch: string, corps?: unknown) => { const r = await appel(m, ch, corps); if (r.statut !== 200) throw new Error(`${m} ${ch} : ${r.statut} ${r.octets.toString().slice(0, 400)}`); return r; };
    const id = (await lire('select id from utilisateurs where email = $1', `${qui}@demo.infodept.test`))[0].id as number;
    return { id, cookie, appel, ok };
  }
  return { app, ROUTES, lire, connecter, ORIGINE };
}
export const formulaire = (x: Record<string, string | File>) => { const f = new FormData(); for (const [k, v] of Object.entries(x)) f.set(k, v); return f; };
export const pdf = (nom = 'piece.pdf') => new File([Buffer.from('%PDF-1.4\n% fichier de test\n')], nom, { type: 'application/pdf' });
export const jours = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
/** Date à venir qui n'est ni vendredi, ni samedi. */
export const ouvre = (n: number) => { let d = jours(n); while ([5, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())) d = new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10); return d; };
