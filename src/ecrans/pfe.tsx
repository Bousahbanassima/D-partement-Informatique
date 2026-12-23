'use client';
import { useParams, useRouter } from 'next/navigation';
import { FileText, Plus } from 'lucide-react';
import { useState } from 'react';
import { libelle } from '@/partage/libelles';
import { appel, date, heure, jourIso, moment, nombre, useApi, type Donnee } from '@/ui/api';
import { Badge, Bloc, Bouton, Charge, Entete, Fiche, Onglets, Table, useSession } from '@/ui/base';
import { Formulaire, useActions, type Champ } from '@/ui/formulaire';
import { Liste } from '@/ui/liste';
import { CH, choix, FILTRE_PROMOTION } from './commun';

const champsPfe = (gere: boolean): Champ[] => [
  { ...CH.promotion, filtre: (o) => ['L3', 'M2'].includes(o.niveau) }, { cle: 'langue', label: 'Langue du mémoire', requis: true }, { cle: 'sujet', label: 'Sujet', requis: true, large: true }, { cle: 'description', label: 'Description', type: 'zone' },
  ...(gere ? [{ ...CH.enseignant, cle: 'encadreurId', label: 'Encadreur' }] : []), { cle: 'coEncadreur', label: 'Co-encadreur' }, { cle: 'organisme', label: 'Organisme d’accueil' }, { cle: 'etudiantIds', label: 'Étudiants', type: 'etudiants', aide: 'Quatre au plus, inscrits dans la promotion choisie.' },
];
export function Pfes() {
  const { u, peut } = useSession(), { ouvrir } = useActions(), routeur = useRouter(), gere = peut('pfe.gerer', 'pfe.gerer_tout');
  return (
    <>
      <Entete titre={u.etudiantId ? 'Mon PFE' : 'PFE et soutenances'}>{peut('pfe.proposer') && <Bouton ton="principal" icone={Plus} onClick={() => ouvrir({ titre: 'Proposer un sujet', chemin: '/pfe', bouton: 'Proposer le sujet', champs: champsPfe(gere), valeurs: { langue: 'Français', encadreurId: u.enseignantId }, succes: 'Sujet enregistré', apres: (r) => routeur.push(`/pfe/${r.id}`) })}>Proposer un sujet</Bouton>}</Entete>
      <Onglets onglets={[
        { cle: 'projets', titre: 'Projets', contenu: () => <Liste nom="pfe" lien={(l) => `/pfe/${l.id}`} lienSur="sujet" filtres={u.etudiantId ? [] : [FILTRE_PROMOTION, { cle: 'statut', label: 'Statut', choix: choix('propose', 'valide', 'en_cours', 'pret', 'soutenu', 'refuse') }, ...(peut('pfe.consulter') ? [{ cle: 'encadreur_id', label: 'Encadreur', source: 'enseignants' }] : [])]} vide={u.etudiantId ? 'Aucun PFE ne vous est rattaché.' : 'Aucun projet enregistré.'} /> },
        { cle: 'soutenances', titre: 'Planning des soutenances', contenu: () => <Liste nom="soutenances" periode lien={(l) => `/pfe/${l.pfe_id}`} lienSur="sujet" filtres={u.etudiantId ? [] : [FILTRE_PROMOTION]} vide="Aucune soutenance planifiée." /> },
      ]} />
    </>
  );
}
function EditeurSoutenance({ f }: { f: Donnee }) {
  const { fermer, annoncer } = useActions(), profs = (useApi('/options/enseignants').d?.options ?? []) as Donnee[];
  const [jury, setJury] = useState<{ enseignantId: number; role: string }[]>(f.jury.length ? f.jury.map((j: Donnee) => ({ enseignantId: j.enseignantId, role: j.role })) : [{ enseignantId: f.encadreur_id, role: 'encadreur' }]), [e, setE] = useState(''), [r, setR] = useState('examinateur'), so = f.soutenance;
  return <Formulaire bouton="Enregistrer la soutenance" annuler={fermer} valeurs={so ? { date: so.date, debut: heure(so.debut), fin: heure(so.fin), salleId: so.salle_id } : {}} champs={[{ cle: 'date', label: 'Date', type: 'date', requis: true, min: jourIso() }, { cle: 'salleId', label: 'Salle', type: 'choix', source: 'salles', requis: true }, { cle: 'debut', label: 'Début', type: 'heure', requis: true }, { cle: 'fin', label: 'Fin', type: 'heure', requis: true }]}
    envoyer={async (v) => { await appel('PUT', `/pfe/${f.id}/soutenance`, { ...v, jury }); fermer(); await annoncer('Soutenance enregistrée. Le jury et les étudiants sont prévenus.'); }}
    pied={() => <fieldset className="mt-4 rounded border border-trait p-3"><legend className="px-1 font-medium">Jury</legend>
      {jury.map((j) => <div key={j.enseignantId} className="mb-1 flex items-center justify-between gap-2"><span>{profs.find((p) => p.id === j.enseignantId)?.libelle} <span className="text-gris">({libelle(j.role).toLowerCase()})</span></span><Bouton petit onClick={() => setJury(jury.filter((x) => x !== j))}>Retirer</Bouton></div>)}
      <div className="mt-2 flex flex-wrap gap-2"><select aria-label="Membre du jury" className="saisie max-w-56" value={e} onChange={(x) => setE(x.target.value)}><option value="">Choisir un enseignant…</option>{profs.filter((p) => !jury.some((j) => j.enseignantId === p.id)).map((p) => <option key={p.id} value={p.id}>{p.libelle}</option>)}</select><select aria-label="Rôle dans le jury" className="saisie max-w-44" value={r} onChange={(x) => setR(x.target.value)}>{choix('president', 'examinateur', 'encadreur', 'invite').map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select><Bouton disabled={!e} onClick={() => { setJury([...jury, { enseignantId: Number(e), role: r }]); setE(''); }}>Ajouter</Bouton></div>
    </fieldset>} />;
}
const SUITES: Record<string, [string, string][]> = { propose: [['refuse', 'Refuser'], ['valide', 'Valider le sujet']], valide: [['refuse', 'Refuser'], ['en_cours', 'Démarrer le projet']], en_cours: [['pret', 'Autoriser à soutenir']], pret: [['en_cours', 'Remettre en cours']], refuse: [['valide', 'Valider le sujet']] };
export function Pfe() {
  const { id } = useParams<{ id: string }>(), { u, peut } = useSession(), { ouvrir, montrer, fichier } = useActions();
  return <Charge r={useApi(`/pfe/${id}`)}>{(f) => {
    const so = f.soutenance;
    return (
      <>
        <Entete retour={['/pfe', u.etudiantId ? 'Mon PFE' : 'PFE et soutenances']} titre={f.sujet} sous={<>{f.promotion}<Badge code={f.statut} /></>}>
          {(f.peutGerer || f.estEncadreur) && peut('documents.generer', 'documents.generer_siens') && <Bouton icone={FileText} onClick={() => ouvrir({ titre: 'Demande de stage de fin d’études', chemin: '/modeles/SMQ-DSPFE-Ar/generer', telechargement: true, bouton: 'Générer le document', champs: [{ cle: 'organisme', label: 'Organisme d’accueil', large: true }], valeurs: { organisme: f.organisme }, corps: (v) => ({ params: { pfeId: id, organisme: v.organisme } }) })}>Demande de stage</Bouton>}
          {(f.peutGerer || (f.estEncadreur && f.statut === 'propose')) && f.statut !== 'soutenu' && <Bouton onClick={() => ouvrir({ titre: 'Modifier le projet', methode: 'PATCH', chemin: `/pfe/${id}`, bouton: 'Enregistrer', champs: champsPfe(f.peutGerer), noms: Object.fromEntries(f.etudiants.map((e: Donnee) => [e.id, `${e.nom} (${e.matricule})`])), valeurs: { promotionId: f.promotion_id, langue: f.langue, sujet: f.sujet, description: f.description, encadreurId: f.encadreur_id, coEncadreur: f.co_encadreur, organisme: f.organisme, etudiantIds: f.etudiants.map((e: Donnee) => e.id) }, succes: 'Projet enregistré' })}>Modifier</Bouton>}
          {(f.peutGerer || f.estEncadreur) && ['valide', 'en_cours', 'pret'].includes(f.statut) && <Bouton onClick={() => ouvrir({ titre: 'Consigner l’avancement', chemin: `/pfe/${id}/suivi`, bouton: 'Enregistrer', valeurs: { avancement: f.avancement }, champs: [{ cle: 'avancement', label: 'Avancement (%)', type: 'nombre', requis: true, min: 0, max: 100, pas: 5 }, { cle: 'commentaire', label: 'Commentaire', type: 'zone', requis: true }], succes: 'Avancement enregistré' })}>Avancement</Bouton>}
          {f.peutGerer && f.statut === 'pret' && <Bouton onClick={() => montrer(so ? 'Déplacer la soutenance' : 'Planifier la soutenance', <EditeurSoutenance f={f} />)}>{so ? 'Déplacer la soutenance' : 'Planifier la soutenance'}</Bouton>}
          {f.peutGerer && f.statut === 'pret' && so && so.date <= jourIso() && <Bouton ton="principal" onClick={() => ouvrir({ titre: 'Résultat de la soutenance', chemin: `/pfe/${id}/resultat`, bouton: 'Enregistrer le résultat', champs: [{ cle: 'note', label: 'Note sur 20', type: 'nombre', requis: true, min: 0, max: 20, pas: 0.25 }, { cle: 'observations', label: 'Observations', type: 'zone' }], succes: 'Résultat enregistré' })}>Enregistrer le résultat</Bouton>}
          {f.peutGerer && (SUITES[f.statut] ?? []).map(([statut, titre], i, l) => <Bouton key={statut} ton={statut === 'refuse' ? 'danger' : i === l.length - 1 && f.statut !== 'pret' ? 'principal' : 'simple'} onClick={() => ouvrir({ titre, chemin: `/pfe/${id}/statut`, bouton: titre, danger: statut === 'refuse', champs: [{ cle: 'motif', label: 'Commentaire', type: 'zone', requis: statut === 'refuse' || (f.statut === 'pret' && !!f.soutenance), aide: f.statut === 'pret' && f.soutenance ? 'La soutenance planifiée sera annulée, la salle et le jury libérés.' : undefined }], corps: (v) => ({ ...v, statut }), succes: 'État du projet enregistré' })}>{titre}</Bouton>)}
        </Entete>
        <div className="grid gap-4 lg:grid-cols-2">
          <Bloc titre="Projet"><Fiche lignes={[['Étudiants', f.etudiants.map((e: Donnee) => `${e.nom} (${e.matricule})`).join('\n') || 'Aucun étudiant affecté'], ['Encadreur', f.encadreur], ['Co-encadreur', f.co_encadreur], ['Organisme', f.organisme], ['Langue', f.langue], ['Avancement', <span key="a" className="flex items-center gap-2"><span role="progressbar" aria-label="Avancement" aria-valuenow={f.avancement} aria-valuemin={0} aria-valuemax={100} className="h-2 w-32 overflow-hidden rounded-full bg-[#dfe6ee]"><span className="block h-full bg-bleu" style={{ width: `${f.avancement}%` }} /></span>{f.avancement} %</span>], ['Description', f.description]]} /></Bloc>
          <Bloc titre="Soutenance">{so ? <Fiche lignes={[['Date', `${date(so.date)}, ${heure(so.debut)} à ${heure(so.fin)}`], ['Salle', so.salle], ['Jury', f.jury.map((j: Donnee) => `${j.nom}, ${j.grade} (${libelle(j.role).toLowerCase()})`).join('\n')], ['Note', so.note !== null && `${nombre(so.note)} sur 20`], ['Observations', so.observations]]} /> : <p className="text-gris">Pas encore planifiée.</p>}</Bloc>
          <div className="min-w-0 lg:col-span-2"><Bloc titre="Suivi" serre><Table vide="Aucun suivi consigné." lignes={f.suivis} colonnes={[['Date', (v) => moment(v.le)], ['Avancement', (v) => `${v.avancement} %`, 'nombre'], ['Commentaire', (v) => v.commentaire], ['Par', (v) => v.par]]} /></Bloc></div>
        </div>
      </>
    );
  }}</Charge>;
}

const TYPES = choix('equipe_formation', 'comite_pedagogique', 'conseil_departement', 'coordination', 'autre');
export function Reunions() {
  const { peut } = useSession(), { ouvrir } = useActions(), routeur = useRouter();
  return (
    <>
      <Entete titre="Réunions">{peut('reunions.gerer') && <Bouton ton="principal" icone={Plus} onClick={() => ouvrir({ titre: 'Organiser une réunion', chemin: '/reunions', bouton: 'Convoquer', valeurs: { type: 'equipe_formation' }, succes: 'Réunion créée, participants convoqués', apres: (r) => routeur.push(`/reunions/${r.id}`), champs: [{ cle: 'titre', label: 'Objet', requis: true, large: true }, { cle: 'type', label: 'Type', type: 'choix', choix: TYPES, requis: true }, { cle: 'specialiteId', label: 'Filière', type: 'choix', source: 'specialites', vide: 'Tout le département' }, { cle: 'date', label: 'Date', type: 'date', requis: true, min: jourIso() }, { cle: 'heure', label: 'Heure', type: 'heure', requis: true }, { cle: 'lieu', label: 'Lieu', requis: true, large: true }, { cle: 'ordreDuJour', label: 'Ordre du jour', type: 'zone', requis: true }, { cle: 'participants', label: 'Participants', type: 'multi', source: 'utilisateurs', requis: true }] })}>Organiser une réunion</Bouton>}</Entete>
      <Liste nom="reunions" periode lien={(l) => `/reunions/${l.id}`} lienSur="titre" filtres={[{ cle: 'type', label: 'Type', choix: TYPES }, { cle: 'statut', label: 'Statut', choix: choix('planifiee', 'tenue', 'reportee', 'annulee') }]} vide="Aucune réunion à laquelle vous participez." />
    </>
  );
}
export function Reunion() {
  const { id } = useParams<{ id: string }>(), { ouvrir, fichier } = useActions();
  return <Charge r={useApi(`/reunions/${id}`)}>{(r) => (
    <>
      <Entete retour={['/reunions', 'Réunions']} titre={r.titre} sous={<><Badge code={r.type} />{date(r.date)} à {heure(r.heure)}, {r.lieu}<Badge code={r.statut} /></>}>
        {r.modifiable && ['planifiee', 'reportee'].includes(r.statut) && <><Bouton ton="danger" onClick={() => ouvrir({ titre: 'Annuler la réunion', chemin: `/reunions/${id}/issue`, bouton: 'Annuler la réunion', danger: true, champs: [CH.motif], corps: (v) => ({ ...v, statut: 'annulee' }), succes: 'Réunion annulée' })}>Annuler la réunion</Bouton><Bouton onClick={() => ouvrir({ titre: 'Reporter la réunion', chemin: `/reunions/${id}/issue`, bouton: 'Reporter', champs: [{ cle: 'date', label: 'Nouvelle date', type: 'date', min: jourIso() }, { cle: 'heure', label: 'Heure', type: 'heure' }, CH.motif], corps: (v) => ({ ...v, statut: 'reportee' }), succes: 'Réunion reportée' })}>Reporter</Bouton></>}
        {r.modifiable && r.statut === 'tenue' && <Bouton icone={FileText} onClick={() => fichier('POST', '/modeles/PROV-PV-REUNION-Fr/generer', { params: { reunionId: id } })}>Procès-verbal (Word)</Bouton>}
        {r.modifiable && r.statut !== 'annulee' && r.date <= jourIso() && <Bouton ton="principal" onClick={() => ouvrir({ titre: 'Présences et compte rendu', large: true, chemin: `/reunions/${id}/issue`, bouton: 'Enregistrer le compte rendu', valeurs: { compteRendu: r.compte_rendu, presents: r.participants.filter((p: Donnee) => p.present !== false).map((p: Donnee) => p.id) }, champs: [{ cle: 'presents', label: 'Présents', type: 'multi', choix: r.participants.map((p: Donnee) => [p.id, p.nom] as const) }, { cle: 'compteRendu', label: 'Compte rendu', type: 'zone', requis: true }, ...(r.statut === 'tenue' ? [CH.motif] : [])], corps: (v) => ({ ...v, statut: 'tenue' }), succes: 'Compte rendu enregistré' })}>Compte rendu</Bouton>}
      </Entete>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="grid min-w-0 content-start gap-4"><Bloc titre="Ordre du jour"><p className="whitespace-pre-line" dir="auto">{r.ordre_du_jour}</p></Bloc><Bloc titre="Compte rendu">{r.compte_rendu ? <p className="whitespace-pre-line" dir="auto">{r.compte_rendu}</p> : <p className="text-gris">Pas encore rédigé.</p>}</Bloc></div>
        <Bloc titre="Participants" serre><Table vide="" lignes={r.participants} colonnes={[['Nom', (p) => p.nom], ['Présence', (p) => (p.present === null ? '' : <Badge code={p.present ? 'present' : 'absent'} />)]]} /><p className="border-t border-trait px-3 py-2 text-gris">Organisée par {r.organisateur}{r.specialite && `, ${r.specialite}`}</p></Bloc>
      </div>
    </>
  )}</Charge>;
}
