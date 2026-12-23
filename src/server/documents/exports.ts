/** Exports Excel et PDF aux couleurs de la charte SMQ (vert #176B3A, orange #E99A23). */
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import type { Ligne } from '../db';
import type { Colonne } from '../noyau/listes';
import { LIBELLES } from '../../partage/libelles';
import { JOURS } from '../services/edt-regles';
import { fr, moment } from './generer';

const VERT = '#176B3A', ORANGE = '#E99A23', CLAIR = '#F2F6F3', BORD = '#CFDAD2', TEXTE = '#263238';
const argb = (c: string) => 'FF' + c.slice(1);
export function afficher(v: unknown, type?: Colonne['type']): string {
  if (v === null || v === undefined || v === '') return '';
  if (type === 'date') return fr(String(v));
  if (type === 'moment') return moment(v as Date);
  if (type === 'bool') return v ? 'Oui' : 'Non';
  if (type === 'badge') return LIBELLES[String(v)] ?? String(v);
  if (type === 'nombre') return String(v).replace('.', ',');
  return String(v);
}
type Tableau = { titre: string; sousTitre: string; colonnes: Colonne[]; lignes: Ligne[] };

export async function excel({ titre, sousTitre, colonnes, lignes }: Tableau): Promise<Buffer> {
  const w = new ExcelJS.Workbook();
  w.creator = 'InfoDept';
  const f = w.addWorksheet(titre.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31), { views: [{ state: 'frozen', ySplit: 4 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToHeight: 0, paperSize: 9 } });
  f.addRow([titre]).font = { bold: true, size: 14, color: { argb: argb(VERT) } };
  f.addRow([sousTitre]).font = { size: 10, color: { argb: argb(TEXTE) } };
  f.addRow([]);
  const e = f.addRow(colonnes.map((c) => c.titre));
  e.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(VERT) } }; });
  for (const l of lignes) f.addRow(colonnes.map((c) => (c.type === 'nombre' && l[c.cle] !== null && l[c.cle] !== undefined ? Number(l[c.cle]) : c.type === 'date' && l[c.cle] ? new Date(l[c.cle] + 'T00:00:00Z') : afficher(l[c.cle], c.type))));
  colonnes.forEach((c, i) => {
    const col = f.getColumn(i + 1);
    col.width = Math.min(Math.max(c.titre.length + 4, ...lignes.slice(0, 300).map((l) => afficher(l[c.cle], c.type).length + 2)), 50);
    if (c.type === 'date') col.numFmt = 'dd/mm/yyyy';
  });
  f.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + lignes.length, column: colonnes.length } };
  return Buffer.from(await w.xlsx.writeBuffer());
}

const pdf = (dessiner: (d: PDFKit.PDFDocument) => void, paysage = true) => new Promise<Buffer>((ok, ko) => {
  const d = new PDFDocument({ size: 'A4', layout: paysage ? 'landscape' : 'portrait', margin: 36, bufferPages: true, info: { Title: 'InfoDept' } });
  const b: Buffer[] = [];
  d.on('data', (x) => b.push(x)).on('end', () => ok(Buffer.concat(b))).on('error', ko);
  dessiner(d);
  const { count } = d.bufferedPageRange();
  for (let i = 0; i < count; i++) { d.switchToPage(i); d.page.margins.bottom = 0; d.font('Helvetica').fontSize(8).fillColor(TEXTE).text(`Page ${i + 1} / ${count}`, 36, d.page.height - 26, { width: d.page.width - 72, align: 'center', lineBreak: false }); }
  d.end();
});
function entete(d: PDFKit.PDFDocument, titre: string, sousTitre: string) {
  const l = d.page.width - 72;
  d.rect(36, 30, l * 0.8, 3).fill(VERT).rect(36 + l * 0.8, 30, l * 0.2, 3).fill(ORANGE);
  d.fillColor(TEXTE).font('Helvetica').fontSize(8).text("Université Hassiba Benbouali de Chlef, FSEI, Département d'informatique", 36, 40, { width: l });
  d.fillColor(VERT).font('Helvetica-Bold').fontSize(14).text(titre, 36, 54, { width: l });
  d.fillColor(TEXTE).font('Helvetica').fontSize(8.5).text(sousTitre, { width: l });
  d.moveDown(0.8);
}
/** Les polices standard du PDF ne couvrent pas l'arabe : les caractères absents sont signalés par « ? ». */
const latin = (t: string) => t.replace(/[’‘]/g, "'").replace(/[^\u0000-\u00ff\u0152\u0153\u2013\u2014\u2026\u20ac]/g, '?');

export const tableauPdf = ({ titre, sousTitre, colonnes, lignes }: Tableau) => pdf((d) => {
  entete(d, titre, latin(sousTitre));
  const large = d.page.width - 72;
  d.font('Helvetica').fontSize(7.5);
  const poids = colonnes.map((c) => Math.min(Math.max(d.widthOfString(c.titre) * 1.15, ...lignes.slice(0, 200).map((l) => d.widthOfString(latin(afficher(l[c.cle], c.type))))), 190) + 10);
  const total = poids.reduce((a, b) => a + b, 0), larg = poids.map((p) => (p * large) / total);
  const rang = (cellules: string[], tete: boolean, pair: boolean) => {
    d.font(tete ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.5);
    const h = Math.max(...cellules.map((t, i) => d.heightOfString(t || ' ', { width: larg[i] - 8 }))) + 7;
    if (d.y + h > d.page.height - 44) { d.addPage(); d.y = 36; if (!tete) rang(colonnes.map((c) => c.titre), true, false); d.font('Helvetica').fontSize(7.5); }
    const y = d.y; let x = 36;
    cellules.forEach((t, i) => {
      d.rect(x, y, larg[i], h).fillAndStroke(tete ? VERT : pair ? CLAIR : '#FFFFFF', BORD);
      d.fillColor(tete ? '#FFFFFF' : TEXTE).text(t, x + 4, y + 4, { width: larg[i] - 8, align: colonnes[i].type === 'nombre' ? 'right' : 'left' });
      x += larg[i];
    });
    d.y = y + h;
  };
  d.lineWidth(0.5);
  rang(colonnes.map((c) => c.titre), true, false);
  lignes.forEach((l, i) => rang(colonnes.map((c) => latin(afficher(l[c.cle], c.type))), false, i % 2 === 1));
  if (!lignes.length) d.fillColor(TEXTE).text('Aucune donnée pour ces critères.', 36, d.y + 8);
});

