'use client';
import { Check, CircleAlert, X } from 'lucide-react';
import { createContext, use, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { appel, ErreurApi, telecharger, toutRafraichir, useApi, type Donnee } from './api';
import { Avis, Bouton } from './base';

export type Champ = {
  cle: string; label: string; requis?: boolean; aide?: ReactNode; large?: boolean;
  type?: 'texte' | 'zone' | 'date' | 'heure' | 'nombre' | 'choix' | 'multi' | 'case' | 'fichier' | 'etudiant' | 'etudiants' | 'email' | 'motdepasse' | 'nouveau-mdp';
  choix?: readonly (readonly [string | number, string])[]; source?: string; filtre?: (o: Donnee, v: Donnee) => boolean;
  si?: (v: Donnee) => boolean; min?: number | string; max?: number | string; pas?: number; accepte?: string; vide?: string;
};
const PIECES = '.pdf,.png,.jpg,.jpeg';

function Etudiant({ id, valeur, changer, plusieurs, noms = {}, invalide }: { id: string; valeur: number | number[] | ''; changer: (v: number | number[] | '') => void; plusieurs?: boolean; noms?: Record<number, string>; invalide?: boolean }) {
  const [q, setQ] = useState(''), [connus, setConnus] = useState<Record<number, string>>(noms);
  const { d } = useApi(q.trim().length >= 2 ? `/options/etudiants?q=${encodeURIComponent(q.trim())}` : null);
  const choisis = Array.isArray(valeur) ? valeur : valeur ? [valeur] : [];
  const retirer = (x: number) => changer(plusieurs ? choisis.filter((c) => c !== x) : '');
  return (
    <div>
      {choisis.map((c) => <div key={c} className="mb-1.5 flex items-center justify-between gap-2 rounded bg-bleu-pale px-2.5 py-1"><span>{connus[c] ?? `Étudiant n° ${c}`}</span><button type="button" aria-label="Retirer cet étudiant" onClick={() => retirer(c)}><X size={16} /></button></div>)}
      {(plusieurs || !choisis.length) && <input id={id} className="saisie" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou matricule" autoComplete="off" aria-invalid={invalide} />}
      {q.trim().length >= 2 && d && (
        <ul className="mt-1 max-h-52 overflow-y-auto rounded border border-trait">
          {(d.options as Donnee[]).filter((o) => !choisis.includes(o.id)).map((o) => <li key={o.id}><button type="button" className="w-full px-2.5 py-1.5 text-left hover:bg-bleu-pale" onClick={() => { setConnus({ ...connus, [o.id]: o.libelle }); changer(plusieurs ? [...choisis, o.id] : o.id); setQ(''); }}>{o.libelle}</button></li>)}
          {!d.options.length && <li className="px-2.5 py-1.5 text-gris">Aucun étudiant trouvé.</li>}
        </ul>
      )}
    </div>
  );
}
function Saisie({ c, id, v, changer, erreur, noms }: { c: Champ; id: string; v: Donnee; changer: (x: unknown) => void; erreur?: string; noms?: Record<number, string> }) {
  const { d } = useApi(c.source ? `/options/${c.source}` : null);
  const options = useMemo(() => c.choix?.map(([k, l]) => ({ id: k, libelle: l })) ?? ((d?.options ?? []) as Donnee[]).filter((o) => !c.filtre || c.filtre(o, v)), [c, d, v]);
  const val = v[c.cle] ?? '';
  // Un choix devenu incompatible (groupe d'une autre promotion, par exemple) est effacé au lieu d'être envoyé.
  const perime = c.filtre && d && c.type === 'choix' && val !== '' && !options.some((o) => String(o.id) === String(val));
  useEffect(() => { if (perime) changer(''); });
  const p = { id, 'aria-invalid': !!erreur, 'aria-describedby': erreur ? `${id}-e` : c.aide ? `${id}-a` : undefined, className: 'saisie' };
  switch (c.type) {
    case 'zone': return <textarea {...p} rows={4} dir="auto" value={val} onChange={(e) => changer(e.target.value)} />;
    case 'choix': return <select {...p} value={val} onChange={(e) => changer(e.target.value)}>{(!c.requis || val === '') && <option value="">{c.vide ?? (c.requis ? 'Choisir…' : 'Aucun')}</option>}{options.map((o) => <option key={o.id} value={o.id}>{o.libelle}</option>)}</select>;
    case 'multi': {
      const l = (Array.isArray(val) ? val : []) as (string | number)[];
      return <div id={id} role="group" aria-label={c.label} className="max-h-56 overflow-y-auto rounded border border-[#a9b6c7] bg-white p-1.5">{options.map((o) => <label key={o.id} className="flex cursor-pointer items-start gap-2 rounded px-1.5 py-1 hover:bg-fond"><input type="checkbox" className="mt-1" checked={l.includes(o.id)} onChange={(e) => changer(e.target.checked ? [...l, o.id] : l.filter((x) => x !== o.id))} />{o.libelle}</label>)}{!options.length && <span className="px-1.5 text-gris">Rien à choisir.</span>}</div>;
    }
    case 'fichier': return <input {...p} type="file" accept={c.accepte ?? PIECES} onChange={(e) => changer(e.target.files?.[0] ?? '')} />;
    case 'etudiant': case 'etudiants': return <Etudiant id={id} valeur={val} changer={changer} plusieurs={c.type === 'etudiants'} noms={noms} invalide={!!erreur} />;
    default: {
      const type = ({ date: 'date', heure: 'time', nombre: 'number', email: 'email', motdepasse: 'password', 'nouveau-mdp': 'password' } as Record<string, string>)[c.type ?? ''] ?? 'text';
      return <input {...p} type={type} value={val} min={c.min} max={c.max} step={c.pas ?? (c.type === 'nombre' ? 'any' : undefined)} dir={type === 'text' ? 'auto' : undefined} autoComplete={c.type === 'motdepasse' ? 'current-password' : c.type === 'nouveau-mdp' ? 'new-password' : 'off'} onChange={(e) => changer(e.target.value)} />;
    }
  }
}

export type Formule = {
  champs: Champ[]; valeurs?: Donnee; envoyer: (v: Donnee) => Promise<void>; bouton: string; danger?: boolean;
  noms?: Record<number, string>; annuler?: () => void; pied?: (v: Donnee, poser: (x: Donnee) => void) => ReactNode;
};
export function Formulaire({ champs, valeurs, envoyer, bouton, danger, noms, annuler, pied }: Formule) {
  const base = useId();
  const [v, setV] = useState<Donnee>(() => ({ ...Object.fromEntries(champs.map((c) => [c.cle, c.type === 'case' ? false : c.type === 'multi' || c.type === 'etudiants' ? [] : ''])), ...Object.fromEntries(Object.entries(valeurs ?? {}).map(([k, x]) => [k, x ?? ''])) }));
  const [erreurs, setErreurs] = useState<Record<string, string>>({}), [message, setMessage] = useState(''), [envoi, setEnvoi] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const visibles = champs.filter((c) => !c.si || c.si(v));
  async function soumettre(e: FormEvent) {
    e.preventDefault();
    const manque = Object.fromEntries(visibles.filter((c) => c.requis && c.type !== 'case' && (v[c.cle] === '' || v[c.cle] === undefined || (Array.isArray(v[c.cle]) && !v[c.cle].length))).map((c) => [c.cle, 'Ce champ est obligatoire.']));
    setErreurs(manque); setMessage('');
    if (Object.keys(manque).length) return montrer();
    setEnvoi(true);
    try { await envoyer(v); } catch (x) {
      const err = x instanceof ErreurApi ? x : new ErreurApi(0, 'Une erreur est survenue dans la page.');
      if (!(x instanceof ErreurApi)) console.error(x);
      // Le serveur nomme parfois un sous-élément (« jury.0.role ») : l'erreur est rattachée au champ affiché.
      const parChamp: Record<string, string> = {}, reste: string[] = [];
      for (const [k, m] of Object.entries(err.champs)) { const c = visibles.find((y) => y.cle === k || k.startsWith(y.cle + '.')); if (c) parChamp[c.cle] = m; else reste.push(m); }
      setErreurs(parChamp); setMessage([err.message, ...reste].join(' ')); montrer();
    } finally { setEnvoi(false); }
  }
  const montrer = () => setTimeout(() => (form.current?.querySelector('[aria-invalid="true"], [role="alert"]') as HTMLElement | null)?.scrollIntoView({ block: 'center' }), 0);
  return (
    <form ref={form} onSubmit={soumettre} noValidate>
      {message && <div role="alert"><Avis ton="rouge">{message}</Avis></div>}
      <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
        {visibles.map((c) => {
          const id = `${base}-${c.cle}`, erreur = erreurs[c.cle];
          const large = c.large ?? ['zone', 'multi', 'fichier', 'etudiant', 'etudiants', 'case'].includes(c.type ?? '');
          const changer = (x: unknown) => { setV((a) => ({ ...a, [c.cle]: x })); if (erreur) setErreurs(({ [c.cle]: _, ...r }) => r); };
          return (
            <div key={c.cle} className={`min-w-0 ${large ? 'sm:col-span-2' : ''}`}>
              {c.type === 'case'
                ? <label className="flex cursor-pointer items-start gap-2"><input type="checkbox" className="mt-1" checked={!!v[c.cle]} onChange={(e) => changer(e.target.checked)} />{c.label}</label>
                : <><label htmlFor={id} className="mb-1 block font-medium">{c.label}{!c.requis && <span className="font-normal text-gris"> (facultatif)</span>}</label><Saisie c={c} id={id} v={v} changer={changer} erreur={erreur} noms={noms} /></>}
              {erreur ? <p id={`${id}-e`} className="mt-1 text-[0.9rem] text-rouge">{erreur}</p> : c.aide && <p id={`${id}-a`} className="mt-1 text-[0.9rem] text-gris">{c.aide}</p>}
            </div>
          );
        })}
      </div>
      {pied?.(v, (x) => setV((a) => ({ ...a, ...x })))}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {annuler && <Bouton onClick={annuler}>Annuler</Bouton>}
        <Bouton type="submit" ton={danger ? 'danger' : 'principal'} disabled={envoi}>{envoi ? 'Envoi…' : bouton}</Bouton>
      </div>
    </form>
  );
}

export function Modale({ titre, fermer, large, children }: { titre: string; fermer: () => void; large?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); fermer(); }} className={`m-auto max-h-[92dvh] w-[calc(100vw-1.5rem)] overflow-y-auto rounded-md bg-white p-0 text-encre shadow-xl ${large ? 'max-w-4xl' : 'max-w-2xl'}`}>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-trait bg-white px-5 py-3"><h2 id={id}>{titre}</h2><button type="button" onClick={fermer} aria-label="Fermer" className="rounded p-1 hover:bg-fond"><X size={19} /></button></div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

type Demande = Omit<Formule, 'envoyer' | 'annuler'> & {
  titre: string; methode?: string; chemin: string | ((v: Donnee) => string); multipart?: boolean; large?: boolean; intro?: ReactNode; succes?: string;
  corps?: (v: Donnee) => unknown; apres?: (r: Donnee, v: Donnee) => void; telechargement?: boolean;
};
type Actions = {
  /** Ouvre un formulaire en fenêtre, l'envoie, puis rafraîchit toutes les données affichées. */
  ouvrir: (d: Demande) => void;
  agir: (methode: string, chemin: string, corps?: unknown, succes?: string) => Promise<Donnee | null>;
  confirmer: (d: { titre: string; texte: ReactNode; bouton: string; danger?: boolean; methode?: string; chemin: string; corps?: unknown; succes?: string; apres?: (r: Donnee) => void }) => void;
  fichier: (methode: string, chemin: string, corps?: unknown) => Promise<void>;
  montrer: (titre: string, contenu: ReactNode, large?: boolean) => void;
  fermer: () => void;
  /** Affiche un message bref, puis rafraîchit les données. */
  annoncer: (texte: string) => Promise<void>;
};
const Contexte = createContext<Actions | null>(null);
export const useActions = () => use(Contexte)!;

const enFormulaire = (v: Donnee) => { const f = new FormData(); for (const [k, x] of Object.entries(v)) if (x !== '' && x !== null && x !== undefined) f.set(k, x instanceof File ? x : String(x)); return f; };
export function FournisseurActions({ children }: { children: ReactNode }) {
  const [vue, setVue] = useState<{ n: number; titre: string; large?: boolean; contenu: ReactNode } | null>(null);
  const [avis, setAvis] = useState<{ n: number; texte: string; erreur?: boolean } | null>(null);
  const n = useRef(0);
  useEffect(() => { if (!avis) return; const t = setTimeout(() => setAvis(null), avis.erreur ? 9000 : 4500); return () => clearTimeout(t); }, [avis]);
  const a = useMemo<Actions>(() => {
    const dire = (texte: string, erreur?: boolean) => setAvis({ n: ++n.current, texte, erreur });
    const fermer = () => setVue(null);
    const montrer = (titre: string, contenu: ReactNode, large?: boolean) => setVue({ n: ++n.current, titre, large, contenu });
    const agir: Actions['agir'] = async (methode, chemin, corps, succes) => {
      try { const r = await appel(methode, chemin, corps); if (succes) dire(succes); await toutRafraichir(); return r; } catch (e) { dire((e as Error).message, true); return null; }
    };
    return {
      agir, montrer, fermer, annoncer: async (texte) => { dire(texte); await toutRafraichir(); },
      fichier: async (methode, chemin, corps) => { try { await telecharger(methode, chemin, corps); } catch (e) { const x = e as ErreurApi; dire([x.message, ...Object.values(x.champs ?? {})].join(' '), true); } },
      ouvrir: ({ titre, methode = 'POST', chemin, multipart, large, intro, succes, corps, apres, telechargement, ...f }) => montrer(titre, <>{intro}<Formulaire {...f} annuler={fermer} envoyer={async (v) => {
        const x = corps ? corps(v) : v, envoi = multipart ? enFormulaire(x as Donnee) : x, ou = typeof chemin === 'string' ? chemin : chemin(v);
        if (telechargement) await telecharger(methode, ou, envoi);
        const r = telechargement ? {} : await appel(methode, ou, envoi);
        fermer(); if (succes) dire(succes);
        await toutRafraichir(); apres?.(r, v);
      }} /></>, large),
      confirmer: ({ titre, texte, bouton, danger, methode = 'POST', chemin, corps, succes, apres }) => montrer(titre, <Formulaire champs={[]} bouton={bouton} danger={danger} annuler={fermer} pied={() => <div>{texte}</div>} envoyer={async () => { const r = await appel(methode, chemin, corps); fermer(); if (succes) dire(succes); await toutRafraichir(); apres?.(r); }} />),
    };
  }, []);
  return (
    <Contexte value={a}>
      {children}
      {vue && <Modale key={vue.n} titre={vue.titre} large={vue.large} fermer={a.fermer}>{vue.contenu}</Modale>}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-4 z-50 flex justify-center">
        {avis && <div key={avis.n} className={`pointer-events-auto flex max-w-xl items-start gap-2 rounded px-4 py-2.5 text-white shadow-lg ${avis.erreur ? 'bg-rouge' : 'bg-marine'}`}>{avis.erreur ? <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden /> : <Check size={18} className="mt-0.5 shrink-0" aria-hidden />}<span>{avis.texte}</span><button type="button" aria-label="Masquer le message" onClick={() => setAvis(null)}><X size={16} className="mt-1" /></button></div>}
      </div>
    </Contexte>
  );
}
