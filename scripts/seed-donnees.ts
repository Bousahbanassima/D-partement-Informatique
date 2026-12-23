/**
 * Jeu de démonstration entièrement fictif : noms inventés, matricules « DEMO », domaine réservé « .test ».
 * Les dates suivent le jour d'exécution, pour que les tableaux de bord aient toujours du contenu.
 */
import { sql } from 'drizzle-orm';
import { db, ligne, lignes, schema as s, type Tx } from '../src/server/db';
import { hacher } from '../src/server/noyau/auth';
import { enregistrerOctets } from '../src/server/noyau/fichiers';
import { numeroter } from '../src/server/noyau/parametres';
import { tableauPdf } from '../src/server/documents/exports';
import { cols } from '../src/server/noyau/listes';
import { aujourdhui, chargerMonde, jourSemaine, materialiser } from '../src/server/services/edt';
import { proposer, type Creneau, type TypeSeance } from '../src/server/services/edt-regles';

export const MDP_DEMO = 'Demo-InfoDept-2026';
const plus = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
/** Générateur pseudo-aléatoire à graine fixe : deux exécutions le même jour donnent les mêmes données. */
let graine = 20260915;
const hasard = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
const parmi = <T,>(l: readonly T[]) => l[Math.floor(hasard() * l.length)];

const NOMS = ['Azurel', 'Bensitour', 'Cherdanel', 'Dourvane', 'Elmazine', 'Ferkadour', 'Guermine', 'Hadjouvel', 'Isserane', 'Jebraline', 'Kerdouane', 'Lamvarine', 'Mesrouvel', 'Naziroune', 'Oudarine', 'Rahmivel', 'Sefdoune', 'Tazmirel', 'Yermadine', 'Zerkavane', 'Belkouvane', 'Marsoudine', 'Toulbane', 'Khezarine'];
const PRENOMS = ['Amine', 'Yasmine', 'Rania', 'Walid', 'Sara', 'Nadir', 'Lina', 'Karim', 'Meriem', 'Ilyes', 'Imane', 'Sofiane', 'Hana', 'Riad', 'Asma', 'Bilal', 'Chaima', 'Anis', 'Kenza', 'Farouk'];

