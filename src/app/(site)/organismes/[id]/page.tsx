import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { NOMS_PERTINENCE, nomZone } from '@/composants/avis';
import { afficherDate } from '@/noyau/dates';
import { afficherMontant } from '@/noyau/montants';
import { organisme } from '@/services/lecture';
import { avecSession } from '../../../session';

export const metadata: Metadata = { title: 'Organisme' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await avecSession((c) => organisme(c, id));
  if (!r) notFound();
  return (
    <>
      <header className="entete"><h1>{r.o.nom}</h1><p className="doux">{nomZone(r.o.zone)}</p></header>
      <section>
        <h2>Avis et contrats</h2>
        <p className="doux petit">Compare seulement des contrats de portée semblable : nombre de bâtiments, hauteur et fréquence changent tout.</p>
        <ul className="liste">{r.contrats.map((c) => (
          <li key={c.id}><Link className="ligne" href={`/occasions/${c.id}`}><div>
            <h3>{c.titre}</h3>
            <p className="rangee petit doux"><span className="etiquette">{NOMS_PERTINENCE[c.pertinence]}</span>{c.publie_le && <span>{afficherDate(c.publie_le)}</span>}<span>{afficherMontant(c.montant)}</span>{c.fournisseur && <span>{c.fournisseur}</span>}{c.soumissionnaires > 0 && <span>{c.soumissionnaires} soumissionnaire{c.soumissionnaires > 1 ? 's' : ''}</span>}</p>
          </div></Link></li>
        ))}</ul>
      </section>
    </>
  );
}
