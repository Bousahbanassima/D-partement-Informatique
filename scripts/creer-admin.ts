/** Premier administrateur : npm run db:admin -- prenom.nom@exemple.dz "Nom" "Prénom" */
import { randomBytes } from 'node:crypto';
import { db, pool, schema as s } from '../src/server/db';
import { hacher } from '../src/server/noyau/auth';
const [email, nom, prenom] = process.argv.slice(2);
if (!email?.includes('@') || !nom || !prenom) { console.error('Usage : npm run db:admin -- courriel "Nom" "Prénom"'); process.exit(1); }
const mdp = randomBytes(12).toString('base64url');
const [u] = await db().insert(s.utilisateurs).values({ email: email.toLowerCase(), nom, prenom, motDePasse: await hacher(mdp) }).returning();
await db().insert(s.utilisateurRoles).values({ utilisateurId: u.id, role: 'admin' });
console.log(`Compte créé. Mot de passe provisoire, à changer dès la première connexion : ${mdp}`);
await pool().end();
