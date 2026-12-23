import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import pg from 'pg';
const lancer = promisify(execFile);

function outil(nom: string) {
  const exe = process.platform === 'win32' ? '.exe' : '', base = 'C:/Program Files/PostgreSQL';
  if (process.env.PG_BIN) return path.join(process.env.PG_BIN, nom + exe);
  if (exe && existsSync(base)) { const v = readdirSync(base).filter((d) => /^\d+$/.test(d)).sort((a, b) => Number(b) - Number(a))[0]; if (v) return path.join(base, v, 'bin', nom + exe); }
  return nom + exe;
}
/** Le mot de passe passe par l'environnement : il n'apparaît ni dans la liste des processus, ni dans un journal. */
function acces(url: string) {
  const u = new URL(url);
  return { args: ['-h', u.hostname, '-p', u.port || '5432', '-U', decodeURIComponent(u.username), '-d', u.pathname.slice(1)], env: { ...process.env, PGPASSWORD: decodeURIComponent(u.password) } };
}
const empreinte = async (f: string) => createHash('sha256').update(await fs.readFile(f)).digest('hex');
const compter = async (d: string) => (existsSync(d) ? (await fs.readdir(d, { recursive: true, withFileTypes: true })).filter((x) => x.isFile()).length : 0);

/** Une sauvegarde = la base (format pg_dump) + les pièces jointes, déjà chiffrées sur le disque + un manifeste. */
export async function sauvegarder(url: string, fichiers: string, racine: string) {
  const nom = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19), dossier = path.join(racine, nom);
  await fs.mkdir(dossier, { recursive: true });
  const { args, env } = acces(url), dump = path.join(dossier, 'base.dump');
  await lancer(outil('pg_dump'), [...args, '-Fc', '--no-owner', '--no-privileges', '-f', dump], { env });
  if (existsSync(fichiers)) await fs.cp(fichiers, path.join(dossier, 'fichiers'), { recursive: true });
  const manifeste = { date: new Date().toISOString(), base: await empreinte(dump), fichiers: await compter(path.join(dossier, 'fichiers')) };
  await fs.writeFile(path.join(dossier, 'manifeste.json'), JSON.stringify(manifeste, null, 2));
  return { dossier, ...manifeste };
}
/** Restaure dans une base VIDE et un dossier vide : une restauration n'écrase jamais des données en place. */
export async function restaurer(dossier: string, url: string, fichiers: string) {
  const m = JSON.parse(await fs.readFile(path.join(dossier, 'manifeste.json'), 'utf8')) as { base: string; fichiers: number };
  const dump = path.join(dossier, 'base.dump');
  if ((await empreinte(dump)) !== m.base) throw new Error('Sauvegarde altérée : l’empreinte de la base ne correspond pas au manifeste.');
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try { if (Number((await c.query("select count(*) as n from information_schema.tables where table_schema not in ('pg_catalog','information_schema')")).rows[0].n)) throw new Error('La base de destination n’est pas vide. Créez une base neuve.'); } finally { await c.end(); }
  if (await compter(fichiers)) throw new Error('Le dossier des pièces jointes de destination n’est pas vide.');
  const { args, env } = acces(url);
  await lancer(outil('pg_restore'), [...args, '--no-owner', '--no-privileges', '--exit-on-error', '--single-transaction', dump], { env });
  if (m.fichiers) await fs.cp(path.join(dossier, 'fichiers'), fichiers, { recursive: true });
  if ((await compter(fichiers)) !== m.fichiers) throw new Error('Des pièces jointes manquent après la restauration.');
  return m;
}
