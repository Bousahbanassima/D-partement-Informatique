import { sql } from 'drizzle-orm';
import { ligne, lignes, type Tx } from '../db';
import { conflit, exiger } from '../noyau/erreurs';
import { parametre } from '../noyau/parametres';
import { analyser, type Constat, type Creneau, type Groupe, type Monde, type Salle } from './edt-regles';

export async function semestreActif(tx: Tx) {
  const s = await ligne(tx, sql`select s.*, a.libelle as annee from semestres s join annees a on a.id = s.annee_id where s.actif`);
  if (!s) throw conflit('Aucun semestre actif. Activez-en un dans les référentiels.');
  return s;
}
export const aujourdhui = () => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Africa/Algiers' }).format(new Date());
/** 0 = samedi … 6 = vendredi */
export const jourSemaine = (date: string) => (new Date(date + 'T12:00:00Z').getUTCDay() + 1) % 7;

export async function chargerMonde(tx: Tx, semestreId: number): Promise<Monde> {
  const seances = await lignes(tx, sql`select e.id, e.jour, c.ordre, e.module_id, e.type, e.promotion_id, e.groupe_id, e.enseignant_id, e.salle_id, e.en_ligne from edt e join creneaux c on c.id = e.creneau_id where e.semestre_id = ${semestreId} and e.archive_le is null`);
  const salles = await lignes<Salle>(tx, sql`select id, code, type, capacite from salles where archive_le is null`);
  const groupes = await lignes(tx, sql`with recursive arbre as (select id, id as racine from groupes union all select g.id, a.racine from groupes g join arbre a on g.parent_id = a.id)
select g.id, g.code, g.promotion_id, g.parent_id, (select count(*) from inscriptions i join arbre a on a.id = i.groupe_id where a.racine = g.id and i.statut in ('inscrit','redoublant')) as effectif from groupes g where g.archive_le is null`);
  const promos = await lignes(tx, sql`select promotion_id, count(*) as effectif from inscriptions where statut in ('inscrit','redoublant') group by 1`);
  const indispos = await lignes(tx, sql`select i.enseignant_id, i.jour, c.ordre from indisponibilites i join creneaux c on c.id = i.creneau_id`);
  const dernier = await ligne(tx, sql`select max(ordre) as o from creneaux where archive_le is null`);
  const jours = await parametre<number[]>(tx, 'edt.jours_ouverts');
  const maxJour = await parametre<number>(tx, 'edt.max_seances_jour');
  const maxJours = await parametre<number>(tx, 'edt.max_jours_enseignant');
  return {
    seances: seances.map((s): Creneau => ({ id: s.id, jour: s.jour, ordre: s.ordre, moduleId: s.module_id, type: s.type, promotionId: s.promotion_id, groupeId: s.groupe_id, enseignantId: s.enseignant_id, salleId: s.salle_id, enLigne: s.en_ligne })),
    salles: new Map(salles.map((s) => [s.id, s])),
    groupes: new Map(groupes.map((g): [number, Groupe] => [g.id, { id: g.id, code: g.code, promotionId: g.promotion_id, parentId: g.parent_id, effectif: g.effectif }])),
    effectifPromotion: new Map(promos.map((p) => [p.promotion_id, p.effectif])),
    indisponibles: new Set(indispos.map((i) => `${i.enseignant_id}-${i.jour}-${i.ordre}`)),
    joursOuverts: jours ?? [1, 2, 3, 4, 5], dernierOrdre: dernier?.o ?? 5, maxSeancesJour: maxJour ?? 4, maxJours: maxJours ?? 2,
  };
}

