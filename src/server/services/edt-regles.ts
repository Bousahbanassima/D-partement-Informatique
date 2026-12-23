/**
 * Règles d'emploi du temps, sans accès à la base : elles sont testées unitairement.
 * « bloquant » empêche l'enregistrement ; « alerte » informe sans bloquer.
 */
export type TypeSeance = 'COURS' | 'TD' | 'TP';
export type Creneau = { id: number; jour: number; ordre: number; moduleId: number; type: TypeSeance; promotionId: number; groupeId: number | null; enseignantId: number; salleId: number | null; enLigne: boolean };
export type Salle = { id: number; code: string; type: 'AMPHI' | 'TD' | 'TP'; capacite: number };
export type Groupe = { id: number; code: string; promotionId: number; parentId: number | null; effectif: number };
export type Monde = {
  seances: Creneau[]; salles: Map<number, Salle>; groupes: Map<number, Groupe>; effectifPromotion: Map<number, number>;
  indisponibles: Set<string>; joursOuverts: number[]; dernierOrdre: number; maxSeancesJour: number; maxJours: number;
};
export type Constat = { niveau: 'bloquant' | 'alerte'; code: string; message: string; avec?: number };
export const JOURS = ['Samedi', 'Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi'];

/** Deux publics se recoupent s'ils partagent la promotion et si l'un contient l'autre. */
export function publicsCommuns(a: Pick<Creneau, 'promotionId' | 'groupeId'>, b: Pick<Creneau, 'promotionId' | 'groupeId'>, groupes: Map<number, Groupe>) {
  if (a.promotionId !== b.promotionId) return false;
  if (a.groupeId === null || b.groupeId === null || a.groupeId === b.groupeId) return true;
  const ancetres = (g: number) => { const r = new Set<number>(); for (let p = groupes.get(g)?.parentId; p && !r.has(p); p = groupes.get(p)?.parentId) r.add(p); return r; };
  return ancetres(a.groupeId).has(b.groupeId) || ancetres(b.groupeId).has(a.groupeId);
}

export function analyser(x: Creneau, m: Monde): Constat[] {
  const r: Constat[] = [];
  const bloque = (code: string, message: string, avec?: number) => r.push({ niveau: 'bloquant', code, message, avec });
  const alerte = (code: string, message: string) => r.push({ niveau: 'alerte', code, message });
  const autres = m.seances.filter((s) => s.id !== x.id);
  for (const s of autres.filter((s) => s.jour === x.jour && s.ordre === x.ordre)) {
    if (s.enseignantId === x.enseignantId) bloque('enseignant', "L'enseignant assure déjà une séance sur ce créneau.", s.id);
    if (x.salleId && s.salleId === x.salleId) bloque('salle', 'La salle est déjà occupée sur ce créneau.', s.id);
    if (publicsCommuns(x, s, m.groupes)) bloque('groupe', 'Le groupe a déjà une séance sur ce créneau.', s.id);
  }
  if (m.indisponibles.has(`${x.enseignantId}-${x.jour}-${x.ordre}`)) bloque('indisponible', "L'enseignant est déclaré indisponible sur ce créneau.");
  const salle = x.salleId ? m.salles.get(x.salleId) : undefined;
  if (salle) {
    if (x.type === 'TP' && salle.type !== 'TP') bloque('type_salle', 'Un TP doit se tenir dans une salle de TP.');
    if (x.type === 'TD' && salle.type !== 'TD') bloque('type_salle', 'Un TD doit se tenir dans une salle de TD.');
    if (x.type === 'COURS' && salle.type === 'TP') bloque('type_salle', 'Un cours ne peut pas se tenir dans une salle de TP.');
    const effectif = x.groupeId ? (m.groupes.get(x.groupeId)?.effectif ?? 0) : (m.effectifPromotion.get(x.promotionId) ?? 0);
    if (effectif > salle.capacite) bloque('capacite', `La salle compte ${salle.capacite} places pour ${effectif} étudiants.`);
  }
  if (!m.joursOuverts.includes(x.jour)) alerte('jour_ferme', `${JOURS[x.jour]} n’est pas un jour ouvert dans les paramètres.`);
  if (x.type === 'COURS') {
    if (x.ordre === m.dernierOrdre) alerte('cours_tardif', 'Cours placé sur la dernière séance de la journée.');
    if (autres.some((s) => s.type === 'COURS' && s.jour === x.jour && Math.abs(s.ordre - x.ordre) === 1 && publicsCommuns(x, s, m.groupes))) alerte('cours_consecutifs', 'Deux cours consécutifs pour le même public.');
  }
  const siens = [...autres.filter((s) => s.enseignantId === x.enseignantId), x];
  if (siens.filter((s) => s.jour === x.jour).length > m.maxSeancesJour) alerte('journee_chargee', `L'enseignant dépasse ${m.maxSeancesJour} séances ce jour-là.`);
  if (new Set(siens.map((s) => s.jour)).size > m.maxJours) alerte('jours_presence', `L'enseignant est présent plus de ${m.maxJours} jours par semaine.`);
  return r;
}

/** Créneaux de remplacement sans conflit, du moins pénalisant au plus pénalisant. Rien n'est enregistré. */
export function proposer(x: Creneau, m: Monde, ordres: number[], limite = 8) {
  const effectif = x.groupeId ? (m.groupes.get(x.groupeId)?.effectif ?? 0) : (m.effectifPromotion.get(x.promotionId) ?? 0);
  const salles = [...m.salles.values()].sort((a, b) => a.capacite - b.capacite);
  const r: { jour: number; ordre: number; salleId: number | null; salle: string; alertes: string[] }[] = [];
  for (const jour of m.joursOuverts) for (const ordre of ordres) {
    if (jour === x.jour && ordre === x.ordre) continue;
    const candidates: (Salle | null)[] = x.enLigne ? [null] : salles.filter((s) => s.capacite >= effectif);
    // Un seul choix de salle par créneau : la plus petite qui convient ; l'amphithéâtre d'abord pour un cours.
    if (x.type === 'COURS') candidates.sort((a, b) => Number(b?.type === 'AMPHI') - Number(a?.type === 'AMPHI'));
    for (const s of candidates) {
      const constats = analyser({ ...x, jour, ordre, salleId: s?.id ?? null }, m);
      if (constats.some((c) => c.niveau === 'bloquant')) continue;
      r.push({ jour, ordre, salleId: s?.id ?? null, salle: s?.code ?? 'En ligne', alertes: constats.map((c) => c.message) });
      break;
    }
  }
  return r.sort((a, b) => a.alertes.length - b.alertes.length || a.jour - b.jour || a.ordre - b.ordre).slice(0, limite);
}
