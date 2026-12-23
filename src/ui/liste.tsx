'use client';
import Link from 'next/link';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Search } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { date, moment, nombre, requeteUrl, useApi, type Donnee } from './api';
import { Attente, Avis, Badge, Bouton, Vide } from './base';
import { useActions } from './formulaire';

type Filtre = { cle: string; label: string; choix?: readonly (readonly [string | number, string])[]; source?: string; filtre?: (o: Donnee, q: Record<string, string>) => boolean; tous?: string };
export const FILTRE_ARCHIVES: Filtre = { cle: 'archives', label: 'Affichage', tous: 'En service', choix: [['1', 'Archivés']] };
export function valeur(l: Donnee, c: Donnee): ReactNode {
  const v = l[c.cle];
  if (v === null || v === undefined || v === '') return c.type === 'bool' ? 'Non' : '';
  switch (c.type) {
    case 'date': return <span className="whitespace-nowrap">{date(v)}</span>;
    case 'moment': return <span className="whitespace-nowrap">{moment(v)}</span>;
    case 'nombre': return nombre(v);
    case 'bool': return v ? 'Oui' : 'Non';
    case 'badge': return <Badge code={v} />;
    default: return /^[A-Z]{2,5}-?\d{2,}[\w-]*$/.test(v) ? <span className="whitespace-nowrap">{v}</span> : /^\d\d:\d\d:\d\d$/.test(v) ? v.slice(0, 5) : v;
  }
}
function FiltreChoix({ f, q, changer }: { f: Filtre; q: Record<string, string>; changer: (v: string) => void }) {
  const { d } = useApi(f.source ? `/options/${f.source}` : null);
  const options = f.choix?.map(([id, libelle]) => ({ id, libelle })) ?? ((d?.options ?? []) as Donnee[]).filter((o) => !f.filtre || f.filtre(o, q));
  return <label className="flex min-w-0 flex-col text-[0.87rem] text-gris">{f.label}<select className="saisie max-w-60 text-[0.95rem]" value={q[f.cle] ?? ''} onChange={(e) => changer(e.target.value)}><option value="">{f.tous ?? 'Tous'}</option>{options.map((o) => <option key={o.id} value={o.id}>{o.libelle}</option>)}</select></label>;
}

