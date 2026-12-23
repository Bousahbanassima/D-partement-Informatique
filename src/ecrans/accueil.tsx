'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { mutate } from 'swr';
import { appel, date, heure, jourIso, jourLong, moment, nombre, toutRafraichir, useApi, type Donnee } from '@/ui/api';
import { Avis, Badge, Bloc, Bouton, Charge, Entete, Fiche, useSession, Vide } from '@/ui/base';
import { Formulaire, useActions } from '@/ui/formulaire';
import { Graphe } from '@/ui/graphes';

export function Connexion() {
  const [email, setEmail] = useState(''), [mdp, setMdp] = useState(''), [erreur, setErreur] = useState(''), [envoi, setEnvoi] = useState(false);
  async function entrer(e: FormEvent) {
    e.preventDefault(); setErreur(''); setEnvoi(true);
    try {
      await appel('POST', '/connexion', { email, motDePasse: mdp });
      const suite = new URLSearchParams(window.location.search).get('suite') ?? '/';
      // Seul un chemin interne est suivi : un lien piégé ne peut pas rediriger vers un autre site.
      const u = new URL(suite, window.location.origin);
      window.location.assign(u.origin === window.location.origin && !u.pathname.startsWith('/connexion') ? u.pathname + u.search : '/');
    } catch (x) { setErreur((x as Error).message); setEnvoi(false); }
  }
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="hidden flex-col justify-between bg-marine p-12 text-white lg:flex">
        <div className="text-[1.3rem] font-semibold">InfoDept</div>
        <div><p className="max-w-md text-[1.9rem] leading-tight font-semibold text-balance">Gestion administrative et pédagogique du Département d’Informatique</p><p className="mt-4 text-[#b9cce2]">Université Hassiba Benbouali de Chlef</p></div>
        <p className="max-w-md text-[#b9cce2]">Les consultations et modifications de données sont journalisées. Fermez votre session sur un poste partagé.</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={entrer} className="w-full max-w-sm">
          <p className="mb-6 text-[1.2rem] font-semibold text-marine lg:hidden">InfoDept</p>
          <h1 className="mb-5">Connexion</h1>
          {erreur && <div role="alert"><Avis ton="rouge">{erreur}</Avis></div>}
          <label className="mb-4 block"><span className="mb-1 block font-medium">Adresse électronique</span><input className="saisie py-2" type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="mb-5 block"><span className="mb-1 block font-medium">Mot de passe</span><input className="saisie py-2" type="password" autoComplete="current-password" required value={mdp} onChange={(e) => setMdp(e.target.value)} /></label>
          <Bouton type="submit" ton="principal" className="w-full" disabled={envoi}>{envoi ? 'Connexion…' : 'Se connecter'}</Bouton>
          <p className="mt-5 text-gris">Mot de passe oublié ? L’administrateur de la plateforme peut vous en attribuer un nouveau.</p>
        </form>
      </div>
    </main>
  );
}

