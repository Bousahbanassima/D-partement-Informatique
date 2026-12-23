/**
 * Transforme les documents SMQ validés en modèles : les pointillés deviennent des balises {champ}.
 * La mise en page, le logo et les codes SMQ d'origine sont conservés.
 *   node scripts/preparer-modeles.mjs "<dossier Documents_du_Chef_de_departement>"
 */
import fs from 'node:fs';
import path from 'node:path';
import PizZip from 'pizzip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';

const source = process.argv[2];
if (!source) throw new Error('Indiquez le dossier des documents SMQ.');
const sortie = path.resolve(import.meta.dirname, '../modeles');
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const tous = (n, nom) => Array.from(n.getElementsByTagName(nom));
const POINTS = /[.…](?:[.…\s]*[.…]){2,}/g;

class Modele {
  constructor(fichier) {
    this.zip = new PizZip(fs.readFileSync(path.join(source, fichier)));
    this.doc = new DOMParser().parseFromString(this.zip.file('word/document.xml').asText(), 'text/xml');
    this.p = tous(this.doc, 'w:p');
  }
  noeuds(i) { return tous(this.p[i], 'w:t'); }
  texte(i) { return this.noeuds(i).map((t) => t.textContent).join(''); }
  /** Remplace une portion de texte, même répartie sur plusieurs « runs », en gardant la mise en forme du premier. */
  portion(i, debut, fin, valeur) {
    let pos = 0, ecrit = false;
    for (const t of this.noeuds(i)) {
      const x = t.textContent, a = Math.max(debut - pos, 0), b = Math.min(fin - pos, x.length);
      if (a < b || (a === b && a === 0 && !ecrit && debut === fin && pos === debut)) {
        t.textContent = x.slice(0, a) + (ecrit ? '' : valeur) + x.slice(b);
        t.setAttribute('xml:space', 'preserve');
        ecrit = true;
      }
      pos += x.length;
    }
    if (!ecrit) throw new Error(`Portion introuvable au paragraphe ${i}`);
  }
  /** Chaque suite de pointillés du paragraphe reçoit la balise de même rang ; `null` la laisse telle quelle. */
  points(i, ...balises) {
    const m = [...this.texte(i).matchAll(POINTS)];
    if (m.length !== balises.length) throw new Error(`Paragraphe ${i} : ${m.length} zones pour ${balises.length} balises (${this.texte(i).slice(0, 80)})`);
    for (let k = m.length - 1; k >= 0; k--) if (balises[k]) this.portion(i, m[k].index, m[k].index + m[k][0].length, balises[k]);
  }
  remplacer(i, motif, valeur) {
    const x = this.texte(i), k = x.indexOf(motif);
    if (k < 0) throw new Error(`« ${motif} » absent du paragraphe ${i} : ${x}`);
    this.portion(i, k, k + motif.length, valeur);
  }
  /** Écrit dans une cellule vide. */
  ecrire(i, valeur, { taille = 18, gras = false, arabe = false } = {}) {
    const r = this.doc.createElementNS(W, 'w:r'), pr = this.doc.createElementNS(W, 'w:rPr');
    const el = (nom, attrs = {}) => { const e = this.doc.createElementNS(W, nom); for (const [k, v] of Object.entries(attrs)) e.setAttributeNS(W, k, v); pr.appendChild(e); };
    const police = arabe ? 'Noto Naskh Arabic' : 'Arial';
    el('w:rFonts', { 'w:ascii': police, 'w:hAnsi': police, 'w:cs': arabe ? police : 'Arial' });
    if (gras) el('w:b');
    el('w:color', { 'w:val': '263238' }); el('w:sz', { 'w:val': String(taille) }); el('w:szCs', { 'w:val': String(taille) });
    r.appendChild(pr);
    const t = this.doc.createElementNS(W, 'w:t');
    t.setAttribute('xml:space', 'preserve'); t.textContent = valeur;
    r.appendChild(t); this.p[i].appendChild(r);
  }
  /** Les tabulations à pointillés d'un paragraphe sont remplacées par des balises. */
  tabulations(i, ...balises) {
    const tabs = tous(this.p[i], 'w:r').flatMap((r) => Array.from(r.childNodes).filter((n) => n.nodeName === 'w:tab'));
    balises.forEach((b, k) => { const t = this.doc.createElementNS(W, 'w:t'); t.setAttribute('xml:space', 'preserve'); t.textContent = b; tabs[k].parentNode.replaceChild(t, tabs[k]); });
  }
  supprimer(...indices) { for (const i of indices) this.p[i].parentNode.removeChild(this.p[i]); }
  supprimerLignes(indicePremier, nombre) {
    let r = this.p[indicePremier]; while (r.nodeName !== 'w:tr') r = r.parentNode;
    for (let k = 0; k < nombre; k++) { let s = r.nextSibling; while (s && s.nodeName !== 'w:tr') s = s.nextSibling; r.parentNode.removeChild(r); r = s; }
  }
  enregistrer(code) {
    this.zip.file('word/document.xml', new XMLSerializer().serializeToString(this.doc));
    // Le nom des personnes ayant modifié le document n'a pas à circuler dans les modèles.
    const props = this.zip.file('docProps/core.xml')?.asText();
    if (props) this.zip.file('docProps/core.xml', props.replace(/(<cp:lastModifiedBy>)[^<]*/g, '$1InfoDept').replace(/(<dc:creator>)[^<]*/g, '$1Université Hassiba Benbouali de Chlef').replace(/(<dc:description>)[^<]*/g, '$1'));
    const app = this.zip.file('docProps/app.xml')?.asText();
    if (app) this.zip.file('docProps/app.xml', app.replace(/(<Manager>)[^<]*/g, '$1'));
    fs.writeFileSync(path.join(sortie, `${code}.docx`), this.zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }));
    console.log('✓', code);
  }
}
const faire = (code, fichier, f) => { const m = new Modele(fichier); f(m); m.enregistrer(code); };
/** Tableau à lignes répétées : la première ligne vide devient le gabarit, les autres disparaissent. */
const boucle = (m, premier, colonnes, lignesVides, options) => {
  if (lignesVides > 1) m.supprimerLignes(premier + colonnes.length, lignesVides - 1);
  colonnes.forEach((c, k) => m.ecrire(premier + k, `${k === 0 ? '{#lignes}' : ''}{${c}}${k === colonnes.length - 1 ? '{/lignes}' : ''}`, options));
};
fs.mkdirSync(sortie, { recursive: true });