/** Rapport complet : conflits, alertes et séances attendues mais absentes de la programmation. */
export async function auditerEdt(tx: Tx, semestreId: number) {
  const m = await chargerMonde(tx, semestreId);
  const constats: (Constat & { edtId: number })[] = m.seances.flatMap((s) => analyser(s, m).map((c) => ({ ...c, edtId: s.id })));
  const manques = await lignes(tx, sql`
    with attendu as (
      select mo.id as module_id, mo.code, mo.intitule, p.id as promotion_id, p.libelle as promotion, g.id as groupe_id, g.code as groupe, t.type, t.nb
      from semestres se join v_promotions p on p.annee_id = se.annee_id and p.archive_le is null
      join modules mo on mo.niveau_id = p.niveau_id and mo.specialite_id = p.specialite_id and mo.semestre = se.numero and mo.archive_le is null
      cross join lateral (values ('COURS', mo.nb_cours), ('TD', mo.nb_td), ('TP', mo.nb_tp)) as t(type, nb)
      left join groupes g on g.promotion_id = p.id and g.archive_le is null and g.parent_id is null and t.type <> 'COURS'
      where se.id = ${semestreId} and t.nb > 0 and (t.type = 'COURS' or g.id is not null)
    )
    select a.*, (select count(*) from edt e left join groupes ge on ge.id = e.groupe_id where e.semestre_id = ${semestreId} and e.archive_le is null and e.module_id = a.module_id and e.type::text = a.type
      and e.promotion_id = a.promotion_id and (a.groupe_id is null or e.groupe_id is null or e.groupe_id = a.groupe_id or ge.parent_id = a.groupe_id)) as places
    from attendu a order by a.promotion, a.code, a.groupe`);
  return { constats, manques: manques.filter((x) => x.places < x.nb) };
}

/**
 * Crée les séances datées à partir de l'emploi du temps validé. L'opération est idempotente
 * (contrainte unique edt + date) et ne touche jamais une séance existante.
 */
export async function materialiser(tx: Tx, semestreId: number, jusquAu: string, depuis = '1900-01-01') {
  await tx.execute(sql`
    insert into seances (edt_id, date, creneau_id, module_id, type, promotion_id, groupe_id, enseignant_id, salle_id)
    select e.id, d::date, e.creneau_id, e.module_id, e.type, e.promotion_id, e.groupe_id, e.enseignant_id, e.salle_id
    from edt e join semestres s on s.id = e.semestre_id
    cross join lateral generate_series(greatest(s.debut, e.valide_du, ${depuis}::date)::timestamp, least(coalesce(s.fin_cours, s.fin), ${jusquAu}::date)::timestamp, interval '1 day') d
    where e.semestre_id = ${semestreId} and e.statut = 'valide' and e.archive_le is null and (extract(dow from d)::int + 1) % 7 = e.jour
      and not exists (select 1 from jours_feries f where f.date = d::date and f.archive_le is null)
    on conflict (edt_id, date) do nothing`);
}
const dernier = new Map<number, number>();
/** Version économe pour les lectures : au plus une fois par minute et par semestre. */
export async function assurerSeances(tx: Tx) {
  const s = await ligne(tx, sql`select id from semestres where actif`);
  if (!s || Date.now() - (dernier.get(s.id) ?? 0) < 60_000) return;
  dernier.set(s.id, Date.now());
  const fin = new Date(Date.now() + 21 * 864e5).toISOString().slice(0, 10);
  await materialiser(tx, s.id, fin);
}
/** Après une modification permanente : les séances futures non commencées sont recréées à partir du nouvel horaire. */
export async function reprogrammer(tx: Tx, edtId: number) {
  await tx.execute(sql`delete from seances se where se.edt_id = ${edtId} and se.date > ${aujourdhui()}::date and se.statut = 'programmee' and se.appel_le is null
    and not exists (select 1 from presences p where p.seance_id = se.id) and not exists (select 1 from absences_enseignants a where a.seance_id = se.id)`);
  dernier.clear();
}

