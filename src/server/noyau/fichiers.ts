/** Pièces jointes : contrôle du contenu réel, chiffrement AES-256-GCM, aucun lien public. */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { schema as s, type Tx } from '../db';
import { exiger, invalide } from './erreurs';

const cle = () => {
  const c = Buffer.from(process.env.CLE_FICHIERS ?? '', 'hex');
  if (c.length !== 32) throw new Error('CLE_FICHIERS doit contenir 64 caractères hexadécimaux.');
  return c;
};
const dossier = () => path.resolve(/*turbopackIgnore: true*/ process.env.DOSSIER_FICHIERS || '.donnees/fichiers');
const chemin = (id: string) => path.join(/*turbopackIgnore: true*/ dossier(), id.slice(0, 2), id);

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Le type est déduit des premiers octets, jamais de l'extension ni de l'en-tête envoyé. */
export function typeReel(o: Buffer, nom = ''): string | null {
  if (o.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (o.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return 'image/jpeg';
  if (o.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 3, 4]))) {
    if (o.includes('word/document.xml')) return DOCX;
    if (o.includes('xl/workbook.xml')) return /\.xlsx$/i.test(nom) || !nom ? XLSX : null;
  }
  return null;
}
export const PIECES = ['application/pdf', 'image/png', 'image/jpeg'];
export const BUREAUTIQUE = [...PIECES, DOCX, XLSX];
export const TAILLE_MAX = 8 * 1024 * 1024;

export async function enregistrerOctets(tx: Tx, octets: Buffer, nom: string, contexte: string, par: number | null, autorises = PIECES) {
  if (!octets.length) throw invalide('Le fichier est vide.');
  if (octets.length > TAILLE_MAX) throw invalide('Le fichier dépasse 8 Mo.');
  const mime = typeReel(octets, nom);
  if (!mime || !autorises.includes(mime)) throw invalide(autorises === PIECES ? 'Seuls les fichiers PDF, PNG et JPEG sont acceptés.' : 'Format de fichier non accepté.');
  const [f] = await tx.insert(s.fichiers).values({
    nom: path.basename(nom).replace(/[\u0000-\u001f"\\/<>|:*?]/g, '_').slice(0, 150) || 'document', mime, taille: octets.length,
    sha256: createHash('sha256').update(octets).digest('hex'), contexte, deposePar: par,
  }).returning();
  const iv = randomBytes(12);
  const chiffre = createCipheriv('aes-256-gcm', cle(), iv).setAAD(Buffer.from(f.id));
  const corps = Buffer.concat([chiffre.update(octets), chiffre.final()]);
  await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(chemin(f.id)), { recursive: true });
  await fs.writeFile(/*turbopackIgnore: true*/ chemin(f.id), Buffer.concat([iv, chiffre.getAuthTag(), corps]), { flag: 'wx' });
  return f;
}
export async function enregistrerFichier(tx: Tx, f: unknown, contexte: string, par: number, autorises = PIECES) {
  if (!(f instanceof File) || !f.size) return null;
  if (f.size > TAILLE_MAX) throw invalide('Le fichier dépasse 8 Mo.');
  return enregistrerOctets(tx, Buffer.from(await f.arrayBuffer()), f.name, contexte, par, autorises);
}
export async function lireFichier(tx: Tx, id: string) {
  const [f] = await tx.select().from(s.fichiers).where(eq(s.fichiers.id, id));
  exiger(f, 'Fichier');
  const brut = await fs.readFile(/*turbopackIgnore: true*/ chemin(id));
  const d = createDecipheriv('aes-256-gcm', cle(), brut.subarray(0, 12)).setAAD(Buffer.from(id)).setAuthTag(brut.subarray(12, 28));
  return { ...f, octets: Buffer.concat([d.update(brut.subarray(28)), d.final()]) };
}
export function reponseFichier(octets: Buffer | Uint8Array, nom: string, mime: string) {
  const ascii = nom.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '_');
  return new Response(new Uint8Array(octets), {
    headers: {
      'Content-Type': mime, 'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nom)}`,
      'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'no-store',
    },
  });
}
