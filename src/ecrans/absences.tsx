'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileText, Plus } from 'lucide-react';
import { libelle } from '@/partage/libelles';
import { date, heure, jourIso, jourLong, moment, nombre, plusJours, requeteUrl, useApi, type Donnee } from '@/ui/api';
import { Avis, Badge, Bloc, Bouton, Charge, Entete, Fiche, Onglets, Table, useSession, Vide } from '@/ui/base';
import { useActions } from '@/ui/formulaire';
import { Liste } from '@/ui/liste';
import { CH, choix, FILTRE_GROUPE, FILTRE_PROMOTION, TYPES_SEANCE } from './commun';

/** Premier jour (samedi) de la semaine universitaire. */
const samedi = (d: string) => plusJours(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 1) % 7));
export function Seances() {
  const { u, peut } = useSession(), { confirmer } = useActions(), [debut, setDebut] = useState(samedi(jourIso())), tout = peut('seances.consulter');
  const [siennes, setSiennes] = useState(false);
  const r = useApi(`/seances${requeteUrl({ du: debut, au: plusJours(debut, 6), enseignantId: siennes && u.enseignantId ? u.enseignantId : '' })}`), jour = jourIso();
  return (
    <>
      <Entete titre="Séances et appel">{peut('absences_ens.declarer') && u.enseignantId && <DeclarerAbsence />}</Entete>
      <div className="sans-impression mb-4 flex flex-wrap items-center gap-2">
        <Bouton aria-label="Semaine précédente" onClick={() => setDebut(plusJours(debut, -7))}><ChevronLeft size={17} /></Bouton><Bouton onClick={() => setDebut(samedi(jour))}>Cette semaine</Bouton><Bouton aria-label="Semaine suivante" onClick={() => setDebut(plusJours(debut, 7))}><ChevronRight size={17} /></Bouton>
        <span className="ml-1 font-medium">Du {date(debut)} au {date(plusJours(debut, 6))}</span>
        {tout && u.enseignantId && <label className="ml-auto flex items-center gap-2"><input type="checkbox" checked={siennes} onChange={(e) => setSiennes(e.target.checked)} />Mes séances seulement</label>}
      </div>
      <Charge r={r}>{(d) => {
        const jours = Map.groupBy(d.lignes as Donnee[], (l) => l.date as string);
        if (!jours.size) return <div className="bloc"><Vide>Aucune séance cette semaine.</Vide></div>;
        return <div className="grid gap-4">{[...jours].map(([j, l]) => (
          <Bloc key={j} titre={<span className="first-letter:uppercase inline-block">{jourLong(j)}{j === jour && ' (aujourd’hui)'}</span>} serre>
            <table className="table"><thead><tr>{['Heure', 'Module', 'Public', tout && 'Enseignant', 'Salle', 'État', 'Actions'].filter(Boolean).map((t) => <th key={String(t)} scope="col">{t === 'Actions' ? <span className="sr-only">Actions</span> : t}</th>)}</tr></thead><tbody>{l.map((s) => {
              const mienne = s.enseignant_id === u.enseignantId, appelable = !s.appel_le && s.statut === 'programmee' && j <= jour && (mienne || peut('absences.saisir_tout'));
              return <tr key={s.id}><td className="whitespace-nowrap">{heure(s.debut)} à {heure(s.fin)}</td><td><Link className="lien font-medium" href={`/seances/${s.id}`}>{s.module}</Link> <Badge code={s.type} ton="neutre" /></td><td>{[s.promotion, s.groupe].filter(Boolean).join(', ')}</td>{tout && <td>{s.enseignant}</td>}<td>{s.salle}</td>
                <td><Badge code={s.statut} /> {s.nature !== 'normale' && <Badge code={s.nature} />} {s.appel_le && <span className="text-gris">{s.absents} absent{s.absents > 1 && 's'} sur {s.appeles}</span>}</td>
                <td><div className="flex justify-end gap-1.5">{appelable && <Link href={`/seances/${s.id}`} className="lien font-medium whitespace-nowrap">Faire l’appel</Link>}{s.absence_ens && (mienne || peut('absences_ens.consulter')) && <Link className="lien whitespace-nowrap" href={`/absences-enseignants/${s.absence_ens}`}>Voir l’absence</Link>}{appelable && !mienne && peut('absences_ens.constater') && <Bouton petit onClick={() => confirmer({ titre: 'Signaler une séance non assurée', texte: `${s.module}, ${s.type}, ${date(s.date)} à ${heure(s.debut)}. ${s.enseignant} sera prévenu et pourra apporter un justificatif.`, bouton: 'Signaler', chemin: '/absences-enseignants/constat', corps: { seanceId: s.id }, succes: 'Séance signalée' })}>Non assurée</Bouton>}</div></td></tr>;
            })}</tbody></table>
          </Bloc>
        ))}</div>;
      }}</Charge>
    </>
  );
}
function DeclarerAbsence() {
  const { u } = useSession(), { ouvrir } = useActions();
  const l = useApi(`/seances${requeteUrl({ du: plusJours(jourIso(), -7), au: plusJours(jourIso(), 60), enseignantId: u.enseignantId! })}`).d?.lignes as Donnee[] | undefined;
  const possibles = (l ?? []).filter((s) => s.statut === 'programmee' && !s.appel_le);
  return <Bouton icone={Plus} onClick={() => ouvrir({ titre: 'Déclarer une absence', chemin: '/absences-enseignants', multipart: true, bouton: 'Déclarer l’absence', succes: 'Absence déclarée. Vous pouvez proposer une récupération.', champs: [
    { cle: 'seanceIds', label: 'Séances concernées', type: 'multi', requis: true, choix: possibles.map((s) => [s.id, `${date(s.date)} à ${heure(s.debut)} : ${s.module}, ${s.type}, ${s.promotion} ${s.groupe ?? ''}`] as const) },
    { cle: 'motif', label: 'Motif', type: 'zone', requis: true, aide: 'Confidentiel : visible du chef du département uniquement.' }, { cle: 'fichier', label: 'Pièce justificative', type: 'fichier', aide: 'PDF, PNG ou JPEG, 8 Mo au plus. Même confidentialité que le motif.' }] })}>Déclarer une absence</Bouton>;
}

