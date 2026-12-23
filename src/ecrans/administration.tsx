'use client';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { JOURS } from '@/server/services/edt-regles';
import { moment, nombre, useApi, type Donnee } from '@/ui/api';
import { Avis, Badge, Bloc, Bouton, Charge, Entete, useSession } from '@/ui/base';
import { useActions, type Champ } from '@/ui/formulaire';
import { Liste } from '@/ui/liste';

function MotDePasse({ mdp }: { mdp: string }) {
  const [copie, setCopie] = useState(false);
  return <><p className="mb-3">Ce mot de passe provisoire ne sera plus affiché. Remettez-le à la personne concernée par un moyen sûr : elle devra le changer à la première connexion.</p><div className="flex flex-wrap items-center gap-2"><code className="rounded border border-trait bg-fond px-3 py-2 text-[1.1rem] select-all">{mdp}</code><Bouton onClick={() => navigator.clipboard.writeText(mdp).then(() => setCopie(true), () => null)}>{copie ? 'Copié' : 'Copier'}</Bouton></div></>;
}
export function Utilisateurs() {
  const { peut } = useSession(), { ouvrir, confirmer, montrer } = useActions(), roles = (useApi('/roles').d?.roles ?? []) as Donnee[], gere = peut('utilisateurs.gerer');
  const champs: Champ[] = [{ cle: 'nom', label: 'Nom', requis: true }, { cle: 'prenom', label: 'Prénom', requis: true }, { cle: 'email', label: 'Courriel', type: 'email', requis: true, large: true }, { cle: 'roles', label: 'Rôles', type: 'multi', requis: true, choix: roles.map((r) => [r.code, r.libelle] as const) }, { cle: 'enseignantId', label: 'Fiche enseignant', type: 'choix', source: 'enseignants', large: true, si: (v) => !v.roles.includes('etudiant'), aide: 'Nécessaire au rôle Enseignant.' }, { cle: 'etudiantId', label: 'Fiche étudiant', type: 'etudiant', requis: true, si: (v) => v.roles.includes('etudiant') }, { cle: 'actif', label: 'Compte actif', type: 'case' }];
  const corps = (v: Donnee) => ({ ...v, etudiantId: v.roles.includes('etudiant') ? v.etudiantId : '', enseignantId: v.roles.includes('etudiant') ? '' : v.enseignantId, actif: !!v.actif });
  return (
    <>
      <Entete titre="Comptes">{gere && <Bouton ton="principal" icone={Plus} onClick={() => ouvrir({ titre: 'Nouveau compte', chemin: '/utilisateurs', bouton: 'Créer le compte', champs, valeurs: { actif: true }, corps, apres: (r) => montrer('Compte créé', <MotDePasse mdp={r.motDePasseProvisoire} />) })}>Nouveau compte</Bouton>}</Entete>
      <Liste nom="utilisateurs" filtres={[{ cle: 'role', label: 'Rôle', choix: roles.map((r) => [r.code, r.libelle] as const) }, { cle: 'actif', label: 'État', choix: [['true', 'Actif'], ['false', 'Désactivé']] }]}
        actions={gere ? (l) => <><Bouton petit onClick={() => ouvrir({ titre: `Compte de ${l.prenom} ${l.nom}`, methode: 'PATCH', chemin: `/utilisateurs/${l.id}`, bouton: 'Enregistrer', champs, corps, valeurs: { nom: l.nom, prenom: l.prenom, email: l.email, roles: l.codes ?? [], etudiantId: l.etudiant_id, enseignantId: l.enseignant_id, actif: l.actif }, noms: l.etudiant_id ? { [l.etudiant_id]: `${l.nom} ${l.prenom}` } : undefined, succes: 'Compte enregistré' })}>Modifier</Bouton><Bouton petit onClick={() => confirmer({ titre: 'Attribuer un nouveau mot de passe', texte: `Les sessions ouvertes de ${l.prenom} ${l.nom} seront fermées.`, bouton: 'Attribuer', chemin: `/utilisateurs/${l.id}/reinitialiser`, apres: (r) => montrer('Nouveau mot de passe', <MotDePasse mdp={r.motDePasseProvisoire} />) })}>Mot de passe</Bouton></> : undefined} />
    </>
  );
}
const MODULES: Record<string, string> = { utilisateurs: 'Comptes', roles: 'Rôles', audit: 'Audit', parametres: 'Paramètres', referentiels: 'Référentiels', etudiants: 'Étudiants', enseignants: 'Enseignants', charges: 'Charges', edt: 'Emploi du temps', seances: 'Séances', absences: 'Absences des étudiants', justificatifs: 'Justificatifs', absences_ens: 'Absences des enseignants', recuperations: 'Récupérations', questionnaires: 'Demandes d’explication', examens: 'Examens', deliberations: 'Délibérations', pfe: 'PFE', reunions: 'Réunions', discipline: 'Discipline', documents: 'Documents', modeles: 'Modèles', demandes: 'Demandes', portail: 'Portail étudiant', rapports: 'Rapports' };
export function Roles() {
  const { agir } = useActions(), r = useApi('/roles'), [modif, setModif] = useState<Record<string, string[]>>({});
  return <><Entete titre="Rôles et permissions" sous="Chaque action est une permission distincte. Les changements s’appliquent dès l’enregistrement et sont journalisés." /><Charge r={r}>{(d) => {
    const base = Object.fromEntries((d.matrice as Donnee[]).map((m) => [m.role, m.permissions as string[]])), de = (role: string) => modif[role] ?? base[role] ?? [], groupes = Map.groupBy(d.permissions as Donnee[], (p) => p.module as string);
    const basculer = (role: string, p: string) => setModif({ ...modif, [role]: de(role).includes(p) ? de(role).filter((x) => x !== p) : [...de(role), p] });
    const enregistrer = async () => { let ok = true; for (const [role, permissions] of Object.entries(modif)) ok = !!(await agir('PUT', `/roles/${role}`, { permissions }, 'Permissions enregistrées')) && ok; if (ok) setModif({}); };
    return (
      <>
        <div className="bloc max-h-[72dvh] overflow-auto">
          <table className="table">
            <thead className="sticky top-0 z-10"><tr><th scope="col" className="min-w-64">Permission</th>{d.roles.map((x: Donnee) => <th key={x.code} scope="col" title={x.description} className="min-w-24 text-center! whitespace-normal!">{x.libelle}</th>)}</tr></thead>
            {[...groupes].map(([m, l]) => <tbody key={m}><tr><th scope="colgroup" colSpan={d.roles.length + 1} className="bg-fond">{MODULES[m] ?? m}</th></tr>{l.map((p) => <tr key={p.code}><td>{p.libelle}</td>{d.roles.map((x: Donnee) => { const interdit = x.code === 'admin' && d.interditesAdmin.includes(p.code); return <td key={x.code} className="text-center">{interdit ? <span className="text-gris" title="Incompatible avec l’administration technique">non cumulable</span> : <input type="checkbox" aria-label={`${x.libelle} : ${p.libelle}`} checked={de(x.code).includes(p.code)} onChange={() => basculer(x.code, p.code)} />}</td>; })}</tr>)}</tbody>)}
          </table>
        </div>
        <div className="mt-3 flex items-center justify-end gap-2">{Object.keys(modif).length > 0 && <span className="text-gris">Modifications non enregistrées</span>}<Bouton disabled={!Object.keys(modif).length} onClick={() => setModif({})}>Annuler</Bouton><Bouton ton="principal" disabled={!Object.keys(modif).length} onClick={enregistrer}>Enregistrer</Bouton></div>
      </>
    );
  }}</Charge></>;
}

