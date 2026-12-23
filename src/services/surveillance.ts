import type pg from 'pg';

export type Sante = 'saine' | 'muette' | 'panne' | 'jamais_verifiee' | 'manuelle';

export interface EtatSource {
  id: string;
  nom: string;
  statut: string;
  decision: string;
  adresse: string;
  frequence: string;
  limites: string;
  licence: string | null;
  couverture: string;
  sante: Sante;
  verifieLe: Date | null;
  derniereNouveauteLe: Date | null;
  erreur: string | null;
  /** Remarque de la dernière lecture qui a rapporté des avis (ex. avis publiés vides par la source). */
  avertissement: string | null;
  /** Médiane, en heures, entre la publication et la détection. Seulement les avis publiés depuis la mise en service : l'historique rattrapé fausserait la mesure. */
  delaiMedianHeures: number | null;
  avisRetenus: number;
}

export async function etatSources(c: Pick<pg.ClientBase, 'query'> | pg.Pool, maintenant = new Date()): Promise<EtatSource[]> {
  const r = await (c as pg.Pool).query(
    `select s.*, d.etat dernier_etat, d.fin verifie_le, d.erreur, n.fin nouveaute_le, n.avertissement,
       (select percentile_cont(0.5) within group (order by extract(epoch from a.detecte_le - a.publie_le) / 3600)
          from avis a where a.source_id = s.id and a.pertinence <> 'rejete' and a.detecte_le >= a.publie_le
            and a.publie_le > (select min(x.fin) from executions_source x where x.source_id = s.id and x.etat = 'reussie')) delai,
       (select count(*) from avis a where a.source_id = s.id and a.pertinence <> 'rejete') retenus
     from sources s
     left join lateral (select etat, coalesce(fin, debut) fin, erreur from executions_source e where e.source_id = s.id and e.etat <> 'en_cours' order by debut desc limit 1) d on true
     left join lateral (select fin, avertissement from executions_source e where e.source_id = s.id and e.etat = 'reussie' and e.nouveaux > 0 order by debut desc limit 1) n on true
     where s.active order by s.decision = 'automatisee' desc, s.nom`,
  );
  return r.rows.map((s) => {
    const silence = s.silence_apres_heures && s.nouveaute_le && maintenant.getTime() - s.nouveaute_le.getTime() > s.silence_apres_heures * 3_600_000;
    const sante: Sante = s.decision !== 'automatisee' ? 'manuelle' : !s.verifie_le ? 'jamais_verifiee' : s.dernier_etat === 'echec' ? 'panne' : silence ? 'muette' : 'saine';
    return {
      id: s.id, nom: s.nom, statut: s.statut, decision: s.decision, adresse: s.adresse, frequence: s.frequence, limites: s.limites, licence: s.licence, couverture: s.couverture,
      sante, verifieLe: s.verifie_le, derniereNouveauteLe: s.nouveaute_le, erreur: s.erreur, avertissement: s.avertissement, delaiMedianHeures: s.delai === null ? null : Number(s.delai), avisRetenus: s.retenus,
    };
  });
}

/** Le travailleur est-il vivant ? Il signe toutes les minutes. */
export async function travailleurVivant(pool: Pick<pg.Pool, 'query'>, maintenant = new Date()): Promise<{ vivant: boolean; vuLe: Date | null }> {
  const vuLe = (await pool.query("select vu_le from battements where service = 'travailleur'")).rows[0]?.vu_le ?? null;
  return { vivant: Boolean(vuLe && maintenant.getTime() - vuLe.getTime() < 10 * 60_000), vuLe };
}

export interface Parametre {
  code: string;
  description: string;
  valeur: number;
  unite: string;
  source: string;
  /** AAAA-MM-JJ */
  valideDu: string;
  valideAu: string | null;
  aVerifier: boolean;
}

/** Seuils, tarifs et taux valides à cette date (AAAA-MM-JJ). Une valeur périmée disparaît au lieu de tromper. */
export async function parametresEnVigueur(c: Pick<pg.ClientBase, 'query'> | pg.Pool, jour: string): Promise<Parametre[]> {
  const r = await (c as pg.Pool).query(
    `select distinct on (code) code, description, valeur::float8 valeur, unite, source, valide_du::text "valideDu", valide_au::text "valideAu", verifie_le is null "aVerifier"
     from parametres_reglementaires where valide_du <= $1::date and (valide_au is null or valide_au >= $1::date) order by code, valide_du desc`,
    [jour],
  );
  return r.rows;
}