type Grille = { titre: string; sousTitre: string; creneaux: Ligne[]; seances: Ligne[] };
const FOND: Record<string, string> = { COURS: '#DDE8F6', TD: '#FFF2CC', TP: '#E2EFD9' };
const libelle = (s: Ligne) => `${s.type} ${s.module}\n${s.promotion}${s.groupe ? ` ${s.groupe}` : ''}\n${s.enseignant}, ${s.salle}`;
const joursDe = (s: Ligne[]) => [0, 1, 2, 3, 4, 5].filter((j) => j > 0 || s.some((x) => x.jour === 0));
export const grillePdf = ({ titre, sousTitre, creneaux, seances }: Grille) => pdf((d) => {
  entete(d, titre, latin(sousTitre));
  const l0 = 56, l = (d.page.width - 72 - l0) / creneaux.length;
  d.lineWidth(0.5);
  const tete = () => {
    const y = d.y;
    d.rect(36, y, l0, 18).fillAndStroke(VERT, BORD);
    creneaux.forEach((c, i) => { d.rect(36 + l0 + i * l, y, l, 18).fillAndStroke(VERT, BORD); d.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8).text(`${c.debut} - ${c.fin}`, 36 + l0 + i * l, y + 5, { width: l, align: 'center' }); });
    d.y = y + 18;
  };
  tete();
  for (const j of joursDe(seances)) {
    d.font('Helvetica').fontSize(6.5);
    const cases = creneaux.map((c) => seances.filter((s) => s.jour === j && s.creneauId === c.id));
    const haut = (s: Ligne) => d.heightOfString(latin(libelle(s)), { width: l - 8 }) + 6;
    const h = Math.max(40, ...cases.map((c) => c.reduce((t, s) => t + haut(s) + 2, 2)));
    if (d.y + h > d.page.height - 44) { d.addPage(); d.y = 36; tete(); }
    const y = d.y;
    d.rect(36, y, l0, h).fillAndStroke(CLAIR, BORD); d.fillColor(VERT).font('Helvetica-Bold').fontSize(8).text(JOURS[j], 36, y + h / 2 - 4, { width: l0, align: 'center' });
    d.font('Helvetica').fontSize(6.5);
    cases.forEach((c, i) => {
      const x = 36 + l0 + i * l; let yy = y + 2;
      d.rect(x, y, l, h).stroke(BORD);
      for (const s of c) { const hh = haut(s); d.rect(x + 2, yy, l - 4, hh).fill(FOND[s.type]); d.fillColor(TEXTE).text(latin(libelle(s)), x + 4, yy + 3, { width: l - 8 }); yy += hh + 2; }
    });
    d.y = y + h;
  }
});
export async function grilleExcel({ titre, sousTitre, creneaux, seances }: Grille): Promise<Buffer> {
  const w = new ExcelJS.Workbook(); w.creator = 'InfoDept';
  const f = w.addWorksheet('Emploi du temps', { pageSetup: { orientation: 'landscape', fitToPage: true, fitToHeight: 0, paperSize: 9 } });
  f.addRow([titre]).font = { bold: true, size: 14, color: { argb: argb(VERT) } };
  f.addRow([sousTitre]); f.addRow([]);
  const bord = { style: 'thin' as const, color: { argb: argb(BORD) } }, cadre = { top: bord, left: bord, bottom: bord, right: bord };
  f.addRow(['Jour', ...creneaux.map((c) => `${c.debut}-${c.fin}`)]).eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(VERT) } }; c.alignment = { horizontal: 'center' }; c.border = cadre; });
  for (const j of joursDe(seances)) {
    // Une ligne par séance simultanée, afin que chaque cellule garde la couleur de son type.
    const cases = creneaux.map((c) => seances.filter((s) => s.jour === j && s.creneauId === c.id)), n = Math.max(1, ...cases.map((c) => c.length)), debut = f.rowCount + 1;
    for (let k = 0; k < n; k++) {
      const r = f.addRow([JOURS[j], ...cases.map((c) => (c[k] ? libelle(c[k]) : ''))]);
      r.height = 52;
      r.eachCell({ includeEmpty: true }, (c, i) => { c.alignment = { wrapText: true, vertical: 'middle', horizontal: i === 1 ? 'center' : 'left' }; c.border = cadre; const s = i > 1 ? cases[i - 2][k] : null; if (s) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(FOND[s.type]) } }; });
    }
    if (n > 1) f.mergeCells(debut, 1, debut + n - 1, 1);
  }
  f.getColumn(1).width = 13; creneaux.forEach((_, i) => { f.getColumn(i + 2).width = 34; });
  return Buffer.from(await w.xlsx.writeBuffer());
}
