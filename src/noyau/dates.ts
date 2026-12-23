import { DateTime } from 'luxon';

export const FUSEAU = 'America/Toronto';

/** Lit une date officielle. Sans fuseau explicite, l'heure est celle de Montréal. Illisible = null. */
export function versUtc(valeur: string | null | undefined): Date | null {
  const v = valeur?.trim();
  if (!v || !/^\d{4}-\d{2}-\d{2}/.test(v)) return null;
  const d = DateTime.fromISO(v.replace(' ', 'T'), { zone: FUSEAU });
  return d.isValid ? d.toJSDate() : null;
}

/** Nombre de jours civils, à Montréal, entre maintenant et l'échéance. */
export function joursRestants(echeance: Date, maintenant = new Date()): number {
  const jour = (d: Date) => DateTime.fromJSDate(d, { zone: FUSEAU }).startOf('day');
  return Math.round(jour(echeance).diff(jour(maintenant), 'days').days);
}

const format = (d: Date, f: string) => DateTime.fromJSDate(d, { zone: FUSEAU }).setLocale('fr-CA').toFormat(f);

export const afficherDate = (d: Date) => format(d, 'd MMMM yyyy');
export const afficherMoment = (d: Date) => format(d, "d MMMM yyyy 'à' H 'h' mm");
/** Jour civil au Québec, AAAA-MM-JJ. */
export const jourLocal = (d: Date) => format(d, 'yyyy-MM-dd');
export const afficherMois = (d: Date) => format(d, 'MMMM yyyy');

export function ilYA(d: Date, maintenant = new Date()): string {
  const min = Math.floor((maintenant.getTime() - d.getTime()) / 60_000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `il y a ${h} h`;
  return `il y a ${Math.floor(h / 24)} jours`;
}
