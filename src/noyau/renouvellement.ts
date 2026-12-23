import { DateTime } from 'luxon';
import { FUSEAU } from './dates';

export interface Duree {
  debut: Date | null;
  fin?: Date | null;
  dureeMois?: number | null;
  /** Durée de chaque option, en mois. */
  options: number[];
}

const plusMois = (d: Date, mois: number) => DateTime.fromJSDate(d, { zone: FUSEAU }).plus({ months: mois }).toJSDate();

export function calculerFins(d: Duree): { finFerme: Date | null; finMaximale: Date | null } {
  const finFerme = d.fin ?? (d.debut && d.dureeMois ? plusMois(d.debut, d.dureeMois) : null);
  if (!finFerme) return { finFerme: null, finMaximale: null };
  const options = d.options.reduce((a, b) => a + b, 0);
  return { finFerme, finMaximale: plusMois(finFerme, options) };
}

export interface Fenetre {
  debut: Date;
  fin: Date;
  statut: 'estime';
  confiance: 'faible' | 'moyenne';
  methode: string;
}

/** Quand le prochain appel d'offres devrait-il paraître ? Toujours une estimation. */
export function fenetreProchainAppel(p: { finFerme: Date | null; avancesPassees: number[] }): Fenetre | null {
  if (!p.finFerme) return null;
  if (p.avancesPassees.length >= 2) {
    const moyenne = p.avancesPassees.reduce((a, b) => a + b, 0) / p.avancesPassees.length;
    const fin = DateTime.fromJSDate(p.finFerme, { zone: FUSEAU });
    return {
      debut: fin.minus({ days: moyenne + 30 }).toJSDate(),
      fin: fin.minus({ days: Math.max(0, moyenne - 30) }).toJSDate(),
      statut: 'estime',
      confiance: 'moyenne',
      methode: `Selon ${p.avancesPassees.length} cycles passés du même organisme : appel publié en moyenne ${Math.round(moyenne)} jours avant la fin.`,
    };
  }
  return {
    debut: plusMois(p.finFerme, -6),
    fin: plusMois(p.finFerme, -2),
    statut: 'estime',
    confiance: 'faible',
    methode: 'Règle générale : appel publié de 2 à 6 mois avant la fin du contrat. Aucun cycle passé pour préciser.',
  };
}
