import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { sql, type SQL } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import path from 'node:path';
import pg from 'pg';
import * as schema from './schema';

// Dates en texte « AAAA-MM-JJ » (aucun décalage de fuseau), nombres en `number`.
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1083, (v) => v.slice(0, 5));
pg.types.setTypeParser(1700, Number);
pg.types.setTypeParser(20, Number);

const global_ = globalThis as unknown as { __pool?: pg.Pool };
function creerPool() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL est absente : copiez .env.example vers .env');
  return new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 15, options: '-c timezone=Africa/Algiers' });
}
export const pool = (): pg.Pool => (global_.__pool ??= creerPool());

export type Base = NodePgDatabase<typeof schema>;
let instance: Base | undefined;
export const db = (): Base => (instance ??= drizzle(pool(), { schema, casing: 'snake_case' }));
/** Transaction ou connexion : les services acceptent l'une ou l'autre. */
export type Tx = Pick<Base, 'select' | 'insert' | 'update' | 'delete' | 'execute' | 'query'>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Ligne = Record<string, any>;
export async function lignes<T extends Ligne = Ligne>(tx: Tx, requete: SQL): Promise<T[]> {
  return (await tx.execute(requete)).rows as T[];
}
export async function ligne<T extends Ligne = Ligne>(tx: Tx, requete: SQL): Promise<T | undefined> {
  return (await lignes<T>(tx, requete))[0];
}
export const migrer = () => migrate(db(), { migrationsFolder: path.join(process.cwd(), 'drizzle') });
export { schema, sql };
