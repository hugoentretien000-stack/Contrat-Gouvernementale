import type { Metadata } from 'next';
import Link from 'next/link';
import { NOMS_PERTINENCE, nomZone } from '@/composants/avis';
import { afficherDate, afficherMois } from '@/noyau/dates';
import { afficherMontant } from '@/noyau/montants';
import { aVenir } from '@/services/lecture';
import { avecSession } from '../../session';

export const metadata: Metadata = { title: 'À venir' };

export default async function Page({ searchParams }: { searchParams: Promise<{ petits?: string }> }) {
  const tout = (await searchParams).petits !== '1';
  const lignes = (await avecSession((c) => aVenir(c))).filter((l) => tout || l.batiment === 'convient');
  const annees = Map.groupBy(lignes, (l) => (l.fenetre_debut < new Date() ? 'Dès maintenant' : String(l.fenetre_debut.getFullYear())));
  return (
    <>
      <header className="entete">
        <h1>À venir</h1>
        <p>Contrats en cours et moment probable du prochain appel d'offres. Ces dates sont des <strong>estimations</strong> : communique avec l'organisme pour confirmer.</p>
      </header>
      <nav className="vues" aria-label="Hauteur"><Link href="/a-venir" aria-current={tout ? 'page' : undefined}>Tous</Link><Link href="/a-venir?petits=1" aria-current={tout ? undefined : 'page'}>Petits bâtiments seulement</Link></nav>
      {lignes.length === 0 && <div className="vide"><p>Aucun contrat connu avec une date de fin. La liste se remplit avec l'historique du SEAO et d'AchatsCanada.</p></div>}
      {[...annees].map(([annee, l]) => (
        <section key={annee}>
          <h2>{annee}</h2>
          <ul className="liste">{l.map((x) => (
            <li key={x.id}>
              <Link className="ligne" href={`/occasions/${x.id}`}>
                <div>
                  <h3>{x.titre}</h3>
                  <p className="doux">{x.organisme}</p>
                  <p>Appel estimé : {afficherMois(x.fenetre_debut)} à {afficherMois(x.fenetre_fin)}</p>
                  <p className="rangee petit doux"><span className="etiquette">{NOMS_PERTINENCE[x.pertinence]}</span>{x.batiment === 'a_confirmer' && <span className="etiquette attention">Hauteur à confirmer</span>}<span>{nomZone(x.zone)}</span><span>Fin le {afficherDate(x.fin_ferme)}</span>{x.fournisseur && <span>{x.fournisseur} : {afficherMontant(x.montant)}</span>}<span>Confiance {x.confiance}</span></p>
                </div>
              </Link>
            </li>
          ))}</ul>
        </section>
      ))}
    </>
  );
}
