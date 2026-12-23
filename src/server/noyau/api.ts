/**
 * Noyau de l'API : une route ne peut pas exister sans déclarer son droit d'accès (`perm`).
 * L'authentification, le contrôle d'origine, la validation Zod, la transaction et la
 * documentation OpenAPI sont assurés ici, une seule fois.
 */
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie } from 'hono/cookie';
import { z, ZodError, type ZodType } from 'zod';
import { db, type Tx } from '../db';
import { journaliser, type Contexte } from './audit';
import { COOKIE, lireSession, peut, type Utilisateur } from './auth';
import { ErreurMetier, refus } from './erreurs';
import { TAILLE_MAX } from './fichiers';
import type { Permission } from './permissions';

export type Acces = Permission | Permission[] | 'connecte' | 'public';
type Methode = 'get' | 'post' | 'put' | 'patch' | 'delete';
export type Appel<C, Q> = {
  c: Context; tx: Tx; u: Utilisateur; corps: C; q: Q; ip: string;
  id: number; param: (n: string) => string;
  audit: (action: string, entite: string, entiteId?: number | string | null, details?: unknown, confidentiel?: boolean) => Promise<unknown>;
  ctx: Contexte;
};
type Definition<C extends ZodType, Q extends ZodType> = {
  perm: Acces; resume: string; corps?: C; q?: Q; formulaire?: boolean; mdpProvisoire?: boolean;
  /** À n'utiliser que si l'action doit survivre à un échec (tentative de connexion). */
  sansTransaction?: boolean;
};
export type Route = { methode: Methode; chemin: string; perm: Acces; resume: string; corps?: ZodType; q?: ZodType; formulaire?: boolean };

export const ROUTES: Route[] = [];
export const app = new Hono().basePath('/api');

export function adresseIp(c: Context) {
  if (process.env.PROXY_DE_CONFIANCE === 'true') return c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() ?? 'inconnue';
  // Sans proxy de confiance, tout en-tête d'adresse peut être falsifié : on n'en retient aucun.
  return 'directe';
}

/** Contre la falsification de requête (CSRF) : l'origine doit être celle de l'application. */
function controlerOrigine(c: Context) {
  const origine = c.req.header('origin');
  const attendue = new URL(process.env.URL_PUBLIQUE ?? 'http://localhost:3100').origin;
  if (origine !== attendue) throw refus("Origine de la requête refusée. Vérifiez URL_PUBLIQUE dans la configuration.");
}

const TAILLE_MAX_JSON = 2 * 1024 * 1024;
/** Limite appliquée pendant la lecture du corps, même sans Content-Length : rien n'est accumulé au-delà. */
const limiter = (maxSize: number) => bodyLimit({ maxSize, onError: (c) => c.json({ erreur: 'Requête trop volumineuse.' }, 413) });
const LIMITE_JSON = limiter(TAILLE_MAX_JSON), LIMITE_FORMULAIRE = limiter(TAILLE_MAX + 512 * 1024);

