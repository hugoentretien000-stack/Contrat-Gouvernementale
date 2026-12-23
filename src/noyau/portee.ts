export interface PreuvePublique {
  organisme: string | null;
  lienOfficiel: string | null;
  typeProcedure: string | null;
  sourceStatut: 'officielle' | 'relais_officiel' | 'secondaire' | 'manuelle';
}

/** Règle prioritaire du projet : pas de preuve d'un processus public, pas de tableau de bord. */
export function verifierPortee(p: PreuvePublique): { verifie: boolean; manques: string[] } {
  const manques: string[] = [];
  if (!p.organisme?.trim()) manques.push('organisme public');
  if (!p.lienOfficiel || !/^https:\/\/[^\s]+$/.test(p.lienOfficiel)) manques.push('lien officiel');
  if (!p.typeProcedure?.trim()) manques.push('type de procédure');
  if (p.sourceStatut === 'secondaire' || p.sourceStatut === 'manuelle') manques.push('source officielle');
  return { verifie: manques.length === 0, manques };
}
