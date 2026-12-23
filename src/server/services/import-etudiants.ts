import ExcelJS from 'exceljs';
import { sql } from 'drizzle-orm';
import { lignes, type Tx } from '../db';
import { invalide } from '../noyau/erreurs';

export type LigneImport = { numero: number; matricule: string; nom: string; prenom: string; dateNaissance: string | null; lieuNaissance: string | null; email: string | null; groupe: string | null; erreurs: string[]; avertissements: string[]; etat: 'nouveau' | 'existant' | 'erreur' };
const norme = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const ENTETES: Record<string, string[]> = {
  matricule: ['matricule', 'nmatricule', 'numeromatricule', 'numinscription', 'numerodinscription'],
  nom: ['nom', 'nometudiant', 'nomdefamille'], prenom: ['prenom', 'prenoms'],
  dateNaissance: ['datenaissance', 'datedenaissance', 'neele', 'nele'], lieuNaissance: ['lieunaissance', 'lieudenaissance'],
  email: ['email', 'mail', 'courriel', 'emailinstitutionnel'], groupe: ['groupe', 'grp', 'td', 'groupetd'],
};
/** CSV : séparateur « ; », « , » ou tabulation, guillemets doublés acceptés. */
export function lireCsv(texte: string): string[][] {
  const t = texte.replace(/^\ufeff/, '');
  const entete = t.slice(0, t.search(/\r?\n|$/));
  const sep = [';', '\t', ','].sort((a, b) => entete.split(b).length - entete.split(a).length)[0];
  const r: string[][] = [];
  let ligne: string[] = [], champ = '', cite = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (cite) { if (c === '"') { if (t[i + 1] === '"') { champ += '"'; i++; } else cite = false; } else champ += c; }
    else if (c === '"' && !champ) cite = true;
    else if (c === sep) { ligne.push(champ); champ = ''; }
    else if (c === '\n') { ligne.push(champ.replace(/\r$/, '')); r.push(ligne); ligne = []; champ = ''; }
    else champ += c;
  }
  if (champ || ligne.length) { ligne.push(champ); r.push(ligne); }
  return r;
}
function dateIso(v: string): string | null | undefined {
  if (!v) return null;
  const m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  const iso = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '';
  const d = new Date(iso + 'T00:00:00Z');
  return iso && !Number.isNaN(+d) && d.toISOString().slice(0, 10) === iso ? iso : undefined;
}
async function lireTableau(octets: Buffer, nom: string): Promise<string[][]> {
  if (!/\.xlsx$/i.test(nom)) {
    const utf8 = octets.toString('utf8');
    return lireCsv(utf8.includes('\ufffd') ? new TextDecoder('windows-1252').decode(octets) : utf8);
  }
  const w = new ExcelJS.Workbook();
  await w.xlsx.load(octets as never).catch(() => { throw invalide('Ce classeur Excel est illisible.'); });
  const r: string[][] = [];
  w.worksheets[0]?.eachRow({ includeEmpty: true }, (l) => {
    r.push(Array.from({ length: l.cellCount }, (_, i) => {
      const v = l.getCell(i + 1).value;
      return v instanceof Date ? v.toISOString().slice(0, 10) : String(l.getCell(i + 1).text ?? '').trim();
    }));
  });
  return r;
}

