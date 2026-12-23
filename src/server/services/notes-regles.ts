/** Calcul des moyennes, sans accès à la base. Seules les évaluations validées doivent être transmises. */
export type NoteEval = { evaluationId: number; type: 'CC' | 'TP' | 'EXAMEN' | 'RATTRAPAGE'; poids: number; valeur: number | null; absent: boolean; justification: string | null };
export type RegleRattrapage = 'max' | 'remplace';
const arrondi = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

/**
 * Moyenne d'un module. Une absence non justifiée vaut 0 ; une absence justifiée ou encore en attente
 * laisse la moyenne indéterminée (null) jusqu'au rattrapage. Le rattrapage porte sur l'examen final.
 */
export function moyenneModule(notes: NoteEval[], regle: RegleRattrapage): number | null {
  const valeur = (n: NoteEval) => (n.absent ? (n.justification === 'non_justifiee' ? 0 : null) : n.valeur);
  const rattrapages = notes.filter((n) => n.type === 'RATTRAPAGE' && !n.absent && n.valeur !== null).map((n) => n.valeur!);
  const rattrapage = rattrapages.length ? Math.max(...rattrapages) : null;
  const normales = notes.filter((n) => n.type !== 'RATTRAPAGE');
  if (!normales.length) return null;
  let somme = 0, poids = 0;
  for (const n of normales) {
    let v = valeur(n);
    if (n.type === 'EXAMEN' && rattrapage !== null) v = regle === 'remplace' ? rattrapage : Math.max(v ?? 0, rattrapage);
    // Contrôle manqué avec justification : la note de rattrapage en tient lieu, sinon la moyenne resterait indéterminée.
    if (v === null && n.absent && n.justification === 'justifiee') v = rattrapage;
    if (v === null) return null;
    somme += v * n.poids; poids += n.poids;
  }
  return poids ? arrondi(somme / poids) : null;
}
/** Moyenne du semestre : pondérée par les coefficients, indéterminée tant qu'un module l'est. */
export function moyenneSemestre(modules: { coefficient: number; moyenne: number | null }[]): number | null {
  const coef = modules.reduce((t, m) => t + m.coefficient, 0);
  if (!coef || modules.some((m) => m.moyenne === null && m.coefficient > 0)) return null;
  return arrondi(modules.reduce((t, m) => t + (m.moyenne ?? 0) * m.coefficient, 0) / coef);
}
