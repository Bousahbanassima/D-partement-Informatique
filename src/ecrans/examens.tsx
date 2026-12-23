'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { FileText, Plus } from 'lucide-react';
import { appel, date, heure, jourIso, moment, nombre, requeteUrl, useApi, type Donnee } from '@/ui/api';
import { Avis, Badge, Bloc, Bouton, Charge, Entete, Fiche, Onglets, Table, useSession } from '@/ui/base';
import { useActions, type Champ, Formulaire } from '@/ui/formulaire';
import { Liste } from '@/ui/liste';
import { CH, choix, FILTRE_PROMOTION, garder } from './commun';

const TYPES = choix('CC', 'TP', 'EXAMEN', 'RATTRAPAGE');
function EditeurEvaluation({ v, id }: { v: Donnee; id?: number }) {
  const { fermer, annoncer } = useActions(), routeur = useRouter(), salles = (useApi('/options/salles').d?.options ?? []) as Donnee[], profs = (useApi('/options/enseignants').d?.options ?? []) as Donnee[];
  const [surv, setSurv] = useState<{ enseignantId: number; salleId: number }[]>(v.surveillants ?? []), [e, setE] = useState(''), [s, setS] = useState('');
  const champs: Champ[] = [CH.semestre, { ...CH.typeSeance, label: 'Type d’évaluation', choix: TYPES }, CH.promotion, CH.groupe, CH.module, { ...CH.enseignant, cle: 'responsableId', label: 'Responsable de la correction' }, { cle: 'poids', label: 'Poids dans la moyenne du module', type: 'nombre', requis: true, min: 0.25, max: 20 }, { cle: 'date', label: 'Date', type: 'date', requis: true }, { cle: 'debut', label: 'Début', type: 'heure', requis: true }, { cle: 'fin', label: 'Fin', type: 'heure', requis: true }, { cle: 'salleIds', label: 'Salles', type: 'multi', source: 'salles' }];
  return <Formulaire champs={champs} valeurs={v} annuler={fermer} bouton={id ? 'Enregistrer' : 'Programmer'}
    envoyer={async (x) => { const r = await appel(id ? 'PATCH' : 'POST', id ? `/evaluations/${id}` : '/evaluations', { ...x, salleIds: x.salleIds.map(Number), surveillants: surv }); fermer(); await annoncer(id ? 'Évaluation enregistrée' : 'Évaluation programmée. Les personnes concernées sont prévenues.'); if (!id) routeur.push(`/examens/${r.id}`); }}
    pied={(x) => {
      const retenues = salles.filter((o) => x.salleIds.includes(o.id));
      return <fieldset className="mt-4 rounded border border-trait p-3"><legend className="px-1 font-medium">Surveillants</legend>
        {surv.map((l) => <div key={l.enseignantId} className="mb-1 flex items-center justify-between gap-2"><span>{profs.find((p) => p.id === l.enseignantId)?.libelle}, {salles.find((o) => o.id === l.salleId)?.libelle}</span><Bouton petit onClick={() => setSurv(surv.filter((y) => y !== l))}>Retirer</Bouton></div>)}
        {retenues.length ? <div className="flex flex-wrap gap-2"><select aria-label="Surveillant" className="saisie max-w-56" value={e} onChange={(y) => setE(y.target.value)}><option value="">Choisir un enseignant…</option>{profs.filter((p) => !surv.some((l) => l.enseignantId === p.id)).map((p) => <option key={p.id} value={p.id}>{p.libelle}</option>)}</select><select aria-label="Salle surveillée" className="saisie max-w-56" value={s} onChange={(y) => setS(y.target.value)}><option value="">Choisir une salle…</option>{retenues.map((o) => <option key={o.id} value={o.id}>{o.libelle}</option>)}</select><Bouton disabled={!e || !s} onClick={() => { setSurv([...surv, { enseignantId: Number(e), salleId: Number(s) }]); setE(''); }}>Ajouter</Bouton></div> : <p className="text-gris">Choisissez d’abord les salles.</p>}
      </fieldset>;
    }} />;
}
export function Examens() {
  const { u, peut } = useSession(), { montrer, ouvrir } = useActions(), routeur = useRouter(), sem = (useApi(peut('examens.gerer') ? '/options/semestres' : null).d?.options as Donnee[] | undefined)?.find((s) => s.actif);
  if (u.etudiantId) return <MesExamens />;
  return (
    <>
      <Entete titre="Examens et notes">
        {peut('deliberations.gerer') && <Bouton onClick={() => ouvrir({ titre: 'Préparer une délibération', chemin: '/deliberations', bouton: 'Préparer', valeurs: { date: jourIso(), semestreId: sem?.id }, champs: [CH.promotion, CH.semestre, { cle: 'date', label: 'Date du jury', type: 'date', requis: true }, { cle: 'rattrapage', label: 'Session de rattrapage', type: 'case' }], apres: (r) => routeur.push(`/deliberations/${r.id}`) })}>Préparer une délibération</Bouton>}
        {peut('examens.gerer') && <Bouton ton="principal" icone={Plus} onClick={() => montrer('Programmer une évaluation', <EditeurEvaluation v={{ semestreId: sem?.id, type: 'EXAMEN', poids: 1 }} />)}>Programmer une évaluation</Bouton>}
      </Entete>
      <Onglets onglets={[
        { cle: 'evaluations', titre: 'Évaluations', contenu: () => <Liste nom="evaluations" periode lien={(l) => `/examens/${l.id}`} lienSur="module" filtres={[FILTRE_PROMOTION, { cle: 'type', label: 'Type', choix: TYPES }, { cle: 'statut', label: 'Statut', choix: choix('planifiee', 'validee', 'annulee') }, { cle: 'semestre_id', label: 'Semestre', source: 'semestres' }]} vide="Aucune évaluation programmée." /> },
        { cle: 'absences', titre: 'Absences aux évaluations', si: peut('examens.consulter'), contenu: () => <Liste nom="absences_examens" periode filtres={[FILTRE_PROMOTION, { cle: 'type', label: 'Type', choix: TYPES }, { cle: 'justification', label: 'Justification', choix: choix('non_justifiee', 'en_attente', 'justifiee') }]} vide="Aucune absence aux évaluations." /> },
        { cle: 'resultats', titre: 'Résultats', si: peut('examens.consulter') && peut('examens.exporter', 'deliberations.gerer'), contenu: () => <Resultats /> },
        { cle: 'deliberations', titre: 'Délibérations', si: peut('deliberations.gerer', 'deliberations.cloturer'), contenu: () => <Liste nom="deliberations" lien={(l) => `/deliberations/${l.id}`} lienSur="promotion" filtres={[{ cle: 'etat', label: 'État', choix: choix('ouverte', 'cloturee') }]} vide="Aucune délibération préparée." /> },
      ]} />
    </>
  );
}
function MesExamens() {
  return <><Entete titre="Mes examens" sous="Évaluations à venir" /><div className="bloc overflow-x-auto"><Charge r={useApi('/moi/examens')}>{(d) => <Table vide="Aucune évaluation programmée." lignes={d.lignes} colonnes={[['Date', (l) => date(l.date)], ['Heure', (l) => `${heure(l.debut)} à ${heure(l.fin)}`], ['Module', (l) => l.module], ['Type', (l) => <Badge code={l.type} />], ['Salles', (l) => l.salles ?? 'À préciser']]} />}</Charge></div></>;
}
export function MesNotes() {
  return <><Entete titre="Mes notes" /><Avis>Seules les notes validées apparaissent ici. Les relevés officiels sont délivrés à partir de la plateforme nationale PROGRES.</Avis><Charge r={useApi('/moi/notes')}>{(d) => {
    const parSem = Map.groupBy(d.notes as Donnee[], (n) => n.semestre as string);
    return parSem.size ? <div className="grid gap-4">{[...parSem].map(([s, l]) => <Bloc key={s} titre={s} serre><Table vide="" lignes={l} colonnes={[['Module', (n) => n.module], ['Note sur 20', (n) => (n.absent ? <span className="inline-flex gap-1"><Badge code="absent" /><Badge code={n.justification} /></span> : nombre(n.valeur)), 'nombre'], ['Évaluation', (n) => <Badge code={n.type} />], ['Date', (n) => date(n.date)], ['Poids', (n) => nombre(n.poids), 'nombre']]} /></Bloc>)}</div> : <div className="bloc"><Table vide="Aucune note publiée." lignes={[]} colonnes={[]} /></div>;
  }}</Charge></>;
}

