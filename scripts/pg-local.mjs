// Instance PostgreSQL de développement, isolée dans .donnees/pg (port 5544).
// Elle n'utilise ni ne modifie le service PostgreSQL éventuellement installé sur le poste.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const racine = path.resolve(import.meta.dirname, '..');
const donnees = path.join(racine, '.donnees', 'pg');
const port = '5544';
const exe = process.platform === 'win32' ? '.exe' : '';

export function trouverBin() {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  const base = 'C:/Program Files/PostgreSQL';
  if (process.platform === 'win32' && fs.existsSync(base)) {
    const v = fs.readdirSync(base).filter((d) => /^\d+$/.test(d)).sort((a, b) => b - a)[0];
    if (v) return path.join(base, v, 'bin');
  }
  return '';
}
const bin = (n) => path.join(trouverBin(), n + exe);
const lancer = (n, args) => execFileSync(bin(n), args, { stdio: 'inherit' });

const action = process.argv[2];
if (action === 'start') {
  if (!fs.existsSync(path.join(donnees, 'PG_VERSION'))) {
    fs.mkdirSync(donnees, { recursive: true });
    lancer('initdb', ['-D', donnees, '-U', 'infodept', '-E', 'UTF8', '--locale=C', '-A', 'trust', '--no-instructions']);
  }
  const statut = spawnSync(bin('pg_ctl'), ['-D', donnees, 'status'], { stdio: 'ignore' }).status;
  if (statut !== 0)
    execFileSync(bin('pg_ctl'), ['-D', donnees, '-l', path.join(racine, '.donnees', 'pg.log'), '-o', `-p ${port} -c listen_addresses=127.0.0.1`, '-w', 'start'], { stdio: 'ignore' });
  for (const base of ['infodept', 'infodept_test'])
    spawnSync(bin('createdb'), ['-h', '127.0.0.1', '-p', port, '-U', 'infodept', base], { stdio: 'ignore' });
  console.log(`PostgreSQL local prêt sur 127.0.0.1:${port}`);
} else if (action === 'stop') {
  lancer('pg_ctl', ['-D', donnees, '-m', 'fast', '-w', 'stop']);
} else {
  console.log('Usage : node scripts/pg-local.mjs start|stop');
}
