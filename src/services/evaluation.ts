import type pg from 'pg';
import { joursRestants } from '@/noyau/dates';
import type { Pertinence } from '@/noyau/filtre';
import { afficherMontant } from '@/noyau/montants';
import { calculerScore, POIDS_INITIAUX, type Critere, type Note, type Score } from '@/noyau/score';
import { NOMS_ZONES, type Situation, type Zone } from '@/noyau/territoire';

export type Decision = 'repondre' | 'etudier' | 'surveiller' | 'passer';
export type Admissibilite = 'admissible' | 'admissible_si' | 'non_admissible' | 'information_manquante';

export interface AEvaluer {
  pertinence: Pertinence;
  voletVitres: boolean;
  zone: Zone | null;
  statutTerritoire: Situation['statut'];
  valeur: number | null;
  dureeMois: number | null;
  fermeLe: Date | null;
  /** Nombre moyen de soumissionnaires des contrats semblables du même organisme. */
  soumissionnairesPasses: number | null;
}

export interface Evaluation {
  admissibilite: Admissibilite;
  decision: Decision;
  raisons: string[];
  risque: string;
  score: Score;
}

const DISTANCE: Record<Zone, number> = { laval: 1, montreal: 0.9, laurentides: 0.8, lanaudiere: 0.8, peripherie: 0.4 };

export function evaluer(a: AEvaluer, maintenant = new Date(), poids: Record<Critere, number> = POIDS_INITIAUX): Evaluation {
  const notes: Partial<Record<Critere, Note>> = {};
  const jours = a.fermeLe ? joursRestants(a.fermeLe, maintenant) : null;

  if (a.pertinence === 'coeur') notes.service = { note: 1, raison: 'Lavage de vitres : ton cœur de métier' };
  else if (a.pertinence === 'connexe') notes.service = { note: 0.7, raison: 'Service connexe : gouttières, pression ou nettoyage extérieur' };
  else if (a.voletVitres) notes.service = { note: 0.5, raison: 'Entretien ménager qui comprend aussi des vitres' };
  else notes.service = { note: 0.3, raison: 'Entretien ménager, sans vitres repérées' };

  if (a.zone) notes.distance = { note: DISTANCE[a.zone], raison: a.zone === 'peripherie' ? 'Près de ton territoire, mais en dehors' : `Dans ton territoire : ${NOMS_ZONES[a.zone]}` };
  if (a.valeur) {
    const note = a.valeur < 5_000 ? 0.4 : a.valeur <= 150_000 ? 1 : a.valeur <= 500_000 ? 0.6 : 0.3;
    notes.valeur = { note, raison: `Valeur publiée de ${afficherMontant(a.valeur)}${a.valeur > 500_000 ? ' : gros contrat pour une jeune entreprise' : ''}` };
  }
  if (a.dureeMois) notes.duree = { note: a.dureeMois >= 24 ? 1 : a.dureeMois >= 12 ? 0.7 : 0.4, raison: `Contrat de ${a.dureeMois} mois` };
  if (jours !== null && jours >= 0) notes.temps = { note: jours >= 14 ? 1 : jours >= 7 ? 0.7 : jours >= 3 ? 0.4 : 0.1, raison: jours === 0 ? "Ferme aujourd'hui" : `Ferme dans ${jours} jour${jours > 1 ? 's' : ''}` };
  if (a.soumissionnairesPasses) notes.concurrence = { note: a.soumissionnairesPasses <= 2 ? 1 : a.soumissionnairesPasses <= 4 ? 0.6 : 0.3, raison: `En moyenne ${Math.round(a.soumissionnairesPasses)} soumissionnaire(s) chez cet organisme dans le passé` };

  const score = calculerScore(notes, poids);
  const decision: Decision =
    jours !== null && jours < 2 ? 'passer'
    : a.statutTerritoire === 'hors' ? 'passer'
    : a.zone === 'peripherie' || (a.pertinence === 'secondaire' && !a.voletVitres) || a.pertinence === 'a_verifier' ? 'surveiller'
    : 'etudier';

  const raisons = score.details.filter((d) => d.points !== null).sort((x, y) => y.poids - x.poids).map((d) => d.raison);
  if (raisons.length < 3) raisons.push('Lis les documents pour connaître la durée et la valeur');
  return {
    // Tant que les documents ne sont pas analysés (phase 3), on ne prétend pas connaître l'admissibilité.
    admissibilite: 'information_manquante',
    decision,
    raisons: raisons.slice(0, 3),
    risque: jours !== null && jours < 7 ? 'Peu de temps pour préparer un dossier conforme' : "Exigences inconnues tant que les documents ne sont pas lus : assurance, expérience, travail en hauteur",
    score,
  };
}

/** Recalcule l'évaluation des avis encore ouverts, pour chaque organisation. */
export async function evaluerOuverts(pool: pg.Pool, maintenant = new Date()): Promise<number> {
  const r = await pool.query(
    `select p.organisation_id, p.poids_score, a.id, a.pertinence, a.volet_vitres, a.zone, a.statut_territoire, a.valeur_estimee, a.duree_mois, a.ferme_le,
       (select avg(n) from (select count(*) n from soumissionnaires s join avis b on b.id = s.avis_id
          where b.organisme_id = a.organisme_id and b.pertinence = a.pertinence and b.id <> a.id group by s.avis_id) x) soumissionnaires
     from avis a cross join profil_entreprise p
     where a.pertinence <> 'rejete' and a.doublon_de is null and a.statut = 'ouvert' and (a.ferme_le is null or a.ferme_le > $1)`,
    [maintenant],
  );
  for (const a of r.rows) {
    const e = evaluer({ pertinence: a.pertinence, voletVitres: a.volet_vitres, zone: a.zone, statutTerritoire: a.statut_territoire, valeur: a.valeur_estimee, dureeMois: a.duree_mois, fermeLe: a.ferme_le, soumissionnairesPasses: a.soumissionnaires }, maintenant, a.poids_score ?? undefined);
    await pool.query(
      `insert into evaluations (organisation_id, avis_id, admissibilite, score, confiance, details, calcule_le) values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (organisation_id, avis_id) do update set admissibilite = excluded.admissibilite, score = excluded.score, confiance = excluded.confiance, details = excluded.details, calcule_le = excluded.calcule_le`,
      [a.organisation_id, a.id, e.admissibilite, e.score.score, e.score.confiance, { decision: e.decision, raisons: e.raisons, risque: e.risque, criteres: e.score.details }, maintenant],
    );
  }
  return r.rows.length;
}
