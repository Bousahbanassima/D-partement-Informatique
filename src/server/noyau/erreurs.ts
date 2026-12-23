export class ErreurMetier extends Error {
  constructor(public statut: number, message: string, public details?: unknown) {
    super(message);
  }
}
export const refus = (message = "Vous n'avez pas l'autorisation d'effectuer cette action.") => new ErreurMetier(403, message);
export const introuvable = (quoi = 'Élément') => new ErreurMetier(404, `${quoi} introuvable.`);
export const conflit = (message: string, details?: unknown) => new ErreurMetier(409, message, details);
export const invalide = (message: string, details?: unknown) => new ErreurMetier(422, message, details);
export function exiger<V = Record<string, any>>(valeur: V | undefined | null, quoi?: string): NonNullable<V> {
  if (valeur === undefined || valeur === null) throw introuvable(quoi);
  return valeur;
}
