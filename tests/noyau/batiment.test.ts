import { describe, expect, test } from 'vitest';
import { jugerBatiment } from '@/noyau/batiment';

// Titres et organismes réels, tirés de l'historique du SEAO.
describe('Hugo lave des bâtiments de 4 étages ou moins', () => {
  test.each([
    ['Service de lavage de vitres dans différents bâtiments de 4 étages et plus de la Ville de Laval', 'Ville de Laval'],
    ['Nettoyage et lavage extérieur des vitres et cadres des murs rideaux de la Tour du Parc olympique', 'Parc olympique'],
    ['Service de lavage de vitres de la Tour - Section Est et Ouest', 'Parc olympique'],
    ['23-568 (MAG) Services de lavage de vitres et autres travaux d’entretien effectués en hauteur pour son siège social et les casinos', 'Loto-Québec'],
    ['Lavage annuel des vitres intérieures en hauteur', 'Société du Palais des Congrès de Montréal'],
    ['NETTOYAGE DE FENÊTRES PAR DRONES – PAVILLONS E ET K DE L’HGJ DE MONTRÉAL', 'Santé Québec Centre-Ouest'],
    ['Lavage de vitres, édifice de 12 étages', 'Ville de Montréal'],
    ['Lavage de vitres au 24e étage', 'Revenu Québec'],
    ['Lavage de vitres, immeuble de dix étages', 'Ville de Montréal'],
  ])('%s : trop haut', (titre, organisme) => expect(jugerBatiment({ titre, organisme }).verdict).toBe('trop_haut'));

  test.each([
    ['Lavage de vitres - 2 lots', 'Centre de services scolaire de Montréal / BDA', /école/],
    ['Lavage de Vitres_CSEM', 'Commission Scolaire English-Montreal', /école/],
    ['Acquisition de service de lavage de vitres pour divers bâtiments du Service de police de la Ville de Montréal (SPVM)', 'Ville de Montréal - Gestion et planification immobilière', /police/],
    ['Lavage des vitres de la bibliothèque', 'Ville de Mont-Royal', /bibliothèque/],
    ['Lavage de vitres', 'Ville de Boucherville', /municipa/],
    ['Lavage de vitres du palais de justice de Saint-Jérôme', 'Société québécoise des infrastructures', /justice/],
    ['Lavage des vitres des succursales', 'Société québécoise du cannabis', /succursale/],
    ['Lavage de vitres, école de 3 étages', 'Collège privé', /école/],
    ['Lavage de vitres au 2e étage de la mairie', 'Municipalité de Rawdon', /hôtel de ville/],
  ])('%s (%s) : convient', (titre, organisme, raison) => {
    const j = jugerBatiment({ titre, organisme });
    expect(j.verdict).toBe('convient');
    expect(j.raison.toLowerCase()).toMatch(raison);
  });

  test.each([
    ['Lavage de vitres', 'HEC Montréal'],
    ['Service nettoyage des fenêtres', 'Santé Québec - Centre-Sud-de-l’Île-de-Montréal Universitaire'],
    ['Service de lavage des vitres aux habitations de l’OMHM', 'OMH de Montréal (OMHM)'],
    ['Services de lavage des vitres au 801 rue Brennan et au 1501 rue de Bleury (3 lots)', 'Société d’habitation et de développement de Montréal'],
    ['Services de nettoyage et lavage intérieur et extérieur des vitres du Parc olympique', 'Parc olympique'],
  ])('%s (%s) : hauteur inconnue, jamais devinée', (titre, organisme) => {
    const j = jugerBatiment({ titre, organisme });
    expect(j.verdict).toBe('a_confirmer');
  });

  test('un lot dans un petit bâtiment est signalé, même si l’organisme a aussi des hôpitaux', () => {
    const j = jugerBatiment({ titre: 'Lavage de vitres - CISSS de Laval', organisme: 'CISSS de Laval', lots: ['Lot 01 - Hôpital de la Cité-de-la-Santé', 'Lot 09 - CLSC Ste-Rose - CH Rose-de-Lima'] });
    expect(j).toMatchObject({ verdict: 'a_confirmer' });
    expect(j.raison).toContain('CLSC Ste-Rose');
  });
  test('« tours de ventilation » ou « Tourisme » ne sont pas des tours', () => {
    expect(jugerBatiment({ titre: 'Lavage de vitres du bureau de tourisme', organisme: 'Ville de Joliette' }).verdict).toBe('convient');
    expect(jugerBatiment({ titre: 'Lavage de vitres des tours de ventilation', organisme: 'Ministère des Transports' }).verdict).toBe('a_confirmer');
  });
});