/** Analyse sans rien enregistrer : l'utilisateur voit le résultat ligne par ligne avant de confirmer. */
export async function analyserImport(tx: Tx, octets: Buffer, nom: string, promotionId: number) {
  const tableau = await lireTableau(octets, nom);
  const index = tableau.findIndex((l) => { const n = l.map(norme); return ENTETES.matricule.some((e) => n.includes(e)) && ENTETES.nom.some((e) => n.includes(e)); });
  if (index < 0) throw invalide('Colonnes « Matricule » et « Nom » introuvables. Vérifiez la ligne d’en-tête.');
  const entete = tableau[index].map(norme);
  const col = Object.fromEntries(Object.entries(ENTETES).map(([k, v]) => [k, entete.findIndex((e) => v.includes(e))]));
  if (col.prenom < 0) throw invalide('Colonne « Prénom » introuvable.');
  const donnees = tableau.slice(index + 1).filter((l) => l.some((c) => c?.trim()));
  if (donnees.length > 3000) throw invalide('Le fichier dépasse 3 000 lignes.');
  const existants = new Map((await lignes(tx, sql`select e.matricule, e.archive_le is not null as archive, i.promotion_id, i.groupe_id, v.libelle as promotion from etudiants e
    left join inscriptions i on i.etudiant_id = e.id and i.annee_id = (select annee_id from promotions where id = ${promotionId}) left join v_promotions v on v.id = i.promotion_id`)).map((l) => [l.matricule as string, l]));
  const places = new Map((await lignes(tx, sql`select g.id, g.capacite - (select count(*) from inscriptions i where i.groupe_id = g.id and i.statut in ('inscrit','redoublant')) as n from groupes g where g.promotion_id = ${promotionId}`)).map((g) => [g.id as number, Number(g.n)]));
  const groupes = new Map((await lignes(tx, sql`select id, code from groupes where promotion_id = ${promotionId} and archive_le is null`)).map((g) => [norme(g.code), g.id as number]));
  const homonymes = new Map((await lignes(tx, sql`select matricule, nom, prenom, date_naissance as d from etudiants where date_naissance is not null`)).map((e) => [`${norme(e.nom)}|${norme(e.prenom)}|${e.d}`, e.matricule]));
  const vus = new Set<string>();
  const resultat = donnees.map((l, i): LigneImport & { groupeId: number | null } => {
    const v = (k: string) => (col[k] >= 0 ? (l[col[k]] ?? '').trim() : '');
    const erreurs: string[] = [];
    const matricule = v('matricule').replace(/\s/g, '');
    if (!/^[\w/-]{4,30}$/.test(matricule)) erreurs.push('Matricule absent ou invalide');
    if (vus.has(matricule)) erreurs.push('Matricule en double dans le fichier');
    vus.add(matricule);
    if (!v('nom') || !v('prenom')) erreurs.push('Nom ou prénom manquant');
    const date = dateIso(v('dateNaissance'));
    if (date === undefined) erreurs.push('Date de naissance invalide');
    const email = v('email') || null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) erreurs.push('Courriel invalide');
    const groupe = v('groupe') || null;
    const groupeId = groupe ? (groupes.get(norme(groupe)) ?? null) : null;
    if (groupe && !groupeId) erreurs.push(`Groupe « ${groupe} » inconnu dans cette promotion`);
    const autre = date ? homonymes.get(`${norme(v('nom'))}|${norme(v('prenom'))}|${date}`) : undefined;
    if (autre && autre !== matricule) erreurs.push(`Même identité que le matricule ${autre}`);
    const connu = existants.get(matricule), avertissements: string[] = [];
    if (connu?.archive) avertissements.push('Dossier archivé : il sera restauré');
    if (connu?.promotion_id && connu.promotion_id !== promotionId) avertissements.push(`Quittera la promotion ${connu.promotion}`);
    if (groupeId && !erreurs.length && connu?.groupe_id !== groupeId) {
      const n = places.get(groupeId) ?? 0;
      if (n <= 0) erreurs.push(`Groupe « ${groupe} » complet`); else places.set(groupeId, n - 1);
    }
    return { numero: index + i + 2, matricule, nom: v('nom').toUpperCase(), prenom: v('prenom'), dateNaissance: date ?? null, lieuNaissance: v('lieuNaissance') || null, email, groupe, groupeId, erreurs, avertissements, etat: erreurs.length ? 'erreur' : existants.has(matricule) ? 'existant' : 'nouveau' };
  });
  return resultat;
}
