import path from 'node:path';
export const SERVEUR = process.env.PG_TEST_URL ?? 'postgres://infodept@127.0.0.1:5544';
export const MODELE = 'infodept_test';
export const FICHIERS = path.resolve('.donnees/test-fichiers');
export function configurer(base: string) {
  Object.assign(process.env, { DATABASE_URL: `${SERVEUR}/${base}`, CLE_FICHIERS: '11'.repeat(32), DOSSIER_FICHIERS: FICHIERS, URL_PUBLIQUE: 'http://localhost:3100', SMTP_HOTE: '', PORTAIL_DONNEES: '', SOFFICE_CHEMIN: '' });
}
