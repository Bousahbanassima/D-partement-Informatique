import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { db, ligne, schema as s, type Tx } from '../db';
import type { Permission, Role } from './permissions';

export type Utilisateur = {
  id: number; email: string; nom: string; prenom: string; doitChangerMdp: boolean;
  etudiantId: number | null; enseignantId: number | null; roles: Role[]; permissions: Permission[];
};
export const peut = (u: Utilisateur, ...p: Permission[]) => p.some((x) => u.permissions.includes(x));

// scrypt : N = 2^16, r = 8, p = 1, soit 64 Mio par calcul. Les paramètres voyagent avec l'empreinte.
const N = 2 ** 16;
const calculer = (mdp: string, sel: Buffer, n: number) =>
  new Promise<Buffer>((ok, ko) => scrypt(mdp.normalize('NFKC'), sel, 32, { N: n, r: 8, p: 1, maxmem: 256 * n * 8 }, (e, k) => (e ? ko(e) : ok(k))));
export async function hacher(mdp: string) {
  const sel = randomBytes(16);
  return `scrypt$${N}$${sel.toString('base64')}$${(await calculer(mdp, sel, N)).toString('base64')}`;
}
export async function verifier(mdp: string, empreinte: string) {
  const [, n, sel, attendu] = empreinte.split('$');
  const calcule = await calculer(mdp, Buffer.from(sel, 'base64'), Number(n));
  return timingSafeEqual(calcule, Buffer.from(attendu, 'base64'));
}
/** Empreinte factice : un compte inexistant coûte le même temps qu'un mot de passe faux. */
export const EMPREINTE_LEURRE = `scrypt$${N}$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(32).toString('base64')}`;

export function verifierRobustesse(mdp: string): string | null {
  if (mdp.length < 12) return 'Le mot de passe doit contenir au moins 12 caractères.';
  if (mdp.length > 200) return 'Le mot de passe est trop long.';
  if (new Set(mdp).size < 6) return 'Le mot de passe est trop répétitif.';
  return null;
}

export const COOKIE = 'infodept_session';
const INACTIVITE_MIN = 60;
const DUREE_MAX_H = 12;
const empreinte = (jeton: string) => createHash('sha256').update(jeton).digest('hex');

export async function ouvrirSession(tx: Tx, utilisateurId: number, ip: string, agent: string) {
  const jeton = randomBytes(32).toString('base64url');
  await tx.insert(s.sessions).values({ empreinte: empreinte(jeton), utilisateurId, ip, agent: agent.slice(0, 200), expireLe: sql`now() + ${DUREE_MAX_H + ' hours'}::interval` as never });
  return jeton;
}
export const fermerSession = (tx: Tx, jeton: string) => tx.delete(s.sessions).where(eq(s.sessions.empreinte, empreinte(jeton)));

export async function lireSession(jeton: string | undefined): Promise<Utilisateur | null> {
  if (!jeton) return null;
  const e = empreinte(jeton);
  const u = await ligne(db(), sql`
    with vue as (
      update sessions set vue_le = now() where empreinte = ${e} and expire_le > now() and vue_le > now() - ${INACTIVITE_MIN + ' minutes'}::interval returning utilisateur_id
    )
    select u.id, u.email, u.nom, u.prenom, u.doit_changer_mdp as "doitChangerMdp", u.etudiant_id as "etudiantId", u.enseignant_id as "enseignantId",
      coalesce((select array_agg(role order by role) from utilisateur_roles where utilisateur_id = u.id), '{}') as roles,
      coalesce((select array_agg(distinct rp.permission) from utilisateur_roles ur join role_permissions rp on rp.role = ur.role where ur.utilisateur_id = u.id), '{}') as permissions
    from vue join utilisateurs u on u.id = vue.utilisateur_id where u.actif`);
  return (u as Utilisateur) ?? null;
}
