import { schema as s, type Tx } from '../db';

export type Contexte = { utilisateurId: number | null; ip: string };
export const journaliser = (tx: Tx, c: Contexte, action: string, entite: string, entiteId?: number | string | null, details?: unknown, confidentiel = false) =>
  tx.insert(s.audit).values({ utilisateurId: c.utilisateurId, ip: c.ip, action, entite, entiteId: entiteId == null ? null : String(entiteId), details: details ?? null, confidentiel });
