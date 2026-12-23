import { sql } from 'drizzle-orm';
import { ligne, type Tx } from '../db';
import { conflit } from './erreurs';

/** Paramètres livrés. Ceux marqués `reglementaire` restent sans effet tant qu'un responsable ne les a pas validés. */
export const PARAMETRES = {
  'departement.nom': { valeur: "Département d'informatique", libelle: 'Nom du département' },
  'departement.faculte': { valeur: 'Faculté des sciences exactes et informatique', libelle: 'Faculté' },
  'departement.ville': { valeur: 'Chlef', libelle: 'Ville (documents)' },
  'portail.url': { valeur: '', libelle: 'Adresse du portail étudiant', description: 'Lien affiché dans l’espace étudiant.' },
  'edt.jours_ouverts': { valeur: [1, 2, 3, 4, 5], libelle: 'Jours ouverts', description: '0 = samedi, 1 = dimanche … 5 = jeudi. Le samedi n’est ouvert qu’en dernier recours.' },
  'edt.max_seances_jour': { valeur: 4, libelle: "Séances par jour au maximum pour un enseignant", description: 'Dépassement signalé, sans blocage.' },
  'edt.max_jours_enseignant': { valeur: 2, libelle: 'Jours de présence au maximum pour un enseignant', description: 'Dépassement signalé, sans blocage.' },
  'charges.equivalences': { valeur: { COURS: 1.5, TD: 1, TP: 0.75 }, libelle: 'Équivalence horaire par type', description: 'Heures équivalentes TD pour une heure réelle. À vérifier avec le vice-décanat.', reglementaire: true },
  'absences.seuils': { valeur: [], libelle: "Seuils d'alerte d'absences par module", description: 'Liste de nombres, par exemple [2, 3]. Une alerte n’entraîne aucune sanction.', reglementaire: true },
  'absences.compter_justifiees': { valeur: false, libelle: 'Compter les absences justifiées dans les seuils', reglementaire: true },
  'justificatifs.delai_jours': { valeur: null, libelle: 'Délai de dépôt d’un justificatif (jours)', description: 'Compté depuis la fin de l’absence. Un dépôt tardif est signalé, pas refusé.', reglementaire: true },
  'notes.seuil_validation': { valeur: 10, libelle: 'Moyenne de validation', reglementaire: true },
  'notes.regle_rattrapage': { valeur: 'max', libelle: 'Règle de rattrapage', description: '« max » : la meilleure des deux notes. « remplace » : la note de rattrapage remplace celle de l’examen.', reglementaire: true },
  'discipline.mesures': { valeur: [], libelle: 'Mesures disciplinaires autorisées', description: 'Liste {degre, libelle} recopiée des textes applicables. Aucune décision ne peut être enregistrée avant validation.', reglementaire: true },
  'discipline.pieces_requises': { valeur: ['Rapport circonstancié', 'Témoignages écrits', 'Éléments matériels', 'Convocation remise à l’étudiant'], libelle: 'Pièces à contrôler pour un dossier' },
  'discipline.delai_recours_jours': { valeur: null, libelle: 'Délai de recours (jours)', reglementaire: true },
  'questionnaires.delai_heures': { valeur: 24, libelle: "Délai de réponse à une demande d'explication (heures)", description: 'Le formulaire SMQ-QST-Ar fixe 24 heures.' },
  'documents.conservation_annees': { valeur: 5, libelle: 'Durée de conservation avant archivage (années)', description: 'Sert à proposer la date d’archivage d’un document.', reglementaire: true },
} as const satisfies Record<string, { valeur: unknown; libelle: string; description?: string; reglementaire?: boolean }>;
export type CleParametre = keyof typeof PARAMETRES;

/** Valeur effective : celle d'un paramètre réglementaire non validé est `null`. */
export async function parametre<T>(tx: Tx, cle: CleParametre): Promise<T | null> {
  const p = await ligne(tx, sql`select valeur, reglementaire, valide_le from parametres where cle = ${cle}`);
  if (!p) return PARAMETRES[cle].valeur as T;
  return p.reglementaire && !p.valide_le ? null : (p.valeur as T);
}
export async function parametreValide<T>(tx: Tx, cle: CleParametre): Promise<T> {
  const v = await parametre<T>(tx, cle);
  if (v === null) throw conflit(`Le paramètre « ${PARAMETRES[cle].libelle} » doit d’abord être validé par le chef du département (Paramètres).`);
  return v;
}
export async function numeroter(tx: Tx, prefixe: string, annee = new Date().getFullYear()) {
  const l = await ligne<{ valeur: number }>(tx, sql`insert into compteurs (cle, valeur) values (${prefixe + '-' + annee}, 1) on conflict (cle) do update set valeur = compteurs.valeur + 1 returning valeur`);
  return `${prefixe}-${annee}-${String(l!.valeur).padStart(4, '0')}`;
}
