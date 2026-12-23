import { normaliser } from './texte';

export type Pertinence = 'coeur' | 'connexe' | 'secondaire' | 'a_verifier' | 'rejete';

export interface AvisAClasser {
  titre: string;
  description?: string | null;
  lots?: string[];
  codes?: string[];
  nature?: 'services' | 'travaux' | 'biens' | null;
}

export interface Classement {
  pertinence: Pertinence;
  /** Un contrat d'entretien ménager qui comprend aussi des vitres. */
  voletVitres: boolean;
  motifs: string[];
}

/** À augmenter quand une règle change (ici ou dans batiment.ts) : permet de reclasser les avis déjà importés. */
export const VERSION_FILTRE = 4;

// Tous les motifs s'appliquent à un texte normalisé (minuscules, sans accents ni ponctuation).
const VERBE = '(?:lavages?|nettoyages?|nettoyer|laver|laveurs?)';
const VITRE = '(?:vitres?|vitrages?|vitree?s?|fenetres?|fenestration|murs? rideaux?|verrieres?)';
const ENTRE = '(?: \\w+){0,6}? ';

const COEUR = [
  new RegExp(`\\b${VERBE}${ENTRE}${VITRE}\\b`),
  new RegExp(`\\b(?:vitres|fenetres)(?: \\w+){0,2}? (?:lavage|nettoyage)\\b`),
  /\bwindows?(?: \w+){0,2}? (?:cleaning|washing)\b/,
  /\b(?:cleaning|washing)(?: \w+){0,5}? windows?\b(?! server| \d)/,
];

/** « Entretien de fenêtres » peut vouloir dire lavage ou réparation : à vérifier, sauf si le code tranche. */
const ENTRETIEN_VITRES = new RegExp(`\\bentretien${ENTRE}${VITRE}\\b`);

/** Le titre parle de laver des vitres, mais le contrat porte sur autre chose. */
const AMBIGUS: [RegExp, string][] = [
  [/\b(?:systemes?|ensembles?|appareils?|nacelles?|potences?)(?: \w+){0,3}? (?:lavage|nettoyage|laver|nettoyer)\b/, 'système ou appareil de lavage'],
  [/\b(?:consultants?|services? professionnels?|plans? (?:et|scelles?))\b/, 'services professionnels'],
  [/\bclimatiseurs?\b/, 'climatiseurs'],
];

const CONNEXE = [
  /\b(?:nettoyage|vidange|lavage|entretien)(?: \w+){0,4}? gouttieres?\b/,
  /\b(?:lavage|nettoyage)(?: \w+){0,2}? (?:a|sous|haute) (?:haute )?pression\b/,
  /\bnettoyage exterieur\b/,
  /\bnettoyage(?: \w+){0,2}? facades?\b/,
  /\bnettoyage(?: \w+){0,3}? (?:murs|revetements?) exterieurs?\b/,
  /\bgutters? cleaning\b/,
  /\b(?:pressure|power) washing\b/,
  /\bfacades? cleaning\b/,
];

const MENAGER = [
  /\bentretiens? (?:menagers?|sanitaires?|domestiques?)\b/,
  /\bservices? menagers?\b/,
  /\bhygiene et salubrite\b/,
  /\bnettoyage domestique\b/,
  /\bconciergerie\b/,
  /\bjanitorial\b/,
  /\bhousekeeping\b/,
  /\b(?:building|office) cleaning\b/,
];

/** Rénover un local de conciergerie n'est pas un service de conciergerie. */
const LOCAL_CONCIERGERIE = [
  /\b(?:re)?(?:amenagement|refection|renovation|construction)s?(?: \w+){0,14}? conciergeries?\b/,
  /\b(?:cuves?|eviers?) de conciergeries?\b/,
];

