/** Une base modèle est peuplée une fois ; chaque fichier de test travaille ensuite sur sa propre copie. */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { configurer, FICHIERS, MODELE, SERVEUR } from './env';
/** La base modèle n'est refaite que si le code serveur, les migrations, les données ou la date ont changé. */
async function empreinte() {
  const h = createHash('sha256').update(new Date().toDateString());
  for (const d of ['src/server', 'drizzle', 'scripts']) for (const f of (await fs.readdir(d, { recursive: true, withFileTypes: true })).filter((x) => x.isFile()).map((x) => path.join(x.parentPath, x.name)).sort()) h.update(f).update(await fs.readFile(f));
  return h.digest('hex');
}
export default async function () {
  const c = new pg.Client({ connectionString: `${SERVEUR}/postgres` });
  await c.connect();
  const voulue = await empreinte();
  const actuelle = (await c.query('select shobj_description(oid, $2) as e from pg_database where datname = $1', [MODELE, 'pg_database'])).rows[0]?.e;
  if (actuelle !== voulue) {
  await c.query(`drop database if exists ${MODELE} with (force)`);
  await c.query(`create database ${MODELE}`);
  await fs.rm(FICHIERS, { recursive: true, force: true });
  configurer(MODELE);
  const { initialiser } = await import('../src/server/initialiser');
  const { semer } = await import('../scripts/seed-donnees');
  const { pool } = await import('../src/server/db');
  await initialiser(); await semer(); await pool().end();
  await c.query(`comment on database ${MODELE} is '${voulue}'`);
  }
  return async () => {
    for (const { datname } of (await c.query(`select datname from pg_database where datname like 'infodept_t\\_%'`)).rows) await c.query(`drop database if exists "${datname}" with (force)`);
    await c.end();
  };
}