/** Tableau relié à une liste du serveur : recherche, filtres, tri, pagination et exports partagent la même requête. */
export function Liste({ nom, lien, lienSur, filtres = [], fixes, periode, actions, masquer = [], vide = 'Aucun élément pour le moment.' }: {
  nom: string; lien?: (l: Donnee) => string | null; lienSur?: string; filtres?: Filtre[]; fixes?: Record<string, string | number | undefined>; periode?: boolean;
  actions?: (l: Donnee) => ReactNode; masquer?: string[]; vide?: string;
}) {
  const url = useSearchParams(), { fichier } = useActions();
  const [q, setQ] = useState<Record<string, string>>(() => Object.fromEntries([...filtres.map((f) => f.cle), 'q', 'du', 'au'].map((k) => [k, url.get(k) ?? ''])));
  const [texte, setTexte] = useState(q.q);
  useEffect(() => { const t = setTimeout(() => setQ((a) => (a.q === texte ? a : { ...a, q: texte, page: '' })), 300); return () => clearTimeout(t); }, [texte]);
  const poser = (x: Record<string, string>) => setQ((a) => ({ ...a, page: '', ...x }));
  const { d, erreur } = useApi(`/listes/${nom}${requeteUrl({ ...q, ...fixes })}`);
  const colonnes = ((d?.colonnes ?? []) as Donnee[]).filter((c) => !masquer.includes(c.cle));
  const page = Number(q.page) || 1, pages = Math.max(Math.ceil((d?.total ?? 0) / 25), 1), filtre = Object.entries(q).some(([k, v]) => v && !['page', 'tri', 'sens'].includes(k));
  const exporter = (f: string) => fichier('GET', `/listes/${nom}/export/${f}${requeteUrl({ ...q, ...fixes, page: '' })}`);
  return (
    <div className="bloc">
      <div className="sans-impression flex flex-wrap items-end gap-3 border-b border-trait p-3">
        <label className="relative min-w-48 flex-1 sm:max-w-72"><span className="sr-only">Rechercher dans la liste</span><Search size={16} className="absolute top-2.5 left-2.5 text-gris" aria-hidden /><input type="search" className="saisie pl-8" placeholder="Rechercher" value={texte} onChange={(e) => setTexte(e.target.value)} /></label>
        {filtres.map((f) => <FiltreChoix key={f.cle} f={f} q={q} changer={(v) => poser({ ...(f.filtre ? {} : Object.fromEntries(filtres.filter((x) => x.filtre).map((x) => [x.cle, '']))), [f.cle]: v })} />)}
        {periode && ([['du', 'Du'], ['au', 'Au']] as const).map(([k, l]) => <label key={k} className="flex flex-col text-[0.87rem] text-gris">{l}<input type="date" className="saisie text-[0.95rem]" value={q[k]} onChange={(e) => poser({ [k]: e.target.value })} /></label>)}
        {d?.exportable && <div className="ml-auto flex gap-2"><Bouton icone={FileSpreadsheet} onClick={() => exporter('xlsx')}>Excel</Bouton><Bouton icone={FileText} onClick={() => exporter('pdf')}>PDF</Bouton></div>}
      </div>
      {erreur ? <div className="p-3"><Avis ton="rouge">{erreur.message}</Avis></div> : !d ? <Attente /> : !d.lignes.length ? <Vide>{filtre ? 'Aucun résultat pour ces critères.' : vide}</Vide> : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr>
              {colonnes.map((c) => { const actif = q.tri === c.cle, desc = actif && q.sens === 'desc'; return <th key={c.cle} scope="col" aria-sort={actif ? (desc ? 'descending' : 'ascending') : undefined} className={c.type === 'nombre' ? 'nombre' : ''}><button type="button" className="inline-flex items-center gap-1 hover:text-encre" onClick={() => poser({ tri: c.cle, sens: actif && !desc ? 'desc' : 'asc' })}>{c.titre}{actif && (desc ? <ArrowDown size={14} aria-hidden /> : <ArrowUp size={14} aria-hidden />)}</button></th>; })}
              {actions && <th scope="col"><span className="sr-only">Actions</span></th>}
            </tr></thead>
            <tbody>{(d.lignes as Donnee[]).map((l) => {
              const vers = lien?.(l), cible = lienSur ?? colonnes[0]?.cle;
              return <tr key={l.id} className="hover:bg-[#f8fafc]">
                {colonnes.map((c) => <td key={c.cle} className={c.type === 'nombre' ? 'nombre' : c.type === 'texte' ? 'min-w-24' : ''}>{vers && c.cle === cible ? <Link href={vers} className="lien font-medium" dir="auto">{valeur(l, c)}</Link> : <span dir="auto">{valeur(l, c)}</span>}</td>)}
                {actions && <td><div className="flex justify-end gap-1">{actions(l)}</div></td>}
              </tr>;
            })}</tbody>
          </table>
        </div>
      )}
      {!!d?.total && <div className="sans-impression flex items-center justify-between gap-3 border-t border-trait px-3 py-2 text-gris">
        <span>{nombre(d.total)} {d.total > 1 ? 'résultats' : 'résultat'}</span>
        {pages > 1 && <div className="flex items-center gap-2"><Bouton petit aria-label="Page précédente" disabled={page <= 1} onClick={() => setQ({ ...q, page: String(page - 1) })}><ChevronLeft size={16} /></Bouton>Page {page} sur {pages}<Bouton petit aria-label="Page suivante" disabled={page >= pages} onClick={() => setQ({ ...q, page: String(page + 1) })}><ChevronRight size={16} /></Bouton></div>}
      </div>}
    </div>
  );
}
