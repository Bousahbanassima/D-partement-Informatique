/** npm run docs:generer : documentation tirée du code (API, matrice des droits, schéma), sans connexion à la base. */
import fs from 'node:fs/promises';
import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
process.env.DATABASE_URL ??= 'postgres://documentation@127.0.0.1/aucune';
const { ROUTES } = await import('../src/server');
const { openapi } = await import('../src/server/routes/rapports');
const { LISTES } = await import('../src/server/noyau/listes');
const { PERMISSIONS, ROLES } = await import('../src/server/noyau/permissions');
const { schema } = await import('../src/server/db');

const cellule = (t: string) => t.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const droits = (p: string | readonly string[]) => [p].flat().map((x) => (x === 'public' ? 'public' : x === 'connecte' ? 'tout compte connecté' : `\`${x}\``)).join(', ');
const ecrire = (f: string, t: string) => fs.writeFile(`docs/${f}`, t.trimEnd() + '\n');
const ENTETE = '<!-- Fichier généré par `npm run docs:generer` : ne pas modifier à la main. -->\n\n';

const parModule = Map.groupBy([...ROUTES], (r) => r.chemin.split('/')[1].replace(/\.json$/, ''));
await ecrire('API.md', `${ENTETE}# API REST

Toutes les routes sont sous \`/api\`. La description complète au format OpenAPI 3.1 est dans [openapi.json](openapi.json), et servie par l'application sur \`/api/openapi.json\`.

- **Session** : cookie \`infodept_session\` (HttpOnly, SameSite=Lax, Secure en HTTPS), obtenu par \`POST /api/connexion\`.
- **Écritures** : l'en-tête \`Origin\` doit correspondre à \`URL_PUBLIQUE\` (protection CSRF).
- **Réponses d'erreur** : \`{ "erreur": "…", "champs": { … } }\`. 401 non connecté, 403 droit insuffisant, 404 introuvable ou masqué, 409 conflit ou règle métier, 413 envoi trop volumineux, 422 saisie invalide.
- **Formulaire** : les routes marquées ◆ attendent \`multipart/form-data\` (8 Mo au maximum par pièce).

${ROUTES.length} routes et ${Object.keys(LISTES).length} listes.

## Listes

Lecture : \`GET /api/listes/{nom}\`. Export : \`GET /api/listes/{nom}/export/{xlsx|pdf}\`. Paramètres communs : \`q\` (recherche), \`page\`, \`taille\`, \`tri\`, \`sens\`, \`du\`, \`au\`, et les filtres ci-dessous.

| Nom | Contenu | Droits | Filtres |
|---|---|---|---|
${Object.entries(LISTES).map(([n, l]) => `| \`${n}\` | ${cellule(l.titre)} | ${droits(l.perm)} | ${(l.filtres ?? []).map((f) => `\`${f}\``).join(', ')} |`).join('\n')}

${[...parModule].sort(([a], [b]) => a.localeCompare(b)).map(([m, l]) => `## ${m}\n\n| Méthode | Chemin | Rôle de la route | Droits |\n|---|---|---|---|\n${l.map((r) => `| ${r.methode.toUpperCase()} | \`${r.chemin}\`${r.formulaire ? ' ◆' : ''} | ${cellule(r.resume)} | ${droits(r.perm)} |`).join('\n')}`).join('\n\n')}
`);
await ecrire('openapi.json', JSON.stringify(openapi(), null, 1));

const roles = Object.keys(ROLES) as (keyof typeof ROLES)[];
await ecrire('MATRICE-PERMISSIONS.md', `${ENTETE}# Matrice des rôles et permissions

État livré. L'administrateur peut la modifier dans **Rôles et permissions** ; chaque changement est journalisé et le chef du département en est averti. Les droits disciplinaires et l'accès aux motifs confidentiels ne peuvent pas être accordés au rôle d'administrateur système.

Un droit ne suffit pas toujours : un enseignant ne voit que ses séances et ses groupes, un responsable de filière ne gère que sa spécialité, un membre du conseil ne voit que les dossiers qui lui sont attribués. Ces limites sont appliquées par le serveur.

${roles.map((r) => `- **${ROLES[r][0]}** : ${ROLES[r][1]}`).join('\n')}

| Permission | Code | ${roles.map((r) => ROLES[r][0]).join(' | ')} |
|---|---|${roles.map(() => ':-:').join('|')}|
${PERMISSIONS.map((p) => `| ${cellule(p.libelle)} | \`${p.code}\` | ${roles.map((r) => (p.roles.includes(r) ? '✔' : '')).join(' | ')} |`).join('\n')}
`);

const tables = (Object.values(schema) as unknown[]).filter((t): t is PgTable => is(t, PgTable)).map(getTableConfig);
const sql = (c: string) => c.replace(/[A-Z]/g, (l) => '_' + l.toLowerCase());
const liens = tables.flatMap((t) => t.foreignKeys.map((f) => { const r = f.reference(); return { de: t.name, vers: getTableConfig(r.foreignTable).name, par: r.columns.map((c) => sql(c.name)).join(', ') }; }));
await ecrire('SCHEMA-BASE.md', `${ENTETE}# Schéma de la base de données

PostgreSQL, ${tables.length} tables. La source de vérité est \`src/server/db/schema.ts\` ; les migrations SQL sont dans \`drizzle/\`. La migration \`0001\` ajoute les vues \`v_promotions\` et \`v_seances\`, ainsi que le déclencheur qui interdit de modifier ou de supprimer une ligne du journal d'audit.

## Relations principales

\`\`\`mermaid
erDiagram
${[...new Set(liens.filter((l) => !['utilisateurs', 'fichiers'].includes(l.vers) && l.de !== l.vers).map((l) => `  ${l.vers} ||--o{ ${l.de} : ""`))].join('\n')}
\`\`\`

Les liens vers \`utilisateurs\` (auteur d'une action) et \`fichiers\` (pièces jointes) sont omis du schéma pour le garder lisible ; ils figurent dans les tableaux.

## Tables

${tables.sort((a, b) => a.name.localeCompare(b.name)).map((t) => `### ${t.name}\n\n| Colonne | Type | Obligatoire | Référence |\n|---|---|:-:|---|\n${t.columns.map((c) => `| \`${sql(c.name)}\` | ${c.getSQLType()} | ${c.notNull ? 'oui' : ''} | ${liens.filter((l) => l.de === t.name && l.par === sql(c.name)).map((l) => l.vers).join(', ')} |`).join('\n')}`).join('\n\n')}
`);
console.log(`docs/ : ${ROUTES.length} routes, ${PERMISSIONS.length} permissions, ${tables.length} tables.`);
process.exit(0);
