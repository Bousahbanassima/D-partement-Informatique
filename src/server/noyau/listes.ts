/**
 * Listes : une définition unique sert l'écran, la recherche, les filtres, le tri et les exports.
 * Un export ne peut donc jamais contenir plus que ce que l'utilisateur voit à l'écran.
 */
import { sql, type SQL } from 'drizzle-orm';
import { lignes, type Ligne, type Tx } from '../db';
import { peut, type Utilisateur } from './auth';
import { introuvable, refus } from './erreurs';
import type { Permission } from './permissions';

export type Colonne = { cle: string; titre: string; type?: 'texte' | 'nombre' | 'date' | 'moment' | 'bool' | 'badge'; masquee?: boolean };
export type Liste = {
  titre: string; perm: Permission[]; permExport?: Permission; colonnes: Colonne[]; recherche: string[];
  /** Filtres d'égalité admis (colonnes de la requête). `date` active en plus les bornes `du` et `au`. */
  filtres?: string[]; date?: string; tri: string; sens?: 'asc' | 'desc';
  base: (u: Utilisateur, q: Record<string, string>) => SQL;
};
export const LISTES: Record<string, Liste> = {};
export const definir = (nom: string, l: Liste) => { LISTES[nom] = l; };

/** « statut:badge:Statut » → colonne. Un « - » final masque la colonne à l'écran et dans les exports. */
export const cols = (...defs: string[]): Colonne[] => defs.map((d) => {
  const [cle, type, titre] = d.split(':');
  return { cle, type: (type || 'texte') as Colonne['type'], titre: titre ?? cle, masquee: titre === undefined };
});

export function trouverListe(nom: string, u: Utilisateur) {
  const l = Object.hasOwn(LISTES, nom) ? LISTES[nom] : undefined;
  if (!l) throw introuvable('Liste');
  if (!peut(u, ...l.perm)) throw refus();
  return l;
}

const echapper = (t: string) => t.replace(/[\\%_]/g, '\\$&');

export async function charger(tx: Tx, l: Liste, u: Utilisateur, q: Record<string, string>, tout = false): Promise<{ lignes: Ligne[]; total: number }> {
  const cond: SQL[] = [];
  for (const mot of (q.q ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 6)) {
    const motif = `%${echapper(mot)}%`;
    cond.push(sql`(${sql.join(l.recherche.map((c) => sql`unaccent(coalesce(t.${sql.identifier(c)}::text, '')) ilike unaccent(${motif})`), sql` or `)})`);
  }
  for (const f of l.filtres ?? []) if (q[f]) cond.push(sql`t.${sql.identifier(f)}::text = ${q[f]}`);
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (l.date && iso.test(q.du ?? '')) cond.push(sql`t.${sql.identifier(l.date)}::date >= ${q.du}::date`);
  if (l.date && iso.test(q.au ?? '')) cond.push(sql`t.${sql.identifier(l.date)}::date <= ${q.au}::date`);
  const triable = l.colonnes.some((c) => c.cle === q.tri);
  const tri = triable ? q.tri : l.tri;
  const desc = (triable ? q.sens : l.sens) === 'desc';
  const taille = tout ? 20000 : Math.min(Math.max(Number(q.taille) || 25, 1), 200);
  const page = tout ? 1 : Math.max(Math.trunc(Number(q.page)) || 1, 1);
  const r = await lignes(tx, sql`
    select t.*, count(*) over() as "__total" from (${l.base(u, q)}) t
    ${cond.length ? sql`where ${sql.join(cond, sql` and `)}` : sql``}
    order by t.${sql.identifier(tri)} ${desc ? sql`desc nulls last` : sql`asc nulls last`}, 1
    limit ${taille} offset ${(page - 1) * taille}`);
  return { total: r[0]?.__total ?? 0, lignes: r.map(({ __total, ...x }) => x) };
}
