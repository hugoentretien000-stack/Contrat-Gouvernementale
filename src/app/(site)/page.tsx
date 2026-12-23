import Link from 'next/link';
import { Carreau, LigneAvis, NOMS_DECISION, nomZone } from '@/composants/avis';
import { afficherMoment, ilYA } from '@/noyau/dates';
import { aujourdhui } from '@/services/lecture';
import { etatSources, travailleurVivant } from '@/services/surveillance';
import { bassin } from '@/bd/connexion';
import { avecSession } from '../session';

export default async function Aujourdhui() {
  const [{ actifs, compte }, sources, travailleur] = await Promise.all([avecSession((c) => aujourdhui(c)), avecSession((c) => etatSources(c)), travailleurVivant(bassin())]);
  const auto = sources.filter((s) => s.decision === 'automatisee');
  const probleme = auto.filter((s) => s.sante !== 'saine');
  const derniere = auto.map((s) => s.verifieLe).filter((d) => d !== null).sort((a, b) => b.getTime() - a.getTime())[0];
  const vedette = actifs.find((a) => ['etudier', 'repondre'].includes(a.details?.decision ?? '') && a.decision !== 'surveiller') ?? null;
  const semaine = Date.now() + 7 * 86_400_000;
  const bientot = actifs.filter((a) => a.ferme_le && a.ferme_le.getTime() < semaine && a.id !== vedette?.id).slice(0, 5);
  const nouveaux = actifs.filter((a) => Date.now() - a.detecte_le.getTime() < 7 * 86_400_000 && a.id !== vedette?.id && !bientot.includes(a)).slice(0, 8);

  return (
    <>
      <header className="entete">
        <h1>Aujourd'hui</h1>
        <p className="doux petit">{derniere ? <Link href="/surveillance">Sources vérifiées {ilYA(derniere)}</Link> : 'Aucune source vérifiée pour le moment'}</p>
      </header>

      {(!travailleur.vivant || probleme.length > 0) && (
        <p className="note alerte">
          {!travailleur.vivant ? 'La surveillance automatique ne répond pas.' : `À surveiller : ${probleme.map((s) => s.nom).join(', ')}.`} <Link href="/surveillance">Voir l'état</Link>
        </p>
      )}

      {vedette ? (
        <section className="vedette" aria-label="Priorité">
          <div className="tete">
            <Carreau publie={vedette.publie_le} ferme={vedette.ferme_le} />
            <div>
              <h2>{vedette.titre}</h2>
              <p className="doux">{vedette.organisme}, {nomZone(vedette.zone)}</p>
            </div>
          </div>
          <ul className="puces">{vedette.details?.raisons.map((r) => <li key={r}>{r}</li>)}</ul>
          <p>{vedette.ferme_le ? `Ferme le ${afficherMoment(vedette.ferme_le)}` : 'Date de fermeture non précisée'}</p>
          <div className="boutons"><Link className="bouton" href={`/occasions/${vedette.id}`}>{NOMS_DECISION[vedette.details?.decision ?? ''] === 'Répondre' ? 'Préparer la réponse' : 'Étudier cet avis'}</Link></div>
        </section>
      ) : (
        <section className="vide">
          <h2>Rien d'urgent</h2>
          <p>Aucun avis ouvert ne demande une action. Tu recevras un courriel dès qu'il y en a un. En attendant, prépare les prochains appels d'offres.</p>
          <Link className="bouton second" href="/a-venir">Voir ce qui s'en vient</Link>
        </section>
      )}

      <nav className="compteurs" aria-label="Compteurs">
        {([['ouvertes', compte.ouverts, 'ouvertes'], ['nouvelles', compte.nouveaux, 'nouvelles, 7 jours'], ['bientot', compte.bientot, 'ferment dans 7 jours'], ['potentiel', compte.potentiel, 'à fort potentiel'], ['suivies', compte.suivis, 'suivies'], ['a_verifier', compte.a_verifier, 'à vérifier']] as const).map(([vue, n, nom]) => (
          <Link key={vue} href={`/occasions?vue=${vue}`}><strong>{n}</strong><span>{nom}</span></Link>
        ))}
      </nav>

      {bientot.length > 0 && <section><h2>Ferment bientôt</h2><ul className="liste">{bientot.map((a) => <LigneAvis key={a.id} a={a} />)}</ul></section>}
      {nouveaux.length > 0 && <section><h2>Nouvelles cette semaine</h2><ul className="liste">{nouveaux.map((a) => <LigneAvis key={a.id} a={a} />)}</ul></section>}
    </>
  );
}
