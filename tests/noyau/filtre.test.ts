import { describe, expect, test } from 'vitest';
import { classer } from '@/noyau/filtre';

const c = (titre: string, plus: Partial<Parameters<typeof classer>[0]> = {}) => classer({ titre, ...plus });

describe('cœur : lavage de vitres', () => {
  test.each([
    'Service de lavage de vitres',
    'Lavage des vitres intérieures et extérieures - lot 2',
    'Nettoyage des fenêtres du complexe aquatique',
    'LAVAGE DE FENÊTRES',
    'Services de nettoyage de surfaces vitrées',
    'Entretien et nettoyage des murs-rideaux',
    'Lavage intérieur et extérieur des vitres de divers bâtiments',
    'Vitres - lavage annuel',
    'Window cleaning services',
    'Interior and exterior window washing',
    'Cleaning of exterior windows',
    'Nettoyage des façades vitrées',
    'Laveurs de vitres sur demande',
  ])('%s', (t) => expect(c(t).pertinence).toBe('coeur'));

  // Décision D-011 : dans 6 ans d'avis réels, un code « vitres » sans titre qui en parle n'annonçait jamais du lavage de vitres.
  test('le code UNSPSC 76111504 seul est à vérifier, jamais perdu', () => {
    const r = c('Services divers 2026', { codes: ['76111504'] });
    expect(r.pertinence).toBe('a_verifier');
    expect(r.motifs.join()).toContain('76111504');
  });
  test('le code lève le doute sur un « entretien de vitres »', () => {
    expect(c('Entretien des vitres du centre sportif').pertinence).toBe('a_verifier');
    expect(c('Entretien des vitres du centre sportif', { codes: ['76111504'] }).pertinence).toBe('coeur');
  });
});

describe('connexes', () => {
  test.each([
    'Nettoyage de gouttières',
    'Vidange et nettoyage des gouttières de bâtiments municipaux',
    'Lavage à pression des stationnements',
    'Nettoyage à haute pression de murs extérieurs',
    "Nettoyage extérieur de bâtiments",
    'Gutter cleaning',
    'Pressure washing of buildings',
    'Façade cleaning',
  ])('%s', (t) => expect(c(t).pertinence).toBe('connexe'));
});

describe('secondaires', () => {
  test.each(['Entretien ménager des édifices municipaux', 'Services de conciergerie', 'Janitorial services', "Services d'entretien ménager et de conciergerie"])(
    '%s',
    (t) => {
      const r = c(t);
      expect(r.pertinence).toBe('secondaire');
      expect(r.voletVitres).toBe(false);
    },
  );
  test("un entretien ménager qui mentionne les vitres est signalé", () => {
    const r = c('Entretien ménager', { description: 'Lot 1 : ménage. Lot 2 : lavage des vitres extérieures.' });
    expect(r.voletVitres).toBe(true);
    expect(r.pertinence).toBe('secondaire');
  });
  test("un lot de vitres distinct dans un contrat ménager remonte au cœur", () => {
    const r = c('Entretien ménager', { lots: ['Entretien ménager', 'Lavage de vitres'] });
    expect(r.pertinence).toBe('coeur');
    expect(r.motifs.join()).toMatch(/lot/i);
  });
});

describe('faux positifs', () => {
  test.each([
    'Services de vitrerie',
    'Remplacement de verre scellé',
    'Fourniture et installation de fenêtres',
    'Remplacement des fenêtres - école primaire',
    'Remplacement de pare-brise',
    'Réfection de toiture et de gouttières',
    'Fourniture de produits nettoyants',
    'Fourniture de liquide lave-vitre',
    'Nettoyage à haute pression du réseau d’égout',
    'Licences Microsoft Windows',
    'Window replacement project',
    "Achat d'une laveuse à pression",
    'Lavage de véhicules',
    'Déneigement',
    'Pavage de la rue des Fenêtres',
  ])('%s', (t) => {
    const r = c(t);
    expect(r.pertinence).toBe('rejete');
    expect(r.motifs.length).toBeGreaterThan(0);
  });
});