faire('SMQ-ACENS-Fr', 'Affectation_de_charge/Affectation_de_charge_Informatique.docx', (m) => {
  m.points(8, '{semestre}', '{annee}'); m.points(11, '{enseignant}'); m.points(14, '{statutaire}'); m.points(16, '{grade}'); m.points(19, '{affectee}'); m.points(21, '{statut}');
  boucle(m, 32, ['jour', 'c1', 'c2', 'c3', 'c4', 'c5'], 4, { taille: 15 });
});
faire('SMQ-ABC-Ar', 'Attestation_de_bonne_conduite/Arabe/Attestation_Bonne_Conduite_Informatique_Ar.docx', (m) => {
  const x = m.texte(10), k = x.indexOf(':'); m.portion(10, k + 1, x.length, ' {etudiant}');
  m.points(11, '{naissance}', '{lieu}'); m.points(12, '{diplome}'); m.points(13, '{matricule}'); m.points(17, '{date}');
});
faire('SMQ-ABC-Fr', 'Attestation_de_bonne_conduite/Français/Attestation_Bonne_Conduite_Informatique_Fr.docx', (m) => {
  m.tabulations(9, '{etudiant}'); m.tabulations(10, '{naissance}', '{lieu}'); m.tabulations(11, '{diplome}'); m.tabulations(12, '{matricule}'); m.points(15, '{date}');
});
for (const [code, f] of [['SMQ-ATTEML-Fr', 'Attestation_de_Memoire_Licence_encadres/Attestation_Encadrement_Memoires_Licence_Informatique.docx'], ['SMQ-ATTMME-Fr', 'Attestation_de_Memoire_Master_soutenus/Attestation_Memoires_Master_Encadres_Informatique.docx']])
  faire(code, f, (m) => { m.points(11, '{enseignant}'); m.points(12, '{grade}'); m.points(13, '{annee}'); m.points(32, '{date}'); boucle(m, 18, ['sujet', 'etudiants', 'langue', 'dateSoutenance'], 3); });