const OUVERTURE = '(?:fenetres?|vitres?|vitrages?|verres?(?: scelles?)?|portes?|pare brises?|gouttieres?|fenestration)';
const FAUX_POSITIFS: [RegExp, string][] = [
  [/\bvitrerie\b/, 'vitrerie'],
  [/\bpare brises?\b/, 'pare-brise'],
  [/\bverres? scelles?\b/, 'verre scellé'],
  [/\blave vitres?\b/, 'liquide lave-vitre'],
  [new RegExp(`\\b(?:remplacement|rempl|installation|fourniture|achat|acquisition|reparation|refection|restauration|pose)(?: \\w+){0,4}? ${OUVERTURE}\\b`), "remplacement, fourniture ou installation de fenêtres"],
  [/\bwindows? (?:replacement|installation|supply)\b/, 'remplacement de fenêtres'],
  [/\brefection(?: \w+){0,2}? toitures?\b/, 'réfection de toiture'],
  [/\b(?:fourniture|achat|acquisition|approvisionnement)(?: \w+){0,4}? (?:produits?|laveuses?|equipements?|detergents?|papiers?)\b/, "achat de produits ou d'équipement"],
  [/\b(?:egouts?|aqueducs?|puisards?|conduites?|sewers?)\b/, "réseau d'égout ou d'aqueduc"],
  [/\bappareils? sous pression\b/, 'appareils sous pression'],
  [/\bmicrosoft\b|\bwindows (?:server|\d+)\b/, 'logiciel'],
  [/\b(?:lavage|nettoyage)(?: \w+){0,2}? (?:vehicules?|autobus|camions?|autos?)\b/, 'lavage de véhicules'],
];

const CODES_COEUR = new Set(['76111504']);

const touche = (regles: RegExp[], t: string) => regles.some((r) => r.test(t));

export function classer(avis: AvisAClasser): Classement {
  const titre = normaliser(avis.titre);
  const description = normaliser(avis.description);
  const lots = (avis.lots ?? []).map(normaliser);
  const code = (avis.codes ?? []).find((c) => CODES_COEUR.has(c));
  const faux = FAUX_POSITIFS.filter(([r]) => r.test(titre)).map(([, nom]) => nom);

  const vitresTitre = touche(COEUR, titre);
  const entretienVitres = ENTRETIEN_VITRES.test(titre);
  const lotVitres = lots.findIndex((l) => touche(COEUR, l) && !touche(MENAGER, l));
  const vitresDescription = touche(COEUR, description);
  const localConciergerie = touche(LOCAL_CONCIERGERIE, titre);
  const menager = touche(MENAGER, localConciergerie ? titre.replace(/\bconciergeries?\b/g, '') : titre);
  const voletVitres = menager && (vitresTitre || vitresDescription || lotVitres >= 0 || code !== undefined);

  const r = (pertinence: Pertinence, ...motifs: string[]): Classement => ({ pertinence, voletVitres, motifs });

  if (lotVitres >= 0) return r('coeur', `Lot distinct pour les vitres : « ${avis.lots![lotVitres]} »`);
  if (vitresTitre || entretienVitres || code) {
    const doutes = [...faux, ...AMBIGUS.filter(([x]) => x.test(titre)).map(([, nom]) => nom)];
    if (doutes.length > 0) return r('a_verifier', `Parle de vitres, mais aussi de : ${doutes.join(', ')}`);
    if (menager) return r('secondaire', vitresTitre ? 'Entretien ménager comprenant des vitres' : `Entretien ménager, avec le code ${code} : nettoyage de vitres`);
    if (code && (vitresTitre || entretienVitres)) return r('coeur', `Le titre parle de vitres, et le code UNSPSC ${code} le confirme`);
    if (code) return r('a_verifier', `Code UNSPSC ${code} (nettoyage de vitres), mais le titre n'en parle pas`);
    if (avis.nature === 'travaux') return r('a_verifier', 'Parle de vitres, mais classé comme travaux de construction');
    if (avis.nature === 'biens') return r('a_verifier', 'Parle de vitres, mais classé comme achat de biens');
    if (!vitresTitre) return r('a_verifier', "« Entretien » de vitres ou de fenêtres : lavage ou réparation, c'est à confirmer");
    return r('coeur', 'Le titre parle de lavage de vitres ou de fenêtres');
  }
  if (faux.length > 0) return r('rejete', `Faux positif : ${faux.join(', ')}`);
  if (touche(CONNEXE, titre) && avis.nature === 'biens') return r('rejete', "Achat d'équipement, pas un service");
  if (touche(CONNEXE, titre) && avis.nature === 'travaux') return r('a_verifier', 'Service connexe, mais classé comme travaux de construction');
  if (touche(CONNEXE, titre)) return r('connexe', 'Le titre parle de gouttières, de lavage à pression ou de nettoyage extérieur');
  if (menager) return r('secondaire', voletVitres ? 'Entretien ménager comprenant un volet de vitres' : 'Entretien ménager');
  if (localConciergerie) return r('rejete', "Travaux dans un local de conciergerie, pas un service d'entretien");
  if (vitresDescription) return r('a_verifier', 'Les vitres sont mentionnées dans la description seulement');
  return r('rejete', 'Aucun mot-clé ni code recherché');
}
