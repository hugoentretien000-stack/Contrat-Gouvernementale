/** Forme commune à toutes les sources. Une valeur absente reste absente : elle n'est jamais devinée. */
export interface AvisNormalise {
  identifiantSource: string;
  numero: string;
  organisme: { nom: string; identifiant?: string | null; ville?: string | null; codePostal?: string | null };
  titre: string;
  description?: string | null;
  nature?: 'services' | 'travaux' | 'biens' | null;
  typeProcedure?: string | null;
  statut: 'ouvert' | 'ferme' | 'attribue' | 'annule';
  publieLe?: Date | null;
  fermeLe?: Date | null;
  questionsAvant?: Date | null;
  visiteLe?: Date | null;
  debutContrat?: Date | null;
  finContrat?: Date | null;
  dureeMois?: number | null;
  optionsMois?: number[];
  valeurEstimee?: number | null;
  lienOfficiel?: string | null;
  codes?: string[];
  regions?: string[];
  versionLe?: Date | null;
  lots?: { numero: string; titre: string; valeurEstimee?: number | null }[];
  documents?: { titre: string; adresse: string }[];
  attributions?: { identifiant: string; fournisseur?: string | null; neq?: string | null; montant?: number | null; attribueLe?: Date | null; debut?: Date | null; fin?: Date | null; lot?: string | null }[];
  soumissionnaires?: { nom: string; neq?: string | null; montant?: number | null; gagnant?: boolean | null }[];
  contacts?: { nom?: string | null; courriel?: string | null; telephone?: string | null }[];
}
