import type { Metadata } from 'next';
import { connection } from 'next/server';
import './globals.css';

export const metadata: Metadata = { title: { default: 'InfoDept', template: '%s · InfoDept' }, description: "Gestion du Département d'Informatique", robots: { index: false, follow: false } };
export default async function Racine({ children }: { children: React.ReactNode }) {
  await connection(); // rendu à la demande : le jeton de sécurité change à chaque page
  return <html lang="fr"><body>{children}</body></html>;
}
