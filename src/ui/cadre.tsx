'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { AlarmClock, Bell, BookOpen, Building2, CalendarDays, ChartColumn, ClipboardCheck, ClipboardList, FileText, FolderLock, Gauge, GraduationCap, History, IdCard, KeyRound, LogOut, Mail, Menu, ScrollText, Search, Settings, ShieldCheck, UserRound, UserRoundX, Users, UsersRound, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Permission } from '@/server/noyau/permissions';
import { appel, useApi, type Donnee } from './api';
import { Attente, Avis, Bouton, Session, useSession } from './base';
import { FournisseurActions } from './formulaire';

type Entree = [chemin: string, titre: string, icone: LucideIcon, droits: Permission[] | true];
/** Un étudiant dispose de son propre menu ; les autres rôles partagent celui-ci, filtré par leurs droits. */
const MENU: [string, Entree[]][] = [
  ['', [['/', 'Tableau de bord', Gauge, true]]],
  ['Enseignement', [
    ['/edt', 'Emploi du temps', CalendarDays, ['edt.consulter', 'edt.consulter_sien']], ['/seances', 'Séances et appel', ClipboardCheck, ['seances.consulter', 'seances.appel']],
    ['/absences', 'Absences des étudiants', UserRoundX, ['absences.consulter', 'absences.consulter_siennes', 'justificatifs.consulter']], ['/absences-enseignants', 'Absences des enseignants', AlarmClock, ['absences_ens.consulter', 'absences_ens.declarer']],
    ['/examens', 'Examens et notes', ScrollText, ['examens.consulter', 'examens.consulter_siennes']], ['/pfe', 'PFE et soutenances', GraduationCap, ['pfe.consulter', 'pfe.consulter_siens']],
  ]],
  ['Département', [
    ['/etudiants', 'Étudiants', Users, ['etudiants.consulter', 'etudiants.consulter_siens']], ['/enseignants', 'Enseignants et charges', IdCard, ['enseignants.consulter']],
    ['/reunions', 'Réunions', UsersRound, ['reunions.consulter']], ['/referentiels', 'Référentiels', BookOpen, ['referentiels.modifier']],
  ]],
  ['Secrétariat', [
    ['/demandes', 'Demandes des étudiants', Mail, ['demandes.traiter']], ['/documents', 'Documents', FileText, ['documents.consulter', 'documents.generer', 'documents.generer_siens', 'modeles.modifier']],
    ['/discipline', 'Conseil de discipline', FolderLock, ['discipline.consulter', 'discipline.membre', 'discipline.signaler']], ['/rapports', 'Rapports', ChartColumn, ['rapports.consulter']],
  ]],
  ['Administration', [
    ['/utilisateurs', 'Comptes', KeyRound, ['utilisateurs.consulter']], ['/roles', 'Rôles et permissions', ShieldCheck, ['roles.gerer']], ['/parametres', 'Paramètres', Settings, ['parametres.consulter']], ['/audit', "Journal d'audit", History, ['audit.consulter']],
  ]],
];
const MENU_ETUDIANT: [string, Entree[]][] = [['', [
  ['/', 'Accueil', Gauge, true], ['/edt', 'Mon emploi du temps', CalendarDays, true], ['/mes-absences', 'Mes absences', UserRoundX, true], ['/examens', 'Mes examens', ClipboardList, true], ['/mes-notes', 'Mes notes', ScrollText, true],
  ['/pfe', 'Mon PFE', GraduationCap, true], ['/mes-demandes', 'Mes demandes', Mail, true], ['/dossiers-officiels', 'Courriers officiels', FileText, true],
]]];

