import { normaliser } from './texte';

export type Zone = 'laval' | 'montreal' | 'laurentides' | 'lanaudiere' | 'peripherie';
export interface Lieu {
  ville?: string | null;
  codePostal?: string | null;
  regions?: string[];
  /** Nom de l'organisme : une ville ou une MRC dit où elle est, même sans adresse. */
  organisme?: string | null;
  /** Titre de l'avis. */
  texte?: string | null;
}
export interface Situation {
  statut: 'dans' | 'peripherie' | 'hors' | 'inconnu';
  zone: Zone | null;
}

export const NOMS_ZONES: Record<Zone, string> = {
  laval: 'Laval',
  montreal: 'Montréal',
  laurentides: 'Laurentides',
  lanaudiere: 'Lanaudière',
  peripherie: 'Hors territoire, à proximité',
};

const VILLES: Record<Zone, string[]> = {
  laval: ['laval'],
  montreal: ['montreal', 'westmount', 'dorval', 'pointe claire', 'kirkland', 'beaconsfield', 'cote saint luc', 'mont royal', 'hampstead', 'montreal est', 'montreal ouest', 'dollard des ormeaux', 'sainte anne de bellevue', 'baie d urfe', 'senneville', 'reseau de transport metropolitain', 'quartier des spectacles'],
  laurentides: ['blainville', 'boisbriand', 'mirabel', 'saint jerome', 'saint eustache', 'sainte therese', 'rosemere', 'lorraine', 'bois des filion', 'deux montagnes', 'sainte marthe sur le lac', 'pointe calumet', 'saint joseph du lac', 'oka', 'sainte anne des plaines', 'prevost', 'saint sauveur', 'sainte adele', 'sainte agathe des monts', 'mont tremblant', 'mont laurier', 'lachute', 'saint colomban', 'sainte sophie', 'saint hippolyte', 'morin heights', 'val david', 'val morin', 'riviere rouge', 'brownsburg chatham', 'piedmont', 'sainte marguerite du lac masson', 'ferme neuve', 'labelle', 'mille isles', 'gore', 'lac superieur', 'saint adolphe d howard', 'saint placide', 'riviere du nord', 'pays d en haut', 'argenteuil', 'antoine labelle', 'therese de blainville', 'laurentides'],
  lanaudiere: ['terrebonne', 'repentigny', 'mascouche', 'joliette', 'l assomption', 'charlemagne', 'lavaltrie', 'l epiphanie', 'saint lin laurentides', 'berthierville', 'rawdon', 'saint charles borromee', 'notre dame des prairies', 'saint felix de valois', 'saint roch de l achigan', 'sainte julienne', 'chertsey', 'lanoraie', 'saint gabriel', 'saint gabriel de brandon', 'saint paul', 'saint thomas', 'saint jean de matha', 'saint sulpice', 'saint donat', 'sainte melanie', 'mrc des moulins', 'd autray', 'montcalm', 'matawinie', 'lanaudiere'],
  peripherie: ['longueuil', 'brossard', 'boucherville', 'saint hubert', 'saint bruno de montarville', 'saint lambert', 'sainte julie', 'varennes', 'vaudreuil dorion', 'vaudreuil soulanges', 'saint lazare', 'pincourt', 'ile perrot', 'chateauguay', 'beauharnois', 'mercier', 'candiac', 'delson', 'sainte catherine', 'la prairie', 'saint constant', 'saint philippe', 'saint remi', 'chambly', 'carignan', 'beloeil', 'mont saint hilaire', 'otterburn park', 'mcmasterville', 'saint basile le grand', 'saint amable', 'vercheres', 'contrecoeur', 'saint jean sur richelieu', 'salaberry de valleyfield', 'monteregie'],
};

