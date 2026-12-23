import { describe, expect, test } from 'vitest';
import { situer } from '@/noyau/territoire';

// Cas RÉELS tirés des données ouvertes du SEAO (2024 à 2026).
describe('territoire : cas réels', () => {
  test.each([
    ['Université Laval est à Québec', { ville: 'Québec', codePostal: 'G1V0A6', organisme: 'Université Laval', texte: 'Lavage des vitres extérieures du campus de l’Université Laval' }, 'hors', null],
    ['une rue ne donne pas le lieu', { ville: 'Rivière-du-Loup', codePostal: 'G5R1H1', organisme: 'Ville de Rivière-du-Loup', texte: 'Puisard rue Prévost' }, 'hors', null],
    ['une ville sans adresse', { organisme: 'Ville de Terrebonne', texte: 'Lavage de vitres' }, 'dans', 'lanaudiere'],
    ['une ville hors territoire sans adresse', { organisme: 'Ville de Drummondville', texte: 'Lavage de vitres' }, 'hors', null],
    ['une ville hors territoire dont le titre nomme une autre ville', { organisme: 'Ville de Québec', texte: 'Travaux au parc Montréal' }, 'hors', null],
    ['un organisme national dont le titre nomme la ville', { ville: 'Québec', codePostal: 'G1R 4S9', organisme: 'Société québécoise des infrastructures', texte: 'Lavage de vitres, palais de justice de Montréal' }, 'dans', 'montreal'],
    ['un organisme national sans adresse ni lieu', { organisme: 'Hydro-Québec', texte: 'Lavage de vitres' }, 'inconnu', null],
    ['Delson est en périphérie', { ville: 'Delson', codePostal: 'J5B1V9', organisme: 'Ville de Delson' }, 'peripherie', 'peripherie'],
    ['Saint-Paul, près de Joliette', { ville: 'Saint-Paul', codePostal: 'J6E3H2', organisme: 'Municipalité de Saint-Paul' }, 'dans', 'lanaudiere'],
    ['Granby est hors territoire', { ville: 'Granby', codePostal: 'J2G2X4', organisme: 'Ville de Granby' }, 'hors', null],
    ['une MRC des Laurentides', { organisme: 'MRC de La Rivière-du-Nord' }, 'dans', 'laurentides'],
    ['Sainte-Catherine-de-la-Jacques-Cartier est près de Québec', { organisme: 'Ville de Sainte-Catherine-de-la-Jacques-Cartier' }, 'hors', null],
    ['Saint-Gabriel-de-Valcartier aussi', { ville: 'Saint-Gabriel-de-Valcartier', codePostal: 'G0A4S0', organisme: 'Municipalité de Saint-Gabriel-de-Valcartier' }, 'hors', null],
    ['Saint-Gabriel-de-Brandon est dans Lanaudière', { organisme: 'Municipalité de Saint-Gabriel-de-Brandon' }, 'dans', 'lanaudiere'],
    ['Exo dessert le Grand Montréal', { organisme: 'Réseau de Transport Métropolitain (EXO)' }, 'dans', 'montreal'],
  ] as const)('%s', (_, lieu, statut, zone) => expect(situer(lieu)).toEqual({ statut, zone }));
});