export function TableauDeBord() {
  const { u, peut } = useSession(), r = useApi('/tableau-de-bord'), stats = useApi(r.d?.graphiques ? '/rapports' : null).d;
  return (
    <>
      <Entete titre="Tableau de bord" sous={<span className="first-letter:uppercase">{jourLong(jourIso())}</span>} />
      <Charge r={r}>{(d) => {
        const chiffres = (d.indicateurs as Donnee[]).filter((i) => !i.alerte), taches = (d.indicateurs as Donnee[]).filter((i) => i.alerte && i.valeur > 0);
        return (
          <div className="grid gap-4 xl:grid-cols-3">
            <div className="grid min-w-0 content-start gap-4 xl:col-span-2">
              {chiffres.length > 0 && <dl className="bloc flex flex-wrap divide-x divide-trait">{chiffres.map((i) => <div key={i.cle} className="min-w-36 flex-1 px-4 py-3"><dt className="text-gris"><Link href={i.lien} className="hover:text-bleu hover:underline">{i.titre}</Link></dt><dd className="text-[1.6rem] leading-tight font-semibold">{nombre(i.valeur)}</dd></div>)}</dl>}
              {(u.enseignantId || u.etudiantId) && <Bloc serre titre={u.enseignantId ? 'Mes séances' : 'Mes prochaines séances'} actions={<Link className="lien" href={u.enseignantId ? '/seances' : '/edt'}>{u.enseignantId ? 'Toutes mes séances' : 'Ma grille'}</Link>}>
                {!d.seances.length ? <Vide>Aucune séance dans les sept prochains jours.</Vide> : <table className="table"><tbody>{(d.seances as Donnee[]).map((s) => {
                  const appelable = u.enseignantId && !s.appel_le && s.date <= jourIso() && s.statut === 'programmee';
                  return <tr key={s.id}><td className="whitespace-nowrap">{date(s.date).slice(0, 5)} <span className="text-gris">{heure(s.debut)} à {heure(s.fin)}</span></td><td><span className="font-medium">{s.module}</span> <Badge code={s.type} ton="neutre" /></td><td className="text-gris">{u.enseignantId ? [s.promotion, s.groupe].filter(Boolean).join(', ') : s.enseignant}</td><td className="whitespace-nowrap">{s.salle ?? 'En ligne'}</td><td className="text-right">{appelable ? <Link href={`/seances/${s.id}`} className="lien font-medium whitespace-nowrap">Faire l’appel</Link> : s.statut !== 'programmee' && <Badge code={s.statut} />}</td></tr>;
                })}</tbody></table>}
              </Bloc>}
              {stats && <>
                <Graphe titre="Absences des étudiants par semaine" lignes={stats.absencesParSemaine} axe={['semaine', 'Semaine du']} series={[['non_justifiees', 'Non justifiées'], ['en_attente', 'En attente'], ['justifiees', 'Justifiées']]} />
                <div className="grid gap-4 lg:grid-cols-2">
                  <Graphe couche titre="Taux d’absence par promotion" lignes={stats.absencesParPromotion} axe={['promotion', 'Promotion']} series={[['taux', 'Taux d’absence']]} unite="%" />
                  <Graphe couche titre="Étudiants par promotion" lignes={stats.effectifs} axe={['promotion', 'Promotion']} series={[['etudiants', 'Étudiants']]} />
                </div>
              </>}
            </div>
            <div className="grid min-w-0 content-start gap-4 max-xl:order-first">
              <Bloc titre="À traiter" serre>{taches.length ? <ul>{taches.map((t) => <li key={t.cle} className="border-b border-trait/70 last:border-0"><Link href={t.lien} className="flex items-center gap-3 px-4 py-2.5 hover:bg-bleu-pale"><span className="min-w-8 text-right text-[1.15rem] font-semibold">{nombre(t.valeur)}</span><span className="flex-1">{t.titre}</span><ArrowRight size={16} className="text-gris" aria-hidden /></Link></li>)}</ul> : <Vide>Rien n’attend votre action.</Vide>}</Bloc>
              <Bloc titre="Dernières notifications" serre actions={<Link href="/notifications" className="lien">Tout voir</Link>}><ListeAvis lignes={d.avis} /></Bloc>
              {peut('rapports.consulter') && <Link href="/rapports" className="lien">Rapports détaillés et exports</Link>}
            </div>
          </div>
        );
      }}</Charge>
    </>
  );
}
function ListeAvis({ lignes }: { lignes: Donnee[] }) {
  const routeur = useRouter();
  if (!lignes.length) return <Vide>Aucune notification.</Vide>;
  const ouvrir = async (n: Donnee) => { if (!n.lue_le) { await appel('POST', '/notifications/lues', { ids: [n.id] }).catch(() => null); void toutRafraichir(); } if (n.lien) routeur.push(n.lien); };
  return <ul>{lignes.map((n) => <li key={n.id} className="border-b border-trait/70 last:border-0"><button type="button" onClick={() => ouvrir(n)} className="flex w-full gap-2.5 px-4 py-2.5 text-left hover:bg-bleu-pale"><span className={`mt-2 size-2 shrink-0 rounded-full ${n.lue_le ? 'bg-transparent' : 'bg-bleu'}`} aria-label={n.lue_le ? undefined : 'Non lue'} /><span className="min-w-0"><span className={n.lue_le ? '' : 'font-medium'}>{n.titre}</span>{n.corps && <span className="block text-gris">{n.corps}</span>}<span className="block text-[0.87rem] text-gris">{moment(n.cree_le)}</span></span></button></li>)}</ul>;
}
export function Notifications() {
  const r = useApi('/notifications'), { agir } = useActions();
  return <><Entete titre="Notifications"><Bouton disabled={!r.d?.lignes.some((n: Donnee) => !n.lue_le)} onClick={() => agir('POST', '/notifications/lues', {}, 'Notifications marquées comme lues')}>Tout marquer comme lu</Bouton></Entete><Charge r={r}>{(d) => <div className="bloc max-w-3xl"><ListeAvis lignes={d.lignes} /></div>}</Charge></>;
}
export function Compte() {
  const { u } = useSession(), routeur = useRouter(), [fait, setFait] = useState(false);
  
  return (
    <>
      <Entete titre="Mon compte" />
      {u.doitChangerMdp && <Avis ton="ambre">Votre mot de passe est provisoire. Choisissez le vôtre pour accéder à la plateforme.</Avis>}
      <div className="grid max-w-4xl gap-4 lg:grid-cols-2">
        <Bloc titre="Identité"><Fiche lignes={[['Nom', u.nom], ['Prénom', u.prenom], ['Courriel', u.email]]} /></Bloc>
        <Bloc titre="Changer de mot de passe">
          {fait && <Avis ton="vert">Mot de passe changé. Vos autres appareils ont été déconnectés.</Avis>}
          <Formulaire key={String(fait)} bouton="Changer le mot de passe" champs={[{ cle: 'actuel', label: 'Mot de passe actuel', type: 'motdepasse', requis: true, large: true }, { cle: 'nouveau', label: 'Nouveau mot de passe', type: 'nouveau-mdp', requis: true, large: true, aide: '12 caractères au moins. Une phrase courte convient très bien.' }]}
            envoyer={async (v) => { const obligatoire = u.doitChangerMdp; await appel('POST', '/mot-de-passe', v); await mutate('/session'); setFait(true); if (obligatoire) routeur.replace('/'); }} />
        </Bloc>
      </div>
    </>
  );
}
