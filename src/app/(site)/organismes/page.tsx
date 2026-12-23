import type { Metadata } from 'next';
import Link from 'next/link';
import { nomZone } from '@/composants/avis';
import { organismes } from '@/services/lecture';
import { avecSession } from '../../session';

export const metadata: Metadata = { title: 'Organismes' };

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = String((await searchParams).q ?? '');
  const l = await avecSession((c) => organismes(c, q));
  return (
    <>
      <header className="entete"><h1>Organismes</h1><p>Les organismes publics qui achètent du lavage de vitres ou de l'entretien. Ceux qui achètent le plus souvent des vitres sont en premier : fais-toi connaître d'eux.</p></header>
      <form className="filtres" action="/organismes"><label className="champ">Chercher<input name="q" type="search" defaultValue={q} placeholder="Nom de l'organisme" /></label><button className="bouton">Chercher</button></form>
      {l.length === 0 ? <div className="vide"><p>Aucun organisme trouvé.</p></div> : (
        <ul className="liste">{l.map((o) => <li key={o.id}><Link className="ligne" href={`/organismes/${o.id}`}><div><h3>{o.nom}</h3><p className="rangee petit doux"><span>{nomZone(o.zone)}</span><span>{o.vitres} avis de vitres</span><span>{o.contrats} avis au total</span></p></div></Link></li>)}</ul>
      )}
    </>
  );
}