function Notes({ e, id }: { e: Donnee; id: string }) {
  const { peut } = useSession(), { agir, ouvrir } = useActions(), [m, setM] = useState<Record<number, { valeur: string; absent: boolean }>>({}), [envoi, setEnvoi] = useState(false);
  const saisie = e.peutNoter && e.date <= jourIso(), l = e.etudiants as Donnee[];
  const de = (x: Donnee) => m[x.id] ?? { valeur: x.valeur === null || x.valeur === undefined ? '' : String(x.valeur), absent: !!x.absent };
  const lire = (t: string) => (t.trim() === '' ? null : Number(t.replace(',', '.'))), mauvaise = (t: string) => { const v = lire(t); return v !== null && (!Number.isFinite(v) || v < 0 || v > 20 || (v * 4) % 1 !== 0); };
  const manquent = l.filter((x) => { const v = de(x); return !v.absent && v.valeur === ''; }).length, erreurs = Object.values(m).some((v) => mauvaise(v.valeur));
  const enregistrer = async () => { setEnvoi(true); if (await agir('PUT', `/evaluations/${id}/notes`, { notes: Object.entries(m).map(([k, v]) => ({ etudiantId: Number(k), valeur: v.absent ? null : lire(v.valeur), absent: v.absent })) }, 'Notes enregistrées')) setM({}); setEnvoi(false); };
  return (
    <Bloc titre={`Notes (${l.length - manquent} sur ${l.length})`} serre>
      {saisie && <p className="px-4 pt-3 text-gris">Notes sur 20, au quart de point. La saisie peut se faire en plusieurs fois : les étudiants ne voient les notes qu’après validation.</p>}
      <table className="table"><thead><tr><th scope="col">Matricule</th><th scope="col">Étudiant</th><th scope="col">Groupe</th><th scope="col" className="nombre">Note</th><th scope="col">Absence</th>{e.statut === 'validee' && peut('examens.corriger') && <th scope="col"><span className="sr-only">Actions</span></th>}</tr></thead>
        <tbody>{l.map((x) => { const v = de(x); return (
          <tr key={x.id}><td>{x.matricule}</td><td className="font-medium">{x.nom} {x.prenom}</td><td>{x.groupe}</td>
            {saisie ? <><td className="nombre"><input aria-label={`Note de ${x.nom} ${x.prenom}`} inputMode="decimal" className="saisie w-20 text-right" disabled={v.absent} value={v.valeur} aria-invalid={mauvaise(v.valeur)} onChange={(y) => setM({ ...m, [x.id]: { ...v, valeur: y.target.value } })} /></td><td><label className="flex items-center gap-2"><input type="checkbox" checked={v.absent} onChange={(y) => setM({ ...m, [x.id]: { valeur: '', absent: y.target.checked } })} />Absent</label></td></>
              : <><td className="nombre font-medium">{nombre(x.valeur)}</td><td>{x.absent && <span className="flex gap-1"><Badge code="absent" /><Badge code={x.justification} /></span>}</td></>}
            {e.statut === 'validee' && peut('examens.corriger') && <td className="text-right"><Bouton petit onClick={() => ouvrir({ titre: `Corriger la note de ${x.nom} ${x.prenom}`, chemin: `/notes/${x.noteId}/correction`, bouton: 'Enregistrer la correction', valeurs: { valeur: x.valeur, absent: x.absent }, champs: [{ cle: 'absent', label: 'Étudiant absent', type: 'case' }, { cle: 'valeur', label: 'Note sur 20', type: 'nombre', requis: true, min: 0, max: 20, pas: 0.25, si: (y) => !y.absent }, CH.motif], corps: (y) => ({ valeur: y.absent ? null : Number(y.valeur), absent: !!y.absent, motif: y.motif }), succes: 'Note corrigée' })}>Corriger</Bouton></td>}
          </tr>); })}</tbody></table>
      {saisie && <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t border-trait bg-white px-4 py-3"><span className="text-gris">{manquent ? `${manquent} étudiant(s) sans note ni absence` : 'Saisie complète'}</span><Bouton ton="principal" disabled={!Object.keys(m).length || erreurs || envoi} onClick={enregistrer}>Enregistrer les notes</Bouton></div>}
    </Bloc>
  );
}
export function Examen() {
  const { id } = useParams<{ id: string }>(), { peut } = useSession(), { ouvrir, confirmer, montrer, fichier } = useActions();
  return <Charge r={useApi(`/evaluations/${id}`)}>{(e) => (
    <>
      <Entete retour={['/examens', 'Examens et notes']} titre={e.module} sous={<><Badge code={e.type} />{[e.promotion, e.groupe].filter(Boolean).join(', ')}<span>{date(e.date)}, {heure(e.debut)} à {heure(e.fin)}</span><Badge code={e.statut} /></>}>
        {!e.surveillantSeul && peut('documents.generer', 'documents.generer_siens', 'examens.gerer') && <><Bouton icone={FileText} onClick={() => fichier('POST', '/modeles/SMQ-FPEEX-Ar/generer', { params: { evaluationId: id } })}>Liste d’émargement</Bouton><Bouton icone={FileText} onClick={() => fichier('POST', '/modeles/SMQ-BRCE-Bi/generer', { params: { evaluationId: id } })}>Remise des copies</Bouton></>}
        {e.statut === 'planifiee' && peut('examens.gerer') && <><Bouton onClick={() => montrer('Modifier l’évaluation', <EditeurEvaluation id={Number(id)} v={{ semestreId: e.semestre_id, moduleId: e.module_id, promotionId: e.promotion_id, groupeId: e.groupe_id, type: e.type, date: e.date, debut: heure(e.debut), fin: heure(e.fin), poids: e.poids, responsableId: e.responsable_id, salleIds: e.salles.map((s: Donnee) => s.id), surveillants: e.surveillants.map((s: Donnee) => garder(s, 'enseignantId', 'salleId')) }} />)}>Modifier</Bouton><Bouton ton="danger" onClick={() => ouvrir({ titre: 'Annuler cette évaluation', chemin: `/evaluations/${id}/annuler`, bouton: 'Annuler l’évaluation', danger: true, champs: [{ ...CH.motif, aide: 'Communiqué aux étudiants.' }], succes: 'Évaluation annulée' })}>Annuler l’évaluation</Bouton></>}
        {e.statut === 'planifiee' && peut('examens.valider') && <Bouton ton="principal" onClick={() => confirmer({ titre: 'Valider les notes', texte: 'Les notes seront visibles des étudiants et verrouillées. Toute correction demandera ensuite un motif et une autorisation.', bouton: 'Valider les notes', chemin: `/evaluations/${id}/valider`, succes: 'Notes validées et publiées' })}>Valider les notes</Bouton>}
      </Entete>
      <div className="grid gap-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <Bloc titre="Organisation"><Fiche lignes={[['Responsable', e.responsable], ['Poids', nombre(e.poids)], ['Salles', e.salles.map((s: Donnee) => `${s.code} (${s.capacite} places)`).join(', ') || 'À préciser'], ['Validée le', moment(e.validee_le)]]} /></Bloc>
          <Bloc titre="Surveillants" serre><Table vide="Aucun surveillant désigné." lignes={e.surveillants.map((s: Donnee) => ({ ...s, id: s.enseignantId }))} colonnes={[['Enseignant', (s) => s.nom], ['Salle', (s) => s.salle]]} /></Bloc>
        </div>
        {!e.surveillantSeul && <Notes e={e} id={id} />}
        {e.historique.length > 0 && <Bloc titre="Historique des notes" serre><Table vide="" lignes={e.historique} colonnes={[['Date', (h) => moment(h.le)], ['Étudiant', (h) => h.etudiant], ['Avant', (h) => (h.ancienne.absent ? 'Absent' : nombre(h.ancienne.valeur))], ['Après', (h) => (h.nouvelle.absent ? 'Absent' : nombre(h.nouvelle.valeur))], ['Motif', (h) => h.motif ?? (h.apres_validation ? '' : 'Avant validation')], ['Par', (h) => h.par]]} /></Bloc>}
      </div>
    </>
  )}</Charge>;
}

function TableauMoyennes({ d, extra }: { d: Donnee; extra?: [string, (e: Donnee) => React.ReactNode][] }) {
  return (
    <div className="overflow-x-auto"><table className="table"><thead><tr><th scope="col">Matricule</th><th scope="col">Étudiant</th>{d.modules.map((m: Donnee) => <th key={m.id} scope="col" className="nombre" title={`${m.intitule}, coefficient ${m.coefficient}`}>{m.code}</th>)}<th scope="col" className="nombre">Moyenne</th><th scope="col" className="nombre">Crédits</th>{extra?.map(([t]) => <th key={t} scope="col">{t}</th>)}</tr></thead>
      <tbody>{(d.etudiants as Donnee[]).map((e) => <tr key={e.id}><td>{e.matricule}</td><td className="font-medium whitespace-nowrap">{e.nom} {e.prenom}</td>{e.moyennes.map((v: number | null, i: number) => <td key={i} className={`nombre ${v !== null && v < d.seuil ? 'text-rouge' : ''}`}>{v === null ? <span title="Notes incomplètes ou absence justifiée">n. d.</span> : nombre(v)}</td>)}<td className="nombre font-semibold">{e.moyenne === null ? 'n. d.' : nombre(e.moyenne)}</td><td className="nombre">{e.credits}</td>{extra?.map(([t, f]) => <td key={t}>{f(e)}</td>)}</tr>)}</tbody></table></div>
  );
}
function Resultats() {
  const promos = (useApi('/options/promotions').d?.options ?? []) as Donnee[], sems = (useApi('/options/semestres').d?.options ?? []) as Donnee[], [p, setP] = useState(''), [s, setS] = useState('');
  const pid = p || String(promos[0]?.id ?? ''), sid = s || String(sems.find((x) => x.actif)?.id ?? ''), r = useApi(pid && sid ? `/resultats${requeteUrl({ promotionId: pid, semestreId: sid })}` : null);
  return <>
    <div className="mb-3 flex flex-wrap gap-3">{([['Promotion', promos, pid, setP], ['Semestre', sems, sid, setS]] as const).map(([t, l, v, f]) => <label key={t} className="text-[0.87rem] text-gris">{t}<select className="saisie text-[0.95rem]" value={v} onChange={(e) => f(e.target.value)}>{l.map((o) => <option key={o.id} value={o.id}>{o.libelle}</option>)}</select></label>)}</div>
    <Charge r={r}>{(d) => <><p className="mb-2 text-gris">Moyennes calculées à partir des notes validées. « n. d. » : moyenne non déterminée. Les résultats officiels relèvent de PROGRES.</p><div className="bloc"><TableauMoyennes d={d} /></div></>}</Charge>
  </>;
}
export function Deliberation() {
  const { id } = useParams<{ id: string }>(), { peut } = useSession(), { agir, confirmer } = useActions(), [m, setM] = useState<Record<number, Donnee>>({}), [obs, setObs] = useState<string | null>(null);
  return <Charge r={useApi(`/deliberations/${id}`)}>{(d) => {
    const connues = new Map((d.decisions as Donnee[]).map((x) => [x.etudiant_id, x])), close = !!d.cloturee_le, de = (e: Donnee) => ({ decision: '', observation: '', ...connues.get(e.id), ...m[e.id] }) as Donnee;
    const poser = (e: Donnee, x: Donnee) => setM({ ...m, [e.id]: { ...m[e.id], ...x } }), reste = d.etudiants.filter((e: Donnee) => !de(e).decision).length;
    return (
      <>
        <Entete retour={['/examens?onglet=deliberations', 'Délibérations']} titre={`Délibération ${d.promotion}`} sous={<>{d.semestre}, le {date(d.date)}<Badge code={close ? 'cloturee' : 'ouverte'} /></>}>
          {!close && peut('deliberations.gerer') && <Bouton onClick={async () => { if (await agir('PUT', `/deliberations/${id}`, { observations: obs ?? d.observations ?? '', decisions: d.etudiants.filter((e: Donnee) => de(e).decision).map((e: Donnee) => ({ etudiantId: e.id, decision: de(e).decision, observation: de(e).observation ?? '' })) }, 'Décisions enregistrées')) setM({}); }}>Enregistrer les décisions</Bouton>}
          {!close && peut('deliberations.cloturer') && <Bouton ton="principal" onClick={() => confirmer({ titre: 'Clôturer la délibération', texte: 'Les décisions et les notes du semestre seront verrouillées définitivement dans l’application.', bouton: 'Clôturer', chemin: `/deliberations/${id}/cloturer`, succes: 'Délibération clôturée' })}>Clôturer</Bouton>}
        </Entete>
        {!close && <Avis>Les moyennes sont fournies à titre d’aide. Chaque décision est saisie par le jury : aucune n’est proposée automatiquement. {reste ? `${reste} décision(s) à saisir.` : 'Toutes les décisions sont saisies.'}</Avis>}
        <div className="bloc mb-4"><TableauMoyennes d={d} extra={[['Décision', (e) => (close ? de(e).decision : <input aria-label={`Décision pour ${e.nom} ${e.prenom}`} list="decisions" className="saisie w-40" value={de(e).decision} onChange={(x) => poser(e, { decision: x.target.value })} />)], ['Observation', (e) => (close ? de(e).observation : <input aria-label={`Observation pour ${e.nom} ${e.prenom}`} className="saisie w-44" value={de(e).observation ?? ''} onChange={(x) => poser(e, { observation: x.target.value })} />)]]} /></div>
        <datalist id="decisions">{['Admis', 'Admis avec dettes', 'Rattrapage', 'Ajourné'].map((x) => <option key={x} value={x} />)}</datalist>
        <Bloc titre="Observations du jury">{close ? <p className="whitespace-pre-line">{d.observations || 'Aucune observation.'}</p> : <textarea aria-label="Observations du jury" className="saisie" rows={3} value={obs ?? d.observations ?? ''} onChange={(e) => setObs(e.target.value)} />}</Bloc>
        <p className="mt-3"><Link className="lien" href="/examens?onglet=resultats">Voir les résultats de la promotion</Link></p>
      </>
    );
  }}</Charge>;
}
