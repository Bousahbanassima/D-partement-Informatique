import nodemailer from 'nodemailer';
import { sql } from 'drizzle-orm';
import { db, lignes, schema as s, type Tx } from '../db';
import type { Permission } from './permissions';

export type Avis = { type: string; titre: string; corps?: string; lien?: string };

/** Les avis disciplinaires restent neutres : ni nom, ni faits, ni nature du dossier. */
export const AVIS_NEUTRE: Avis = { type: 'officiel', titre: 'Une communication officielle vous attend', corps: 'Connectez-vous à InfoDept pour en prendre connaissance.', lien: '/dossiers-officiels' };
export const avisDossier = (id: number): Avis => ({ type: 'officiel', titre: 'Un dossier confidentiel demande votre attention', lien: `/discipline/${id}` });

export async function notifier(tx: Tx, destinataires: (number | null | undefined)[], avis: Avis) {
  const ids = [...new Set(destinataires.filter((x): x is number => !!x))];
  if (ids.length) await tx.insert(s.notifications).values(ids.map((utilisateurId) => ({ utilisateurId, ...avis })));
}
export async function avecPermission(tx: Tx, permission: Permission): Promise<number[]> {
  return (await lignes(tx, sql`select distinct ur.utilisateur_id as id from utilisateur_roles ur join role_permissions rp on rp.role = ur.role join utilisateurs u on u.id = ur.utilisateur_id where rp.permission = ${permission} and u.actif`)).map((l) => l.id);
}
export async function compteDe(tx: Tx, qui: { etudiantId?: number; enseignantId?: number }): Promise<number | null> {
  const [l] = await lignes(tx, qui.etudiantId ? sql`select id from utilisateurs where etudiant_id = ${qui.etudiantId}` : sql`select id from utilisateurs where enseignant_id = ${qui.enseignantId}`);
  return l?.id ?? null;
}

/**
 * Envoi des courriels en attente, hors transaction : une panne SMTP ne bloque jamais une opération.
 * Appelé après chaque écriture par la passerelle Next.js ; sans SMTP_HOTE, il ne fait rien.
 */
let enCours = false;
export async function envoyerCourriels() {
  if (!process.env.SMTP_HOTE || enCours) return;
  enCours = true;
  try {
    const attente = await lignes(db(), sql`select n.id, n.titre, n.corps, n.lien, u.email from notifications n join utilisateurs u on u.id = n.utilisateur_id where n.courriel_le is null and n.cree_le > now() - interval '2 days' and n.courriel_essais < 5 and u.actif order by n.courriel_essais, n.id limit 50`);
    if (!attente.length) return;
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOTE, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_PORT === '465',
      auth: process.env.SMTP_UTILISATEUR ? { user: process.env.SMTP_UTILISATEUR, pass: process.env.SMTP_MOT_DE_PASSE } : undefined,
    });
    for (const n of attente) {
      try {
        await transport.sendMail({ from: process.env.SMTP_EXPEDITEUR, to: n.email, subject: `InfoDept : ${n.titre}`, text: `${n.titre}\n\n${n.corps}\n\n${process.env.URL_PUBLIQUE}${n.lien ?? ''}` });
      } catch (e) {
        // Serveur injoignable : inutile d'insister. Message refusé (adresse erronée) : les suivants partent quand même.
        if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'EAUTH', 'ETLS'].includes((e as { code?: string }).code ?? '')) throw e;
        console.error(`Courriel de la notification ${n.id} refusé :`, (e as Error).message);
        await db().execute(sql`update notifications set courriel_essais = courriel_essais + 1 where id = ${n.id}`);
        continue;
      }
      await db().execute(sql`update notifications set courriel_le = now() where id = ${n.id}`);
    }
  } catch (e) {
    console.error('Envoi des courriels interrompu :', (e as Error).message);
  } finally {
    enCours = false;
  }
}