export async function semer() {
  return db().transaction((tx) => remplir(tx as unknown as Tx), { isolationLevel: 'read committed' });
}
async function remplir(tx: Tx) {
  if (await ligne(tx, sql`select 1 from annees limit 1`)) throw new Error('La base contient déjà des données. Utilisez --reinitialiser sur une base de développement.');
  const J = aujourdhui(), an = Number(J.slice(0, 4)), mois = Number(J.slice(5, 7));
  const a0 = mois >= 9 ? an : an - 1, premier = mois >= 9 || mois === 1;

  const [preced, annee] = await tx.insert(s.annees).values([
    { libelle: `${a0 - 1}/${a0}`, debut: `${a0 - 1}-09-01`, fin: `${a0}-08-31` }, { libelle: `${a0}/${a0 + 1}`, debut: `${a0}-09-01`, fin: `${a0 + 1}-08-31`, active: true },
  ]).returning();
  const [semPrec, s1, s2] = await tx.insert(s.semestres).values([
    { anneeId: preced.id, numero: 2, debut: `${a0}-02-01`, fin: `${a0}-06-30` },
    { anneeId: annee.id, numero: 1, debut: `${a0}-09-15`, fin: `${a0 + 1}-01-31`, actif: premier },
    { anneeId: annee.id, numero: 2, debut: `${a0 + 1}-02-01`, fin: `${a0 + 1}-08-31`, actif: !premier },
  ]).returning();
  const sem = premier ? s1 : s2;
  await tx.insert(s.joursFeries).values([[`${a0}-11-01`, 'Anniversaire de la Révolution'], [`${a0 + 1}-01-01`, 'Nouvel an'], [`${a0 + 1}-01-12`, 'Yennayer'], [`${a0 + 1}-05-01`, 'Fête du travail'], [`${a0 + 1}-07-05`, "Fête de l'indépendance"]].map(([date, libelle]) => ({ date, libelle })));
  const creneaux = await tx.insert(s.creneaux).values([['08:30', '10:00'], ['10:00', '11:30'], ['12:00', '13:30'], ['13:30', '15:00'], ['15:00', '16:30']].map(([debut, fin], i) => ({ ordre: i + 1, debut, fin }))).returning();
  const salles = await tx.insert(s.salles).values([
    { code: 'Amphi F', type: 'AMPHI' as const, capacite: 120 }, { code: 'Amphi G', type: 'AMPHI' as const, capacite: 90 }, { code: 'Amphi E', type: 'AMPHI' as const, capacite: 150, partagee: true },
    ...Array.from({ length: 6 }, (_, i) => ({ code: `TD ${String(i + 1).padStart(2, '0')}`, type: 'TD' as const, capacite: 35 })),
    ...Array.from({ length: 4 }, (_, i) => ({ code: `TP ${String(i + 1).padStart(2, '0')}`, type: 'TP' as const, capacite: 25 })),
  ]).returning();

  // Enseignants : les premiers portent aussi les rôles de démonstration.
  const GRADES = ['Professeur', 'Maître de conférences A', 'Maître de conférences B', 'Maître assistant A', 'Maître assistant B'];
  const profs = await tx.insert(s.enseignants).values(Array.from({ length: 16 }, (_, i) => ({
    matricule: `DEMO-E${String(i + 1).padStart(2, '0')}`, nom: NOMS[i], prenom: PRENOMS[(i * 7) % PRENOMS.length], grade: GRADES[i % 5], specialite: parmi(['Systèmes d’information', 'Réseaux', 'Intelligence artificielle', 'Génie logiciel']),
    statut: i >= 13 ? ('vacataire' as const) : ('permanent' as const), email: `enseignant${i + 1}@demo.infodept.test`, chargeStatutaire: i >= 13 ? null : 9,
  }))).returning();

  const niveaux = await tx.insert(s.niveaux).values([['L2', '2e année licence', 'licence'], ['L3', '3e année licence', 'licence'], ['M1', '1re année master', 'master'], ['M2', '2e année master', 'master']].map(([code, libelle, cycle], i) => ({ code, libelle, cycle: cycle as 'licence', ordre: i + 2 }))).returning();
  const sp = await tx.insert(s.specialites).values([
    { code: 'INF', intitule: 'Informatique', intituleAr: 'إعلام آلي', cycle: 'licence' as const, responsableId: profs[2].id }, { code: 'SIQ', intitule: 'Systèmes informatiques', intituleAr: 'أنظمة معلوماتية', cycle: 'licence' as const, responsableId: profs[2].id },
    { code: 'ISI', intitule: 'Ingénierie des systèmes d’information', cycle: 'master' as const, responsableId: profs[3].id }, { code: 'RSD', intitule: 'Réseaux et systèmes distribués', cycle: 'master' as const, responsableId: profs[4].id },
    { code: 'IL', intitule: 'Ingénierie du logiciel', cycle: 'master' as const, responsableId: profs[2].id }, { code: 'RFIA', intitule: 'Reconnaissance des formes et intelligence artificielle', cycle: 'master' as const, responsableId: profs[5].id },
  ]).returning();
  // [niveau, spécialité, nombre de groupes, taille des groupes, modules S1, modules S2] ; un module : intitulé, cours, TD, TP, coefficient, crédits
  type M = [string, number, number, number, number, number];
  const PROGRAMME: [number, number, number, number, M[], M[]][] = [
    [0, 0, 3, 18, [['Algorithmique avancée', 1, 1, 1, 3, 6], ['Architecture des ordinateurs', 1, 1, 0, 2, 5], ['Systèmes d’exploitation', 1, 1, 1, 3, 6], ['Anglais technique', 1, 0, 0, 1, 2]], [['Bases de données', 1, 1, 1, 3, 6], ['Programmation orientée objet', 1, 0, 1, 3, 6], ['Réseaux', 1, 1, 0, 2, 5]]],
    [1, 1, 2, 18, [['Compilation', 1, 1, 1, 3, 6], ['Génie logiciel', 1, 1, 1, 3, 6], ['Sécurité informatique', 1, 1, 0, 2, 5]], [['Applications mobiles', 1, 0, 1, 2, 5], ['Rédaction scientifique', 1, 0, 0, 1, 2]]],
    [2, 2, 2, 15, [['Modélisation des processus', 1, 1, 0, 3, 6], ['Bases de données avancées', 1, 0, 1, 3, 6]], [['Entrepôts de données', 1, 0, 1, 3, 6]]],
    [2, 3, 2, 15, [['Systèmes distribués', 1, 1, 1, 3, 6], ['Administration réseau', 1, 0, 1, 3, 6]], [['Informatique en nuage', 1, 0, 1, 3, 6]]],
    [3, 4, 1, 16, [['Qualité du logiciel', 1, 1, 0, 3, 6], ['Architectures logicielles', 1, 0, 1, 3, 6]], [['Séminaire de recherche', 1, 0, 0, 1, 3]]],
    [3, 5, 1, 16, [['Apprentissage automatique', 1, 1, 1, 3, 6], ['Vision par ordinateur', 1, 0, 1, 3, 6]], [['Séminaire d’intelligence artificielle', 1, 0, 0, 1, 3]]],
  ];
  const promos: { id: number; code: string; groupes: { id: number }[]; modules: (typeof s.modules.$inferSelect)[] }[] = [];
  let num = 0;
  for (const [n, sp_, nbG, taille, m1, m2] of PROGRAMME) {
    const [p] = await tx.insert(s.promotions).values({ anneeId: annee.id, niveauId: niveaux[n].id, specialiteId: sp[sp_].id }).returning();
    const groupes = await tx.insert(s.groupes).values(Array.from({ length: nbG }, (_, i) => ({ promotionId: p.id, code: `G${String(i + 1).padStart(2, '0')}`, capacite: 30 }))).returning();
    const modules = await tx.insert(s.modules).values([...m1.map((m) => [1, m] as const), ...m2.map((m) => [2, m] as const)].map(([semestre, [intitule, nbCours, nbTd, nbTp, coefficient, credits]], i) => ({ code: `${niveaux[n].code}-${sp[sp_].code}-${semestre}${i + 1}`, intitule, niveauId: niveaux[n].id, specialiteId: sp[sp_].id, semestre, nbCours, nbTd, nbTp, coefficient, credits, langue: intitule.startsWith('Anglais') ? 'Anglais' : 'Français' }))).returning();
    const etudiants = await tx.insert(s.etudiants).values(Array.from({ length: nbG * taille }, () => { num++; return { matricule: `DEMO${String(a0).slice(2)}${String(num).padStart(4, '0')}`, nom: NOMS[(num * 5) % NOMS.length], prenom: PRENOMS[(num * 3 + Math.floor(num / 20)) % PRENOMS.length], dateNaissance: `${a0 - 19 - n}-${String((num % 12) + 1).padStart(2, '0')}-${String((num % 27) + 1).padStart(2, '0')}`, lieuNaissance: 'Ville-Exemple', email: `etudiant${num}@demo.infodept.test` }; })).returning({ id: s.etudiants.id });
    await tx.insert(s.inscriptions).values(etudiants.map((e, i) => ({ etudiantId: e.id, anneeId: annee.id, promotionId: p.id, groupeId: groupes[Math.floor(i / taille)].id })));
    promos.push({ id: p.id, code: `${niveaux[n].code} ${sp[sp_].code}`, groupes, modules });
  }

  // Comptes de test : un par rôle, puis les autres enseignants.
  const motDePasse = await hacher(MDP_DEMO);
  const compte = async (email: string, nom: string, prenom: string, roles: string[], lien: { enseignantId?: number; etudiantId?: number } = {}) => {
    const [u] = await tx.insert(s.utilisateurs).values({ email: `${email}@demo.infodept.test`, nom, prenom, motDePasse, doitChangerMdp: false, ...lien }).returning({ id: s.utilisateurs.id });
    await tx.insert(s.utilisateurRoles).values(roles.map((role) => ({ utilisateurId: u.id, role })));
    return u.id;
  };
  await compte('admin', 'Systeme', 'Admin', ['admin']);
  const prof = (i: number) => [profs[i].nom, profs[i].prenom] as const;
  const chef = await compte('chef', ...prof(0), ['chef', 'enseignant'], { enseignantId: profs[0].id });
  const adjoint = await compte('adjoint', ...prof(1), ['adjoint', 'enseignant'], { enseignantId: profs[1].id });
  const filiere = await compte('filiere', ...prof(2), ['responsable_filiere', 'enseignant'], { enseignantId: profs[2].id });
  const enseignant = await compte('enseignant', ...prof(6), ['enseignant'], { enseignantId: profs[6].id });
  const examens = await compte('examens', ...prof(7), ['resp_examens', 'enseignant'], { enseignantId: profs[7].id });
  const conseil = await compte('conseil', ...prof(8), ['conseil', 'enseignant'], { enseignantId: profs[8].id });
  const comptes = new Map<number, number>([[profs[0].id, chef], [profs[1].id, adjoint], [profs[2].id, filiere], [profs[6].id, enseignant], [profs[7].id, examens], [profs[8].id, conseil]]);
  for (const [i, p] of profs.entries()) if (!comptes.has(p.id)) comptes.set(p.id, await compte(`enseignant${i + 1}`, p.nom, p.prenom, i >= 3 && i <= 5 ? ['responsable_filiere', 'enseignant'] : ['enseignant'], { enseignantId: p.id }));
  const eleves = await lignes(tx, sql`select e.id, e.nom, e.prenom, i.promotion_id, i.groupe_id from etudiants e join inscriptions i on i.etudiant_id = e.id order by e.id`);
  const [e1, e2] = [eleves[0], eleves.find((e) => e.promotion_id === promos[4].id)!];
  await compte('etudiant', e1.nom, e1.prenom, ['etudiant'], { etudiantId: e1.id });
  await compte('etudiant2', e2.nom, e2.prenom, ['etudiant'], { etudiantId: e2.id });

  // Paramètres réglementaires : valeurs d'exemple, validées ici pour que la démonstration fonctionne.
  // Le délai de recours, la conservation et les équivalences restent volontairement « à valider ».
  for (const [cle, valeur] of Object.entries({ 'absences.seuils': [3, 5], 'absences.compter_justifiees': false, 'justificatifs.delai_jours': 3, 'notes.seuil_validation': 10, 'notes.regle_rattrapage': 'max', 'discipline.mesures': [{ degre: 1, libelle: 'Avertissement écrit (exemple)' }, { degre: 1, libelle: 'Blâme (exemple)' }, { degre: 2, libelle: 'Exclusion temporaire (exemple)' }] }))
    await tx.execute(sql`update parametres set valeur = ${JSON.stringify(valeur)}::jsonb, valide_par = ${chef}, valide_le = now() where cle = ${cle}`);

  // ─── Emploi du temps : placé par les règles de l'application, sans conflit ───
  const monde = await chargerMonde(tx, sem.id);
  const charge = new Map(profs.map((p) => [p.id, 0]));
  let provisoire = -1;
  for (const [ip, p] of promos.entries()) for (const m of p.modules.filter((x) => x.semestre === sem.numero)) {
    const blocs: { type: TypeSeance; groupes: ({ id: number } | null)[] }[] = [{ type: 'COURS', groupes: [null] }, ...(m.nbTd ? [{ type: 'TD' as const, groupes: p.groupes }] : []), ...(m.nbTp ? [{ type: 'TP' as const, groupes: p.groupes }] : [])];
    for (const b of blocs) for (const g of b.groupes) {
      // L'enseignant du cours assure aussi les TD et TP tant que sa charge reste sous 6 séances.
      const candidats = [...profs].sort((x, y) => charge.get(x.id)! - charge.get(y.id)!);
      const resp = m.responsableId && charge.get(m.responsableId)! < 6 ? profs.find((x) => x.id === m.responsableId)! : candidats[0];
      if (b.type === 'COURS') { m.responsableId = resp.id; await tx.update(s.modules).set({ responsableId: resp.id }).where(sql`id = ${m.id}`); }
      const enLigne = b.type === 'COURS' && !m.nbTd && !m.nbTp;
      const x: Creneau = { id: provisoire--, jour: -1, ordre: -1, moduleId: m.id, type: b.type, promotionId: p.id, groupeId: g?.id ?? null, enseignantId: resp.id, salleId: null, enLigne };
      await tx.insert(s.affectations).values({ semestreId: sem.id, enseignantId: resp.id, moduleId: m.id, type: b.type, promotionId: p.id, groupeId: x.groupeId });
      charge.set(resp.id, charge.get(resp.id)! + 1);
      if (ip === 5 && b.type === 'TP' && m.intitule.startsWith('Vision')) continue; // séance manquante : visible dans le contrôle
      const [choix] = proposer(x, monde, [1, 2, 3, 4, 5], 1);
      if (!choix) throw new Error(`Aucun créneau pour ${m.intitule}`);
      const [e] = await tx.insert(s.edt).values({ semestreId: sem.id, jour: choix.jour, creneauId: creneaux[choix.ordre - 1].id, moduleId: m.id, type: b.type, promotionId: p.id, groupeId: x.groupeId, enseignantId: resp.id, salleId: choix.salleId, enLigne, ...(ip === 5 ? {} : { statut: 'valide' as const, valideDu: sem.debut }) }).returning();
      monde.seances.push({ ...x, id: e.id, jour: choix.jour, ordre: choix.ordre, salleId: choix.salleId });
    }
  }
  await materialiser(tx, sem.id, plus(J, 21));

  // ─── Séances passées : appels, absences, séances non assurées ───
  await tx.execute(sql`select setseed(0.42)`);
  await tx.execute(sql`update seances set statut = 'effectuee', appel_le = date + interval '17 hours', appel_par = u.id from utilisateurs u where u.enseignant_id = seances.enseignant_id and date < ${J}::date - 3`);
  await tx.execute(sql`update seances set statut = 'non_assuree', appel_le = null, appel_par = null where statut = 'effectuee' and random() < 0.025`);
  await tx.execute(sql`insert into presences (seance_id, etudiant_id, statut, justification, saisi_par)
    select z.id, z.etudiant_id, z.st::statut_presence, case when z.st = 'absent' then 'non_justifiee'::etat_justification end, z.appel_par from (
      select v.id, i.etudiant_id, v.appel_par, case when random() < 0.05 + 0.10 * ((i.etudiant_id % 9 = 0)::int) then 'absent' when random() < 0.03 then 'retard' else 'present' end as st
      from seances v join inscriptions i on i.promotion_id = v.promotion_id left join groupes g on g.id = i.groupe_id where v.statut = 'effectuee' and (v.groupe_id is null or i.groupe_id = v.groupe_id or g.parent_id = v.groupe_id)) z`);
  for (const [i, v] of (await lignes(tx, sql`select v.id, v.date, v.enseignant_id, v.module_id, v.type, v.promotion_id, v.groupe_id, v.salle_id, v.creneau_id from seances v where statut = 'non_assuree' order by date`)).entries()) {
    const declaree = i % 3 !== 0, statut = (['justifiee', 'justifiee', 'non_justifiee', 'en_verification'] as const)[i % 4];
    const [a] = await tx.insert(s.absencesEnseignants).values({ enseignantId: v.enseignant_id, seanceId: v.id, prevue: declaree, origine: declaree ? 'declaree' : 'constatee', statut, motifConfidentiel: declaree ? 'Motif fictif de démonstration' : null, signalePar: declaree ? comptes.get(v.enseignant_id)! : adjoint, ...(statut !== 'en_verification' ? { decidePar: chef, decideLe: new Date(), decisionMotif: 'Décision de démonstration' } : {}) }).returning();
    if (i % 4 === 0 && plus(v.date, 2) < J && ![0, 6].includes(jourSemaine(plus(v.date, 2)))) {
      const date = plus(v.date, 2);
      const [r] = await tx.insert(s.seances).values({ date, creneauId: creneaux[4].id, moduleId: v.module_id, type: v.type, promotionId: v.promotion_id, groupeId: v.groupe_id, enseignantId: v.enseignant_id, salleId: null, nature: 'recuperation', statut: 'effectuee', appelLe: new Date(date + 'T17:00:00Z'), appelPar: comptes.get(v.enseignant_id)! }).returning();
      await tx.insert(s.recuperations).values({ absenceId: a.id, nature: 'recuperation', date, creneauId: creneaux[4].id, enseignantId: v.enseignant_id, statut: 'effectuee', seanceId: r.id, proposePar: comptes.get(v.enseignant_id)!, decidePar: adjoint, decideLe: new Date() });
    }
  }

  // Justificatifs : pièce PDF fictive, statuts variés.
  const piece = async (titre: string, contexte: string, par: number) => enregistrerOctets(tx, await tableauPdf({ titre, sousTitre: 'Document fictif de démonstration, sans valeur.', colonnes: cols('x::Contenu'), lignes: [{ x: 'Exemple' }] }), `${titre.replace(/ /g, '_')}.pdf`, contexte, par);
  const abs = await lignes(tx, sql`select distinct on (p.etudiant_id) p.etudiant_id, v.date from presences p join seances v on v.id = p.seance_id where p.statut = 'absent' order by p.etudiant_id, v.date desc`);
  const sienne = abs.find((x) => x.etudiant_id === e1.id);
  for (const [i, x] of [...(sienne ? [sienne] : []), ...abs.filter((x) => x.etudiant_id !== e1.id).slice(0, 13)].entries()) {
    const statut = (['en_attente', 'accepte', 'accepte', 'refuse', 'en_attente', 'complement'] as const)[i % 6];
    const f = await piece('Certificat fictif', 'justificatif', chef);
    const [j] = await tx.insert(s.justificatifs).values({ etudiantId: x.etudiant_id, du: x.date, au: x.date, motif: parmi(['Raison médicale', 'Raison familiale', 'Convocation administrative']), fichierId: f.id, statut, horsDelai: i % 5 === 4, ...(['accepte', 'refuse', 'complement'].includes(statut) ? { traitePar: adjoint, traiteLe: new Date(), motifDecision: statut === 'accepte' ? 'Pièce conforme' : statut === 'refuse' ? 'Pièce illisible' : 'Merci de joindre la page manquante' } : {}) }).returning();
    await tx.insert(s.justificatifHistorique).values({ justificatifId: j.id, statut, motif: 'Dépôt de démonstration' });
    const etat = statut === 'accepte' ? 'justifiee' : statut === 'refuse' ? 'non_justifiee' : 'en_attente';
    await tx.execute(sql`update presences p set justification = ${etat}, justificatif_id = ${j.id} from seances v where v.id = p.seance_id and p.etudiant_id = ${x.etudiant_id} and v.date = ${x.date} and p.statut = 'absent'`);
  }
  await tx.execute(sql`insert into alertes_absence (etudiant_id, module_id, semestre_id, seuil, nombre) select p.etudiant_id, v.module_id, ${sem.id}, case when count(*) >= 5 then 5 else 3 end, count(*) from presences p join seances v on v.id = p.seance_id where p.statut = 'absent' and p.justification <> 'justifiee' group by 1, 2 having count(*) >= 3`);

  // ─── Année précédente : de quoi comparer les semestres ───
  const [ancienne] = await tx.insert(s.promotions).values({ anneeId: preced.id, niveauId: niveaux[0].id, specialiteId: sp[0].id }).returning();
  await tx.insert(s.inscriptions).values(eleves.filter((e) => e.promotion_id === promos[1].id).map((e) => ({ etudiantId: e.id, anneeId: preced.id, promotionId: ancienne.id })));
  const mAncien = promos[0].modules.find((m) => m.semestre === 2)!;
  await tx.insert(s.seances).values(Array.from({ length: 12 }, (_, i) => ({ date: plus(`${a0}-02-08`, i * 7), creneauId: creneaux[1].id, moduleId: mAncien.id, type: 'COURS' as const, promotionId: ancienne.id, enseignantId: profs[9].id, salleId: salles[0].id, statut: 'effectuee' as const, appelLe: new Date(`${a0}-02-08T10:00:00Z`), appelPar: comptes.get(profs[9].id)! })));
  await tx.execute(sql`insert into presences (seance_id, etudiant_id, statut, justification, saisi_par) select z.id, z.etudiant_id, z.st::statut_presence, case when z.st = 'absent' then 'non_justifiee'::etat_justification end, z.appel_par from (select v.id, i.etudiant_id, v.appel_par, case when random() < 0.11 then 'absent' else 'present' end as st from seances v join inscriptions i on i.promotion_id = v.promotion_id where v.promotion_id = ${ancienne.id}) z`);
  void semPrec;

  // ─── Évaluations ───
  const ouvrable = (d: string, pas = 1) => { while ([0, 6].includes(jourSemaine(d))) d = plus(d, pas); return d; };
  const actuels = promos.map((p) => p.modules.filter((m) => m.semestre === sem.numero));
  const eval_ = async (ip: number, im: number, type: 'CC' | 'TP' | 'EXAMEN', date: string, etat: 'validee' | 'notee' | 'vide', creneau = 0) => {
    const m = actuels[ip][im];
    const [e] = await tx.insert(s.evaluations).values({ semestreId: sem.id, moduleId: m.id, promotionId: promos[ip].id, type, date, debut: creneaux[creneau].debut, fin: creneaux[creneau].fin, poids: type === 'EXAMEN' ? 2 : 1, responsableId: m.responsableId!, ...(etat === 'validee' ? { statut: 'validee' as const, valideePar: examens, valideeLe: new Date() } : {}) }).returning();
    await tx.insert(s.evaluationSalles).values({ evaluationId: e.id, salleId: salles[ip % 2].id });
    if (etat !== 'vide') await tx.insert(s.notes).values(eleves.filter((x) => x.promotion_id === promos[ip].id).map((x) => { const absent = hasard() < 0.04; return { evaluationId: e.id, etudiantId: x.id, absent, valeur: absent ? null : Math.min(20, Math.max(0, Math.round((11 + (hasard() + hasard() + hasard() - 1.5) * 9) * 4) / 4)), justification: absent ? ('non_justifiee' as const) : null, saisiPar: comptes.get(m.responsableId!)! }; }));
    return e;
  };
  const passe = (n: number) => ouvrable(plus(J, -n), -1), futur = (n: number) => ouvrable(plus(J, n));
  for (let m = 0; m < actuels[0].length; m++) await eval_(0, m, 'CC', passe(30 - m), 'validee', m % 5);
  await eval_(1, 0, 'CC', passe(20), 'validee'); await eval_(1, 1, 'CC', passe(8), 'notee');
  // M2 IL : toutes les notes du semestre sont validées, la délibération peut être préparée.
  for (let m = 0; m < actuels[4].length; m++) { await eval_(4, m, 'CC', passe(25 - m), 'validee', 1); await eval_(4, m, 'EXAMEN', passe(12 - m), 'validee', 2); }
  const aVenir = await eval_(0, 0, 'EXAMEN', futur(18), 'vide', 0);
  await tx.insert(s.surveillances).values([6, 9].map((i) => ({ evaluationId: aVenir.id, enseignantId: profs[i].id, salleId: salles[0].id })));
  await eval_(1, 0, 'EXAMEN', futur(19), 'vide', 1);
  await tx.insert(s.evaluations).values({ semestreId: sem.id, moduleId: actuels[2][0].id, promotionId: promos[2].id, type: 'CC', date: passe(4), debut: '10:00', fin: '11:30', responsableId: actuels[2][0].responsableId! });

  // ─── PFE, réunions ───
  const sujets: [number, string, 'propose' | 'valide' | 'en_cours' | 'pret' | 'soutenu', number][] = [
    [4, 'Détection automatique d’anomalies dans des journaux applicatifs', 'soutenu', 100], [4, 'Refonte modulaire d’une application de gestion', 'pret', 95], [4, 'Tests automatisés pour interfaces web', 'en_cours', 45], [4, 'Assistant de revue de code', 'propose', 0],
    [1, 'Application mobile de suivi de bibliothèque', 'en_cours', 35], [1, 'Plateforme de gestion de stages', 'valide', 10], [1, 'Tableau de bord énergétique', 'propose', 0], [5, 'Classification d’images de documents anciens', 'en_cours', 55],
  ];
  for (const [i, [ip, sujet, statut, avancement]] of sujets.entries()) {
    const encadreur = i === 2 ? profs[6] : profs[(i + 9) % 16];
    const [f] = await tx.insert(s.pfe).values({ promotionId: promos[ip].id, sujet, encadreurId: encadreur.id, statut, avancement, description: 'Sujet fictif de démonstration.', organisme: i === 1 ? 'Entreprise Exemple' : null }).returning();
    const el = eleves.filter((e) => e.promotion_id === promos[ip].id);
    if (statut !== 'propose') await tx.insert(s.pfeEtudiants).values([el[(i * 2) % el.length], el[(i * 2 + 1) % el.length]].map((e) => ({ pfeId: f.id, etudiantId: e.id })));
    if (avancement) await tx.insert(s.pfeSuivis).values({ pfeId: f.id, avancement, commentaire: 'Point d’avancement de démonstration.', par: comptes.get(encadreur.id)! });
    if (statut === 'soutenu' || statut === 'pret') {
      const [so] = await tx.insert(s.soutenances).values({ pfeId: f.id, date: statut === 'soutenu' ? passe(5) : futur(9), debut: '13:30', fin: '15:00', salleId: salles[4].id, ...(statut === 'soutenu' ? { note: 15.5, observations: 'Bon travail.' } : {}) }).returning();
      const autres = profs.filter((p) => p.id !== encadreur.id);
      await tx.insert(s.jurys).values([{ soutenanceId: so.id, enseignantId: autres[2].id, role: 'president' as const }, { soutenanceId: so.id, enseignantId: autres[6].id, role: 'examinateur' as const }, { soutenanceId: so.id, enseignantId: encadreur.id, role: 'encadreur' as const }]);
    }
  }
  const [r1, r2] = await tx.insert(s.reunions).values([
    { titre: 'Bilan de mi-semestre', type: 'equipe_formation', specialiteId: sp[4].id, date: passe(14), heure: '10:00', lieu: 'Salle de réunion', ordreDuJour: 'Avancement des enseignements\nAbsences', statut: 'tenue' as const, compteRendu: 'Les enseignements avancent selon le calendrier. Les séances manquantes seront récupérées.', organisateurId: filiere },
    { titre: 'Planning des soutenances', type: 'equipe_formation', specialiteId: sp[4].id, date: futur(6), heure: '10:00', lieu: 'Salle de réunion', ordreDuJour: 'Composition des jurys\nCalendrier', organisateurId: filiere },
  ]).returning();
  await tx.insert(s.reunionParticipants).values([r1, r2].flatMap((r) => [chef, enseignant, examens].map((u, i) => ({ reunionId: r.id, utilisateurId: u, present: r === r1 ? i !== 2 : null }))));

  // ─── Discipline : trois dossiers à des étapes différentes ───
  const dos = async (x: Partial<typeof s.dossiers.$inferInsert> & { etudiantId: number }) => (await tx.insert(s.dossiers).values({ reference: await numeroter(tx, 'CD'), dateIncident: passe(15), nature: 'tentative_fraude', description: 'Faits fictifs rédigés pour la démonstration : document non autorisé observé pendant une épreuve.', declarantId: enseignant, lieu: 'Amphi F', activite: 'Contrôle continu', ...x }).returning())[0];
  const ev = (dossierId: number, type: string, detail: string, par = chef) => tx.insert(s.dossierEvenements).values({ dossierId, type, detail, par });
  const d1 = await dos({ etudiantId: eleves[30].id, nature: 'perturbation', description: 'Faits fictifs : perturbation répétée d’une séance de travaux dirigés, malgré deux rappels.' }); await ev(d1.id, 'signalement', 'Incident signalé', enseignant);
  const d2 = await dos({ etudiantId: e2.id, statut: 'convoque', degre: 1, echeance: futur(20) });
  await tx.insert(s.dossierMembres).values([{ dossierId: d2.id, utilisateurId: conseil, role: 'rapporteur' }, { dossierId: d2.id, utilisateurId: adjoint, role: 'secretaire' }]);
  const rapport = await piece('Rapport circonstancié fictif', 'discipline', chef);
  await tx.insert(s.dossierPieces).values({ dossierId: d2.id, fichierId: rapport.id, type: 'Rapport circonstancié', communiquee: true, par: chef });
  await tx.insert(s.dossierControles).values(['Rapport circonstancié', 'Témoignages écrits', 'Éléments matériels', 'Convocation remise à l’étudiant'].map((libelle, i) => ({ dossierId: d2.id, libelle, fait: i === 0, par: i === 0 ? chef : null, le: i === 0 ? new Date() : null })));
  const [c2] = await tx.insert(s.conseils).values({ dossierId: d2.id, date: futur(8), heure: '10:00', lieu: 'Salle du conseil', ordreDuJour: 'Examen du dossier\nAudition de l’étudiant', convocationEnvoyeeLe: passe(1), modeEnvoi: 'Remise en main propre' }).returning();
  await tx.insert(s.conseilParticipants).values([conseil, adjoint].map((utilisateurId) => ({ conseilId: c2.id, utilisateurId })));
  for (const [t, d] of [['signalement', 'Incident signalé'], ['instruction', 'Instruction ouverte'], ['seance', 'Séance programmée']]) await ev(d2.id, t, d);
  const d3 = await dos({ etudiantId: eleves[60].id, dateIncident: passe(40), statut: 'clos', degre: 1, closLe: new Date(), motifClassement: 'Décision exécutée' });
  const [c3] = await tx.insert(s.conseils).values({ dossierId: d3.id, date: passe(20), heure: '09:00', lieu: 'Salle du conseil', ordreDuJour: 'Examen du dossier', statut: 'tenue', deroulement: 'Audition des parties, délibération à huis clos (texte fictif).', convocationEnvoyeeLe: passe(28), convocationRecueLe: passe(27) }).returning();
  await tx.insert(s.dossierMembres).values({ dossierId: d3.id, utilisateurId: conseil, role: 'membre' });
  await tx.insert(s.conseilParticipants).values({ conseilId: c3.id, utilisateurId: conseil, present: true });
  await tx.insert(s.decisions).values({ dossierId: d3.id, mesure: 'Avertissement écrit (exemple)', motifs: 'Motivation fictive rédigée pour la démonstration.', date: passe(20), autorite: 'Conseil de discipline du département', enregistrePar: chef, notifieeLe: passe(18), execution: 'executee', executionLe: passe(16) });
  await ev(d3.id, 'cloture', 'Dossier clos : décision exécutée');

  // ─── Documents, demandes, avis ───
  for (const [categorie, titre, sens, correspondant, confidentialite, statut] of [
    ['courrier', 'Calendrier des examens du semestre', 'entrant', 'Vice-décanat (exemple)', 'interne', 'valide'], ['pv', 'Procès-verbal du comité pédagogique', 'interne', null, 'restreint', 'brouillon'],
    ['decision', 'Désignation des responsables de filière', 'sortant', 'Faculté (exemple)', 'interne', 'valide'], ['dossier', 'Note confidentielle de démonstration', 'interne', null, 'confidentiel', 'brouillon'],
  ] as const) {
    const [d] = await tx.insert(s.documents).values({ categorie, titre, sens, correspondant, confidentialite, statut, date: passe(10), anneeId: annee.id, creePar: chef, reference: await numeroter(tx, sens === 'entrant' ? 'ARR' : sens === 'sortant' ? 'DEP' : 'DOC'), ...(statut === 'valide' ? { validePar: chef, valideLe: new Date() } : {}) }).returning();
    await tx.insert(s.documentVersions).values({ documentId: d.id, numero: 1, fichierId: (await piece(titre, 'document', chef)).id, commentaire: 'Version initiale', par: chef });
  }
  for (const [i, [type, statut]] of ([['inscription', 'recue'], ['bonne_conduite', 'recue'], ['moi', 'en_cours'], ['inscription', 'prete']] as const).entries())
    await tx.insert(s.demandes).values({ code: await numeroter(tx, 'DEM'), etudiantId: i === 0 ? e1.id : eleves[i * 11].id, type, statut, ...(statut === 'recue' ? {} : { traitePar: adjoint, traiteLe: new Date() }) });
  await tx.insert(s.questionnaires).values({ numero: await numeroter(tx, 'QST'), enseignantId: profs[6].id, objet: 'غياب عن حصة تعليمية (مثال تجريبي)', emisPar: chef });
  const pour = async (roles: string[]) => (await lignes(tx, sql`select distinct utilisateur_id as id from utilisateur_roles where role in (select jsonb_array_elements_text(${JSON.stringify(roles)}::jsonb))`)).map((x) => x.id as number);
  await tx.insert(s.notifications).values([
    ...(await pour(['chef', 'adjoint'])).map((utilisateurId) => ({ utilisateurId, type: 'justificatif', titre: 'Des justificatifs attendent une décision', lien: '/absences?onglet=justificatifs&statut=en_attente' })),
    ...(await pour(['enseignant'])).map((utilisateurId) => ({ utilisateurId, type: 'edt', titre: "L'emploi du temps est publié", lien: '/edt' })),
  ]);
  return { etudiants: num, enseignants: profs.length, seances: (await ligne(tx, sql`select count(*) as n from seances`))!.n, presences: (await ligne(tx, sql`select count(*) as n from presences`))!.n };
}
