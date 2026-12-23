'use client';
import { useEffect } from 'react';
import { Avis, Bouton } from '@/ui/base';

export default function Erreur({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="mx-auto max-w-lg p-10">
      <Avis ton="rouge">Cette page n’a pas pu s’afficher. Vos données enregistrées ne sont pas affectées.</Avis>
      <Bouton onClick={reset}>Réessayer</Bouton>
    </div>
  );
}
