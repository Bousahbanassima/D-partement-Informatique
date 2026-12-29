// npm run partager : ouvre l'application compilée aux ordinateurs du réseau local, pour un essai avec les données fictives.
// L'adresse du poste est relue à chaque lancement (elle peut changer) et remplace URL_PUBLIQUE pour ce processus seulement.
import { spawn, spawnSync } from 'node:child_process';
import dgram from 'node:dgram';
import path from 'node:path';

const racine = path.resolve(import.meta.dirname, '..');
// Un socket UDP « connecté » indique l'interface de sortie sans envoyer de paquet : les cartes virtuelles sont ainsi ignorées.
const adresse = process.argv[2] ?? await new Promise((ok, ko) => {
  const s = dgram.createSocket('udp4').on('error', ko);
  s.connect(53, '192.0.2.1', () => { ok(s.address().address); s.close(); });
}).catch(() => null);
if (!adresse) { console.error("Aucun réseau détecté. Connectez le poste, ou indiquez l'adresse : npm run partager -- 192.168.1.10"); process.exit(1); }

const base = spawnSync(process.execPath, [path.join(racine, 'scripts/pg-local.mjs'), 'start'], { stdio: 'inherit' });
if (base.status !== 0) process.exit(base.status ?? 1);

const url = `http://${adresse}:3100`;
console.log(`\nAdresse à donner et à utiliser aussi sur ce poste : ${url}\nCtrl+C pour arrêter le partage.\n`);
const app = spawn(process.execPath, [path.join(racine, 'node_modules/next/dist/bin/next'), 'start', '-p', '3100'], { cwd: racine, stdio: 'inherit', env: { ...process.env, URL_PUBLIQUE: url } });
app.on('exit', (code) => process.exit(code ?? 0));
