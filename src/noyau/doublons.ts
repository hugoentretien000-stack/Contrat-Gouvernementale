import { normaliser, similarite } from './texte';

export interface AvisComparable {
  numero: string;
  organisme: string;
  titre: string;
  fermeture: Date | null;
}

const JOUR = 86_400_000;

export function sontDoublons(a: AvisComparable, b: AvisComparable): boolean {
  const memeOrganisme = similarite(a.organisme, b.organisme) >= 0.85;
  if (normaliser(a.numero) === normaliser(b.numero)) {
    // Les longs numéros du SEAO sont uniques ; « 2026-01 » peut exister dans dix villes.
    return /^\d{7,}$/.test(a.numero.trim()) || memeOrganisme;
  }
  if (!memeOrganisme) return false;
  if (!a.fermeture || !b.fermeture || Math.abs(a.fermeture.getTime() - b.fermeture.getTime()) > JOUR) return false;
  return similarite(a.titre, b.titre) >= 0.8;
}
