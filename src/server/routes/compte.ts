import { and, eq, ne, sql } from 'drizzle-orm';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { ligne, lignes, schema as s } from '../db';
import { route, zTexte } from '../noyau/api';
import { COOKIE, EMPREINTE_LEURRE, fermerSession, hacher, lireSession, ouvrirSession, peut, verifier, verifierRobustesse } from '../noyau/auth';
import { journaliser } from '../noyau/audit';
import { ErreurMetier, invalide } from '../noyau/erreurs';
import { parametre } from '../noyau/parametres';

const ECHECS_MAX = 5;
const securise = () => (process.env.URL_PUBLIQUE ?? '').startsWith('https://');
const optionsCookie = () => ({ httpOnly: true, sameSite: 'Lax' as const, secure: securise(), path: '/' });

// Limite des échecs par adresse IP, en mémoire : complète le verrouillage par compte tenu en base.
// Seuls les échecs comptent, car toute une salle peut partager la même adresse.
const parIp = new Map<string, { n: number; t: number }>();
const FENETRE = 15 * 60_000;
function limiterIp(ip: string) {
  if (ip === 'directe') return; // adresse inconnue : le verrouillage par compte reste actif
  const e = parIp.get(ip);
  if (e && Date.now() - e.t < FENETRE && e.n >= 60) throw new ErreurMetier(429, 'Trop de tentatives depuis ce poste. Réessayez dans quelques minutes.');
}
function compterEchec(ip: string) {
  const e = parIp.get(ip);
  if (e && Date.now() - e.t < FENETRE) e.n++;
  else { if (parIp.size > 5000) parIp.clear(); parIp.set(ip, { n: 1, t: Date.now() }); }
}

route('post', '/connexion', { perm: 'public', sansTransaction: true, resume: 'Ouvrir une session', corps: z.object({ email: zTexte(), motDePasse: z.string().min(1).max(200) }) }, async ({ c, tx, corps, ip }) => {
  limiterIp(ip);
  const [u] = await tx.select().from(s.utilisateurs).where(eq(sql`lower(${s.utilisateurs.email})`, corps.email.toLowerCase()));
  const bon = await verifier(corps.motDePasse, u?.motDePasse ?? EMPREINTE_LEURRE);
  const verrou = !!u?.verrouilleJusqua && u.verrouilleJusqua > new Date();
  if (!u || !u.actif || !bon || verrou) {
    compterEchec(ip);
    if (u && !bon && !verrou)
      await tx.execute(sql`update utilisateurs set echecs = case when echecs + 1 >= ${ECHECS_MAX} then 0 else echecs + 1 end, verrouille_jusqua = case when echecs + 1 >= ${ECHECS_MAX} then now() + interval '15 minutes' else verrouille_jusqua end where id = ${u.id}`);
    await journaliser(tx, { utilisateurId: u?.id ?? null, ip }, 'connexion_refusee', 'compte', u?.id);
    // Message unique : il ne révèle ni l'existence du compte, ni son verrouillage.
    throw new ErreurMetier(401, 'Identifiants incorrects, ou compte momentanément bloqué après plusieurs échecs.');
  }
  await tx.update(s.utilisateurs).set({ echecs: 0, verrouilleJusqua: null, derniereConnexion: new Date() }).where(eq(s.utilisateurs.id, u.id));
  await tx.execute(sql`delete from sessions where expire_le < now()`);
  setCookie(c, COOKIE, await ouvrirSession(tx, u.id, ip, c.req.header('user-agent') ?? ''), optionsCookie());
  await journaliser(tx, { utilisateurId: u.id, ip }, 'connexion', 'compte', u.id);
  return { doitChangerMdp: u.doitChangerMdp };
});

route('post', '/deconnexion', { perm: 'public', resume: 'Fermer la session' }, async ({ c, tx, u, audit }) => {
  const jeton = getCookie(c, COOKIE);
  if (jeton) await fermerSession(tx, jeton);
  if (u) await audit('deconnexion', 'compte', u.id);
  deleteCookie(c, COOKIE, optionsCookie());
});

route('get', '/session', { perm: 'public', resume: 'Utilisateur connecté, rôles et permissions' }, async ({ c, tx }) => {
  const u = await lireSession(getCookie(c, COOKIE));
  if (!u) return { utilisateur: null };
  const nonLues = await ligne(tx, sql`select count(*) as n from notifications where utilisateur_id = ${u.id} and lue_le is null`);
  return { utilisateur: u, nonLues: nonLues?.n ?? 0, portail: (await parametre<string>(tx, 'portail.url')) || null };
});

