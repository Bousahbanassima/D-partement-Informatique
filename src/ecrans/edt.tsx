'use client';
import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Plus } from 'lucide-react';
import { JOURS } from '@/server/services/edt-regles';
import { appel, heure, jourIso, moment, requeteUrl, useApi, type Donnee } from '@/ui/api';
import { Avis, Badge, Bloc, Bouton, Charge, Entete, Onglets, Table, useSession, Vide } from '@/ui/base';
import { Formulaire, useActions, type Champ } from '@/ui/formulaire';
import { CH, garder } from './commun';

/** Couleurs du classeur du département : cours bleu, TD jaune, TP vert, distanciel violet. */
const TEINTE = (s: Donnee) => (s.enLigne ? 'bg-[#efe8fa] border-[#8a63c4]' : ({ COURS: 'bg-[#e2edfa] border-[#1f5fa8]', TD: 'bg-[#fdf4d4] border-[#c79a12]', TP: 'bg-[#e1f3e7] border-[#2b8a57]' } as Record<string, string>)[s.type]);
const VUES = [['promotionId', 'Promotion', 'promotions'], ['groupeId', 'Groupe', 'groupes'], ['enseignantId', 'Enseignant', 'enseignants'], ['salleId', 'Salle', 'salles'], ['moduleId', 'Module', 'modules']] as const;
const CLES = ['semestreId', 'jour', 'creneauId', 'moduleId', 'type', 'promotionId', 'groupeId', 'enseignantId', 'salleId', 'enLigne'];

