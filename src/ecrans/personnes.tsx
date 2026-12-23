'use client';
import { useParams, useRouter } from 'next/navigation';
import { useState, type ComponentProps } from 'react';
import { Archive, Pencil, Plus, Upload } from 'lucide-react';
import { libelle } from '@/partage/libelles';
import { JOURS } from '@/server/services/edt-regles';
import { date, heure, moment, nombre, useApi, type Donnee } from '@/ui/api';
import { Avis, Badge, Bloc, Bouton, Charge, Entete, Fiche, Onglets, Table, useSession } from '@/ui/base';
import { useActions, type Champ } from '@/ui/formulaire';
import { FILTRE_ARCHIVES, Liste } from '@/ui/liste';
import { CH, choix, FILTRE_GROUPE, FILTRE_PROMOTION, garder, TYPES_SEANCE } from './commun';

const ETUDIANT: Champ[] = [
  { cle: 'matricule', label: 'Matricule', requis: true }, { cle: 'email', label: 'Courriel', type: 'email' }, { cle: 'nom', label: 'Nom', requis: true }, { cle: 'prenom', label: 'Prénom', requis: true }, { cle: 'nomAr', label: 'Nom en arabe' }, { cle: 'prenomAr', label: 'Prénom en arabe' },
  { cle: 'dateNaissance', label: 'Date de naissance', type: 'date' }, { cle: 'lieuNaissance', label: 'Lieu de naissance' }, { cle: 'telephone', label: 'Téléphone' },
];
const cles = (c: Champ[]) => c.map((x) => x.cle);