function Navigation({ fermer }: { fermer: () => void }) {
  const { u, peut, portail } = useSession(), ici = usePathname();
  const menu = u.roles.includes('etudiant') ? MENU_ETUDIANT : MENU;
  return (
    <nav aria-label="Navigation principale" className="flex-1 overflow-y-auto px-2 pb-6 [scrollbar-color:#4b6b95_transparent] [scrollbar-width:thin]">
      {menu.map(([groupe, entrees]) => {
        const l = entrees.filter(([, , , d]) => d === true || peut(...d));
        if (groupe === 'Enseignement' && u.enseignantId) l.push([`/enseignants/${u.enseignantId}`, 'Ma charge', UserRound, true]);
        return !!l.length && <div key={groupe} className="mt-3">
          {groupe && <div className="px-2.5 pt-1 pb-1 text-[0.84rem] text-[#9fb6d3]">{groupe}</div>}
          {l.map(([chemin, titre, I]) => { const actif = chemin === '/' ? ici === '/' : ici === chemin || (ici.startsWith(chemin + '/') && ici !== `/enseignants/${u.enseignantId}`); return <Link key={chemin} href={chemin} onClick={fermer} aria-current={actif ? 'page' : undefined} className={`flex items-center gap-2.5 rounded px-2.5 py-1.5 outline-offset-0 focus-visible:outline-white ${actif ? 'bg-white font-medium text-marine' : 'text-[#dbe6f3] hover:bg-marine-2'}`}><I size={17} aria-hidden />{titre}</Link>; })}
        </div>;
      })}
      {u.etudiantId && portail && <a href={portail} target="_blank" rel="noreferrer" className="mt-3 flex items-center gap-2.5 rounded px-2.5 py-1.5 text-[#dbe6f3] hover:bg-marine-2"><Building2 size={17} aria-hidden />Portail étudiant</a>}
    </nav>
  );
}
function Recherche() {
  const [q, setQ] = useState(''), [ouvert, setOuvert] = useState(false), [cle, setCle] = useState(''), ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const t = setTimeout(() => setCle(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  const { d } = useApi(cle.length >= 2 ? `/recherche?q=${encodeURIComponent(cle)}` : null);
  const fermer = () => { setOuvert(false); setQ(''); };
  return (
    <div ref={ref} className="relative w-full max-w-md" onBlur={(e) => { if (!ref.current?.contains(e.relatedTarget)) setOuvert(false); }} onKeyDown={(e) => { if (e.key === 'Escape') fermer(); }}>
      <Search size={17} className="absolute top-2.5 left-2.5 text-gris" aria-hidden />
      <input type="search" aria-label="Rechercher dans InfoDept" placeholder="Rechercher une personne, un module, un document" className="saisie pl-8.5" value={q} onFocus={() => setOuvert(true)} onChange={(e) => { setQ(e.target.value); setOuvert(true); }} />
      {ouvert && cle.length >= 2 && d && (
        <ul className="absolute inset-x-0 top-full z-30 mt-1 max-h-96 overflow-y-auto rounded border border-trait bg-white py-1 shadow-lg">
          {(d.resultats as Donnee[]).map((r) => <li key={r.type + r.lien}><Link href={r.lien} onClick={fermer} className="flex items-baseline justify-between gap-3 px-3 py-1.5 hover:bg-bleu-pale"><span className="min-w-0 truncate" dir="auto">{r.titre} <span className="text-gris">{r.detail}</span></span><span className="shrink-0 text-[0.87rem] text-gris">{r.type}</span></Link></li>)}
          {!d.resultats.length && <li className="px-3 py-2 text-gris">Aucun résultat.</li>}
        </ul>
      )}
    </div>
  );
}
export function Cadre({ children }: { children: ReactNode }) {
  const { d, erreur } = useApi('/session'), routeur = useRouter(), ici = usePathname(), [menu, setMenu] = useState(false);
  const u = d?.utilisateur, provisoire = u?.doitChangerMdp && ici !== '/compte';
  useEffect(() => {
    if (d && !u) routeur.replace(`/connexion?suite=${encodeURIComponent(ici + window.location.search)}`);
    else if (provisoire) routeur.replace('/compte');
  }, [d, u, provisoire, ici, routeur]);
  if (erreur) return <div className="mx-auto max-w-lg p-8"><Avis ton="rouge">{erreur.message}</Avis><Bouton onClick={() => window.location.reload()}>Réessayer</Bouton></div>;
  if (!u || provisoire) return <Attente />;
  const quitter = async () => { await appel('POST', '/deconnexion').catch(() => null); window.location.href = '/connexion'; };
  return (
    <Session value={{ u, portail: d.portail }}>
      <FournisseurActions>
        <a href="#contenu" className="sr-only z-50 bg-white p-2 focus:not-sr-only focus:absolute">Aller au contenu</a>
        <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
          {menu && <button type="button" aria-label="Fermer le menu" className="fixed inset-0 z-30 bg-encre/40 lg:hidden" onClick={() => setMenu(false)} />}
          <aside className={`sans-impression fixed inset-y-0 left-0 z-40 flex w-68 flex-col bg-marine text-white lg:sticky lg:top-0 lg:h-dvh lg:w-auto lg:visible lg:translate-x-0 ${menu ? '' : 'invisible -translate-x-full'}`}>
            <div className="flex items-center justify-between px-4 pt-4 pb-1"><Link href="/" className="focus-visible:outline-white"><span className="block text-[1.2rem] font-semibold">InfoDept</span><span className="block text-[0.84rem] text-[#b9cce2]">Département d’Informatique, UHBC</span></Link><button type="button" className="lg:hidden" aria-label="Fermer le menu" onClick={() => setMenu(false)}><X size={20} /></button></div>
            <Navigation fermer={() => setMenu(false)} />
          </aside>
          <div className="flex min-w-0 flex-col">
            <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-trait bg-white px-4 py-2 lg:px-6">
              <button type="button" className="lg:hidden" aria-label="Ouvrir le menu" onClick={() => setMenu(true)}><Menu size={22} /></button>
              {u.etudiantId ? <div className="flex-1" /> : <div className="flex min-w-0 flex-1"><Recherche /></div>}
              <Link href="/notifications" aria-label={`Notifications${d.nonLues ? `, ${d.nonLues} non lues` : ''}`} className="relative rounded p-1.5 hover:bg-fond"><Bell size={20} aria-hidden />{d.nonLues > 0 && <span className="absolute -top-0.5 -right-1 min-w-4.5 rounded-full bg-rouge px-1 text-center text-[0.75rem] leading-4.5 font-medium text-white">{d.nonLues > 99 ? '99+' : d.nonLues}</span>}</Link>
              <Link href="/compte" className="flex items-center gap-2 rounded px-1.5 py-1 hover:bg-fond"><span className="flex size-7 items-center justify-center rounded-full bg-bleu-pale text-[0.84rem] font-semibold text-bleu-fonce" aria-hidden>{u.prenom[0]}{u.nom[0]}</span><span className="hidden md:inline">{u.prenom} {u.nom}</span></Link>
              <button type="button" aria-label="Se déconnecter" title="Se déconnecter" onClick={quitter} className="rounded p-1.5 hover:bg-fond"><LogOut size={19} aria-hidden /></button>
            </header>
            <main id="contenu" className="mx-auto w-full max-w-[100rem] flex-1 p-4 lg:p-6">{children}</main>
          </div>
        </div>
      </FournisseurActions>
    </Session>
  );
}
