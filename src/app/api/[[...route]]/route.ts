import { after } from 'next/server';
import { app, envoyerCourriels } from '@/server';

export const dynamic = 'force-dynamic';
async function traiter(req: Request) {
  const r = await app.fetch(req);
  // Les courriels partent après la réponse : une messagerie lente ne ralentit jamais l'utilisateur.
  if (req.method !== 'GET') after(() => envoyerCourriels().catch((e) => console.error('Envoi des courriels :', e)));
  return r;
}
export { traiter as GET, traiter as POST, traiter as PUT, traiter as PATCH, traiter as DELETE };