route('post', '/mot-de-passe', { perm: 'connecte', mdpProvisoire: true, resume: 'Changer son mot de passe', corps: z.object({ actuel: z.string().max(200), nouveau: z.string().max(200) }) }, async ({ c, tx, u, corps, audit }) => {
  const [x] = await tx.select().from(s.utilisateurs).where(eq(s.utilisateurs.id, u.id));
  if (!(await verifier(corps.actuel, x.motDePasse))) throw invalide('Le mot de passe actuel est incorrect.');
  const faible = verifierRobustesse(corps.nouveau);
  if (faible) throw invalide(faible);
  if (corps.nouveau === corps.actuel) throw invalide('Choisissez un mot de passe différent de l’actuel.');
  await tx.update(s.utilisateurs).set({ motDePasse: await hacher(corps.nouveau), doitChangerMdp: false }).where(eq(s.utilisateurs.id, u.id));
  // Les autres appareils sont déconnectés.
  const { createHash } = await import('node:crypto');
  await tx.delete(s.sessions).where(and(eq(s.sessions.utilisateurId, u.id), ne(s.sessions.empreinte, createHash('sha256').update(getCookie(c, COOKIE)!).digest('hex'))));
  await audit('mot_de_passe_change', 'compte', u.id);
});

route('get', '/notifications', { perm: 'connecte', resume: 'Ses notifications' }, async ({ tx, u }) => ({
  lignes: await lignes(tx, sql`select id, type, titre, corps, lien, cree_le, lue_le from notifications where utilisateur_id = ${u.id} order by id desc limit 100`),
}));
route('post', '/notifications/lues', { perm: 'connecte', resume: 'Marquer des notifications comme lues', corps: z.object({ ids: z.array(z.number().int()).max(200).optional() }) }, async ({ tx, u, corps }) => {
  await tx.execute(sql`update notifications set lue_le = now() where utilisateur_id = ${u.id} and lue_le is null and (${!corps.ids} or id in (select jsonb_array_elements_text(${JSON.stringify(corps.ids ?? [])}::jsonb)::int))`);
});

/** Recherche globale : elle interroge uniquement ce que l'utilisateur a le droit de consulter. */
route('get', '/recherche', { perm: 'connecte', resume: 'Recherche globale', q: z.object({ q: z.string().trim().min(2).max(80) }) }, async ({ tx, u, q }) => {
  const m = `%${q.q.replace(/[\\%_]/g, '\\$&')}%`;
  const r: unknown[] = [];
  const chercher = async (type: string, requete: ReturnType<typeof sql>) => r.push(...(await lignes(tx, requete)).map((x) => ({ type, ...x })));
  if (peut(u, 'etudiants.consulter')) await chercher('Étudiant', sql`select nom || ' ' || prenom as titre, matricule as detail, '/etudiants/' || id as lien from etudiants where unaccent(nom || ' ' || prenom || ' ' || nom || ' ' || matricule) ilike unaccent(${m}) and archive_le is null order by nom limit 6`);
  if (peut(u, 'enseignants.consulter')) await chercher('Enseignant', sql`select nom || ' ' || prenom as titre, grade as detail, '/enseignants/' || id as lien from enseignants where unaccent(nom || ' ' || prenom || ' ' || nom) ilike unaccent(${m}) and archive_le is null order by nom limit 5`);
  if (peut(u, 'referentiels.consulter')) await chercher('Module', sql`select intitule as titre, code as detail, '/referentiels?onglet=modules&q=' || code as lien from modules where unaccent(intitule || ' ' || code) ilike unaccent(${m}) and archive_le is null order by intitule limit 5`);
  if (peut(u, 'documents.consulter')) await chercher('Document', sql`select titre, reference as detail, '/documents/' || id as lien from documents where unaccent(titre || ' ' || reference) ilike unaccent(${m}) and (confidentialite <> 'confidentiel' or ${peut(u, 'documents.confidentiel')}) order by id desc limit 5`);
  if (peut(u, 'discipline.consulter')) await chercher('Dossier', sql`select reference as titre, 'Conseil de discipline' as detail, '/discipline/' || id as lien from dossiers where reference ilike ${m} limit 5`);
  return { resultats: r };
});