// Titres RÉELS du SEAO, 2023 à 2026.
describe('cas réels du SEAO', () => {
  test.each([
    ['Inspection des lignes de vie et lavage des vitres en hauteur', { codes: ['76111504'] }, 'coeur'],
    ['SERVICES DE LAVAGES DES VITRES INTÉRIEURES ET EXTÉRIEURES AINSI QUE DU PAREMENT DU SIÈGE SOCIAL', {}, 'coeur'],
    ['NETTOYAGE DE FENÊTRES PAR DRONES – PAVILLONS E ET K', {}, 'coeur'],
    ['26-533 (MAG) Service de lavage des vitres et autres travaux d’entretien effectués en hauteur', { codes: ['76111504', '76110000'] }, 'coeur'],
    ["Services d'entretien ménager - Bibliothèque (2027)", { codes: ['76111504'] }, 'secondaire'],
    ["SERVICES D'ENTRETIEN MÉNAGERS DES BÂTIMENTS MUNICIPAUX", { codes: ['76111504'] }, 'secondaire'],
    ["Service d'Hygiène et Salubrité", { codes: ['76111504'] }, 'secondaire'],
    ['Nettoyage domestique du Centre socio-récréatif', { codes: ['76111504'] }, 'secondaire'],
    ['Entretien Ménager: Grand ménage et lavage de vitres -Rez', { codes: ['76111504'] }, 'secondaire'],
    ['Toiles, stores et fenêtres', { codes: ['76111504'] }, 'a_verifier'],
    ['Services de Nettoyage du Stationnement Intérieur de l’Hôpital Notre-Dame', { codes: ['76111504'] }, 'a_verifier'],
    ['SERV NETTOYAGE DES CLIMATISEURS DE FENETRES', { codes: ['76111504'] }, 'a_verifier'],
    ["Services d'installation d'un système de lavage de fenêtres", {}, 'a_verifier'],
    ['70100_CS2_Consultant spécialisé en lavage de vitres', {}, 'a_verifier'],
    ["Services professionnels pour l'entretien des murs rideaux et murs extérieurs – 801 Brennan", {}, 'a_verifier'],
    ['Rempl.fenêtres et nettoyage réseau de chauffage école Ulluriaq', {}, 'a_verifier'],
    ['ENSEMBLE DE NETTOYAGE VITRE', { nature: 'biens' }, 'a_verifier'],
    ['Production de plans scellés pour installation de systèmes de poids et pesées pour le nettoyage des vitres', {}, 'a_verifier'],
    ['Acquisition systèmes de lavage à pression', { nature: 'biens' }, 'rejete'],
    ['Inspection et nettoyage des appareils sous pression', { nature: 'travaux' }, 'rejete'],
    ['Nettoyage sous pression pr béton et enduit béton', { nature: 'travaux' }, 'a_verifier'],
    ['Appareil de vitrectomie', { nature: 'biens' }, 'rejete'],
  ] as const)('%s', (titre, plus, attendu) => expect(c(titre, plus as never).pertinence).toBe(attendu));

  test('un contrat ménager codé « vitres » est signalé comme ayant un volet de vitres', () => {
    expect(c("Services d'entretien ménager - Bibliothèque (2027)", { codes: ['76111504'] }).voletVitres).toBe(true);
  });
});

describe('cas ambigus : à vérifier plutôt que perdus', () => {
  test('vitres mentionnées seulement dans la description', () => {
    expect(c('Entretien général du bâtiment', { description: 'Comprend le lavage des vitres deux fois par an.' }).pertinence).toBe('a_verifier');
  });
  test('travaux de construction qui mentionnent le nettoyage de vitres', () => {
    expect(c('Réfection de la bibliothèque', { description: 'Nettoyage des vitres en fin de chantier.', nature: 'travaux' }).pertinence).toBe('a_verifier');
  });
  test('remplacement et lavage dans le même titre', () => {
    expect(c('Remplacement de fenêtres et lavage de vitres').pertinence).toBe('a_verifier');
  });
});

describe('travaux dans un local de conciergerie (titres réels du SEAO)', () => {
  test.each([
    'Remplacement de cuve et aménagement de conciergerie dans 12 écoles (28 cuves)',
    "Modernisation du système de traitement d'eau potable et aménagement d'une conciergerie",
    'Réaménagement des blocs sanitaires, conciergerie et secrétariat',
    "Réaménagement des salles de toilettes et d'une conciergerie - École St-Jean-Bosco",
    'Réfection conciergerie - Club nautique',
    "Remplacement de 4 fontaines d'eau et ajout d'une cuve de conciergerie",
  ])('%s : rejeté, ce n’est pas un service d’entretien', (titre) => expect(classer({ titre }).pertinence).toBe('rejete'));
  test.each([
    'Conciergerie / Remplacement temporaire - EGT',
    'Fourniture de services de conciergerie aux bureaux des travaux publics',
    'Contrat pour des travaux de conciergerie dans les différents locaux de la Ville',
    "Services d’entretien ménager, sanitaire, plonge, nettoyage des équipements de cuisine, aménagement de salles et manutention",
    'Entretien ménager sur demande après rénovation de logements vacants et aires communes',
  ])('%s : reste un service d’entretien', (titre) => expect(classer({ titre }).pertinence).toBe('secondaire'));
});
