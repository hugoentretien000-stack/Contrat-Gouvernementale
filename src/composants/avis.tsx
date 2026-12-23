import Link from 'next/link';
import { afficherDate, joursRestants } from '@/noyau/dates';
import { afficherMontant } from '@/noyau/montants';
import { NOMS_ZONES, type Zone } from '@/noyau/territoire';
import type { Ligne } from '@/services/lecture';

export const NOMS_PERTINENCE: Record<string, string> = { coeur: 'Vitres', connexe: 'Service connexe', secondaire: 'Entretien ménager', a_verifier: 'À vérifier', rejete: 'Écarté' };
export const NOMS_DECISION: Record<string, string> = { repondre: 'Répondre', etudier: 'À étudier', surveiller: 'Surveiller', passer: 'Passer' };
export const nomZone = (z: string | null) => (z ? (NOMS_ZONES[z as Zone] ?? z) : 'Lieu non précisé');

/** Une vitre pleine = tout le temps devant soi. Elle se vide jusqu'à la fermeture. */
export function Carreau({ publie, ferme, ouvert = true }: { publie: Date | null; ferme: Date | null; ouvert?: boolean }) {
  const jours = ferme ? joursRestants(ferme) : null;
  const fini = !ouvert || (ferme !== null && ferme < new Date());
  const duree = ferme && publie ? Math.max(1, joursRestants(ferme, publie)) : 45;
  const part = fini || jours === null ? 0 : Math.min(1, Math.max(0.06, jours / duree));
  const h = 57 * part;
  const classe = fini ? 'fini' : jours === null ? '' : jours <= 3 ? 'urgent' : jours <= 7 ? 'bientot' : '';
  const dire = fini ? 'Fermé' : jours === null ? 'Date de fermeture non précisée' : jours === 0 ? "Ferme aujourd'hui" : `Ferme dans ${jours} jour${jours > 1 ? 's' : ''}`;
  return (
    <svg className={`carreau ${classe}`} viewBox="0 0 58 66" role="img" aria-label={dire}>
      <rect className="vitre" x="1.5" y="1.5" width="55" height="63" rx="3" />
      {part > 0 && <rect className="eau" x="3" y={63 - h} width="52" height={h} />}
      {fini ? <text className="mot" x="29" y="37">Fermé</text> : jours === null ? <text className="nombre" x="29" y="41">?</text> : (
        <>
          <text className="nombre" x="29" y="34">{jours}</text>
          <text className="mot" x="29" y="51">{jours > 1 ? 'jours' : 'jour'}</text>
        </>
      )}
    </svg>
  );
}

export function LigneAvis({ a }: { a: Ligne }) {
  const ouvert = a.statut === 'ouvert';
  return (
    <li>
      <Link className="ligne" href={`/occasions/${a.id}`}>
        <Carreau publie={a.publie_le} ferme={a.ferme_le} ouvert={ouvert} />
        <div>
          <h3>{a.titre}</h3>
          <p className="doux">{a.organisme}</p>
          <p className="rangee petit">
            <span className={`etiquette ${a.pertinence === 'a_verifier' ? 'attention' : ''}`}>{NOMS_PERTINENCE[a.pertinence]}{a.volet_vitres ? ' avec vitres' : ''}</span>{a.batiment === 'a_confirmer' && a.pertinence === 'coeur' && <span className="etiquette attention">Hauteur à confirmer</span>}{a.batiment === 'trop_haut' && <span className="etiquette alerte">Trop haut</span>}
            <span>{nomZone(a.zone)}</span>
            {a.ferme_le && <span>{ouvert ? 'Ferme' : 'Fermé'} le {afficherDate(a.ferme_le)}</span>}
            {(a.montant ?? a.valeur_estimee) !== null && <span>{afficherMontant(a.montant ?? a.valeur_estimee)}</span>}
            {a.score !== null && <span>Score {a.score}</span>}
          </p>
        </div>
      </Link>
    </li>
  );
}
