import type { Metadata } from 'next';
import { bassin } from '@/bd/connexion';
import { afficherDate, ilYA, jourLocal } from '@/noyau/dates';
import { etatSources, parametresEnVigueur, travailleurVivant, type Sante } from '@/services/surveillance';
import { avecSession } from '../../session';

export const metadata: Metadata = { title: 'Surveillance' };
const NOMS: Record<Sante, [string, string]> = { saine: ['Fonctionne', ''], muette: ['Anormalement silencieuse', 'attention'], panne: ['En panne', 'alerte'], jamais_verifiee: ['Pas encore vérifiée', 'attention'], manuelle: ['À la main', 'neutre'] };
const DECISIONS: Record<string, string> = { automatisee: 'Automatique', courriel: 'Par courriel', manuelle: 'Consultation à la main', proposee: 'Proposée', rejetee: 'Rejetée' };
const nombre = new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 2 });
const delai = (h: number) => (h < 1 ? 'moins d’une heure' : h < 48 ? `${Math.round(h)} heures` : `${Math.round(h / 24)} jours`);

export default async function Page() {
  const [{ sources, seuils }, t] = await Promise.all([avecSession(async (c) => ({ sources: await etatSources(c), seuils: await parametresEnVigueur(c, jourLocal(new Date())) })), travailleurVivant(bassin())]);
  return (
    <>
      <header className="entete"><h1>Surveillance</h1></header>
      <p className={`note ${t.vivant ? '' : 'alerte'}`}>{t.vivant ? `La surveillance automatique fonctionne. Dernier signe de vie ${ilYA(t.vuLe!)}.` : `La surveillance automatique ne répond pas.${t.vuLe ? ` Dernier signe de vie ${ilYA(t.vuLe)}.` : ''}`}</p>
      <ul className="liste">
        {sources.map((s) => (
          <li key={s.id} className="ligne">
            <div>
              <h3>{s.nom}</h3>
              <p className="rangee petit"><span className={`etiquette ${NOMS[s.sante][1]}`}>{NOMS[s.sante][0]}</span><span>{DECISIONS[s.decision]}</span>{s.verifieLe && <span>Vérifiée {ilYA(s.verifieLe)}</span>}</p>
              {s.erreur && s.sante === 'panne' && <p className="note alerte petit">{s.erreur}</p>}
              {s.avertissement && <details className="petit"><summary>Remarque de la dernière lecture</summary><p className="texte">{s.avertissement}</p></details>}
              <dl className="paires petit">
                <dt>Mise à jour</dt><dd>{s.frequence}</dd>
                <dt>Couverture</dt><dd>{s.couverture}</dd>
                {s.delaiMedianHeures !== null && <><dt>Délai mesuré</dt><dd>{delai(s.delaiMedianHeures)} après la publication</dd></>}
                {s.decision === 'automatisee' && <><dt>Avis retenus</dt><dd>{s.avisRetenus}</dd></>}
                {s.limites && <><dt>Limites</dt><dd>{s.limites}</dd></>}
                {s.licence && <><dt>Licence</dt><dd>{s.licence}</dd></>}
              </dl>
              <p><a href={s.adresse} target="_blank" rel="noreferrer">Site officiel</a></p>
            </div>
          </li>
        ))}
      </ul>
      <section className="entete">
        <h2>Seuils et tarifs en vigueur</h2>
        <ul className="liste">
          {seuils.map((p) => (
            <li key={p.code} className="ligne">
              <div>
                <p>{p.description} : <strong>{nombre.format(p.valeur)} {p.unite.replace(/^CAD/, '$')}</strong></p>
                <p className="rangee petit">{p.aVerifier && <span className="etiquette attention">À vérifier</span>}{p.valideAu && <span>Valide jusqu’au {afficherDate(new Date(`${p.valideAu}T12:00:00Z`))}</span>}<a href={p.source} target="_blank" rel="noreferrer">Source officielle</a></p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