function ApercuImport({ r, enregistrer }: { r: Donnee; enregistrer: () => void }) {
  return (
    <>
      <p className="mb-3"><b className="font-semibold">{r.nouveaux}</b> à créer, <b className="font-semibold">{r.existants}</b> déjà connus, <b className="font-semibold">{r.erreurs}</b> en erreur. Les lignes en erreur ne seront pas enregistrées.</p>
      <div className="mb-4 max-h-96 overflow-auto rounded border border-trait"><Table vide="Fichier vide." lignes={r.lignes} colonnes={[['Ligne', (l) => l.numero, 'nombre'], ['Matricule', (l) => l.matricule], ['Nom et prénom', (l) => `${l.nom} ${l.prenom}`], ['Groupe', (l) => l.groupe], ['Résultat', (l) => l.etat === 'erreur' ? <span className="text-rouge">{l.erreurs.join('. ')}</span> : <><Badge ton={l.etat === 'nouveau' ? 'vert' : 'neutre'}>{l.etat === 'nouveau' ? 'À créer' : 'Déjà connu'}</Badge>{l.avertissements.length > 0 && <span className="ml-2 text-ambre">{l.avertissements.join('. ')}</span>}</>]]} /></div>
      <div className="flex justify-end"><Bouton ton="principal" disabled={!(r.nouveaux + r.existants)} onClick={enregistrer}>Enregistrer {r.nouveaux + r.existants} étudiants</Bouton></div>
    </>
  );
}
export function Etudiants() {
  const { peut } = useSession(), { ouvrir, montrer } = useActions(), routeur = useRouter();
  const importer = () => ouvrir({
    titre: 'Importer une liste d’étudiants', bouton: 'Contrôler le fichier', chemin: '/etudiants/import', multipart: true, corps: (v) => ({ ...v, confirmer: 'false' }),
    intro: <p className="mb-4 text-gris">Colonnes attendues : Matricule, Nom, Prénom, et au besoin Groupe, Date de naissance, Lieu de naissance, Courriel. Rien n’est enregistré avant votre confirmation.</p>,
    champs: [{ ...CH.promotion, large: true }, { cle: 'fichier', label: 'Fichier Excel ou CSV', type: 'fichier', requis: true, accepte: '.xlsx,.csv' }],
    apres: (r, v) => montrer('Contrôle avant import', <Confirmation r={r} v={v} />, true),
  });
  return (
    <>
      <Entete titre="Étudiants">
        {peut('etudiants.importer') && <Bouton icone={Upload} onClick={importer}>Importer une liste</Bouton>}
        {peut('etudiants.creer') && <Bouton ton="principal" icone={Plus} onClick={() => ouvrir({ titre: 'Nouvel étudiant', bouton: 'Créer la fiche', chemin: '/etudiants', champs: [...ETUDIANT, CH.promotion, { ...CH.groupe, vide: 'Sans groupe' }], succes: 'Fiche créée', apres: (r) => routeur.push(`/etudiants/${r.id}`) })}>Nouvel étudiant</Bouton>}
      </Entete>
      <Liste nom="etudiants" lien={(l) => `/etudiants/${l.id}`} lienSur="nom" filtres={[FILTRE_PROMOTION, FILTRE_GROUPE, { cle: 'statut', label: 'Statut', choix: choix('inscrit', 'redoublant', 'conge', 'abandon', 'exclu', 'diplome') }, FILTRE_ARCHIVES]} vide="Aucun étudiant. Créez une fiche ou importez une liste." />
    </>
  );
}
function Confirmation({ r, v }: { r: Donnee; v: Donnee }) {
  const { agir, fermer } = useActions();
  return <ApercuImport r={r} enregistrer={async () => { const f = new FormData(); f.set('promotionId', v.promotionId); f.set('fichier', v.fichier); f.set('confirmer', 'true'); if (await agir('POST', '/etudiants/import', f, 'Liste importée')) fermer(); }} />;
}
export function Etudiant() {
  const { id } = useParams<{ id: string }>(), { peut } = useSession(), { ouvrir, confirmer } = useActions(), routeur = useRouter();
  return <Charge r={useApi(`/etudiants/${id}`)}>{(e) => {
    const i = e.inscriptions[0];
    return (
      <>
        <Entete retour={['/etudiants', 'Étudiants']} titre={`${e.nom} ${e.prenom}`} sous={<>{e.matricule}{i && <span>{i.promotion}{i.groupe && `, groupe ${i.groupe}`}</span>}{i && <Badge code={i.statut} />}{e.archiveLe && <Badge ton="ambre">Archivé</Badge>}</>}>
          {peut('etudiants.modifier') && !e.archiveLe && <>
            <Bouton icone={Pencil} onClick={() => ouvrir({ titre: 'Modifier l’identité', methode: 'PATCH', chemin: `/etudiants/${id}`, champs: ETUDIANT, valeurs: garder(e, ...cles(ETUDIANT)), bouton: 'Enregistrer', succes: 'Fiche enregistrée' })}>Modifier</Bouton>
            <Bouton onClick={() => ouvrir({ titre: 'Inscription et groupe', chemin: `/etudiants/${id}/inscription`, bouton: 'Enregistrer l’inscription', succes: 'Inscription enregistrée', valeurs: { promotionId: i?.promotionId, groupeId: i?.groupeId, statut: i?.statut ?? 'inscrit' }, champs: [CH.promotion, { ...CH.groupe, vide: 'Sans groupe' }, { cle: 'statut', label: 'Statut', type: 'choix', requis: true, choix: choix('inscrit', 'redoublant', 'conge', 'abandon', 'exclu', 'diplome') }, CH.motif] })}>Inscription et groupe</Bouton>
          </>}
          {peut('etudiants.archiver') && !e.archiveLe && <Bouton ton="danger" icone={Archive} onClick={() => ouvrir({ titre: 'Archiver ce dossier', chemin: `/etudiants/${id}/archiver`, bouton: 'Archiver le dossier', danger: true, champs: [CH.motif], intro: <p className="mb-4">Le dossier sort des listes courantes et le compte de l’étudiant est désactivé. L’historique est conservé.</p>, succes: 'Dossier archivé', apres: () => routeur.push('/etudiants') })}>Archiver</Bouton>}
          {peut('etudiants.archiver') && e.archiveLe && <Bouton onClick={() => confirmer({ titre: 'Restaurer ce dossier', texte: 'Le dossier réapparaît dans les listes. Le compte de l’étudiant reste désactivé jusqu’à sa réactivation par l’administrateur.', bouton: 'Restaurer', chemin: `/etudiants/${id}/restaurer`, succes: 'Dossier restauré' })}>Restaurer</Bouton>}
        </Entete>
        <div className="grid gap-4 lg:grid-cols-2">
          <Bloc titre="Identité"><Fiche lignes={[['Nom en arabe', [e.nomAr, e.prenomAr].filter(Boolean).join(' ')], ['Naissance', [date(e.dateNaissance), e.lieuNaissance].filter(Boolean).join(', ')], ['Courriel', e.email], ['Téléphone', e.telephone]]} /></Bloc>
          <Bloc titre="Inscriptions" serre><Table vide="Aucune inscription." lignes={e.inscriptions} colonnes={[['Année', (l) => l.annee], ['Promotion', (l) => l.promotion], ['Groupe', (l) => l.groupe], ['Statut', (l) => <Badge code={l.statut} />]]} /></Bloc>
          <Bloc titre="Absences" serre><Table vide="Aucune absence enregistrée." lignes={e.absences} colonnes={[['Date', (l) => `${date(l.date)} ${heure(l.debut)}`], ['Module', (l) => l.module], ['Type', (l) => libelle(l.type)], ['Justification', (l) => <Badge code={l.justification} />]]} /></Bloc>
          {e.complet && <Bloc titre="Changements de groupe" serre><Table vide="Aucun changement de groupe." lignes={e.mouvements} colonnes={[['Date', (l) => moment(l.le)], ['De', (l) => l.ancien ?? 'Sans groupe'], ['Vers', (l) => l.nouveau ?? 'Sans groupe'], ['Motif', (l) => l.motif], ['Par', (l) => l.par]]} /></Bloc>}
        </div>
      </>
    );
  }}</Charge>;
}

