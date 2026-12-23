'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, CircleAlert, Inbox, LoaderCircle, type LucideIcon } from 'lucide-react';
import { createContext, use, useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { libelle } from '@/partage/libelles';
import type { Permission } from '@/server/noyau/permissions';
import type { Utilisateur } from '@/server/noyau/auth';
import type { Donnee, ErreurApi } from './api';

export const Session = createContext<{ u: Utilisateur; portail: string | null } | null>(null);
export function useSession() {
  const s = use(Session);
  if (!s) throw new Error('Session absente');
  /** Masque ce que le rôle ne peut pas faire. Le serveur vérifie toujours de son côté. */
  return { ...s, peut: (...p: Permission[]) => p.some((x) => s.u.permissions.includes(x)) };
}

const TONS = { principal: 'bg-bleu text-white hover:bg-bleu-fonce border-transparent', simple: 'bg-white text-encre border-[#a9b6c7] hover:bg-fond', danger: 'bg-white text-rouge border-[#d9a09b] hover:bg-rouge-pale', discret: 'border-transparent text-bleu hover:bg-bleu-pale' };
export type Ton = keyof typeof TONS;
export function Bouton({ ton = 'simple', icone: I, petit, children, className = '', ...p }: ComponentProps<'button'> & { ton?: Ton; icone?: LucideIcon; petit?: boolean }) {
  return (
    <button type="button" className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded border font-medium whitespace-nowrap transition-colors disabled:opacity-50 ${petit ? 'px-2 py-0.5 text-[0.87rem]' : 'min-h-9 px-3 py-1.5'} ${TONS[ton]} ${className}`} {...p}>
      {I && <I size={petit ? 15 : 17} aria-hidden />}{children}
    </button>
  );
}

const COULEURS: Record<string, string> = {
  vert: 'bg-vert-pale text-vert', rouge: 'bg-rouge-pale text-rouge', ambre: 'bg-ambre-pale text-ambre', bleu: 'bg-bleu-pale text-bleu-fonce', neutre: 'bg-[#edf0f4] text-[#3c4a5d]',
};
const TON_DE: Record<string, string[]> = {
  vert: ['valide', 'effectuee', 'justifiee', 'accepte', 'validee', 'recuperee', 'present', 'soutenu', 'prete', 'executee', 'tenue', 'repondu', 'suivi', 'diplome'],
  rouge: ['non_justifiee', 'refuse', 'refusee', 'absent', 'sans_solution', 'exclu', 'en_retard', 'non_assuree', 'rejete', 'confidentiel'],
  ambre: ['en_attente', 'complement', 'brouillon', 'retard', 'en_verification', 'proposee', 'declaree', 'constatee', 'a_suivre', 'recue', 'signale', 'a_executer', 'recours', 'propose', 'attendu', 'restreint', 'suspendue'],
  bleu: ['en_cours', 'planifiee', 'programmee', 'instruction', 'convoque', 'pret', 'pris_en_charge', 'decide', 'notifie', 'ouverte', 'transmis'],
};
const tonDe = (code: string) => Object.keys(TON_DE).find((t) => TON_DE[t].includes(code)) ?? 'neutre';
export function Badge({ code, ton, children }: { code?: string | null; ton?: string; children?: ReactNode }) {
  if (!code && !children) return null;
  return <span className={`inline-block rounded px-1.5 py-0.5 text-[0.84rem] font-medium whitespace-nowrap ${COULEURS[ton ?? tonDe(code ?? '')]}`}>{children ?? libelle(code)}</span>;
}

export function Entete({ titre, sous, retour, children }: { titre: ReactNode; sous?: ReactNode; retour?: [string, string]; children?: ReactNode }) {
  useEffect(() => { if (typeof titre === 'string') document.title = `${titre} · InfoDept`; }, [titre]);
  return (
    <div className="mb-5">
      {retour && <Link href={retour[0]} className="lien mb-1.5 inline-flex items-center gap-1 text-[0.93rem]"><ArrowLeft size={15} aria-hidden />{retour[1]}</Link>}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0"><h1>{titre}</h1>{sous && <div className="mt-1 flex flex-wrap items-center gap-2 text-gris">{sous}</div>}</div>
        {children && <div className="sans-impression flex flex-wrap gap-2">{children}</div>}
      </div>
    </div>
  );
}
export function Bloc({ titre, actions, children, serre }: { titre?: ReactNode; actions?: ReactNode; children: ReactNode; serre?: boolean }) {
  return (
    <section className="bloc min-w-0">
      {titre && <div className="flex flex-wrap items-center justify-between gap-2 border-b border-trait px-4 py-2.5"><h2>{titre}</h2>{actions && <div className="sans-impression flex flex-wrap gap-2">{actions}</div>}</div>}
      <div className={serre ? 'overflow-x-auto' : 'p-4'}>{children}</div>
    </section>
  );
}
export function Fiche({ lignes }: { lignes: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-5 gap-y-2">
      {lignes.filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false).map(([k, v]) => <div key={k} className="contents"><dt className="text-gris">{k}</dt><dd className="min-w-0 break-words whitespace-pre-line" dir="auto">{v}</dd></div>)}
    </dl>
  );
}
export const Vide = ({ children }: { children: ReactNode }) => <div className="flex items-center gap-2.5 px-4 py-6 text-gris"><Inbox size={19} aria-hidden /><span>{children}</span></div>;
export const Attente = () => <div role="status" className="flex items-center gap-2 px-4 py-8 text-gris"><LoaderCircle size={18} className="animate-spin" aria-hidden />Chargement…</div>;
export const Avis = ({ ton = 'bleu', children }: { ton?: 'bleu' | 'ambre' | 'rouge' | 'vert'; children: ReactNode }) => <div className={`mb-4 flex items-start gap-2 rounded px-3 py-2 ${COULEURS[ton]}`}><CircleAlert size={17} className="mt-0.5 shrink-0" aria-hidden /><div className="min-w-0">{children}</div></div>;

/** Affiche l'attente, l'erreur ou le contenu d'une requête. */
export function Charge({ r, children }: { r: { d?: Donnee; erreur?: ErreurApi }; children: (d: Donnee) => ReactNode }) {
  if (r.erreur) return <Avis ton="rouge">{r.erreur.message}</Avis>;
  return r.d ? children(r.d) : <Attente />;
}
export function Table({ colonnes, lignes, vide }: { colonnes: [string, (l: Donnee) => ReactNode, 'nombre'?][]; lignes: Donnee[]; vide: string }) {
  if (!lignes.length) return <Vide>{vide}</Vide>;
  return (
    <table className="table">
      <thead><tr>{colonnes.map(([t, , c]) => <th key={t} scope="col" className={`${c ?? ''} ${t ? '' : 'w-px'}`}>{t || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
      <tbody>{lignes.map((l, i) => <tr key={l.id ?? i}>{colonnes.map(([t, f, c]) => <td key={t} className={c}><span dir="auto">{f(l)}</span></td>)}</tr>)}</tbody>
    </table>
  );
}

/** Onglets reliés à l'adresse : un lien peut ouvrir directement le bon onglet. */
export function Onglets({ onglets }: { onglets: { cle: string; titre: string; si?: boolean; contenu: () => ReactNode }[] }) {
  const visibles = onglets.filter((o) => o.si !== false), demande = useSearchParams().get('onglet');
  const [choix, setChoix] = useState(demande);
  useEffect(() => { setChoix(demande); }, [demande]);
  const actif = visibles.find((o) => o.cle === choix) ?? visibles[0];
  const aller = (cle: string) => { setChoix(cle); window.history.replaceState(null, '', `?onglet=${cle}`); };
  if (!actif) return <Vide>Aucune rubrique n’est accessible avec vos droits.</Vide>;
  return (
    <>
      {visibles.length > 1 && (
        <div role="tablist" className="sans-impression mb-4 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-trait [scrollbar-width:none]"
          onKeyDown={(e) => { const i = visibles.indexOf(actif), n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -1; if (visibles[n]) { aller(visibles[n].cle); (e.currentTarget.children[n] as HTMLElement).focus(); } }}>
          {visibles.map((o) => <button key={o.cle} role="tab" type="button" aria-selected={o === actif} tabIndex={o === actif ? 0 : -1} onClick={() => aller(o.cle)} className={`-mb-px border-b-2 px-3 py-2 whitespace-nowrap ${o === actif ? 'border-bleu font-medium text-bleu-fonce' : 'border-transparent text-gris hover:text-encre'}`}>{o.titre}</button>)}
        </div>
      )}
      <div role="tabpanel" key={actif.cle}>{actif.contenu()}</div>
    </>
  );
}
