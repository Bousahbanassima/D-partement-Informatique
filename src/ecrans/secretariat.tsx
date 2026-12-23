'use client';
import { useParams, useRouter } from 'next/navigation';
import { Download, FileSpreadsheet, FileText, Plus, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { libelle } from '@/partage/libelles';
import { date, jourIso, moment, nombre, requeteUrl, useApi, type Donnee } from '@/ui/api';
import { Avis, Badge, Bloc, Bouton, Charge, Entete, Fiche, Onglets, Table, useSession } from '@/ui/base';
import { useActions, type Champ } from '@/ui/formulaire';
import { Graphe } from '@/ui/graphes';
import { Liste } from '@/ui/liste';
import { CH, choix, garder } from './commun';

const CATEGORIES = choix('courrier', 'decision', 'pv', 'convocation', 'attestation', 'rapport', 'dossier', 'autre'), SENS = choix('entrant', 'sortant', 'interne');
const BUREAU = '.pdf,.png,.jpg,.jpeg,.docx,.xlsx';
const champsDocument = (confidentiel: boolean): Champ[] => [{ cle: 'titre', label: 'Objet', requis: true, large: true }, { cle: 'categorie', label: 'Catégorie', type: 'choix', choix: CATEGORIES, requis: true }, { cle: 'sens', label: 'Sens', type: 'choix', choix: SENS, requis: true }, { cle: 'correspondant', label: 'Expéditeur ou destinataire' }, { cle: 'date', label: 'Date du document', type: 'date', requis: true }, { cle: 'confidentialite', label: 'Accès', type: 'choix', requis: true, large: true, choix: [['interne', 'Interne : tous les lecteurs du registre'], ['restreint', 'Restreint : gestionnaires du registre'], ...(confidentiel ? [['confidentiel', 'Confidentiel : personnes habilitées, consultations journalisées'] as const] : [])] }];
export function Documents() {
  const { peut } = useSession(), { ouvrir } = useActions(), routeur = useRouter();
  return (
    <>
      <Entete titre="Documents">{peut('documents.creer') && <Bouton ton="principal" icone={Plus} onClick={() => ouvrir({ titre: 'Enregistrer un document', chemin: '/documents', multipart: true, bouton: 'Enregistrer', valeurs: { date: jourIso(), sens: 'entrant', categorie: 'courrier', confidentialite: 'interne' }, champs: [...champsDocument(peut('documents.confidentiel')), { cle: 'fichier', label: 'Fichier', type: 'fichier', requis: true, accepte: BUREAU, aide: 'PDF, image, Word ou Excel, 8 Mo au plus.' }], succes: 'Document enregistré', apres: (r) => routeur.push(`/documents/${r.id}`) })}>Enregistrer un document</Bouton>}</Entete>
      <Onglets onglets={[
        { cle: 'registre', titre: 'Registre', si: peut('documents.consulter'), contenu: () => <Liste nom="documents" periode lien={(l) => `/documents/${l.id}`} lienSur="titre" filtres={[{ cle: 'categorie', label: 'Catégorie', choix: CATEGORIES }, { cle: 'sens', label: 'Sens', choix: SENS }, { cle: 'statut', label: 'Statut', choix: choix('brouillon', 'valide', 'archive') }, { cle: 'annee_id', label: 'Année', source: 'annees' }]} vide="Aucun document enregistré." /> },
        { cle: 'modeles', titre: 'Modèles et attestations', si: peut('documents.generer', 'documents.generer_siens', 'modeles.modifier'), contenu: () => <Modeles /> },
      ]} />
    </>
  );
}
/** Champs demandés avant génération. Les modèles liés à une fiche se génèrent depuis celle-ci. */
const PARAMS: Record<string, Champ> = {
  etudiantId: { cle: 'etudiantId', label: 'Étudiant', type: 'etudiant', requis: true }, diplome: { cle: 'diplome', label: 'Diplôme préparé', requis: true, large: true, aide: 'Par exemple : Licence en informatique.' },
  enseignantId: CH.enseignant, anneeId: { cle: 'anneeId', label: 'Année universitaire', type: 'choix', source: 'annees', requis: true }, semestreId: CH.semestre, promotionId: CH.promotion,
};
const DEPUIS: Record<string, string> = { evaluationId: 'Depuis la fiche de l’évaluation', justificatifId: 'Depuis la fiche du justificatif', questionnaireId: 'Depuis la demande d’explication', dossierId: 'Depuis le dossier', conseilId: 'Depuis la séance du conseil', reunionId: 'Depuis la fiche de la réunion', pfeId: 'Depuis la fiche du PFE' };
function Modeles() {
  const { u, peut } = useSession(), { ouvrir, confirmer, fichier } = useActions(), tout = peut('documents.generer');
  return <Charge r={useApi('/modeles')}>{(d) => {
    const generer = (m: Donnee, format: string) => ouvrir({ titre: m.titre, chemin: `/modeles/${m.code}/generer`, telechargement: true, bouton: format === 'pdf' ? 'Générer le PDF' : 'Générer le document Word', champs: m.champs.filter((c: string) => PARAMS[c] && (c !== 'enseignantId' || tout)).map((c: string) => PARAMS[c]), valeurs: { enseignantId: u.enseignantId ?? '' }, corps: (v) => ({ params: Object.fromEntries(m.champs.map((c: string) => [c, v[c] ?? ''])), format }) });
    return (
      <>
        {!d.pdf && <Avis>Les documents sont produits au format Word, à partir des modèles officiels. La sortie PDF demande LibreOffice sur le serveur (voir le guide d’exploitation).</Avis>}
        <Bloc serre><Table vide="Aucun modèle accessible." lignes={d.lignes.map((m: Donnee) => ({ ...m, id: m.code }))} colonnes={[
          ['Modèle', (m) => <span className="font-medium">{m.titre}</span>], ['Code', (m) => <span className="whitespace-nowrap">{m.code}</span>],
          ['Statut', (m) => (m.provisoire ? <Badge ton="ambre">Provisoire, non validé SMQ</Badge> : m.version ? <Badge ton="bleu">{`Remplacé, version ${m.version}`}</Badge> : <Badge ton="vert">Modèle SMQ</Badge>)],
          ['', (m) => { const lie = m.champs.find((c: string) => DEPUIS[c]); return <span className="flex items-center justify-end gap-1.5">
            {m.generable && (lie ? <span className="text-gris">{DEPUIS[lie]}</span> : <><Bouton petit onClick={() => generer(m, 'docx')}>Générer</Bouton>{d.pdf && <Bouton petit onClick={() => generer(m, 'pdf')}>PDF</Bouton>}</>)}
            {peut('modeles.modifier') && <><Bouton petit icone={Download} onClick={() => fichier('GET', `/modeles/${m.code}/fichier`)}>Modèle</Bouton><Bouton petit onClick={() => ouvrir({ titre: `Remplacer ${m.code}`, chemin: `/modeles/${m.code}`, multipart: true, bouton: 'Remplacer le modèle', champs: [{ cle: 'fichier', label: 'Modèle Word (.docx)', type: 'fichier', requis: true, accepte: '.docx', aide: 'Partez du modèle en vigueur : les balises entre accolades { } doivent rester intactes.' }], succes: 'Modèle remplacé' })}>Remplacer</Bouton>{m.version > 0 && <Bouton petit onClick={() => confirmer({ titre: 'Revenir au modèle d’origine', texte: 'La version remplacée reste conservée dans l’historique.', bouton: 'Rétablir', chemin: `/modeles/${m.code}/retablir`, succes: 'Modèle d’origine rétabli' })}>Rétablir</Bouton>}</>}
          </span>; }],
        ]} /></Bloc>
      </>
    );
  }}</Charge>;
}
export function Document() {
  const { id } = useParams<{ id: string }>(), { peut } = useSession(), { ouvrir, confirmer, fichier } = useActions();
  return <Charge r={useApi(`/documents/${id}`)}>{(d) => (
    <>
      <Entete retour={['/documents', 'Documents']} titre={d.titre} sous={<>{d.reference}<Badge code={d.categorie} /><Badge code={d.statut} /><Badge code={d.confidentialite} /></>}>
        {peut('documents.creer') && d.statut === 'brouillon' && <><Bouton onClick={() => ouvrir({ titre: 'Modifier les informations', methode: 'PATCH', chemin: `/documents/${id}`, bouton: 'Enregistrer', champs: champsDocument(peut('documents.confidentiel')), valeurs: garder(d, 'titre', 'categorie', 'sens', 'correspondant', 'date', 'confidentialite'), succes: 'Document modifié' })}>Modifier</Bouton><Bouton onClick={() => ouvrir({ titre: 'Nouvelle version', chemin: `/documents/${id}/versions`, multipart: true, bouton: 'Ajouter la version', champs: [{ cle: 'fichier', label: 'Fichier', type: 'fichier', requis: true, accepte: BUREAU }, { cle: 'commentaire', label: 'Changements apportés', requis: true, large: true }], succes: 'Version ajoutée' })}>Nouvelle version</Bouton></>}
        {peut('documents.valider') && d.statut === 'brouillon' && <Bouton ton="principal" onClick={() => confirmer({ titre: 'Valider ce document', texte: 'Le document ne pourra plus être modifié ni recevoir de nouvelle version.', bouton: 'Valider', chemin: `/documents/${id}/statut`, corps: { statut: 'valide' }, succes: 'Document validé' })}>Valider</Bouton>}
        {peut('documents.valider') && d.statut === 'valide' && <Bouton onClick={() => confirmer({ titre: 'Archiver ce document', texte: 'Le document reste consultable avec le statut « Archivé ».', bouton: 'Archiver', chemin: `/documents/${id}/statut`, corps: { statut: 'archive' }, succes: 'Document archivé' })}>Archiver</Bouton>}
      </Entete>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Bloc titre="Informations"><Fiche lignes={[['Date', date(d.date)], ['Sens', libelle(d.sens)], ['Correspondant', d.correspondant], ['Année', d.annee], ['Enregistré par', d.auteur], ['Validé par', d.valideur && `${d.valideur}, le ${moment(d.valide_le)}`], ['À archiver le', date(d.a_archiver_le)]]} /></Bloc>
        <Bloc titre="Versions" serre><Table vide="" lignes={d.versions.map((v: Donnee) => ({ ...v, id: v.numero }))} colonnes={[['N°', (v) => v.numero, 'nombre'], ['Fichier', (v) => <Bouton petit icone={Download} onClick={() => fichier('GET', `/fichiers/${v.fichier_id}`)}>{v.nom}</Bouton>], ['Changements', (v) => v.commentaire], ['Le', (v) => moment(v.le)], ['Par', (v) => v.par]]} /></Bloc>
      </div>
    </>
  )}</Charge>;
}

const DEMANDES = choix('inscription', 'bonne_conduite', 'moi', 'stage', 'autre');
export function Demandes() {
  const { peut } = useSession(), { ouvrir } = useActions(), portail = useApi('/portail').d;
  const traiter = (l: Donnee) => ouvrir({ titre: `${libelle(l.type)} : ${l.etudiant}`, chemin: `/demandes/${l.id}/traiter`, bouton: 'Enregistrer', champs: [{ cle: 'statut', label: 'Avancement', type: 'choix', requis: true, large: true, choix: [['en_cours', 'Prise en charge'], ['prete', 'Document prêt, à retirer au secrétariat'], ['refusee', 'Refusée']] }, { cle: 'reponse', label: 'Message à l’étudiant', type: 'zone', aide: 'Obligatoire en cas de refus.' }], intro: l.precisions ? <p className="mb-4 whitespace-pre-line" dir="auto">{l.precisions}</p> : undefined, succes: 'Demande mise à jour' });
  const attestation = (l: Donnee) => ouvrir({ titre: 'Attestation de bonne conduite', chemin: (v) => `/modeles/SMQ-ABC-${v.langue}/generer`, telechargement: true, bouton: 'Générer le document', champs: [{ cle: 'langue', label: 'Langue', type: 'choix', requis: true, choix: [['Fr', 'Français'], ['Ar', 'Arabe']] }, PARAMS.diplome], valeurs: { langue: 'Fr' }, corps: (v) => ({ params: { etudiantId: l.etudiant_id, diplome: v.diplome } }) });
  return (
    <>
      <Entete titre="Demandes des étudiants">{peut('portail.synchroniser') && portail?.configure && <Synchroniser />}</Entete>
      {portail && !portail.configure && <Avis>Le portail étudiant existant n’est pas relié à cette installation. Les demandes déposées dans InfoDept arrivent directement ici.</Avis>}
      <Liste nom="demandes" filtres={[{ cle: 'statut', label: 'Statut', choix: choix('recue', 'en_cours', 'prete', 'refusee') }, { cle: 'type', label: 'Demande', choix: DEMANDES }]} vide="Aucune demande."
        actions={(l) => <>{l.type === 'bonne_conduite' && peut('documents.generer') && <Bouton petit icone={FileText} onClick={() => attestation(l)}>Attestation</Bouton>}{['recue', 'en_cours'].includes(l.statut) && <Bouton petit ton="principal" onClick={() => traiter(l)}>Traiter</Bouton>}</>} />
    </>
  );
}
function Synchroniser() { const { agir } = useActions(), [c, setC] = useState(false); return <Bouton icone={RefreshCw} disabled={c} onClick={async () => { setC(true); await agir('POST', '/portail/synchroniser', {}, 'Portail étudiant synchronisé'); setC(false); }}>Synchroniser le portail</Bouton>; }
export function MesDemandes() {
  const { ouvrir } = useActions();
  return <><Entete titre="Mes demandes"><Bouton ton="principal" icone={Plus} onClick={() => ouvrir({ titre: 'Nouvelle demande', chemin: '/demandes', bouton: 'Envoyer la demande', champs: [{ cle: 'type', label: 'Document demandé', type: 'choix', choix: DEMANDES, requis: true, large: true }, { cle: 'precisions', label: 'Précisions', type: 'zone', aide: 'Obligatoires si vous choisissez « Autre ».' }], succes: 'Demande envoyée' })}>Nouvelle demande</Bouton></Entete><div className="bloc overflow-x-auto"><Charge r={useApi('/moi/demandes')}>{(d) => <Table vide="Vous n’avez fait aucune demande." lignes={d.lignes} colonnes={[['Demande', (l) => libelle(l.type)], ['Statut', (l) => <Badge code={l.statut} />], ['Code', (l) => <span className="whitespace-nowrap">{l.code}</span>], ['Précisions', (l) => l.precisions], ['Envoyée le', (l) => moment(l.cree_le)], ['Réponse', (l) => l.reponse]]} />}</Charge></div></>;
}

export function Rapports() {
  const { peut } = useSession(), { fichier } = useActions(), [q, setQ] = useState<Record<string, string>>({ semestreId: '', promotionId: '', du: '', au: '' });
  const sems = (useApi('/options/semestres').d?.options ?? []) as Donnee[], promos = (useApi('/options/promotions').d?.options ?? []) as Donnee[], poser = (x: Record<string, string>) => setQ({ ...q, ...x });
  const exp = (t: string) => peut('rapports.exporter') && <><Bouton petit icone={FileSpreadsheet} onClick={() => fichier('GET', `/rapports/export/${t}/xlsx${requeteUrl(q)}`)}>Excel</Bouton><Bouton petit icone={FileText} onClick={() => fichier('GET', `/rapports/export/${t}/pdf${requeteUrl(q)}`)}>PDF</Bouton></>;
  return (
    <>
      <Entete titre="Rapports" />
      <div className="sans-impression mb-4 flex flex-wrap items-end gap-3">
        <label className="text-[0.87rem] text-gris">Semestre<select className="saisie text-[0.95rem]" value={q.semestreId} onChange={(e) => poser({ semestreId: e.target.value, du: '', au: '' })}><option value="">En cours</option>{sems.map((s) => <option key={s.id} value={s.id}>{s.libelle}</option>)}</select></label>
        <label className="text-[0.87rem] text-gris">Promotion<select className="saisie text-[0.95rem]" value={q.promotionId} onChange={(e) => poser({ promotionId: e.target.value })}><option value="">Toutes</option>{promos.map((s) => <option key={s.id} value={s.id}>{s.libelle}</option>)}</select></label>
        {([['du', 'Du'], ['au', 'Au']] as const).map(([k, l]) => <label key={k} className="text-[0.87rem] text-gris">{l}<input type="date" className="saisie text-[0.95rem]" value={q[k]} onChange={(e) => poser({ [k]: e.target.value })} /></label>)}
      </div>
      <Charge r={useApi(`/rapports${requeteUrl(q)}`)}>{(r) => <>
        <p className="mb-3 text-gris">Période du {date(r.du)} au {date(r.au)}</p>
        <div className="grid gap-4 xl:grid-cols-2">
          <div className="min-w-0 xl:col-span-2"><Graphe titre="Absences par semaine" lignes={r.absencesParSemaine} axe={['semaine', 'Semaine du']} series={[['non_justifiees', 'Non justifiées'], ['en_attente', 'En attente'], ['justifiees', 'Justifiées']]} export={exp('absencesParSemaine')} /></div>
          <Graphe couche titre="Taux d’absence par promotion" lignes={r.absencesParPromotion} axe={['promotion', 'Promotion']} series={[['taux', 'Taux d’absence']]} unite="%" export={exp('absencesParPromotion')} />
          <Graphe couche titre="Modules avec le plus d’absences" lignes={r.absencesParModule} axe={['module', 'Module']} series={[['absences', 'Absences']]} export={exp('absencesParModule')} />
          <Graphe titre="Comparaison par semestre" lignes={r.comparaison} axe={['semestre', 'Semestre']} series={[['taux', 'Taux d’absence']]} unite="%" note="Calculée sur tous les semestres enregistrés, sans tenir compte de la période choisie." export={exp('comparaison')} />
          <Graphe couche titre="Heures programmées par enseignant" lignes={r.charges} axe={['enseignant', 'Enseignant']} series={[['heures', 'Heures']]} unite="h" note="Douze enseignants les plus chargés sur la période." export={exp('charges')} />
          <Bloc titre="Séances par type" serre actions={exp('seances')}><Table vide="Aucune séance." lignes={r.seances} colonnes={[['Type', (l) => libelle(l.type)], ['Effectuées', (l) => nombre(l.effectuees), 'nombre'], ['Non assurées', (l) => nombre(l.non_assurees), 'nombre'], ['Récupérations', (l) => nombre(l.recuperations), 'nombre']]} /></Bloc>
          <Bloc titre="Effectifs" serre actions={exp('effectifs')}><Table vide="Aucune promotion." lignes={r.effectifs} colonnes={[['Promotion', (l) => l.promotion], ['Étudiants', (l) => nombre(l.etudiants), 'nombre']]} /></Bloc>
          {peut('absences_ens.consulter') && <Bloc titre="Absences des enseignants" serre actions={exp('absencesEnseignants')}><Table vide="Aucune absence." lignes={r.absencesEnseignants} colonnes={[['Statut', (l) => <Badge code={l.statut} />], ['Nombre', (l) => nombre(l.nombre), 'nombre']]} /></Bloc>}
          {r.discipline && <Bloc titre="Dossiers disciplinaires" serre><Table vide="Aucun dossier." lignes={r.discipline} colonnes={[['Étape', (l) => <Badge code={l.statut} />], ['Nombre', (l) => nombre(l.nombre), 'nombre']]} /></Bloc>}
          <div className="min-w-0 xl:col-span-2"><Bloc titre="Résultats par module" serre actions={exp('resultats')}><Table vide="Aucune note validée sur la période." lignes={r.resultats} colonnes={[['Promotion', (l) => l.promotion], ['Module', (l) => l.module], ['Copies notées', (l) => nombre(l.notes), 'nombre'], ['Moyenne', (l) => nombre(l.moyenne), 'nombre'], ['Notes ≥ 10 (%)', (l) => nombre(l.reussite), 'nombre']]} /></Bloc></div>
        </div>
      </>}</Charge>
    </>
  );
}