const ENSEIGNANT: Champ[] = [
  { cle: 'matricule', label: 'Matricule', requis: true }, { cle: 'grade', label: 'Grade', requis: true }, { cle: 'nom', label: 'Nom', requis: true }, { cle: 'prenom', label: 'Prénom', requis: true }, { cle: 'nomAr', label: 'Nom en arabe' }, { cle: 'prenomAr', label: 'Prénom en arabe' },
  { cle: 'statut', label: 'Statut', type: 'choix', choix: choix('permanent', 'vacataire'), requis: true }, { cle: 'specialite', label: 'Spécialité' }, { cle: 'email', label: 'Courriel', type: 'email' }, { cle: 'telephone', label: 'Téléphone' }, { cle: 'chargeStatutaire', label: 'Charge statutaire (heures éq. TD par semaine)', type: 'nombre', min: 0, max: 40 },
];
const AFFECTATION: Champ[] = [CH.semestre, CH.enseignant, CH.promotion, CH.typeSeance, CH.module, { ...CH.groupe, si: (v) => v.type !== 'COURS' }, { cle: 'seancesSemaine', label: 'Séances par semaine', type: 'nombre', requis: true, min: 1, max: 10, pas: 1 }];
export function Enseignants() {
  const { peut } = useSession(), { ouvrir, confirmer } = useActions(), routeur = useRouter(), sem = useApi(peut('charges.consulter') ? '/options/semestres' : null).d, [choisi, setChoisi] = useState('');
  const actif = choisi || String(sem?.options.find((s: Donnee) => s.actif)?.id ?? '');
  return (
    <>
      <Entete titre="Enseignants et charges">
        {peut('charges.modifier') && <Bouton onClick={() => ouvrir({ titre: 'Affecter un enseignement', chemin: '/affectations', bouton: 'Affecter', succes: 'Enseignement affecté', champs: AFFECTATION, valeurs: { semestreId: actif, seancesSemaine: 1, type: 'COURS' } })}>Affecter un enseignement</Bouton>}
        {peut('enseignants.creer') && <Bouton ton="principal" icone={Plus} onClick={() => ouvrir({ titre: 'Nouvel enseignant', chemin: '/enseignants', bouton: 'Créer la fiche', champs: ENSEIGNANT, valeurs: { statut: 'permanent' }, succes: 'Fiche créée', apres: (r) => routeur.push(`/enseignants/${r.id}`) })}>Nouvel enseignant</Bouton>}
      </Entete>
      <Onglets onglets={[
        { cle: 'liste', titre: 'Enseignants', contenu: () => <Liste nom="enseignants" lien={(l) => `/enseignants/${l.id}`} lienSur="nom" filtres={[{ cle: 'statut', label: 'Statut', choix: choix('permanent', 'vacataire') }, FILTRE_ARCHIVES]} /> },
        { cle: 'charges', titre: 'État des charges', si: peut('charges.consulter'), contenu: () => <><label className="mb-3 flex items-center gap-2">Semestre<select className="saisie max-w-60" value={actif} onChange={(e) => setChoisi(e.target.value)}>{(sem?.options ?? []).map((s: Donnee) => <option key={s.id} value={s.id}>{s.libelle}</option>)}</select></label>{actif && <Liste key={actif} nom="charges" fixes={{ semestre_id: actif }} lien={(l) => `/enseignants/${l.id}`} filtres={[{ cle: 'statut', label: 'Statut', choix: choix('permanent', 'vacataire') }]} />}</> },
        { cle: 'affectations', titre: 'Affectations', si: peut('charges.consulter'), contenu: () => <Liste nom="affectations" filtres={[{ cle: 'semestre_id', label: 'Semestre', source: 'semestres' }, FILTRE_PROMOTION, { cle: 'enseignant_id', label: 'Enseignant', source: 'enseignants' }, { cle: 'type', label: 'Type', choix: TYPES_SEANCE }]}
          actions={peut('charges.modifier') ? (l) => <><Bouton petit onClick={() => ouvrir({ titre: 'Modifier l’affectation', methode: 'PATCH', chemin: `/affectations/${l.id}`, bouton: 'Enregistrer', champs: AFFECTATION, succes: 'Affectation enregistrée', valeurs: { semestreId: l.semestre_id, enseignantId: l.enseignant_id, moduleId: l.module_id, type: l.type, promotionId: l.promotion_id, groupeId: l.groupe_id, seancesSemaine: l.seances_semaine } })}>Modifier</Bouton><Bouton petit ton="danger" onClick={() => confirmer({ titre: 'Retirer cette affectation', texte: `${l.enseignant} n’assurera plus « ${l.module} » (${l.type}, ${l.groupe}). L’emploi du temps déjà placé n’est pas modifié.`, bouton: 'Retirer', danger: true, chemin: `/affectations/${l.id}/archiver`, succes: 'Affectation retirée' })}>Retirer</Bouton></> : undefined} /> },
      ]} />
    </>
  );
}
function Indisponibilites({ id, e, modifiable }: { id: string; e: Donnee; modifiable: boolean }) {
  const { agir } = useActions(), cr = useApi('/options/creneaux').d?.options as Donnee[] | undefined;
  const pris = new Set((e.indisponibilites as Donnee[]).map((i) => `${i.jour}-${i.creneauId}`));
  const basculer = (cle: string) => { const n = new Set(pris); if (!n.delete(cle)) n.add(cle); return agir('PUT', `/enseignants/${id}/indisponibilites`, { creneaux: [...n].map((k) => { const [jour, creneauId] = k.split('-').map(Number); return { jour, creneauId }; }) }, 'Disponibilités enregistrées'); };
  return (
    <div className="overflow-x-auto"><table className="table"><thead><tr><th scope="col">Créneau</th>{JOURS.map((j) => <th key={j} scope="col">{j}</th>)}</tr></thead>
      <tbody>{cr?.map((c) => <tr key={c.id}><th scope="row">{c.libelle}</th>{JOURS.map((j, n) => { const cle = `${n}-${c.id}`, non = pris.has(cle); return <td key={j}><button type="button" disabled={!modifiable} aria-pressed={non} aria-label={`${j} ${c.libelle}`} onClick={() => basculer(cle)} className={`w-full rounded px-2 py-1 text-left whitespace-nowrap ${non ? 'bg-rouge-pale text-rouge' : 'text-gris enabled:hover:bg-bleu-pale'}`}>{non ? 'Indisponible' : 'Libre'}</button></td>; })}</tr>)}</tbody></table></div>
  );
}
export function Enseignant() {
  const { id } = useParams<{ id: string }>(), { u, peut } = useSession(), { ouvrir, confirmer } = useActions(), routeur = useRouter(), soi = u.enseignantId === Number(id);
  return <Charge r={useApi(`/enseignants/${id}`)}>{(e) => (
    <>
      <Entete retour={peut('enseignants.consulter') ? ['/enseignants', 'Enseignants et charges'] : undefined} titre={`${e.nom} ${e.prenom}`} sous={<>{e.grade}<Badge code={e.statut} />{e.archiveLe && <Badge ton="ambre">Archivé</Badge>}</>}>
        {peut('enseignants.modifier') && !e.archiveLe && <Bouton icone={Pencil} onClick={() => ouvrir({ titre: 'Modifier la fiche', methode: 'PATCH', chemin: `/enseignants/${id}`, champs: ENSEIGNANT, valeurs: garder(e, ...cles(ENSEIGNANT)), bouton: 'Enregistrer', succes: 'Fiche enregistrée' })}>Modifier</Bouton>}
        {peut('enseignants.archiver') && !e.archiveLe && <Bouton ton="danger" icone={Archive} onClick={() => ouvrir({ titre: 'Archiver cette fiche', chemin: `/enseignants/${id}/archiver`, bouton: 'Archiver la fiche', danger: true, champs: [CH.motif], succes: 'Fiche archivée', apres: () => routeur.push('/enseignants') })}>Archiver</Bouton>}
        {peut('enseignants.archiver') && e.archiveLe && <Bouton onClick={() => confirmer({ titre: 'Restaurer cette fiche', texte: 'La fiche réapparaît dans les listes. Le compte de l’enseignant reste désactivé jusqu’à sa réactivation par l’administrateur.', bouton: 'Restaurer', chemin: `/enseignants/${id}/restaurer`, succes: 'Fiche restaurée' })}>Restaurer</Bouton>}
      </Entete>
      <div className="grid gap-4 lg:grid-cols-2">
        <Bloc titre="Fiche"><Fiche lignes={[['Matricule', e.matricule], ['Nom en arabe', [e.nomAr, e.prenomAr].filter(Boolean).join(' ')], ['Spécialité', e.specialite], ['Courriel', e.email], ['Téléphone', e.telephone], ['Charge statutaire', e.chargeStatutaire && `${nombre(e.chargeStatutaire)} h éq. TD par semaine`]]} /></Bloc>
        {e.volumes && <Bloc titre="Volumes du semestre">
          <Fiche lignes={[['Par semaine', `${nombre(e.volumes.heuresSemaine)} h réelles`], ['Heures prévues', `${nombre(e.volumes.prevu)} h`], ['Heures effectuées', `${nombre(e.volumes.effectue)} h`], ['Heures restantes', `${nombre(e.volumes.restant)} h`], ['Séances récupérées', String(e.volumes.recuperees)], ['Séances non assurées', String(e.volumes.non_assurees)], ['Équivalent TD', e.volumes.equivalentTd !== null && `${nombre(e.volumes.equivalentTd)} h par semaine`], ['Heures supplémentaires', e.volumes.supplementaires !== null && `${nombre(e.volumes.supplementaires)} h éq. TD par semaine`]]} />
          {e.volumes.equivalentTd === null && <p className="mt-3 text-gris">L’équivalent TD et les heures supplémentaires apparaîtront une fois les coefficients validés par le chef du département.</p>}
        </Bloc>}
        {e.volumes && <div className="min-w-0 lg:col-span-2"><Bloc titre="Enseignements" serre><Table vide="Aucun enseignement affecté." lignes={e.affectations} colonnes={[['Année', (l) => `${l.annee}, S${l.semestre}`], ['Module', (l) => `${l.code} : ${l.module}`], ['Type', (l) => <Badge code={l.type} ton="neutre" />], ['Public', (l) => [l.promotion, l.groupe].filter(Boolean).join(', ')], ['Séances par semaine', (l) => l.seancesSemaine, 'nombre'], ['Langue', (l) => l.langue]]} /></Bloc></div>}
        {e.volumes && <div className="min-w-0 lg:col-span-2"><Bloc titre="Indisponibilités" serre>{(soi || peut('enseignants.modifier')) && <p className="px-4 pt-3 text-gris">Sélectionnez un créneau pour le rendre indisponible. L’emploi du temps en tient compte.</p>}<Indisponibilites id={id} e={e} modifiable={soi || peut('enseignants.modifier')} /></Bloc></div>}
        {e.historique?.length > 0 && <div className="min-w-0 lg:col-span-2"><Bloc titre="Historique des affectations" serre><Table vide="" lignes={e.historique} colonnes={[['Date', (l) => moment(l.le)], ['Action', (l) => ({ cree: 'Affectation', modifie: 'Modification', archive: 'Retrait' } as Record<string, string>)[l.action] ?? l.action], ['Par', (l) => l.par]]} /></Bloc></div>}
      </div>
    </>
  )}</Charge>;
}

