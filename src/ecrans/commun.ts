import { LIBELLES } from '@/partage/libelles';
import type { Champ } from '@/ui/formulaire';
import type { Donnee } from '@/ui/api';

/** Liste de choix à partir de codes connus. */
export const choix = (...codes: string[]) => codes.map((c) => [c, LIBELLES[c] ?? c] as const);
export const TYPES_SEANCE = choix('COURS', 'TD', 'TP');
const memePromotion = (o: Donnee, v: Donnee) => String(o.promotionId) === String(v.promotionId);
export const CH: Record<string, Champ> = {
  semestre: { cle: 'semestreId', label: 'Semestre', type: 'choix', source: 'semestres', requis: true },
  promotion: { cle: 'promotionId', label: 'Promotion', type: 'choix', source: 'promotions', requis: true },
  groupe: { cle: 'groupeId', label: 'Groupe', type: 'choix', source: 'groupes', filtre: memePromotion, vide: 'Toute la promotion' },
  module: { cle: 'moduleId', label: 'Module', type: 'choix', source: 'modules', requis: true, large: true, filtre: (o, v) => !v.promotionId || (o.promotions ?? []).map(String).includes(String(v.promotionId)) },
  enseignant: { cle: 'enseignantId', label: 'Enseignant', type: 'choix', source: 'enseignants', requis: true },
  typeSeance: { cle: 'type', label: 'Type', type: 'choix', choix: TYPES_SEANCE, requis: true },
  motif: { cle: 'motif', label: 'Motif', type: 'zone', requis: true, aide: 'Conservé dans l’historique.' },
};
export const FILTRE_PROMOTION = { cle: 'promotion_id', label: 'Promotion', source: 'promotions' };
export const FILTRE_GROUPE = { cle: 'groupe_id', label: 'Groupe', source: 'groupes', filtre: (o: Donnee, q: Record<string, string>) => !!q.promotion_id && String(o.promotionId) === q.promotion_id };
/** Ne garde que les champs attendus par le serveur. */
export const garder = (v: Donnee, ...cles: string[]) => Object.fromEntries(cles.map((c) => [c, v[c] ?? '']));