export function route<C extends ZodType = ZodType<unknown>, Q extends ZodType = ZodType<Record<string, string>>>(
  methode: Methode, chemin: string, def: Definition<C, Q>, traiter: (a: Appel<z.output<C>, z.output<Q>>) => Promise<unknown>,
) {
  ROUTES.push({ methode, chemin, perm: def.perm, resume: def.resume, corps: def.corps, q: def.q, formulaire: def.formulaire });
  app.on(methode.toUpperCase(), chemin, def.formulaire ? LIMITE_FORMULAIRE : LIMITE_JSON, async (c) => {
    const ip = adresseIp(c);
    if (methode !== 'get') controlerOrigine(c);
    const u = await lireSession(getCookie(c, COOKIE));
    if (def.perm !== 'public') {
      if (!u) throw new ErreurMetier(401, 'Votre session a expiré. Reconnectez-vous.');
      if (u.doitChangerMdp && !def.mdpProvisoire) throw new ErreurMetier(403, 'Vous devez d’abord choisir un nouveau mot de passe.', { code: 'MDP_PROVISOIRE' });
      if (def.perm !== 'connecte' && !peut(u, ...([def.perm].flat() as Permission[]))) {
        await journaliser(db(), { utilisateurId: u.id, ip }, 'acces_refuse', 'route', `${methode} ${chemin}`);
        throw refus();
      }
    }
    let corps: unknown;
    if (def.corps) {
      corps = def.corps.parse(await c.req.json().catch(() => { throw new ErreurMetier(400, 'Corps JSON attendu.'); }));
    }
    const q = def.q ? def.q.parse(c.req.query()) : c.req.query();
    const executer = async (tx: Tx) => {
      const ctx = { utilisateurId: u?.id ?? null, ip };
      const param = (n: string) => c.req.param(n) ?? '';
      return traiter({
        c, tx, u: u as Utilisateur, corps: corps as z.output<C>, q: q as z.output<Q>, ip, ctx, param,
        get id() {
          const n = Number(param('id'));
          if (!Number.isInteger(n) || n < 1 || n > 2147483647) throw new ErreurMetier(404, 'Identifiant invalide.');
          return n;
        },
        audit: (...a) => journaliser(tx, ctx, ...a),
      });
    };
    const resultat = methode === 'get' || def.sansTransaction ? await executer(db()) : await db().transaction((tx) => executer(tx as unknown as Tx));
    if (resultat instanceof Response) return resultat;
    c.header('Cache-Control', 'no-store');
    return c.json((resultat ?? { ok: true }) as object);
  });
}

const CONTRAINTES: Record<string, string> = {
  edt_salle_libre: 'Cette salle vient d’être occupée sur ce créneau.',
  edt_enseignant_libre: 'Cet enseignant a déjà une séance sur ce créneau.',
  une_seule_annee_active: 'Une autre année universitaire est déjà active.',
  un_seul_semestre_actif: 'Un autre semestre est déjà actif.',
  une_recuperation_active: 'Une récupération est déjà en cours pour cette absence.',
  affectation_unique: 'Cette affectation existe déjà.',
};

app.onError((e, c) => {
  if (e instanceof ErreurMetier) return c.json({ erreur: e.message, details: e.details }, e.statut as 400);
  if (e instanceof ZodError) {
    const champs = Object.fromEntries(e.issues.map((i) => [i.path.join('.'), i.message]));
    return c.json({ erreur: 'Certains champs sont à corriger.', champs }, 422);
  }
  const pg = ((e as { cause?: unknown }).cause ?? e) as { code?: string; constraint?: string };
  if (pg.code === '23505') return c.json({ erreur: CONTRAINTES[pg.constraint ?? ''] ?? 'Cet enregistrement existe déjà.' }, 409);
  if (pg.code === '23503') return c.json({ erreur: 'Un élément lié est introuvable ou encore utilisé.' }, 409);
  if (pg.code === '23514') return c.json({ erreur: 'Les valeurs saisies ne respectent pas les règles de cohérence.', details: pg.constraint }, 422);
  console.error(e);
  return c.json({ erreur: 'Une erreur interne est survenue. Elle a été enregistrée côté serveur.' }, 500);
});
app.notFound((c) => c.json({ erreur: 'Adresse inconnue.' }, 404));

// ─── Schémas partagés ────────────────────────────────────────────────────────
z.config(z.locales.fr());
export const zTexte = (max = 200) => z.string().trim().min(1, 'Ce champ est obligatoire.').max(max);
export const zOptionnel = (max = 2000) => z.string().trim().max(max).nullish().transform((v) => v || null);
export const zDate = z.iso.date('Date attendue au format AAAA-MM-JJ.');
export const zHeure = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure attendue au format HH:MM.');
export const zId = z.coerce.number().int().positive();
export const zIdOpt = z.union([z.literal(''), z.null(), zId]).optional().transform((v) => (typeof v === 'number' ? v : null));
export const zMotif = z.string().trim().min(5, 'Précisez le motif (5 caractères au moins).').max(2000);
