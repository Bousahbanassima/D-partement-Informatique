/**
 * Liaison avec le portail étudiant existant (portail-etudiants-info), en lecture seule :
 * sa base SQLite est ouverte en `readOnly`, rien n'y est jamais écrit.
 * Le code de suivi du portail sert de clé : relancer l'import ne crée aucun doublon.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { ligne, lignes, schema as s } from '../db';
import { route } from '../noyau/api';
import { conflit } from '../noyau/erreurs';
import { enregistrerOctets, TAILLE_MAX, typeReel, PIECES } from '../noyau/fichiers';
import { avecPermission, notifier } from '../noyau/notifications';
import { creerJustificatif } from './absences';

const STATUTS: Record<string, 'recue' | 'en_cours' | 'prete' | 'refusee'> = { recue: 'recue', en_traitement: 'en_cours', prete: 'prete', refusee: 'refusee' };
const TYPES = ['inscription', 'bonne_conduite', 'moi'];
const MOTIFS: Record<string, string> = { maladie: 'Maladie', medical: 'Raison médicale', familial: 'Raison familiale' };
const iso = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

route('get', '/portail', { perm: 'portail.synchroniser', resume: 'État de la liaison avec le portail étudiant' }, async ({ tx }) => ({
  configure: !!process.env.PORTAIL_DONNEES,
  dernier: await ligne(tx, sql`select le, details from audit where action = 'synchronise' and entite = 'portail' order by id desc limit 1`),
}));
route('post', '/portail/synchroniser', { perm: 'portail.synchroniser', resume: 'Importer les nouvelles demandes et les justificatifs du portail étudiant' }, async ({ tx, u, audit }) => {
  const dossier = process.env.PORTAIL_DONNEES;
  if (!dossier) throw conflit('La liaison n’est pas configurée : renseignez PORTAIL_DONNEES sur le serveur.');
  const base = path.join(/*turbopackIgnore: true*/ dossier, 'portail.db');
  await fs.access(base).catch(() => { throw conflit('La base du portail est introuvable à l’emplacement configuré.'); });
  const { DatabaseSync } = await import('node:sqlite');
  const p = new DatabaseSync(base, { readOnly: true });
  let source: Record<string, unknown>[];
  try { source = p.prepare('select code, type, statut, matricule, payload, hors_delai, fichier, fichier_nom, created_at from demandes where code is not null order by id').all() as never; } finally { p.close(); }

  const connus = new Set((await lignes(tx, sql`select code from demandes union select code_portail from justificatifs where code_portail is not null`)).map((x) => x.code as string));
  const etudiants = new Map((await lignes(tx, sql`select id, matricule from etudiants`)).map((e) => [e.matricule as string, e.id as number]));
  const bilan = { demandes: 0, justificatifs: 0, dejaImportes: 0, matriculesInconnus: 0, piecesIllisibles: 0, ignores: 0 };
  for (const d of source) {
    const code = String(d.code);
    if (connus.has(code)) { bilan.dejaImportes++; continue; }
    const etudiantId = etudiants.get(String(d.matricule));
    if (!etudiantId) { bilan.matriculesInconnus++; continue; }
    let x: Record<string, unknown> = {};
    try { x = JSON.parse(String(d.payload)); } catch { bilan.ignores++; continue; }
    if (TYPES.includes(String(d.type))) {
      await tx.insert(s.demandes).values({ code, etudiantId, type: String(d.type), precisions: typeof x.motif === 'string' ? x.motif.slice(0, 1000) : null, statut: STATUTS[String(d.statut)] ?? 'recue', source: 'portail', creeLe: new Date(String(d.created_at)) });
      bilan.demandes++;
    } else if (String(d.type).startsWith('justificatif')) {
      const du = iso(x.date_debut), au = iso(x.date_fin) ?? du;
      if (!du || !au || au < du) { bilan.ignores++; continue; }
      let fichierId: string | null = null;
      if (d.fichier) {
        // Seul le nom de base est utilisé : la lecture reste confinée au dossier des pièces du portail.
        const octets = await fs.readFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dossier, 'uploads', path.basename(String(d.fichier)))).catch(() => null);
        if (octets && octets.length <= TAILLE_MAX && PIECES.includes(typeReel(octets) ?? '')) fichierId = (await enregistrerOctets(tx, octets, String(d.fichier_nom ?? 'justificatif'), 'justificatif', u.id)).id;
        else bilan.piecesIllisibles++;
      }
      const motif = String(x.motif ?? 'Non précisé');
      await creerJustificatif(tx, { etudiantId, du, au, motif: MOTIFS[motif] ?? motif, commentaire: typeof x.precision === 'string' ? x.precision || null : null, fichierId, codePortail: code, horsDelai: !!d.hors_delai, par: u.id });
      bilan.justificatifs++;
    } else bilan.ignores++;
  }
  await audit('synchronise', 'portail', null, bilan);
  if (bilan.demandes) await notifier(tx, await avecPermission(tx, 'demandes.traiter'), { type: 'demande', titre: `${bilan.demandes} demande(s) importée(s) du portail étudiant`, lien: '/demandes' });
  return bilan;
});