const ETATS = [['present', 'Présent'], ['absent', 'Absent'], ['retard', 'Retard']] as const;
export function Seance() {
  const { id } = useParams<{ id: string }>(), { agir, ouvrir } = useActions(), [choisis, setChoisis] = useState<Record<number, string>>({}), [obs, setObs] = useState(''), [envoi, setEnvoi] = useState(false);
  return <Charge r={useApi(`/seances/${id}`)}>{(s) => {
    const l = s.etudiants as Donnee[], faire = s.modifiable && !s.appel_le, etat = (e: Donnee) => (s.appel_le ? e.statut : (choisis[e.id] ?? 'present'));
    const compte = (x: string) => l.filter((e) => etat(e) === x).length;
    return (
      <>
        <Entete retour={['/seances', 'Séances']} titre={s.module} sous={<><Badge code={s.type} ton="neutre" />{[s.promotion, s.groupe].filter(Boolean).join(', ')}<span>{date(s.date)}, {heure(s.debut)} à {heure(s.fin)}, {s.salle}</span><Badge code={s.statut} /></>} />
        {faire && <p className="mb-3 text-gris">Tous les étudiants sont présents par défaut : indiquez seulement les absents et les retards. Une fois enregistré, l’appel se corrige avec un motif.</p>}
        {!faire && !s.appel_le && <Avis>{s.date > jourIso() ? 'L’appel sera possible le jour de la séance.' : 'L’appel n’est pas possible pour cette séance.'}</Avis>}
        <div className="bloc">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-trait px-4 py-2.5"><span><b className="font-semibold">{l.length}</b> étudiants</span>{(faire || s.appel_le) && <><span><b className="font-semibold">{compte('present')}</b> présent{compte('present') > 1 && 's'}</span><span className="text-rouge"><b className="font-semibold">{compte('absent')}</b> absent{compte('absent') > 1 && 's'}</span><span className="text-ambre"><b className="font-semibold">{compte('retard')}</b> en retard</span></>}{s.appel_le && <span className="ml-auto text-gris">Appel du {moment(s.appel_le)}{s.appel_par && `, par ${s.appel_par}`}</span>}</div>
          {!l.length ? <Vide>Aucun étudiant inscrit dans ce groupe.</Vide> : <ul>{l.map((e) => (
            <li key={e.id} className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-trait/70 px-4 py-2 last:border-0 ${etat(e) === 'absent' ? 'bg-rouge-pale/50' : etat(e) === 'retard' ? 'bg-ambre-pale/50' : ''}`}>
              <span className="min-w-0"><span className="font-medium">{e.nom} {e.prenom}</span> <span className="text-gris">{e.matricule}{e.groupe && `, ${e.groupe}`}</span></span>
              {faire ? <fieldset className="flex overflow-hidden rounded border border-[#a9b6c7]"><legend className="sr-only">Présence de {e.nom} {e.prenom}</legend>{ETATS.map(([k, t]) => <label key={k} className={`cursor-pointer border-l border-[#a9b6c7] px-3 py-1 first-of-type:border-l-0 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-bleu ${etat(e) === k ? { present: 'bg-vert text-white', absent: 'bg-rouge text-white', retard: 'bg-ambre text-white' }[k] : 'bg-white hover:bg-fond'}`}><input type="radio" className="sr-only" name={`e${e.id}`} checked={etat(e) === k} onChange={() => setChoisis({ ...choisis, [e.id]: k })} />{t}</label>)}</fieldset>
                : e.statut && <span className="flex items-center gap-2"><Badge code={e.statut} />{e.justification && <Badge code={e.justification} />}{s.modifiable && <Bouton petit onClick={() => ouvrir({ titre: `Corriger : ${e.nom} ${e.prenom}`, methode: 'PATCH', chemin: `/presences/${e.presenceId}`, bouton: 'Enregistrer la correction', succes: 'Correction enregistrée', champs: [{ cle: 'statut', label: 'Statut exact', type: 'choix', requis: true, choix: choix(...ETATS.map(([k]) => k).filter((k) => k !== e.statut)) }, CH.motif] })}>Corriger</Bouton>}</span>}
            </li>
          ))}</ul>}
          {faire && l.length > 0 && <div className="sticky bottom-0 flex flex-wrap items-end justify-between gap-3 border-t border-trait bg-white p-4"><label className="min-w-60 flex-1"><span className="mb-1 block">Observation <span className="text-gris">(facultatif)</span></span><input className="saisie" value={obs} dir="auto" onChange={(e) => setObs(e.target.value)} /></label><Bouton ton="principal" disabled={envoi} onClick={async () => { setEnvoi(true); await agir('POST', `/seances/${id}/appel`, { presences: l.map((e) => ({ etudiantId: e.id, statut: etat(e) })), observation: obs }, 'Appel enregistré'); setEnvoi(false); }}>Enregistrer l’appel</Bouton></div>}
        </div>
        {s.observation && <p className="mt-3"><span className="text-gris">Observation :</span> {s.observation}</p>}
        {s.corrections.length > 0 && <div className="mt-4"><Bloc titre="Corrections" serre><Table vide="" lignes={s.corrections} colonnes={[['Date', (c) => moment(c.le)], ['Étudiant', (c) => c.etudiant], ['Changement', (c) => `${libelle(c.ancien)} → ${libelle(c.nouveau)}`], ['Motif', (c) => c.motif], ['Par', (c) => c.par]]} /></Bloc></div>}
      </>
    );
  }}</Charge>;
}