faire('DEP-ATSPFEL-Ar', 'Attestation_de_suivi_des_Stages_PFE/Attestation_Suivi_des_PFE_Licence_Informatique_Ar.docx', (m) => {
  m.points(10, '{annee}'); m.points(13, '{enseignant}'); m.points(14, '{grade}'); m.points(15, '{annee}'); m.points(21, '{ville}', '{date}');
});
faire('SMQ-ATTME-Fr', 'Attestation_Modules_enseignes/Attestation_Modules_Enseignes_Informatique.docx', (m) => {
  m.points(12, '{enseignant}'); m.points(13, '{grade}'); m.points(67, '{date}'); boucle(m, 21, ['module', 'niveau', 'type', 'periode', 'langue'], 9);
});
faire('SMQ-BRCE-Bi', 'Bordereau_Remise_des_Copies_Examen/Bordereau_Informatique_Bilingue.docx', (m) => {
  for (const d of [0, 29]) { m.points(10 + d, '{enseignant}'); m.points(11 + d, '{module}'); m.points(15 + d, '{section}'); m.points(16 + d, '{annee}'); const x = m.texte(17 + d); m.portion(17 + d, 0, x.length, '{session}'); m.points(20 + d, '{date}'); m.points(21 + d, '{copies}'); }
});
faire('SMQ-DSPFE-Ar', 'Demande_de_stage/Demande_Stage_Informatique_Ar.docx', (m) => {
  m.points(7, '{date}'); m.points(8, '{organisme}'); m.points(11, '{diplome}'); m.points(12, '{specialite}'); m.points(13, '{sujet}'); m.points(14, '{etudiants}');
});
faire('SMQ-DTCD-Fr', 'Demande_de_traduction_en_Conseil_de_discipline/Français/Formulaire_Demande_Conseil_Discipline_Informatique.docx', (m) => {
  m.points(8, '{autorite}'); m.points(9, '{demandeur}'); m.points(11, '{etudiant}'); m.points(12, '{matricule}'); m.points(13, '{faculte}'); m.points(14, '{departement}'); m.points(15, '{specialite}'); m.points(16, '{niveau}');
  m.remplacer(18, '…… / …… / ……', '{dateFaits}'); m.points(18, '{heure}'); m.points(19, '{lieu}'); m.points(20, '{activite}');
  const cases = (i, noms) => { for (const n of noms) m.remplacer(i, '☐', `{${n}}`); };
  cases(21, ['n1', 'n2', 'n3', 'n4']); cases(22, ['n5', 'n6', 'n7']); cases(23, ['n8']); m.points(23, '{natureAutre}');
  m.points(25, '{description}'); m.supprimer(26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36);
  cases(38, ['p1', 'p2', 'p3']); cases(39, ['p4']); m.points(39, '{piecesAutres}');
  const x = m.texte(40), k = x.indexOf('…… / ……'); m.portion(40, k, x.length, '{date}'); m.points(40, '{ville}'); m.points(42, '{demandeur}');
});
faire('SMQ-EDT-Fr', 'Emploi_du_temps/word/Emploi_du_temps_Informatique_Fr.docx', (m) => {
  m.points(7, '{semestre}', '{annee}'); m.points(8, '{specialite}', '{niveau}');
  boucle(m, 17, ['jour', 'groupe', 'c1', 'c2', 'pause', 'c3', 'c4', 'c5'], 13, { taille: 14 });
});
faire('SMQ-JAE-Bi', 'Justificatif_absence_des_etudiants/Formulaire_Justification_Absence_Charte_SMQ_Bilingue_Informatique.docx', (m) => {
  for (const d of [0, 40]) { [['etudiant', 9], ['matricule', 12], ['specialite', 15], ['niveau', 18], ['section', 21], ['groupe', 24], ['depose', 33]].forEach(([c, i]) => m.points(i + d, `{${c}}`)); for (const [c, i] of [['du', 28], ['au', 30]]) m.portion(i + d, 0, m.texte(i + d).length, `{${c}}`); m.ecrire(37 + d, '{avis}'); }
});
faire('SMQ-QST-Ar', 'Questionnaire/Questionnaire_Informatique_Ar.docx', (m) => {
  m.points(7, '{numero}', '{date}'); m.points(8, '{enseignant}'); m.points(9, '{grade}');
  for (const [i, c] of [[11, 'objet'], [23, 'reponse'], [30, 'avis']]) { m.points(i, `{${c}}`); m.supprimer(i + 1, i + 2, i + 3); }
});
faire('SMQ-FPEEX-Ar', 'Feuille_de_presence_des_etudiants_aux_examens/Presence_Etudiants_Examens_Ar_Informatique.docx', (m) => {
  m.remplacer(9, '☐', '{impair}'); m.remplacer(9, '☐', '{pair}'); m.remplacer(10, '☐', '{normale}'); m.remplacer(10, '☐', '{rattrapage}');
  m.points(11, '{date}'); m.points(12, '{debut}', '{fin}'); m.points(13, '{salle}'); m.points(14, '{specialite}'); m.points(15, '{niveau}'); m.points(16, '{module}');
  m.supprimerLignes(30, 15);
  m.portion(24, 0, 2, '{#lignes}{a}'); m.ecrire(25, '{nomA}'); m.portion(27, 0, 2, '{b}'); m.ecrire(28, '{nomB}'); m.ecrire(29, '{/lignes}');
});

