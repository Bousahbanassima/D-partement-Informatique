/** Données de démonstration. `--reinitialiser` vide d'abord la base : refusé en production et hors du poste local. */
import { db, pool, sql } from '../src/server/db';
import { initialiser } from '../src/server/initialiser';
import { semer } from './seed-donnees';
if (process.env.NODE_ENV === 'production') { console.error('Refusé : les données de démonstration ne vont jamais en production.'); process.exit(1); }
// NODE_ENV n'est pas toujours défini dans le terminal d'un serveur : l'accord doit être écrit dans .env, et le site rester local.
if (process.env.DEMO_AUTORISEE !== 'oui' || !['localhost', '127.0.0.1'].includes(new URL(process.env.URL_PUBLIQUE ?? 'http://localhost:3100').hostname)) {
  console.error('Refusé : les données de démonstration exigent DEMO_AUTORISEE=oui dans .env et une URL_PUBLIQUE locale. À ne jamais activer sur un serveur réel.'); process.exit(1);
}
if (process.argv.includes('--reinitialiser')) {
  const h = new URL(process.env.DATABASE_URL!).hostname;
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(h)) { console.error('Refusé : la réinitialisation est réservée à une base locale.'); process.exit(1); }
  await db().execute(sql`drop schema public cascade`); await db().execute(sql`create schema public`); await db().execute(sql`drop schema if exists drizzle cascade`);
}
await initialiser();
console.log('Données fictives créées :', await semer());
console.log('Comptes de test : voir docs/COMPTES-DE-TEST.md');
await pool().end();