function Editeur({ s, id, valide }: { s: Donnee; id?: number; valide?: boolean }) {
  const { fermer, annoncer, ouvrir } = useActions(), [controle, setControle] = useState<Donnee | null>(null);
  const champs: Champ[] = [
    CH.promotion, CH.typeSeance, CH.module, { ...CH.groupe, si: (v) => v.type !== 'COURS', requis: true }, CH.enseignant,
    { cle: 'jour', label: 'Jour', type: 'choix', requis: true, choix: JOURS.map((j, i) => [i, j] as const) }, { cle: 'creneauId', label: 'Créneau', type: 'choix', source: 'creneaux', requis: true },
    { cle: 'enLigne', label: 'Séance en ligne, sans salle', type: 'case' }, { cle: 'salleId', label: 'Salle', type: 'choix', source: 'salles', si: (v) => !v.enLigne, large: true, requis: true, filtre: (o, v) => !v.type || (v.type === 'COURS' ? o.type !== 'TP' : o.type === v.type) },
    ...(valide ? [{ ...CH.motif, aide: 'Cette séance est validée : le changement s’applique à partir de demain et les personnes concernées sont prévenues.' }] : []),
  ];
  const nettoyer = (v: Donnee) => ({ ...garder(v, ...CLES), groupeId: v.type === 'COURS' ? '' : v.groupeId, salleId: v.enLigne ? '' : v.salleId, enLigne: !!v.enLigne });
  return (
    <>
      <Formulaire champs={champs} valeurs={s} annuler={fermer} bouton={id ? 'Enregistrer la séance' : 'Ajouter la séance'}
        envoyer={async (v) => {
          try { const r = await appel(id ? 'PATCH' : 'POST', id ? `/edt/${id}` : '/edt', { ...nettoyer(v), ...(valide ? { motif: v.motif } : {}) }); fermer(); await annoncer(r.alertes?.length ? `Séance enregistrée. À noter : ${r.alertes.map((a: Donnee) => a.message).join(' ')}` : 'Séance enregistrée'); }
          catch (e) { if ((e as { statut?: number }).statut === 409) setControle(await appel('POST', '/edt/verifier', { ...nettoyer(v), id: id ?? '' }).catch(() => null)); throw e; }
        }}
        pied={(v, poser) => (
          <div className="mt-4 rounded border border-trait p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-gris">Contrôle des conflits et créneaux libres</span><Bouton petit onClick={async () => { try { setControle(await appel('POST', '/edt/verifier', { ...nettoyer(v), id: id ?? '' })); } catch { setControle({ incomplet: true }); } }}>Contrôler sans enregistrer</Bouton></div>
            {controle?.incomplet && <p className="mt-2 text-rouge">Complétez les champs avant de contrôler.</p>}
            {controle && !controle.incomplet && !controle.constats.length && <p className="mt-2 text-vert">Aucun conflit.</p>}
            {controle?.constats?.length > 0 && <ul className="mt-2 grid gap-1">{controle!.constats.map((c: Donnee, i: number) => <li key={i} className="flex gap-2"><Badge ton={c.niveau === 'bloquant' ? 'rouge' : 'ambre'}>{c.niveau === 'bloquant' ? 'Conflit' : 'Alerte'}</Badge>{c.message}</li>)}</ul>}
            {controle?.propositions?.length > 0 && <><p className="mt-3 mb-1.5 font-medium">Créneaux possibles</p><div className="flex flex-wrap gap-1.5">{controle!.propositions.map((p: Donnee) => <Bouton key={`${p.jour}-${p.ordre}`} petit title={p.alertes.join(' ')} onClick={() => { poser({ jour: p.jour, creneauId: p.creneauId, salleId: p.salleId ?? '' }); setControle(null); }}>{JOURS[p.jour]}, séance {p.ordre}, {p.salle}{p.alertes.length ? ' (alerte)' : ''}</Bouton>)}</div></>}
          </div>
        )} />
      {id && <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-trait pt-4"><HistoriqueSeance id={id} /><Bouton ton="danger" onClick={() => ouvrir({ titre: 'Retirer cette séance', chemin: `/edt/${id}/retirer`, bouton: 'Retirer la séance', danger: true, champs: [CH.motif], succes: 'Séance retirée' })}>Retirer de l’emploi du temps</Bouton></div>}
    </>
  );
}
function HistoriqueSeance({ id }: { id: number }) {
  const l = useApi(`/edt/${id}/historique`).d?.lignes as Donnee[] | undefined;
  return <details className="min-w-0"><summary className="lien cursor-pointer">Historique ({l?.length ?? 0})</summary><ul className="mt-2 text-gris">{l?.map((h, i) => <li key={i}>{moment(h.le)}, {h.par} : {h.motif}</li>)}</ul></details>;
}

function Grille({ d, jours, ouvrir }: { d: Donnee; jours: number[]; ouvrir?: (s: Donnee) => void }) {
  return (
    <div className="bloc overflow-x-auto">
      <table className="w-full table-fixed border-collapse" style={{ minWidth: jours.length > 1 ? '56rem' : undefined }}>
        <thead><tr><th scope="col" className="w-24 border-b border-trait bg-fond px-2 py-2 text-left font-medium text-gris">Heure</th>{jours.map((j) => <th key={j} scope="col" className="border-b border-l border-trait bg-fond px-2 py-2 text-left font-medium">{JOURS[j]}</th>)}</tr></thead>
        <tbody>{(d.creneaux as Donnee[]).map((c) => (
          <tr key={c.id}><th scope="row" className="border-b border-trait px-2 py-2 text-left align-top font-normal text-gris">{heure(c.debut)}<br />{heure(c.fin)}</th>
            {jours.map((j) => <td key={j} className="border-b border-l border-trait p-1 align-top"><div className="grid gap-1">{(d.seances as Donnee[]).filter((s) => s.jour === j && s.creneauId === c.id).map((s) => {
              const contenu = <><span className="block leading-snug font-medium">{s.module}</span><span className="block text-[0.87rem] leading-snug">{s.type === 'COURS' ? 'Cours' : s.type}, {s.promotion}{s.groupe && ` ${s.groupe}`}</span><span className="block text-[0.87rem] leading-snug">{s.enseignant}, {s.salle}</span>{s.statut === 'brouillon' && <span className="block text-[0.87rem] font-medium text-ambre">Brouillon</span>}</>;
              const style = `block w-full rounded border-l-3 px-2 py-1 text-left ${TEINTE(s)} ${s.statut === 'brouillon' ? 'outline-1 -outline-offset-1 outline-dashed outline-ambre' : ''}`;
              return ouvrir ? <button key={s.id} type="button" className={`${style} hover:brightness-95`} onClick={() => ouvrir(s)}>{contenu}</button> : <div key={s.id} className={style}>{contenu}</div>;
            })}</div></td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
function Planning() {
  const { u, peut } = useSession(), { montrer, fichier } = useActions(), tout = peut('edt.consulter');
  const [vue, setVue] = useState<string>('promotionId'), [choisi, setChoisi] = useState(''), [semestre, setSemestre] = useState(''), [jour, setJour] = useState<string>('');
  const source = VUES.find((v) => v[0] === vue)![2], options = (useApi(tout ? `/options/${source}` : null).d?.options ?? []) as Donnee[], promos = (useApi(tout ? '/options/promotions' : null).d?.options ?? []) as Donnee[];
  const sems = (useApi(tout ? '/options/semestres' : null).d?.options ?? []) as Donnee[];
  const libelles = useMemo<Donnee[]>(() => options.map((o) => ({ ...o, libelle: vue === 'groupeId' ? `${promos.find((p) => p.id === o.promotionId)?.libelle ?? ''} ${o.libelle}` : o.libelle })).sort((a, b) => (vue === 'groupeId' ? a.libelle.localeCompare(b.libelle) : 0)), [options, promos, vue]);
  // Un enseignant qui a aussi un rôle de gestion ouvre d'abord sa propre grille.
  useEffect(() => { if (tout && !choisi && libelles.length) setChoisi(String(((vue === 'enseignantId' ? libelles.find((o) => o.id === u.enseignantId) : undefined) ?? libelles[0]).id)); }, [tout, choisi, libelles, vue, u.enseignantId]);
  useEffect(() => { if (window.innerWidth < 700) setJour(String(Math.min(Math.max((new Date(jourIso() + 'T12:00:00Z').getUTCDay() + 1) % 7, 1), 5))); }, []);
  const filtre: Record<string, string> = tout ? { [vue]: choisi, semestreId: semestre } : {}, r = useApi(tout && !choisi ? null : `/edt${requeteUrl(filtre)}`);
  const titre = tout ? `Emploi du temps : ${libelles.find((o) => String(o.id) === choisi)?.libelle ?? ''}` : `Emploi du temps de ${u.prenom} ${u.nom}`;
  const modifiable = peut('edt.modifier');
  return (
    <>
      <div className="sans-impression mb-3 flex flex-wrap items-end gap-3">
        {tout && <>
          <label className="text-[0.87rem] text-gris">Afficher par<select className="saisie text-[0.95rem]" value={vue} onChange={(e) => { setVue(e.target.value); setChoisi(''); }}>{VUES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="min-w-0 text-[0.87rem] text-gris">{VUES.find((v) => v[0] === vue)![1]}<select className="saisie max-w-72 text-[0.95rem]" value={choisi} onChange={(e) => setChoisi(e.target.value)}>{libelles.map((o) => <option key={o.id} value={o.id}>{o.libelle}</option>)}</select></label>
          <label className="text-[0.87rem] text-gris">Semestre<select className="saisie text-[0.95rem]" value={semestre} onChange={(e) => setSemestre(e.target.value)}><option value="">En cours</option>{sems.map((x) => <option key={x.id} value={x.id}>{x.libelle}</option>)}</select></label>
        </>}
        <label className="text-[0.87rem] text-gris">Jours<select className="saisie text-[0.95rem]" value={jour} onChange={(e) => setJour(e.target.value)}><option value="">Semaine</option>{JOURS.map((j, i) => <option key={j} value={i}>{j}</option>)}</select></label>
        <div className="ml-auto flex flex-wrap gap-2">
          {peut('edt.exporter') && (['xlsx', 'pdf'] as const).map((f) => <Bouton key={f} icone={f === 'pdf' ? FileText : FileSpreadsheet} onClick={() => fichier('GET', `/edt/export/${f}${requeteUrl({ ...filtre, titre })}`)}>{f === 'pdf' ? 'PDF' : 'Excel'}</Bouton>)}
          {modifiable && r.d && <Bouton ton="principal" icone={Plus} onClick={() => montrer('Ajouter une séance', <Editeur s={{ semestreId: r.d!.semestre.id, type: 'COURS', ...(['promotionId', 'enseignantId', 'moduleId', 'salleId'].includes(vue) ? { [vue]: choisi } : {}) }} />)}>Ajouter une séance</Bouton>}
        </div>
      </div>
      <Charge r={r}>{(d) => d.seances.length || modifiable ? <Grille d={d} jours={jour !== '' ? [Number(jour)] : JOURS.map((_, i) => i).filter((j) => j > 0 || d.seances.some((s: Donnee) => s.jour === 0))} ouvrir={modifiable ? (s) => montrer(s.module, <Editeur id={s.id} valide={s.statut === 'valide'} s={{ ...s, semestreId: d.semestre.id }} />) : undefined} /> : <div className="bloc"><Vide>Aucune séance publiée pour cette sélection.</Vide></div>}</Charge>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-gris">{[['Cours', 'COURS'], ['TD', 'TD'], ['TP', 'TP'], ['En ligne', '']].map(([t, type]) => <span key={t} className="inline-flex items-center gap-1.5"><span className={`inline-block size-3.5 rounded-sm border-l-3 ${TEINTE({ type, enLigne: !type })}`} />{t}</span>)}</p>
    </>
  );
}
function Controle() {
  const { peut } = useSession(), { confirmer, montrer } = useActions(), g = useApi('/edt').d;
  return <Charge r={useApi('/edt/audit')}>{(d) => {
    const seances = new Map(((g?.seances ?? []) as Donnee[]).map((s) => [s.id, s])), brouillons = Map.groupBy([...seances.values()].filter((s) => s.statut === 'brouillon'), (s) => s.promotionId as number);
    const constats = (d.constats as Donnee[]).toSorted((a, b) => Number(b.niveau === 'bloquant') - Number(a.niveau === 'bloquant')), bloquants = constats.filter((c) => c.niveau === 'bloquant').length;
    const decrire = (s?: Donnee) => (s ? `${s.module}, ${s.type}, ${s.promotion} ${s.groupe ?? ''} (${JOURS[s.jour]}, séance ${s.ordre})` : '');
    return (
      <div className="grid gap-4">
        <Avis ton={bloquants ? 'rouge' : 'vert'}>{bloquants ? `${bloquants} conflit(s) à résoudre.` : 'Aucun conflit de salle, de groupe ou d’enseignant.'}</Avis>
        {brouillons.size > 0 && <Bloc titre="Promotions en brouillon" serre><Table vide="" lignes={[...brouillons].map(([id, l]) => ({ id, promotion: l[0].promotion, n: l.length }))} colonnes={[['Promotion', (l) => l.promotion], ['Séances en brouillon', (l) => l.n, 'nombre'], ['', (l) => peut('edt.valider') && <Bouton petit ton="principal" onClick={() => confirmer({ titre: `Valider l’emploi du temps de ${l.promotion}`, texte: 'Les séances datées seront créées, puis les enseignants et les étudiants seront prévenus. Toute modification ultérieure demandera un motif.', bouton: 'Valider et publier', chemin: '/edt/valider', corps: { semestreId: g!.semestre.id, promotionId: l.id }, succes: 'Emploi du temps publié' })}>Valider</Bouton>]]} /></Bloc>}
        <Bloc titre="Séances manquantes par rapport au programme" serre><Table vide="Toutes les séances prévues au programme sont placées." lignes={d.manques} colonnes={[['Promotion', (l) => l.promotion], ['Module', (l) => `${l.code} : ${l.intitule}`], ['Type', (l) => <Badge code={l.type} ton="neutre" />], ['Groupe', (l) => l.groupe], ['Placées', (l) => `${l.places} sur ${l.nb}`, 'nombre'], ['', (l) => <Bouton petit onClick={() => montrer('Ajouter une séance', <Editeur s={{ semestreId: g!.semestre.id, promotionId: l.promotion_id, groupeId: l.groupe_id, moduleId: l.module_id, type: l.type }} />)}>Placer</Bouton>]]} /></Bloc>
        <Bloc titre="Conflits et alertes" serre><Table vide="Rien à signaler." lignes={constats} colonnes={[['Niveau', (l) => <Badge ton={l.niveau === 'bloquant' ? 'rouge' : 'ambre'}>{l.niveau === 'bloquant' ? 'Conflit' : 'Alerte'}</Badge>], ['Constat', (l) => l.message], ['Séance', (l) => decrire(seances.get(l.edtId))]]} /></Bloc>
      </div>
    );
  }}</Charge>;
}
export function EmploiDuTemps() {
  const { peut } = useSession();
  return <><Entete titre="Emploi du temps" /><Onglets onglets={[{ cle: 'grille', titre: 'Grille', contenu: () => <Planning /> }, { cle: 'controle', titre: 'Contrôle et validation', si: peut('edt.modifier'), contenu: () => <Controle /> }]} /></>;
}
