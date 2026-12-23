import { normaliser } from './texte';

/**
 * Hugo lave des commerces et des établissements de 4 étages ou moins (échelles, perches), pas les tours.
 * Les avis ne donnent presque jamais le nombre d'étages : on dit ce qu'on sait, et le reste est « à confirmer ».
 */
export const ETAGES_MAX = 4;

export type Verdict = 'convient' | 'a_confirmer' | 'trop_haut';
export interface Batiment {
  verdict: Verdict;
  raison: string;
}

const NOMBRES: Record<string, number> = { cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, quinze: 15, vingt: 20 };

const TROP_HAUT: [RegExp, string][] = [
  [/\btours?\b(?! de (?:ventilation|refroidissement|guet|controle))/, 'Le titre parle d’une tour'],
  [/\bgratte ciel\b|\bgrande hauteur\b/, 'Le titre parle d’un immeuble de grande hauteur'],
  [/\b(?:en|de) hauteur\b|\blignes? de vie\b/, 'Le titre annonce du travail en hauteur'],
  [/\b(?:acces|travaux?|travail) (?:sur|par) cordes?\b|\bcordistes?\b|\bnacelles?\b|\bplate ?formes? suspendues?\b|\bsellettes?\b/, 'Le titre annonce du travail sur corde ou en nacelle'],
  [/\bdrones?\b/, 'Le titre demande un nettoyage par drone'],
];

const PETITS: [RegExp, string][] = [
  [/\becoles?\b|\bschools?\b/, 'École'],
  [/\bpolice\b|\bspvm\b|\bsurete du quebec\b/, 'Poste de police'],
  [/\bpalais de justice\b/, 'Palais de justice'],
  [/\bhotels? de ville\b|\bmairies?\b/, 'Hôtel de ville'],
  [/\bbibliotheques?\b/, 'Bibliothèque'],
  [/\bcasernes?\b/, 'Caserne de pompiers'],
  [/\bsuccursales?\b|\bsqdc\b|\bcannabis\b|\bmagasins?\b/, 'Succursale ou commerce'],
  [/\bclsc\b/, 'CLSC'],
  [/\b(?:centres? (?:communautaires?|sportifs?|culturels?|de loisirs?|recreatifs?)|arenas?|maisons? de la culture|bureaux? (?:de|d) tourisme|garages? municipa(?:l|ux)|musees?|cpe|garderies?)\b/, 'Petit établissement public'],
];

const ORGANISMES: [RegExp, string][] = [
  [/\b(?:centres? de services scolaires?|commissions? scolaires?|school boards?)\b/, 'Écoles'],
  [/\b(?:cannabis|societe des alcools)\b/, 'Succursales'],
  [/^(?:ville|municipalite|paroisse|village|canton|mrc)\b|\barrondissement\b/, 'Bâtiments municipaux'],
];

function etages(t: string): string | null {
  for (const m of t.matchAll(/\b(\d{1,2}|[a-z]+) ?(e|eme|ieme)? etages?\b(?: et (plus))?/g)) {
    const n = /^\d/.test(m[1]!) ? Number(m[1]) : NOMBRES[m[1]!];
    if (n === undefined) continue;
    if (n > ETAGES_MAX) return m[2] ? `Le titre parle du ${n}e étage` : `Le titre parle de ${n} étages`;
    if (m[3] && n === ETAGES_MAX) return `Le titre parle de bâtiments de ${n} étages et plus`;
  }
  return /\bplus de (?:4|quatre) etages?\b/.test(t) ? 'Le titre parle de plus de 4 étages' : null;
}

export function jugerBatiment(a: { titre: string; organisme: string; lots?: string[] }): Batiment {
  const titre = normaliser(a.titre);
  const haut = etages(titre) ?? TROP_HAUT.find(([r]) => r.test(titre))?.[1];
  if (haut) return { verdict: 'trop_haut', raison: haut };

  const suite = `Type de bâtiment qui te convient. Confirme le nombre d’étages dans les documents`;
  const type = PETITS.find(([r]) => r.test(titre))?.[1] ?? ORGANISMES.find(([r]) => r.test(normaliser(a.organisme)))?.[1];
  if (type) return { verdict: 'convient', raison: `${type}. ${suite}` };

  const lot = (a.lots ?? []).find((l) => PETITS.some(([r]) => r.test(normaliser(l))));
  if (lot) return { verdict: 'a_confirmer', raison: `Hauteur à confirmer, mais ce lot pourrait te convenir : « ${lot} »` };
  return { verdict: 'a_confirmer', raison: 'Hauteur inconnue : vérifie que les bâtiments ont 4 étages ou moins' };
}
