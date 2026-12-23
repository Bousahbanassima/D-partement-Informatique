import Link from 'next/link';

export default function Introuvable() {
  return (
    <main className="mx-auto max-w-lg p-10">
      <h1>Page introuvable</h1>
      <p className="mt-2 text-gris">Cette adresse n’existe pas, ou l’élément a été retiré.</p>
      <p className="mt-4"><Link href="/" className="lien">Revenir à l’accueil</Link></p>
    </main>
  );
}