const FILTRE_JUSTIFICATION = { cle: 'justification', label: 'Justification', choix: choix('non_justifiee', 'en_attente', 'justifiee') };
export function Absences() {
  const { peut } = useSession(), { ouvrir } = useActions(), fiche = (l: Donnee) => `/etudiants/${l.etudiant_id}`;
  const mod = { cle: 'module_id', label: 'Module', source: 'modules' };
  return (
    <>
      <Entete titre="Absences des étudiants" />
      <Onglets onglets={[
        { cle: 'bilan', titre: 'Bilan par étudiant', contenu: () => <Liste nom="bilan_absences" lien={fiche} lienSur="etudiant" filtres={[FILTRE_PROMOTION, FILTRE_GROUPE, mod, { cle: 'semestre_id', label: 'Semestre', source: 'semestres' }]} vide="Aucune absence enregistrée." /> },
        { cle: 'detail', titre: 'Toutes les absences', contenu: () => <Liste nom="absences" periode lien={(l) => `/seances/${l.seance_id}`} lienSur="module" filtres={[FILTRE_PROMOTION, FILTRE_GROUPE, mod, { cle: 'type', label: 'Type', choix: TYPES_SEANCE }, FILTRE_JUSTIFICATION]} vide="Aucune absence enregistrée." /> },
        { cle: 'justificatifs', titre: 'Justificatifs', si: peut('justificatifs.consulter'), contenu: () => <Liste nom="justificatifs" periode lien={(l) => `/justificatifs/${l.id}`} lienSur="etudiant" filtres={[{ cle: 'statut', label: 'Statut', choix: choix('en_attente', 'complement', 'accepte', 'refuse') }, FILTRE_PROMOTION]} vide="Aucun justificatif déposé." /> },
        { cle: 'alertes', titre: 'Alertes', si: peut('justificatifs.traiter'), contenu: () => <><p className="mb-3 max-w-3xl text-gris">Une alerte signale qu’un seuil validé par le département est atteint. Elle n’entraîne aucune sanction : la suite relève des responsables compétents.</p><Liste nom="alertes" lien={fiche} lienSur="etudiant" filtres={[{ cle: 'etat', label: 'Suivi', choix: choix('a_suivre', 'suivi') }]} vide="Aucun seuil atteint, ou aucun seuil validé dans les paramètres." actions={(l) => <Bouton petit onClick={() => ouvrir({ titre: `Suivi : ${l.etudiant}`, chemin: `/alertes/${l.id}/suivi`, bouton: 'Enregistrer le suivi', valeurs: { suivi: l.suivi }, champs: [{ cle: 'suivi', label: 'Démarche effectuée', type: 'zone', requis: true, aide: 'Par exemple : étudiant contacté, rendez-vous fixé.' }], succes: 'Suivi enregistré' })}>Consigner le suivi</Bouton>} /></> },
      ]} />
    </>
  );
}
export function Justificatif() {
  const { id } = useParams<{ id: string }>(), { u, peut } = useSession(), { ouvrir, fichier } = useActions();
  return <Charge r={useApi(`/justificatifs/${id}`)}>{(j) => {
    const statuer = (statut: string, titre: string, bouton: string) => ouvrir({ titre, chemin: `/justificatifs/${id}/decision`, bouton, champs: [{ ...CH.motif, aide: 'Communiqué à l’étudiant.' }], corps: (v) => ({ ...v, statut }), danger: statut === 'refuse', succes: 'Décision enregistrée' });
    return (
      <>
        <Entete retour={u.etudiantId ? ['/mes-absences', 'Mes absences'] : ['/absences?onglet=justificatifs', 'Justificatifs']} titre={u.etudiantId ? 'Mon justificatif' : `Justificatif de ${j.etudiant}`} sous={<><Badge code={j.statut} />Du {date(j.du)} au {date(j.au)}{j.hors_delai && <Badge ton="ambre">Déposé hors délai</Badge>}</>}>
          {peut('justificatifs.consulter') && <Bouton icone={FileText} onClick={() => fichier('POST', '/modeles/SMQ-JAE-Bi/generer', { params: { justificatifId: id } })}>Formulaire SMQ</Bouton>}
          {peut('justificatifs.traiter') && <>{j.statut !== 'refuse' && <Bouton ton="danger" onClick={() => statuer('refuse', 'Refuser ce justificatif', 'Refuser')}>Refuser</Bouton>}{j.statut !== 'complement' && <Bouton onClick={() => statuer('complement', 'Demander un complément', 'Envoyer la demande')}>Demander un complément</Bouton>}{j.statut !== 'accepte' && <Bouton ton="principal" onClick={() => statuer('accepte', 'Accepter ce justificatif', 'Accepter')}>Accepter</Bouton>}</>}
          {u.etudiantId && j.statut === 'complement' && <Bouton ton="principal" onClick={() => ouvrir({ titre: 'Compléter mon justificatif', chemin: `/justificatifs/${id}/complement`, multipart: true, bouton: 'Envoyer le complément', succes: 'Complément envoyé', champs: [{ cle: 'commentaire', label: 'Votre réponse', type: 'zone', requis: true }, { cle: 'fichier', label: 'Nouvelle pièce', type: 'fichier' }] })}>Compléter</Bouton>}
        </Entete>
        <div className="grid gap-4 lg:grid-cols-2">
          <Bloc titre="Dépôt"><Fiche lignes={[['Étudiant', !u.etudiantId && `${j.etudiant} (${j.matricule})`], ['Déposé le', moment(j.depose_le)], ['Motif', j.motif], ['Commentaire', j.commentaire], ['Origine', j.code_portail && `Portail étudiant, ${j.code_portail}`], ['Décision', j.motif_decision], ['Traité par', !u.etudiantId && j.traite_par_nom]]} />{j.fichier_id && <div className="mt-4"><Bouton icone={Download} onClick={() => fichier('GET', `/fichiers/${j.fichier_id}`)}>Télécharger la pièce</Bouton></div>}{j.pieces_anterieures.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2 text-gris">Pièces précédentes {j.pieces_anterieures.map((p: Donnee) => <Bouton key={p.id} petit icone={Download} onClick={() => fichier('GET', `/fichiers/${p.id}`)}>{p.nom}</Bouton>)}</div>}</Bloc>
          <Bloc titre="Absences de la période" serre><Table vide="Aucune absence enregistrée sur cette période." lignes={j.absences} colonnes={[['Date', (a) => `${date(a.date)} ${heure(a.debut)}`], ['Module', (a) => a.module], ['Type', (a) => libelle(a.type)], ['Justification', (a) => <Badge code={a.justification} />]]} /></Bloc>
          <div className="min-w-0 lg:col-span-2"><Bloc titre="Historique" serre><Table vide="" lignes={j.historique} colonnes={[['Date', (h) => moment(h.le)], ['Statut', (h) => <Badge code={h.statut} />], ['Motif', (h) => h.motif], ...(u.etudiantId ? [] : [['Par', (h: Donnee) => h.par] as [string, (h: Donnee) => string]])]} /></Bloc></div>
        </div>
      </>
    );
  }}</Charge>;
}
export function MesAbsences() {
  const { ouvrir } = useActions(), routeur = useRouter();
  return <Charge r={useApi('/moi/absences')}>{(d) => {
    const deposer = (jour = '') => ouvrir({ titre: 'Déposer un justificatif', chemin: '/justificatifs', multipart: true, bouton: 'Déposer', valeurs: { du: jour, au: jour }, succes: 'Justificatif déposé', apres: (r) => routeur.push(`/justificatifs/${r.id}`), champs: [
      { cle: 'du', label: 'Du', type: 'date', requis: true, max: jourIso() }, { cle: 'au', label: 'Au', type: 'date', requis: true }, { cle: 'motif', label: 'Motif', requis: true, large: true }, { cle: 'commentaire', label: 'Commentaire', type: 'zone' }, { cle: 'fichier', label: 'Pièce justificative', type: 'fichier', requis: true, aide: 'PDF, PNG ou JPEG, 8 Mo au plus. Visible du chef du département et de son adjoint uniquement.' }] });
    return (
      <>
        <Entete titre="Mes absences"><Bouton ton="principal" icone={Plus} onClick={() => deposer()}>Déposer un justificatif</Bouton></Entete>
        {d.delai !== null && <Avis>Un justificatif se dépose dans les {d.delai} jours qui suivent la fin de l’absence. Un dépôt plus tardif reste possible, mais il est signalé.</Avis>}
        <div className="grid gap-4 xl:grid-cols-2">
          <Bloc titre="Absences" serre><Table vide="Aucune absence enregistrée." lignes={d.absences} colonnes={[['Date', (l) => `${date(l.date)} ${heure(l.debut)}`], ['Module', (l) => `${l.module}, ${libelle(l.type)}`], ['Justification', (l) => <Badge code={l.justification} />], ['', (l) => l.justification === 'non_justifiee' && <Bouton petit onClick={() => deposer(l.date)}>Justifier</Bouton>]]} /></Bloc>
          <div className="grid content-start gap-4">
            <Bloc titre="Ce semestre, par module" serre><Table vide="Aucune absence ce semestre." lignes={d.parModule} colonnes={[['Module', (l) => l.module], ['Absences', (l) => nombre(l.total), 'nombre'], ['Non justifiées', (l) => nombre(l.non_justifiees), 'nombre']]} /></Bloc>
            <Bloc titre="Mes justificatifs" serre><Table vide="Aucun justificatif déposé." lignes={d.justificatifs} colonnes={[['Période', (l) => <Link className="lien" href={`/justificatifs/${l.id}`}>{date(l.du)} au {date(l.au)}</Link>], ['Motif', (l) => l.motif], ['Statut', (l) => <Badge code={l.statut} />], ['Réponse', (l) => l.motif_decision]]} /></Bloc>
          </div>
        </div>
      </>
    );
  }}</Charge>;
}

const LIEN_ABS = (l: Donnee) => `/absences-enseignants/${l.id}`;
export function AbsencesEnseignants() {
  const { u, peut } = useSession(), { ouvrir } = useActions(), routeur = useRouter(), miennes = useApi(peut('absences_ens.declarer') && u.enseignantId ? '/absences-enseignants/miennes' : null);
  return (
    <>
      <Entete titre="Absences des enseignants">{peut('absences_ens.declarer') && u.enseignantId && <DeclarerAbsence />}</Entete>
      <Onglets onglets={[
        { cle: 'liste', titre: 'Toutes les absences', si: peut('absences_ens.consulter'), contenu: () => <Liste nom="absences_enseignants" periode lien={LIEN_ABS} lienSur="enseignant" filtres={[{ cle: 'statut', label: 'Statut', choix: choix('declaree', 'constatee', 'en_verification', 'justifiee', 'non_justifiee') }, { cle: 'solution', label: 'Récupération', choix: [['sans_solution', 'Sans solution'], ['proposee', 'Proposée'], ['programmee', 'Programmée'], ['recuperee', 'Récupérée']] }, { cle: 'enseignant_id', label: 'Enseignant', source: 'enseignants' }]} vide="Aucune absence d’enseignant." /> },
        { cle: 'bilan', titre: 'Bilan', si: peut('absences_ens.consulter'), contenu: () => <Bilan /> },
        { cle: 'miennes', titre: 'Mes absences', si: peut('absences_ens.declarer') && !!u.enseignantId, contenu: () => <div className="bloc overflow-x-auto"><Charge r={miennes}>{(d) => <Table vide="Aucune absence enregistrée." lignes={d.lignes} colonnes={[['Séance', (l) => <Link className="lien font-medium" href={LIEN_ABS(l)}>{date(l.date)} {heure(l.debut)}</Link>], ['Module', (l) => `${l.module}, ${libelle(l.type)}`], ['Public', (l) => [l.promotion, l.groupe].filter(Boolean).join(', ')], ['Statut', (l) => <Badge code={l.statut} />], ['Récupération', (l) => <Badge code={l.solution} />]]} />}</Charge></div> },
        { cle: 'questionnaires', titre: 'Demandes d’explication', si: peut('questionnaires.gerer', 'questionnaires.repondre'), contenu: () => <>{peut('questionnaires.gerer') && <div className="mb-3 flex justify-end"><Bouton icone={Plus} onClick={() => ouvrir({ titre: 'Nouvelle demande d’explication', chemin: '/questionnaires', bouton: 'Envoyer la demande', champs: [{ ...CH.enseignant, large: true }, { cle: 'objet', label: 'Objet et faits', type: 'zone', requis: true, aide: 'Repris tel quel dans le formulaire SMQ-QST-Ar, rédigé en arabe.' }], succes: 'Demande envoyée', apres: (r) => routeur.push(`/questionnaires/${r.id}`) })}>Nouvelle demande</Bouton></div>}<Liste nom="questionnaires" lien={(l) => `/questionnaires/${l.id}`} lienSur="numero" filtres={[{ cle: 'etat', label: 'État', choix: choix('attendu', 'en_retard', 'repondu', 'clos') }]} vide="Aucune demande d’explication." /></> },
      ]} />
    </>
  );
}
function Bilan() { return <Liste nom="bilan_absences_enseignants" periode lien={(l) => `/enseignants/${l.id}`} lienSur="enseignant" vide="Aucune absence d’enseignant." />; }
export function AbsenceEnseignant() {
  const { id } = useParams<{ id: string }>(), { u, peut } = useSession(), { ouvrir, confirmer, fichier } = useActions();
  return <Charge r={useApi(`/absences-enseignants/${id}`)}>{(a) => {
    const soi = a.enseignant_id === u.enseignantId, tranchee = ['justifiee', 'non_justifiee'].includes(a.statut), active = (a.recuperations as Donnee[]).some((r) => r.statut !== 'refusee');
    return (
      <>
        <Entete retour={['/absences-enseignants', 'Absences des enseignants']} titre={`${a.module}, ${date(a.date)}`} sous={<>{a.enseignant}<Badge code={a.statut} /><Badge code={a.solution} /></>}>
          {soi && !tranchee && <Bouton onClick={() => ouvrir({ titre: 'Justifier mon absence', chemin: `/absences-enseignants/${id}/justifier`, multipart: true, bouton: 'Transmettre', valeurs: { motif: a.motif_confidentiel }, champs: [{ cle: 'motif', label: 'Motif', type: 'zone', requis: true, aide: 'Visible du chef du département uniquement.' }, { cle: 'fichier', label: 'Pièce', type: 'fichier' }], succes: 'Justification transmise' })}>Justifier</Bouton>}
          {peut('absences_ens.valider') && !soi && <Bouton onClick={() => ouvrir({ titre: 'Statuer sur cette absence', chemin: `/absences-enseignants/${id}/decision`, bouton: 'Enregistrer la décision', champs: [{ cle: 'statut', label: 'Décision', type: 'choix', requis: true, large: true, choix: choix('justifiee', 'non_justifiee', 'en_verification') }, CH.motif], succes: 'Décision enregistrée' })}>Statuer</Bouton>}
          {peut('recuperations.proposer') && (soi || peut('absences_ens.consulter')) && !active && <Bouton ton="principal" onClick={() => ouvrir({ titre: 'Proposer une récupération', chemin: `/absences-enseignants/${id}/recuperation`, bouton: 'Proposer', valeurs: { nature: 'recuperation' }, succes: 'Proposition enregistrée', champs: [{ cle: 'nature', label: 'Solution', type: 'choix', requis: true, choix: choix('recuperation', 'remplacement') }, { ...CH.enseignant, cle: 'enseignantId', label: 'Remplaçant', si: (v) => v.nature === 'remplacement' }, { cle: 'date', label: 'Date', type: 'date', requis: true, min: jourIso() }, { cle: 'creneauId', label: 'Créneau', type: 'choix', source: 'creneaux', requis: true }, { cle: 'salleId', label: 'Salle', type: 'choix', source: 'salles', vide: 'En ligne', filtre: (o) => (a.type === 'TP') === (o.type === 'TP') }] })}>Proposer une récupération</Bouton>}
        </Entete>
        <div className="grid gap-4 lg:grid-cols-2">
          <Bloc titre="Séance manquée"><Fiche lignes={[['Séance', `${a.type}, ${date(a.date)} à ${heure(a.debut)}, ${a.salle}`], ['Public', [a.promotion, a.groupe].filter(Boolean).join(', ')], ['Origine', <Badge key="o" code={a.origine} />], ['Signalée le', moment(a.signale_le)]]} /></Bloc>
          <Bloc titre="Justification">
            {a.masque ? <p className="text-gris">Le motif{a.piece_jointe ? ' et la pièce sont réservés' : ' est réservé'} au chef du département.</p> : <Fiche lignes={[['Motif', a.motif_confidentiel ?? 'Non communiqué'], ['Pièce', a.fichier_id && <Bouton key="p" petit icone={Download} onClick={() => fichier('GET', `/fichiers/${a.fichier_id}`)}>{a.fichier_nom}</Bouton>], ['Pièces précédentes', a.pieces_anterieures.length > 0 && <span key="a" className="flex flex-wrap gap-2">{a.pieces_anterieures.map((p: Donnee) => <Bouton key={p.id} petit icone={Download} onClick={() => fichier('GET', `/fichiers/${p.id}`)}>{p.nom}</Bouton>)}</span>]]} />}
            {a.decision_motif && <div className="mt-3 border-t border-trait pt-3"><Fiche lignes={[['Décision', a.decision_motif], ['Prise le', moment(a.decide_le)], ...a.decisions_anterieures.map((x: Donnee) => [`Décision du ${moment(x.le)}`, x.motif] as [string, string])]} /></div>}
          </Bloc>
          <div className="min-w-0 lg:col-span-2"><Bloc titre="Récupération ou remplacement" serre><Table vide="Aucune solution proposée pour cette séance." lignes={a.recuperations} colonnes={[['Solution', (r) => <Badge code={r.nature} />], ['Date', (r) => `${date(r.date)}, ${heure(r.debut)} à ${heure(r.fin)}`], ['Enseignant', (r) => r.enseignant], ['Salle', (r) => r.salle ?? 'En ligne'], ['Statut', (r) => <Badge code={r.statut} />], ['Motif', (r) => r.motif], ['', (r) => r.statut === 'proposee' && peut('recuperations.valider') && <span className="flex justify-end gap-1"><Bouton petit ton="danger" onClick={() => ouvrir({ titre: 'Refuser cette proposition', chemin: `/recuperations/${r.id}/decision`, bouton: 'Refuser', danger: true, champs: [CH.motif], corps: (v) => ({ accepter: false, motif: v.motif }), succes: 'Proposition refusée' })}>Refuser</Bouton><Bouton petit ton="principal" onClick={() => confirmer({ titre: 'Valider cette proposition', texte: 'La séance sera ajoutée à l’emploi du temps, puis l’enseignant et les étudiants seront prévenus.', bouton: 'Valider', chemin: `/recuperations/${r.id}/decision`, corps: { accepter: true }, succes: 'Séance programmée' })}>Valider</Bouton></span>]]} /></Bloc></div>
        </div>
      </>
    );
  }}</Charge>;
}
export function Questionnaire() {
  const { id } = useParams<{ id: string }>(), { peut } = useSession(), { ouvrir, fichier } = useActions();
  return <Charge r={useApi(`/questionnaires/${id}`)}>{(q) => (
    <>
      <Entete retour={['/absences-enseignants?onglet=questionnaires', 'Demandes d’explication']} titre={`Demande ${q.numero}`} sous={`${q.enseignant}, ${q.grade}`}>
        {peut('questionnaires.gerer') && <Bouton icone={FileText} onClick={() => fichier('POST', '/modeles/SMQ-QST-Ar/generer', { params: { questionnaireId: id } })}>Formulaire SMQ</Bouton>}
        {q.soi && !q.repondu_le && <Bouton ton="principal" onClick={() => ouvrir({ titre: 'Répondre', chemin: `/questionnaires/${id}/reponse`, bouton: 'Envoyer la réponse', champs: [{ cle: 'reponse', label: 'Votre réponse', type: 'zone', requis: true, aide: 'La réponse est définitive une fois envoyée.' }], succes: 'Réponse envoyée' })}>Répondre</Bouton>}
        {peut('questionnaires.gerer') && !q.soi && !q.avis_le && <Bouton ton="principal" onClick={() => ouvrir({ titre: 'Avis du responsable direct', chemin: `/questionnaires/${id}/avis`, bouton: 'Enregistrer l’avis', champs: [{ cle: 'avis', label: 'Avis', type: 'zone', requis: true }], succes: 'Avis enregistré' })}>Donner un avis</Bouton>}
      </Entete>
      <div className="max-w-3xl"><Bloc><Fiche lignes={[['Émise le', moment(q.emis_le)], ['Objet', q.objet], ['Remise le', q.remis_le ? moment(q.remis_le) : 'Pas encore ouverte par l’intéressé'], ['Réponse avant le', q.echeance && moment(q.echeance)], ['Réponse', q.reponse], ['Répondue le', moment(q.repondu_le)], ['Avis', q.avis_responsable]]} /></Bloc></div>
    </>
  )}</Charge>;
}