const lignesDe = (t: string) => String(t).split('\n').map((x) => x.trim()).filter(Boolean);
/** Un éditeur par forme de paramètre : saisie, valeurs initiales et conversion vers la valeur enregistrée. */
function editeur(p: Donnee): { champs: Champ[]; valeurs: Donnee; lire: (v: Donnee) => unknown; texte: string } {
  const v = p.valeur, un = (c: Partial<Champ>, valeur: unknown, lire: (x: Donnee | string) => unknown, texte: string) => ({ champs: [{ cle: 'v', label: p.libelle, large: true, ...c } as Champ], valeurs: { v: valeur }, lire: (x: Donnee) => lire(x.v), texte });
  switch (p.cle) {
    case 'edt.jours_ouverts': return un({ type: 'multi', requis: true, choix: JOURS.map((j, i) => [i, j] as const) }, v, (x) => x, v.map((i: number) => JOURS[i]).join(', '));
    case 'charges.equivalences': return { champs: (['COURS', 'TD', 'TP'] as const).map((k) => ({ cle: k, label: `Une heure de ${k === 'COURS' ? 'cours' : k} vaut`, type: 'nombre', requis: true, min: 0.05, pas: 0.05, aide: 'heure(s) équivalent TD' })), valeurs: v, lire: (x) => ({ COURS: Number(x.COURS), TD: Number(x.TD), TP: Number(x.TP) }), texte: `Cours ${nombre(v.COURS)}, TD ${nombre(v.TD)}, TP ${nombre(v.TP)}` };
    case 'absences.seuils': return un({ aide: 'Nombres séparés par des virgules. Laissez vide pour n’avoir aucune alerte.' }, v.join(', '), (x) => String(x).split(/[,;\s]+/).filter(Boolean).map(Number), v.length ? `${v.join(', ')} absences` : 'Aucun seuil');
    case 'discipline.mesures': return un({ type: 'zone', aide: 'Une mesure par ligne, précédée de son degré. Par exemple : 1 ; Avertissement écrit' }, v.map((m: Donnee) => `${m.degre} ; ${m.libelle}`).join('\n'), (x) => lignesDe(String(x)).map((l) => { const m = /^([12])\s*[;:.)-]\s*(.+)$/.exec(l); return m ? { degre: Number(m[1]), libelle: m[2] } : { degre: 0, libelle: l }; }), v.length ? v.map((m: Donnee) => `Degré ${m.degre} : ${m.libelle}`).join('\n') : 'Aucune mesure');
    case 'discipline.pieces_requises': return un({ type: 'zone', aide: 'Une pièce par ligne.' }, v.join('\n'), (x) => lignesDe(String(x)), v.join('\n'));
    case 'notes.regle_rattrapage': return un({ type: 'choix', requis: true, choix: [['max', 'La meilleure des deux notes est retenue'], ['remplace', 'La note de rattrapage remplace celle de l’examen']] }, v, (x) => x, v === 'max' ? 'La meilleure des deux notes' : 'La note de rattrapage remplace l’examen');
  }
  if (typeof v === 'boolean') return un({ type: 'case' }, v, (x) => !!x, v ? 'Oui' : 'Non');
  if (typeof v === 'number' || v === null) return un({ type: 'nombre', requis: v !== null, min: 0 }, v, (x) => (x === '' ? null : Number(x)), v === null ? 'Non défini' : nombre(v));
  return un({ requis: p.cle !== 'portail.url' }, v, (x) => x, v || 'Non défini');
}
export function Parametres() {
  const { peut } = useSession(), { ouvrir, confirmer } = useActions();
  const section = (titre: string, l: Donnee[]) => (
    <Bloc titre={titre} serre><table className="table"><tbody>{l.map((p) => { const e = editeur(p); return (
      <tr key={p.cle}><td className="w-2/5"><span className="font-medium">{p.libelle}</span>{p.description && <span className="block text-gris">{p.description}</span>}</td><td className="whitespace-pre-line" dir="auto">{e.texte}</td>
        <td>{p.reglementaire && (p.valide_le ? <span><Badge ton="vert">Validé</Badge><span className="block text-gris">{p.validateur}, {moment(p.valide_le)}</span></span> : <Badge ton="ambre">Sans effet, à valider</Badge>)}</td>
        <td><div className="flex justify-end gap-1.5">{peut('parametres.modifier') && <Bouton petit onClick={() => ouvrir({ titre: 'Modifier un paramètre', methode: 'PUT', chemin: `/parametres/${p.cle}`, bouton: 'Enregistrer', champs: e.champs, valeurs: e.valeurs, corps: (v) => ({ valeur: e.lire(v) }), succes: 'Paramètre enregistré', intro: <>{p.description && <p className="mb-3 text-gris">{p.description}</p>}{p.reglementaire && <Avis ton="ambre">Après modification, ce paramètre reste sans effet jusqu’à sa validation par le chef du département.</Avis>}</> })}>Modifier</Bouton>}{p.reglementaire && !p.valide_le && peut('parametres.valider') && <Bouton petit ton="principal" onClick={() => confirmer({ titre: 'Valider ce paramètre', texte: <><p className="mb-2">{p.libelle} : <b className="font-semibold whitespace-pre-line">{e.texte}</b></p><p>Vous confirmez que cette valeur est conforme aux textes applicables. Elle prendra effet immédiatement.</p></>, bouton: 'Valider', chemin: `/parametres/${p.cle}/valider`, succes: 'Paramètre validé' })}>Valider</Bouton>}</div></td></tr>); })}</tbody></table></Bloc>
  );
  return <><Entete titre="Paramètres" /><Charge r={useApi('/parametres')}>{(d) => <div className="grid gap-4"><Avis>Un paramètre réglementaire n’a aucun effet tant que le chef du département ne l’a pas validé.</Avis>{section('Paramètres réglementaires', d.lignes.filter((p: Donnee) => p.reglementaire))}{section('Fonctionnement', d.lignes.filter((p: Donnee) => !p.reglementaire))}</div>}</Charge></>;
}
export function Audit() { return <><Entete titre="Journal d’audit" sous="En lecture seule. Aucune ligne ne peut être modifiée ni supprimée." /><Liste nom="audit" periode vide="Aucune action enregistrée." /></>; }