/** Retire les séances programmées un jour férié ou hors de la période de cours, tant que rien n'y a été consigné. */
export async function nettoyerSeances(tx: Tx) {
  await tx.execute(sql`delete from seances se using edt e join semestres s on s.id = e.semestre_id where se.edt_id = e.id and se.statut = 'programmee' and se.appel_le is null
    and (se.date < s.debut or se.date > coalesce(s.fin_cours, s.fin) or exists (select 1 from jours_feries f where f.date = se.date and f.archive_le is null))
    and not exists (select 1 from presences p where p.seance_id = se.id) and not exists (select 1 from absences_enseignants a where a.seance_id = se.id)`);
  dernier.clear();
}

/** Conflits sur une date précise, toutes activités confondues : séances, évaluations, soutenances. */
export async function conflitsDates(tx: Tx, x: { date: string; debut: string; fin: string; salleIds?: number[]; enseignantIds?: number[]; promotionId?: number | null; groupeId?: number | null; saufEvaluation?: number; saufSoutenance?: number; saufModule?: number | null }) {
  // Les séances datées n'existent que trois semaines à l'avance : celles du jour demandé sont créées avant la comparaison.
  for (const sem of await lignes(tx, sql`select id from semestres where archive_le is null and ${x.date}::date between debut and fin`)) await materialiser(tx, sem.id, x.date, x.date);
  const salles = sql`${JSON.stringify(x.salleIds ?? [])}::jsonb`;
  const profs = sql`${JSON.stringify(x.enseignantIds ?? [])}::jsonb`;
  const r = await lignes(tx, sql`
    with occupation as (
      select 'séance' as quoi, v.module as nom, v.debut, v.fin, array[v.salle_id] as salles, array[v.enseignant_id] as profs, v.promotion_id, v.groupe_id
        from v_seances v where v.date = ${x.date} and v.statut in ('programmee','effectuee') and v.module_id is distinct from ${x.saufModule ?? null}::int
      union all
      select 'évaluation', m.intitule, e.debut, e.fin, array(select salle_id from evaluation_salles where evaluation_id = e.id), array(select enseignant_id from surveillances where evaluation_id = e.id), e.promotion_id, e.groupe_id
        from evaluations e join modules m on m.id = e.module_id where e.date = ${x.date} and e.statut <> 'annulee' and e.id is distinct from ${x.saufEvaluation ?? null}::int
      union all
      select 'soutenance', p.sujet, s.debut, s.fin, array[s.salle_id], array(select enseignant_id from jurys where soutenance_id = s.id), null, null
        from soutenances s join pfe p on p.id = s.pfe_id where s.date = ${x.date} and s.id is distinct from ${x.saufSoutenance ?? null}::int
    )
    select quoi, nom, debut, fin,
      exists (select 1 from jsonb_array_elements_text(${salles}) j where j::int = any(salles)) as salle,
      exists (select 1 from jsonb_array_elements_text(${profs}) j where j::int = any(profs)) as enseignant,
      (promotion_id is not null and promotion_id = ${x.promotionId ?? null}::int and (groupe_id is null or ${x.groupeId ?? null}::int is null or groupe_id = ${x.groupeId ?? null}::int
        or exists (select 1 from groupes g where (g.id = groupe_id and g.parent_id = ${x.groupeId ?? null}::int) or (g.id = ${x.groupeId ?? null}::int and g.parent_id = groupe_id)))) as public
    from occupation where debut < ${x.fin}::time and fin > ${x.debut}::time`);
  return r.flatMap((o) => [
    o.salle && `Salle déjà occupée (${o.quoi} : ${o.nom}, ${o.debut}-${o.fin}).`,
    o.enseignant && `Enseignant déjà pris (${o.quoi} : ${o.nom}, ${o.debut}-${o.fin}).`,
    o.public && `Les étudiants ont déjà une activité (${o.quoi} : ${o.nom}, ${o.debut}-${o.fin}).`,
  ].filter((m): m is string => !!m));
}
export async function heuresCreneau(tx: Tx, id: number) {
  return exiger(await ligne<{ debut: string; fin: string; ordre: number }>(tx, sql`select debut, fin, ordre from creneaux where id = ${id}`), 'Créneau');
}
