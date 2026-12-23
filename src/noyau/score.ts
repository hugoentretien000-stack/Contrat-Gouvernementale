export const POIDS_INITIAUX = {
  service: 25,
  capacite: 15,
  distance: 15,
  valeur: 15,
  duree: 10,
  simplicite: 10,
  temps: 5,
  concurrence: 5,
} as const;

export type Critere = keyof typeof POIDS_INITIAUX;
export type Note = { note: number; raison: string };

export const NOMS_CRITERES: Record<Critere, string> = {
  service: 'Correspondance du service',
  capacite: 'Capacité technique',
  distance: 'Distance',
  valeur: 'Valeur',
  duree: 'Durée et renouvellement',
  simplicite: 'Simplicité administrative',
  temps: 'Temps restant',
  concurrence: 'Concurrence probable',
};

export interface Score {
  /** Sur 100, calculé seulement sur les critères connus. null si rien n'est connu. */
  score: number | null;
  /** Part du poids total pour laquelle une donnée existe, sur 100. */
  confiance: number;
  details: { critere: Critere; poids: number; points: number | null; raison: string }[];
}

export function calculerScore(notes: Partial<Record<Critere, Note>>, poids: Record<Critere, number> = POIDS_INITIAUX): Score {
  let connu = 0;
  let points = 0;
  let total = 0;
  const details = (Object.keys(poids) as Critere[]).map((critere) => {
    const p = poids[critere];
    const n = notes[critere];
    total += p;
    if (!n) return { critere, poids: p, points: null, raison: 'Non précisé' };
    const obtenus = p * Math.min(1, Math.max(0, n.note));
    connu += p;
    points += obtenus;
    return { critere, poids: p, points: Math.round(obtenus), raison: n.raison };
  });
  return {
    score: connu === 0 ? null : Math.round((points / connu) * 100),
    confiance: total === 0 ? 0 : Math.round((connu / total) * 100),
    details,
  };
}
