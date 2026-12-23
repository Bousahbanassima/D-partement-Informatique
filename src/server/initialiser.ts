/** Installation et mise à niveau : migrations, rôles, permissions et paramètres. Réexécutable sans risque. */
import { db, lignes, migrer, schema as s, sql } from './db';
import { PARAMETRES } from './noyau/parametres';
import { PERMISSIONS, ROLES } from './noyau/permissions';

export async function initialiser() {
  await migrer();
  await db().transaction(async (tx) => {
    const connues = new Set((await lignes(tx, sql`select code from permissions`)).map((p) => p.code as string));
    for (const [code, [libelle, description]] of Object.entries(ROLES)) await tx.insert(s.roles).values({ code, libelle, description }).onConflictDoUpdate({ target: s.roles.code, set: { libelle, description } });
    for (const { code, module, libelle, roles } of PERMISSIONS) {
      await tx.insert(s.permissions).values({ code, module, libelle }).onConflictDoUpdate({ target: s.permissions.code, set: { module, libelle } });
      // Seule une permission nouvelle est attribuée : la matrice modifiée dans l'application est respectée.
      if (!connues.has(code)) await tx.insert(s.rolePermissions).values(roles.map((role) => ({ role, permission: code })));
    }
    for (const [cle, p] of Object.entries(PARAMETRES) as [string, { valeur: unknown; libelle: string; description?: string; reglementaire?: boolean }][]) {
      const x = { libelle: p.libelle, description: p.description ?? '', reglementaire: !!p.reglementaire };
      // JSON.stringify : un paramètre sans valeur s'enregistre comme le « null » de JSON, et non comme un NULL de SQL.
      await tx.insert(s.parametres).values({ cle, valeur: sql`${JSON.stringify(p.valeur)}::jsonb`, ...x }).onConflictDoUpdate({ target: s.parametres.cle, set: x });
    }
  });
}
