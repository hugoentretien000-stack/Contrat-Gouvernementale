import type { Metadata } from 'next';
import Link from 'next/link';
import { LigneAvis } from '@/composants/avis';
import { NOMS_ZONES } from '@/noyau/territoire';
import { occasions, type Filtres } from '@/services/lecture';
import { avecSession } from '../../session';

export const metadata: Metadata = { title: 'Occasions' };
const VUES = { ouvertes: 'Ouvertes', nouvelles: 'Nouvelles', bientot: 'Ferment bientôt', potentiel: 'Fort potentiel', suivies: 'Suivies', a_verifier: 'À vérifier', terminees: 'Terminées', ecartees: 'Écartées' };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const p = await searchParams;
  const un = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : undefined);
  const f: Filtres = { q: un('q'), vue: un('vue') ?? 'ouvertes', service: un('service'), zone: un('zone') };
  const { lignes, total } = await avecSession((c) => occasions(c, f));
  const lien = (vue: string) => `/occasions?${new URLSearchParams(Object.entries({ ...f, vue }).filter((e): e is [string, string] => Boolean(e[1])))}`;
  return (
    <>
      <h1>Occasions</h1>
      <nav className="vues" aria-label="Listes">
        {Object.entries(VUES).map(([k, nom]) => <Link key={k} href={lien(k)} aria-current={f.vue === k ? 'page' : undefined}>{nom}</Link>)}
      </nav>
      <form className="filtres" action="/occasions">
        <input type="hidden" name="vue" value={f.vue} />
        <label className="champ">Chercher<input name="q" type="search" defaultValue={f.q} placeholder="Ville, organisme ou numéro" /></label>
        <label className="champ">Service<select name="service" defaultValue={f.service ?? ''}><option value="">Tous</option><option value="coeur">Vitres</option><option value="connexe">Connexes</option><option value="secondaire">Ménager</option></select></label>
        <label className="champ">Secteur<select name="zone" defaultValue={f.zone ?? ''}><option value="">Tous</option>{Object.entries(NOMS_ZONES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <button className="bouton">Chercher</button>
      </form>
      {f.vue === 'a_verifier' && <p className="note attention">Il manque une preuve du processus public, ou les vitres ne sont mentionnées qu'en passant. Ouvre l'avis officiel avant d'y mettre du temps.</p>}
      {f.vue === 'ecartees' && <p className="note">Avis rejetés par le filtre ou écartés par toi. Une erreur ? Ouvre la fiche et corrige le classement.</p>}
      <section>
        <p className="doux petit" role="status">{total === 0 ? 'Aucun résultat' : `${total} résultat${total > 1 ? 's' : ''}${total > lignes.length ? `, ${lignes.length} affichés` : ''}`}</p>
        {lignes.length > 0 ? <ul className="liste">{lignes.map((a) => <LigneAvis key={a.id} a={a} />)}</ul> : (
          <div className="vide"><p>{f.q || f.service || f.zone ? 'Essaie avec moins de filtres.' : "Rien dans cette liste pour l'instant."}</p>{(f.q || f.service || f.zone) && <Link className="bouton second" href={`/occasions?vue=${f.vue}`}>Retirer les filtres</Link>}</div>
        )}
      </section>
    </>
  );
}