// ─── Modèles provisoires : aucun document SMQ validé ne couvre ces besoins ───
const provisoire = (code, ar, fr, paragraphes) => faire(code, 'Attestation_de_bonne_conduite/Français/Attestation_Bonne_Conduite_Informatique_Fr.docx', (m) => {
  const mettre = (i, v) => m.portion(i, 0, m.texte(i).length, v);
  mettre(4, ar); mettre(5, fr); m.remplacer(6, 'SMQ-ABC-Fr', 'Provisoire');
  const modele = m.p[8], fin = m.p[7];
  for (const texte of paragraphes) {
    const p = modele.cloneNode(true); const t = tous(p, 'w:t'); t[0].textContent = texte; t[0].setAttribute('xml:space', 'preserve');
    for (const x of t.slice(1)) x.textContent = '';
    fin.parentNode.insertBefore(p, fin);
  }
  m.supprimer(7, 8, 9, 10, 11, 12, 13, 14); m.points(15, '{date}');
});
provisoire('PROV-CONVOCATION-Fr', 'استدعاء أمام مجلس التأديب', 'Convocation devant le conseil de discipline', ['Référence : {reference}', '{etudiant}, matricule {matricule}, {niveau}', 'Vous êtes convoqué(e) devant le conseil de discipline le {dateSeance} à {heure}, au lieu suivant : {lieu}.', 'Ordre du jour : {ordre}', 'Vous pouvez présenter vos observations écrites et les pièces que vous jugez utiles.']);
provisoire('PROV-PV-DISCIPLINE-Fr', 'محضر مجلس التأديب', 'Procès-verbal du conseil de discipline', ['Référence : {reference}', 'Séance du {dateSeance} à {heure}, {lieu}', 'Étudiant(e) concerné(e) : {etudiant}, matricule {matricule}, {niveau}', 'Membres présents : {presents}', 'Membres absents : {absents}', 'Ordre du jour : {ordre}', 'Déroulement : {deroulement}', 'Décision adoptée : {decision}', 'Motifs : {motifs}']);
provisoire('PROV-PV-REUNION-Fr', 'محضر اجتماع', 'Procès-verbal de réunion', ['Objet : {titre}', 'Réunion du {dateReunion} à {heure}, {lieu}', 'Présents : {presents}', 'Absents : {absents}', 'Ordre du jour : {ordre}', 'Compte rendu : {compteRendu}']);