const CYCLE: Champ = { cle: 'cycle', label: 'Cycle', type: 'choix', choix: choix('licence', 'master', 'ingenieur'), requis: true };
const n = (cle: string, label: string, max = 10): Champ => ({ cle, label, type: 'nombre', requis: true, min: 0, max, pas: 1 });
const REFS: { cle: string; titre: string; un: string; champs: Champ[]; valeurs?: Donnee; aide?: string }[] = [
  { cle: 'modules', titre: 'Modules', un: 'un module', valeurs: { nbCours: 1, nbTd: 0, nbTp: 0, coefficient: 1, credits: 1, langue: 'Français', semestre: 1 }, champs: [{ cle: 'code', label: 'Code', requis: true }, { cle: 'langue', label: 'Langue', requis: true }, { cle: 'intitule', label: 'Intitulé', requis: true, large: true }, { cle: 'niveauId', label: 'Niveau', type: 'choix', source: 'niveaux', requis: true }, { cle: 'specialiteId', label: 'Spécialité', type: 'choix', source: 'specialites', requis: true }, { cle: 'semestre', label: 'Semestre', type: 'choix', choix: [[1, 'Semestre 1'], [2, 'Semestre 2']], requis: true }, { cle: 'responsableId', label: 'Responsable', type: 'choix', source: 'enseignants' }, n('nbCours', 'Cours par semaine'), n('nbTd', 'TD par semaine'), n('nbTp', 'TP par semaine'), { cle: 'coefficient', label: 'Coefficient', type: 'nombre', requis: true, min: 0, max: 20 }, n('credits', 'Crédits', 30)] },
  { cle: 'promotions', titre: 'Promotions', un: 'une promotion', champs: [{ cle: 'anneeId', label: 'Année universitaire', type: 'choix', source: 'annees', requis: true }, { cle: 'niveauId', label: 'Niveau', type: 'choix', source: 'niveaux', requis: true }, { cle: 'specialiteId', label: 'Spécialité', type: 'choix', source: 'specialites', requis: true }] },
  { cle: 'groupes', titre: 'Groupes', un: 'un groupe', valeurs: { capacite: 30 }, champs: [CH.promotion, { cle: 'code', label: 'Code du groupe', requis: true }, { cle: 'parentId', label: 'Sous-groupe de', type: 'choix', source: 'groupes', filtre: (o, v) => String(o.promotionId) === String(v.promotionId) && !o.parentId, vide: 'Groupe principal' }, n('capacite', 'Capacité', 500)] },
  { cle: 'salles', titre: 'Salles', un: 'une salle', champs: [{ cle: 'code', label: 'Nom', requis: true }, { cle: 'type', label: 'Type', type: 'choix', choix: choix('AMPHI', 'TD', 'TP'), requis: true }, n('capacite', 'Places', 1000), { cle: 'partagee', label: 'Salle partagée avec un autre département', type: 'case' }] },
  { cle: 'specialites', titre: 'Spécialités', un: 'une spécialité', champs: [{ cle: 'code', label: 'Code', requis: true }, CYCLE, { cle: 'intitule', label: 'Intitulé', requis: true, large: true }, { cle: 'intituleAr', label: 'Intitulé en arabe' }, { cle: 'responsableId', label: 'Responsable de filière', type: 'choix', source: 'enseignants' }] },
  { cle: 'niveaux', titre: 'Niveaux', un: 'un niveau', champs: [{ cle: 'code', label: 'Code', requis: true }, { cle: 'libelle', label: 'Libellé', requis: true }, CYCLE, n('ordre', 'Ordre d’affichage', 50)] },
  { cle: 'annees', titre: 'Années', un: 'une année universitaire', champs: [{ cle: 'libelle', label: 'Année', requis: true, aide: 'Par exemple 2026/2027' }, { cle: 'debut', label: 'Début', type: 'date', requis: true }, { cle: 'fin', label: 'Fin', type: 'date', requis: true }, { cle: 'active', label: 'Année en cours', type: 'case' }] },
  { cle: 'semestres', titre: 'Semestres', un: 'un semestre', champs: [{ cle: 'anneeId', label: 'Année universitaire', type: 'choix', source: 'annees', requis: true }, { cle: 'numero', label: 'Semestre', type: 'choix', choix: [[1, 'Semestre 1'], [2, 'Semestre 2']], requis: true }, { cle: 'debut', label: 'Début', type: 'date', requis: true }, { cle: 'finCours', label: 'Dernier jour des cours', type: 'date', aide: 'Facultatif : ensuite, aucune séance hebdomadaire n’occupe la période d’examens.' }, { cle: 'fin', label: 'Fin', type: 'date', requis: true }, { cle: 'actif', label: 'Semestre en cours', type: 'case' }] },
  { cle: 'creneaux', titre: 'Créneaux', un: 'un créneau', aide: 'Modifier un créneau change l’heure de toutes les séances qui l’utilisent, y compris passées.', champs: [n('ordre', 'Ordre dans la journée', 12), { cle: 'debut', label: 'Début', type: 'heure', requis: true }, { cle: 'fin', label: 'Fin', type: 'heure', requis: true }] },
  { cle: 'feries', titre: 'Jours fériés', un: 'un jour férié', aide: 'Aucune séance n’est créée ces jours-là. Les fêtes religieuses sont à saisir chaque année, une fois leur date officielle connue.', champs: [{ cle: 'date', label: 'Date', type: 'date', requis: true }, { cle: 'libelle', label: 'Libellé', requis: true }] },
];
const FILTRES_REF: Record<string, NonNullable<ComponentProps<typeof Liste>['filtres']>> = {
  modules: [{ cle: 'niveauId', label: 'Niveau', source: 'niveaux' }, { cle: 'specialiteId', label: 'Spécialité', source: 'specialites' }, { cle: 'semestre', label: 'Semestre', choix: [[1, '1'], [2, '2']] }],
  groupes: [{ cle: 'promotionId', label: 'Promotion', source: 'promotions' }],
};
export function Referentiels() {
  const { peut } = useSession(), { ouvrir, confirmer } = useActions();
  return (
    <>
      <Entete titre="Référentiels" />
      <Onglets onglets={REFS.map((r) => ({ cle: r.cle, titre: r.titre, contenu: () => (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><p className="max-w-2xl text-gris">{r.aide}</p>{peut('referentiels.modifier') && <Bouton ton="principal" icone={Plus} onClick={() => ouvrir({ titre: `Ajouter ${r.un}`, chemin: `/${r.cle}`, champs: r.champs, valeurs: r.valeurs, bouton: 'Ajouter', succes: 'Ajout enregistré' })}>Ajouter {r.un}</Bouton>}</div>
          <Liste key={r.cle} nom={r.cle} filtres={[...(FILTRES_REF[r.cle] ?? []), FILTRE_ARCHIVES]}
            actions={(l) => l.archivee ? peut('referentiels.archiver') && <Bouton petit onClick={() => confirmer({ titre: `Restaurer ${r.un}`, texte: 'Cet élément sera de nouveau proposé dans les formulaires.', bouton: 'Restaurer', chemin: `/${r.cle}/${l.id}/restaurer`, succes: 'Élément restauré' })}>Restaurer</Bouton> : <>
              {peut('referentiels.modifier') && <Bouton petit onClick={() => ouvrir({ titre: 'Modifier', methode: 'PATCH', chemin: `/${r.cle}/${l.id}`, champs: r.champs, valeurs: Object.fromEntries(r.champs.map((c) => [c.cle, c.type === 'heure' ? heure(l[c.cle]) : l[c.cle]])), bouton: 'Enregistrer', succes: 'Modification enregistrée', intro: r.cle === 'creneaux' ? <Avis ton="ambre">{r.aide}</Avis> : undefined })}>Modifier</Bouton>}
              {peut('referentiels.archiver') && <Bouton petit ton="danger" onClick={() => confirmer({ titre: `Archiver ${r.un}`, texte: 'Cet élément ne sera plus proposé dans les formulaires. Les données qui l’utilisent restent intactes.', bouton: 'Archiver', danger: true, chemin: `/${r.cle}/${l.id}/archiver`, succes: 'Élément archivé' })}>Archiver</Bouton>}
            </>} />
        </>
      ) }))} />
    </>
  );
}
