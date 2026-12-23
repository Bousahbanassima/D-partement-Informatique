'use client';
import useSWR, { mutate } from 'swr';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Donnee = Record<string, any>;
export class ErreurApi extends Error {
  constructor(public statut: number, message: string, public champs: Record<string, string> = {}, public details?: Donnee) { super(message); }
}
async function requete(methode: string, chemin: string, corps?: unknown) {
  const formulaire = corps instanceof FormData;
  const r = await fetch('/api' + chemin, { method: methode, headers: corps && !formulaire ? { 'content-type': 'application/json' } : undefined, body: corps ? (formulaire ? corps : JSON.stringify(corps)) : undefined })
    .catch(() => { throw new ErreurApi(0, 'Le serveur ne répond pas. Vérifiez la connexion, puis réessayez.'); });
  if (r.ok) return r;
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && chemin !== '/connexion') void mutate('/session');
  throw new ErreurApi(r.status, d.erreur ?? 'La demande a échoué.', d.champs, d.details);
}
export const appel = async (methode: string, chemin: string, corps?: unknown): Promise<Donnee> => (await requete(methode, chemin, corps)).json();
/** Télécharge une réponse binaire sous le nom proposé par le serveur. */
export async function telecharger(methode: string, chemin: string, corps?: unknown) {
  const r = await requete(methode, chemin, corps);
  const nom = /filename\*=UTF-8''([^;]+)/.exec(r.headers.get('content-disposition') ?? '')?.[1];
  const url = URL.createObjectURL(await r.blob()), a = document.createElement('a');
  a.href = url; a.download = nom ? decodeURIComponent(nom) : 'document';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export function useApi(chemin: string | null) {
  const { data, error, isLoading } = useSWR<Donnee, ErreurApi>(chemin, (c: string) => appel('GET', c), { keepPreviousData: true, revalidateOnFocus: false, shouldRetryOnError: false });
  return { d: data, erreur: error, charge: isLoading };
}
export const toutRafraichir = () => mutate(() => true);
export const requeteUrl = (x: Record<string, string | number | null | undefined>) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(x)) if (v !== null && v !== undefined && v !== '') p.set(k, String(v)); return p.size ? `?${p}` : ''; };

export const jourIso = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(d);
export const plusJours = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
export const date = (d?: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
export const jourLong = (d: string) => new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));
export const moment = (d?: string | null) => (d ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Algiers' }).format(new Date(d)) : '');
export const nombre = (n: unknown, dec = 2) => (n === null || n === undefined || n === '' ? '' : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: dec }).format(Number(n)));
export const heure = (h?: string | null) => h?.slice(0, 5) ?? '';
