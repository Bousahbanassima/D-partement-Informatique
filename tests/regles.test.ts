import { describe, expect, it } from 'vitest';
import { analyser, proposer, type Creneau, type Monde } from '../src/server/services/edt-regles';
import { moyenneModule, moyenneSemestre, type NoteEval } from '../src/server/services/notes-regles';
import { hacher, verifier, verifierRobustesse } from '../src/server/noyau/auth';
import { typeReel } from '../src/server/noyau/fichiers';
import { INCOMPATIBLES_ADMIN, PERMISSIONS } from '../src/server/noyau/permissions';

const seance = (x: Partial<Creneau>): Creneau => ({ id: 0, jour: 1, ordre: 2, moduleId: 1, type: 'TD', promotionId: 1, groupeId: 1, enseignantId: 1, salleId: 1, enLigne: false, ...x });
const monde = (seances: Creneau[], x: Partial<Monde> = {}): Monde => ({
  seances, salles: new Map([[1, { id: 1, code: 'TD 01', type: 'TD', capacite: 30 }], [2, { id: 2, code: 'TP 01', type: 'TP', capacite: 20 }], [3, { id: 3, code: 'Amphi', type: 'AMPHI', capacite: 100 }], [4, { id: 4, code: 'TD 02', type: 'TD', capacite: 30 }]]),
  groupes: new Map([[1, { id: 1, code: 'G01', promotionId: 1, parentId: null, effectif: 25 }], [2, { id: 2, code: 'G02', promotionId: 1, parentId: null, effectif: 25 }], [3, { id: 3, code: 'G01A', promotionId: 1, parentId: 1, effectif: 12 }]]),
  effectifPromotion: new Map([[1, 50]]), indisponibles: new Set(), joursOuverts: [1, 2, 3, 4, 5], dernierOrdre: 5, maxSeancesJour: 4, maxJours: 2, ...x,
});
const codes = (x: Creneau, m: Monde) => analyser(x, m).map((c) => c.code);

describe("règles d'emploi du temps", () => {
  it('détecte enseignant, salle et groupe déjà pris', () => {
    expect(codes(seance({}), monde([seance({ id: 9 })]))).toEqual(expect.arrayContaining(['enseignant', 'salle', 'groupe']));
    expect(codes(seance({ enseignantId: 2, salleId: 4, groupeId: 2 }), monde([seance({ id: 9 })]))).toEqual([]);
  });
  it('un cours de promotion bloque chaque groupe, et un groupe bloque son sous-groupe', () => {
    expect(codes(seance({ enseignantId: 2, salleId: 4 }), monde([seance({ id: 9, groupeId: null, type: 'COURS', salleId: 3 })]))).toContain('groupe');
    expect(codes(seance({ enseignantId: 2, salleId: 4, groupeId: 3 }), monde([seance({ id: 9 })]))).toContain('groupe');
  });
  it('contrôle le type de salle, la capacité et les indisponibilités', () => {
    expect(codes(seance({ type: 'TP' }), monde([]))).toContain('type_salle');
    expect(codes(seance({ type: 'TP', salleId: 2 }), monde([]))).toContain('capacite');
    expect(codes(seance({}), monde([], { indisponibles: new Set(['1-1-2']) }))).toContain('indisponible');
  });
  it('propose uniquement des créneaux sans conflit, sans rien modifier', () => {
    const m = monde([seance({ id: 9 })]), avant = structuredClone(m.seances);
    const p = proposer(seance({}), m, [1, 2, 3, 4, 5]);
    expect(p.length).toBeGreaterThan(0);
    for (const x of p) expect(analyser(seance({ jour: x.jour, ordre: x.ordre, salleId: x.salleId }), m).filter((c) => c.niveau === 'bloquant')).toEqual([]);
    expect(m.seances).toEqual(avant);
  });
});
const n = (x: Partial<NoteEval>): NoteEval => ({ evaluationId: 1, type: 'CC', poids: 1, valeur: 10, absent: false, justification: null, ...x });
describe('moyennes', () => {
  it('pondère les évaluations et applique la règle de rattrapage choisie', () => {
    const l = [n({ valeur: 12 }), n({ type: 'EXAMEN', poids: 2, valeur: 6 })];
    expect(moyenneModule(l, 'max')).toBe(8);
    expect(moyenneModule([...l, n({ type: 'RATTRAPAGE', valeur: 9 })], 'max')).toBe(10);
    expect(moyenneModule([...l, n({ type: 'RATTRAPAGE', valeur: 3 })], 'max')).toBe(8);
    expect(moyenneModule([...l, n({ type: 'RATTRAPAGE', valeur: 3 })], 'remplace')).toBe(6);
  });
  it('absence non justifiée = 0, absence justifiée = moyenne indéterminée', () => {
    expect(moyenneModule([n({ valeur: 10 }), n({ valeur: null, absent: true, justification: 'non_justifiee' })], 'max')).toBe(5);
    expect(moyenneModule([n({ valeur: 10 }), n({ valeur: null, absent: true, justification: 'justifiee' })], 'max')).toBeNull();
    // Le rattrapage lève l'indétermination d'un contrôle manqué avec justification.
    expect(moyenneModule([n({ valeur: null, absent: true, justification: 'justifiee' }), n({ type: 'EXAMEN', valeur: 12 }), n({ type: 'RATTRAPAGE', valeur: 10 })], 'max')).toBe(11);
    expect(moyenneSemestre([{ coefficient: 3, moyenne: 12 }, { coefficient: 1, moyenne: 8 }])).toBe(11);
    expect(moyenneSemestre([{ coefficient: 3, moyenne: 12 }, { coefficient: 1, moyenne: null }])).toBeNull();
  });
});
describe('sécurité élémentaire', () => {
  it('hache les mots de passe avec un sel unique', async () => {
    const [a, b] = await Promise.all([hacher('Un-mot-de-passe'), hacher('Un-mot-de-passe')]);
    expect(a).not.toBe(b); expect(a).not.toContain('Un-mot');
    expect(await verifier('Un-mot-de-passe', a)).toBe(true); expect(await verifier('autre', a)).toBe(false);
    expect(verifierRobustesse('court')).toBeTruthy(); expect(verifierRobustesse('aaaaaaaaaaaaaaa')).toBeTruthy(); expect(verifierRobustesse('Phrase correcte 12')).toBeNull();
  });
  it('identifie un fichier par son contenu', () => {
    expect(typeReel(Buffer.from('%PDF-1.7'))).toBe('application/pdf'); expect(typeReel(Buffer.from('<script>alert(1)</script>'), 'x.pdf')).toBeNull(); expect(typeReel(Buffer.from('MZ....'), 'x.png')).toBeNull();
  });
  it("n'accorde à l'administrateur aucun droit disciplinaire ni médical", () => {
    expect(PERMISSIONS.filter((p) => p.roles.includes('admin') && INCOMPATIBLES_ADMIN.includes(p.code))).toEqual([]);
    expect(PERMISSIONS.filter((p) => p.roles.includes('etudiant')).map((p) => p.code).sort()).toEqual(['demandes.deposer', 'edt.consulter_sien', 'edt.exporter', 'justificatifs.deposer', 'pfe.consulter_siens']);
  });
});
