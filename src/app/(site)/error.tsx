'use client';

export default function Erreur({ reset }: { reset: () => void }) {
  return (
    <>
      <h1>Cette page n'a pas pu s'afficher</h1>
      <p>L'erreur est consignée. Tes données ne sont pas touchées.</p>
      <div className="boutons"><button className="bouton" onClick={reset}>Réessayer</button></div>
    </>
  );
}
