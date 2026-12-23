import { eq, sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { ligne, lignes, schema as s, type Tx } from '../db';
import { route, zIdOpt, zTexte } from '../noyau/api';
import { hacher } from '../noyau/auth';
import { conflit, exiger, invalide, refus } from '../noyau/erreurs';
import { cols, definir } from '../noyau/listes';
import { avecPermission, notifier } from '../noyau/notifications';
import { PARAMETRES, type CleParametre } from '../noyau/parametres';
import { INCOMPATIBLES_ADMIN, PERMISSIONS, ROLES, type Role } from '../noyau/permissions';

definir('utilisateurs', {
  titre: 'Comptes utilisateurs', perm: ['utilisateurs.consulter'], tri: 'nom', recherche: ['nom', 'prenom', 'email'], filtres: ['role', 'actif'],
  colonnes: cols('id', 'nom::Nom', 'prenom::Prénom', 'email::Courriel', 'roles::Rôles', 'actif:bool:Actif', 'derniere_connexion:moment:Dernière connexion', 'role'),
  base: (_u, q) => sql`select u.id, u.nom, u.prenom, u.email, u.actif, u.derniere_connexion, u.etudiant_id, u.enseignant_id,
    (select string_agg(r.libelle, ', ' order by r.libelle) from utilisateur_roles ur join roles r on r.code = ur.role where ur.utilisateur_id = u.id) as roles,
    (select array_agg(ur.role) from utilisateur_roles ur where ur.utilisateur_id = u.id) as codes,
    (select ur.role from utilisateur_roles ur where ur.utilisateur_id = u.id and ur.role = ${q.role ?? ''}) as role from utilisateurs u`,
});
definir('audit', {
  titre: "Journal d'audit", perm: ['audit.consulter'], tri: 'id', sens: 'desc', date: 'le', recherche: ['auteur', 'action', 'entite', 'entite_id'], filtres: ['action', 'entite'],
  colonnes: cols('id', 'le:moment:Date', 'auteur::Auteur', 'action::Action', 'entite::Objet', 'entite_id::Référence', 'ip::Adresse', 'apercu::Détails'),
  // Une action confidentielle reste tracée, mais son contenu est masqué aux profils sans accès aux dossiers.
  base: (u) => sql`select a.id, a.le, coalesce(u.nom || ' ' || u.prenom, 'Système') as auteur, replace(a.action, '_', ' ') as action, replace(a.entite, '_', ' ') as entite, a.ip,
    case when a.confidentiel and not ${u.permissions.includes('discipline.consulter')} then null else a.entite_id end as entite_id,
    case when a.confidentiel and not ${u.permissions.includes('discipline.consulter')} then 'Contenu confidentiel' else left(regexp_replace(replace(a.details::text, 'null', 'vide'), '[{}"]', '', 'g'), 300) end as apercu
    from audit a left join utilisateurs u on u.id = a.utilisateur_id`,
});

const zRoles = z.array(z.enum(Object.keys(ROLES) as [Role, ...Role[]])).min(1, 'Choisissez au moins un rôle.');
const zCompte = z.object({ nom: zTexte(80), prenom: zTexte(80), email: z.email('Adresse électronique invalide.').max(150), roles: zRoles, etudiantId: zIdOpt, enseignantId: zIdOpt, actif: z.boolean().default(true) });
const motDePasseProvisoire = () => randomBytes(12).toString('base64url');

/** Le chef du département est informé de toute attribution donnant accès à des données sensibles. */
async function signalerRolesSensibles(tx: Tx, corps: z.output<typeof zCompte>, avant: string[] = []) {
  const sensibles = corps.roles.filter((r) => ['conseil', 'chef', 'adjoint', 'admin'].includes(r) && !avant.includes(r));
  if (sensibles.length) await notifier(tx, await avecPermission(tx, 'parametres.valider'), { type: 'securite', titre: 'Un compte a reçu un rôle sensible', corps: `${corps.prenom} ${corps.nom} : ${sensibles.map((r) => ROLES[r][0]).join(', ')}` });
}
function verifierRoles(corps: z.output<typeof zCompte>) {
  if (corps.roles.includes('etudiant') && corps.roles.length > 1) throw invalide('Le rôle Étudiant ne se cumule avec aucun autre.');
  if (corps.roles.includes('admin') && corps.roles.some((r) => r === 'conseil' || r === 'chef')) throw invalide("L'administration technique ne se cumule pas avec l'accès aux dossiers disciplinaires.");
  if (corps.roles.includes('etudiant') !== !!corps.etudiantId) throw invalide('Un compte étudiant doit être relié à une fiche étudiant, et inversement.');
  if (corps.roles.includes('enseignant') && !corps.enseignantId) throw invalide('Un compte enseignant doit être relié à une fiche enseignant.');
}
route('post', '/utilisateurs', { perm: 'utilisateurs.gerer', resume: 'Créer un compte (mot de passe provisoire affiché une seule fois)', corps: zCompte }, async ({ tx, corps, audit }) => {
  verifierRoles(corps);
  const { roles, ...x } = corps;
  const provisoire = motDePasseProvisoire();
  const [u] = await tx.insert(s.utilisateurs).values({ ...x, email: x.email.toLowerCase(), motDePasse: await hacher(provisoire) }).returning({ id: s.utilisateurs.id });
  await tx.insert(s.utilisateurRoles).values(roles.map((role) => ({ utilisateurId: u.id, role })));
  await audit('compte_cree', 'compte', u.id, { roles });
  await signalerRolesSensibles(tx, corps);
  return { id: u.id, motDePasseProvisoire: provisoire };
});
route('patch', '/utilisateurs/:id', { perm: 'utilisateurs.gerer', resume: 'Modifier un compte et ses rôles', corps: zCompte }, async ({ tx, corps, id, u, audit }) => {
  verifierRoles(corps);
  const avant = exiger(await ligne(tx, sql`select actif, (select array_agg(role) from utilisateur_roles where utilisateur_id = ${id}) as roles from utilisateurs where id = ${id}`), 'Compte');
  if (id === u.id && (!corps.actif || !corps.roles.includes('admin'))) throw conflit('Vous ne pouvez pas retirer vos propres droits d’administration.');
  const { roles, ...x } = corps;
  await tx.update(s.utilisateurs).set({ ...x, email: x.email.toLowerCase() }).where(eq(s.utilisateurs.id, id));
  await tx.delete(s.utilisateurRoles).where(eq(s.utilisateurRoles.utilisateurId, id));
  await tx.insert(s.utilisateurRoles).values(roles.map((role) => ({ utilisateurId: id, role })));
  if (!corps.actif) await tx.delete(s.sessions).where(eq(s.sessions.utilisateurId, id));
  await audit('compte_modifie', 'compte', id, { avant, apres: { roles, actif: corps.actif } });
  await signalerRolesSensibles(tx, corps, avant.roles ?? []);
});
route('post', '/utilisateurs/:id/reinitialiser', { perm: 'utilisateurs.gerer', resume: 'Attribuer un nouveau mot de passe provisoire' }, async ({ tx, id, audit }) => {
  const provisoire = motDePasseProvisoire();
  const r = await tx.update(s.utilisateurs).set({ motDePasse: await hacher(provisoire), doitChangerMdp: true, echecs: 0, verrouilleJusqua: null }).where(eq(s.utilisateurs.id, id)).returning({ id: s.utilisateurs.id });
  exiger(r[0], 'Compte');
  await tx.delete(s.sessions).where(eq(s.sessions.utilisateurId, id));
  await audit('mot_de_passe_reinitialise', 'compte', id);
  return { motDePasseProvisoire: provisoire };
});

route('get', '/roles', { perm: ['roles.gerer', 'utilisateurs.consulter'], resume: 'Matrice des rôles et permissions' }, async ({ tx }) => ({
  roles: await lignes(tx, sql`select code, libelle, description from roles order by libelle`),
  permissions: PERMISSIONS.map(({ code, module, libelle }) => ({ code, module, libelle })),
  matrice: await lignes(tx, sql`select role, array_agg(permission) as permissions from role_permissions group by role`),
  interditesAdmin: INCOMPATIBLES_ADMIN,
}));
route('put', '/roles/:role', { perm: 'roles.gerer', resume: "Remplacer les permissions d'un rôle", corps: z.object({ permissions: z.array(z.string()) }) }, async ({ tx, corps, param, audit }) => {
  const role = exiger(await ligne(tx, sql`select code, libelle from roles where code = ${param('role')}`), 'Rôle');
  const connues = new Set<string>(PERMISSIONS.map((p) => p.code));
  if (corps.permissions.some((p) => !connues.has(p))) throw invalide('Permission inconnue.');
  if (role.code === 'admin') {
    if (corps.permissions.some((p) => (INCOMPATIBLES_ADMIN as string[]).includes(p))) throw refus("L'administrateur système ne peut pas recevoir d'accès disciplinaire ou médical.");
    if (!corps.permissions.includes('roles.gerer') || !corps.permissions.includes('utilisateurs.gerer')) throw conflit("L'administrateur doit garder la gestion des rôles et des comptes.");
  }
  const avant = (await lignes(tx, sql`select permission from role_permissions where role = ${role.code}`)).map((l) => l.permission as string);
  await tx.delete(s.rolePermissions).where(eq(s.rolePermissions.role, role.code));
  if (corps.permissions.length) await tx.insert(s.rolePermissions).values([...new Set(corps.permissions)].map((permission) => ({ role: role.code as string, permission })));
  const ajoutees = corps.permissions.filter((p) => !avant.includes(p)), retirees = avant.filter((p) => !corps.permissions.includes(p));
  await audit('role_modifie', 'role', role.code, { ajoutees, retirees });
  if (ajoutees.length) await notifier(tx, await avecPermission(tx, 'parametres.valider'), { type: 'securite', titre: `Droits étendus pour le rôle « ${role.libelle} »`, corps: ajoutees.join(', ') });
});

route('get', '/parametres', { perm: 'parametres.consulter', resume: 'Paramètres de la plateforme' }, async ({ tx }) => ({
  lignes: await lignes(tx, sql`select p.*, u.nom || ' ' || u.prenom as validateur from parametres p left join utilisateurs u on u.id = p.valide_par order by p.reglementaire desc, p.cle`),
}));
const zNombres = z.array(z.number().int().positive()).max(6);
const FORMES: Partial<Record<CleParametre, z.ZodType>> = {
  'edt.jours_ouverts': z.array(z.number().int().min(0).max(5)).min(1), 'edt.max_seances_jour': z.number().int().min(1).max(8), 'edt.max_jours_enseignant': z.number().int().min(1).max(6),
  'charges.equivalences': z.object({ COURS: z.number().positive(), TD: z.number().positive(), TP: z.number().positive() }), 'absences.seuils': zNombres, 'absences.compter_justifiees': z.boolean(),
  'justificatifs.delai_jours': z.number().int().min(0).max(60).nullable(), 'notes.seuil_validation': z.number().min(0).max(20), 'notes.regle_rattrapage': z.enum(['max', 'remplace']),
  'discipline.mesures': z.array(z.object({ degre: z.union([z.literal(1), z.literal(2)]), libelle: zTexte(200) })), 'discipline.pieces_requises': z.array(zTexte(200)).max(20),
  'discipline.delai_recours_jours': z.number().int().min(1).max(365).nullable(), 'questionnaires.delai_heures': z.number().int().min(1).max(720), 'documents.conservation_annees': z.number().int().min(1).max(100),
};
const zUrl = z.union([z.literal(''), z.url({ protocol: /^https?$/ })]);
route('put', '/parametres/:cle', { perm: 'parametres.modifier', resume: 'Modifier un paramètre (un paramètre réglementaire repasse « à valider »)', corps: z.object({ valeur: z.unknown() }) }, async ({ tx, corps, param, audit }) => {
  const cle = param('cle') as CleParametre;
  const p = exiger(await ligne(tx, sql`select * from parametres where cle = ${cle}`), 'Paramètre');
  const valeur = (cle === 'portail.url' ? zUrl : (FORMES[cle] ?? zTexte(200))).parse(corps.valeur);
  await tx.execute(sql`update parametres set valeur = ${JSON.stringify(valeur)}::jsonb, valide_par = null, valide_le = null where cle = ${cle}`);
  await audit('parametre_modifie', 'parametre', cle, { avant: p.valeur, apres: valeur });
  if (p.reglementaire) await notifier(tx, await avecPermission(tx, 'parametres.valider'), { type: 'validation', titre: 'Un paramètre réglementaire attend votre validation', corps: PARAMETRES[cle].libelle, lien: '/parametres' });
});
route('post', '/parametres/:cle/valider', { perm: 'parametres.valider', resume: 'Valider un paramètre réglementaire' }, async ({ tx, u, param, audit }) => {
  const r = await ligne(tx, sql`update parametres set valide_par = ${u.id}, valide_le = now() where cle = ${param('cle')} and reglementaire returning valeur`);
  exiger(r, 'Paramètre réglementaire');
  await audit('parametre_valide', 'parametre', param('cle'), r!.valeur);
});