/** Préfixes postaux vérifiés avec les adresses réelles des données du SEAO (mars 2025, mai et novembre 2026). */
const PREFIXES: Record<string, Zone> = Object.fromEntries(
  Object.entries({
    lanaudiere: 'J0K J5M J5T J5W J5X J5Y J5Z J6A J6E J6V J6W J6X J6Y J7K J7L J7M',
    laurentides: 'J0N J0R J0T J5J J5K J5L J5N J6Z J7A J7B J7C J7E J7G J7H J7J J7N J7P J7R J7Y J7Z J8A J8B J8C J8E J8G J8H J9L',
    peripherie: 'J2W J2X J2Y J3A J3B J3E J3G J3H J3L J3N J3V J3X J3Y J3Z J4B J4G J4H J4J J4K J4L J4M J4N J4P J4R J4S J4T J4V J4W J4X J4Y J4Z J5A J5B J5C J5R J6J J6K J6N J6R J6S J6T J7T J7V J7W',
  }).flatMap(([zone, codes]) => codes.split(' ').map((c) => [c, zone as Zone])),
);
/** Codes ruraux qui couvrent plusieurs régions : le code seul ne tranche pas. */
const PREFIXES_PARTAGES = new Set(['J0L', 'J0P', 'J0S', 'J0V', 'J0W']);

function zoneDuCode(code: string): Zone | 'hors' | null {
  const c = code.toUpperCase().replace(/\s/g, '').slice(0, 3);
  if (!/^[A-Z]\d[A-Z]$/.test(c)) return null;
  if (c.startsWith('H7')) return 'laval';
  if (c.startsWith('H')) return 'montreal';
  return PREFIXES[c] ?? (PREFIXES_PARTAGES.has(c) ? null : 'hors');
}

/** « Université Laval », « boulevard Laval », « rue Prévost » : ce ne sont pas des villes. */
const NOMS_TROMPEURS = /\b(?:universite|rue|avenue|boulevard|boul|chemin|route|montee|place|pont|autoroute)(?: (?:de|du|des|d|la|l))* \w+(?= )/g;
const MUNICIPAL = /^(?:ville|cite|municipalites?|canton|cantons unis|village|paroisse|mrc|municipalite regionale de comte) /;

function zoneDuTexte(t: string, nomExact = false): Zone | null {
  const texte = ` ${normaliser(t)} `.replace(NOMS_TROMPEURS, ' ');
  let trouve: { zone: Zone; long: number } | null = null;
  for (const [zone, villes] of Object.entries(VILLES) as [Zone, string[]][]) {
    for (const v of villes) {
      const i = texte.indexOf(` ${v} `);
      if (i < 0 || v.length <= (trouve?.long ?? 0)) continue;
      // « Saint-Gabriel-de-Valcartier » n'est pas « Saint-Gabriel ».
      if (nomExact && /^sainte? /.test(v) && /^ (?:de|du|des|d|sur) /.test(texte.slice(i + v.length + 1))) continue;
      trouve = { zone, long: v.length };
    }
  }
  return trouve?.zone ?? null;
}

const resultat = (zone: Zone): Situation => ({ statut: zone === 'peripherie' ? 'peripherie' : 'dans', zone });

/** Le lieu des travaux (régions) passe avant l'adresse de l'acheteur. */
export function situer(lieu: Lieu): Situation {
  const zones = (lieu.regions ?? []).map((r) => zoneDuTexte(r)).filter((z) => z !== null);
  const dedans = zones.find((z) => z !== 'peripherie') ?? zones[0];
  if (dedans) return resultat(dedans);
  if ((lieu.regions ?? []).length > 0) return { statut: 'hors', zone: null };

  const parVille = lieu.ville ? zoneDuTexte(lieu.ville, true) : null;
  if (parVille) return resultat(parVille);
  const parCode = lieu.codePostal ? zoneDuCode(lieu.codePostal) : null;
  if (parCode && parCode !== 'hors') return resultat(parCode);
  const parOrganisme = lieu.organisme ? zoneDuTexte(lieu.organisme, true) : null;
  if (parOrganisme) return resultat(parOrganisme);
  // Une ville achète pour son propre territoire. Un organisme national peut acheter pour n'importe où : le titre compte.
  const hors: Situation = { statut: 'hors', zone: null };
  if (lieu.organisme && MUNICIPAL.test(normaliser(lieu.organisme))) return hors;
  const parTexte = lieu.texte ? zoneDuTexte(lieu.texte) : null;
  if (parTexte) return resultat(parTexte);
  return parCode === 'hors' || lieu.ville ? hors : { statut: 'inconnu', zone: null };
}
