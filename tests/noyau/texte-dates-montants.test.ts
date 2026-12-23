import { describe, expect, test } from 'vitest';
import { normaliser, similarite } from '@/noyau/texte';
import { versUtc, joursRestants, afficherDate, afficherMoment, ilYA } from '@/noyau/dates';
import { lireMontant, afficherMontant } from '@/noyau/montants';

describe('texte', () => {
  test('retire accents, ponctuation et casse', () => {
    expect(normaliser("  Lavage de VITRES : façades\nvitrées, l’hôtel ")).toBe('lavage de vitres facades vitrees l hotel');
  });
  test('deux titres quasi identiques sont très similaires', () => {
    expect(similarite('Service de lavage de vitres 2026-2029', 'Services de lavage de vitres, 2026-2029')).toBeGreaterThan(0.8);
  });
  test('deux titres différents le sont peu', () => {
    expect(similarite('Lavage de vitres', 'Réfection de toiture')).toBeLessThan(0.3);
  });
});

describe('dates', () => {
  test('une heure sans fuseau est lue à Montréal, heure normale', () => {
    expect(versUtc('2026-12-20T14:00:00')?.toISOString()).toBe('2026-12-20T19:00:00.000Z');
  });
  test("une heure sans fuseau est lue à Montréal, heure d'été", () => {
    expect(versUtc('2026-07-02 14:00')?.toISOString()).toBe('2026-07-02T18:00:00.000Z');
  });
  test('un fuseau explicite est respecté', () => {
    expect(versUtc('2026-04-21T15:00:00-04:00')?.toISOString()).toBe('2026-04-21T19:00:00.000Z');
    expect(versUtc('2026-04-21T15:00:00Z')?.toISOString()).toBe('2026-04-21T15:00:00.000Z');
  });
  test('une valeur vide ou illisible donne null, jamais une date inventée', () => {
    for (const v of ['', null, undefined, 'à déterminer', '2026-13-45']) expect(versUtc(v)).toBeNull();
  });
  test('les jours restants se comptent en jours civils de Montréal', () => {
    // 22 h 30 à Montréal le 1er; fermeture le 2 à 8 h : il reste 1 jour, pas 0.
    expect(joursRestants(new Date('2026-12-02T13:00:00Z'), new Date('2026-12-02T03:30:00Z'))).toBe(1);
  });
  test('le même jour donne 0 et une date passée donne un négatif', () => {
    expect(joursRestants(new Date('2026-12-02T20:00:00Z'), new Date('2026-12-02T15:00:00Z'))).toBe(0);
    expect(joursRestants(new Date('2026-12-01T20:00:00Z'), new Date('2026-12-02T15:00:00Z'))).toBe(-1);
  });
  test('affichage en français, heure de Montréal', () => {
    expect(afficherDate(new Date('2026-12-02T03:30:00Z'))).toBe('1 décembre 2026');
    expect(afficherMoment(new Date('2026-04-21T19:00:00Z'))).toBe('21 avril 2026 à 15 h 00');
  });
  test('fraîcheur lisible', () => {
    const m = new Date('2026-12-02T12:00:00Z');
    expect(ilYA(new Date('2026-12-02T11:48:00Z'), m)).toBe('il y a 12 min');
    expect(ilYA(new Date('2026-12-02T09:00:00Z'), m)).toBe('il y a 3 h');
    expect(ilYA(new Date('2026-11-29T12:00:00Z'), m)).toBe('il y a 3 jours');
    expect(ilYA(new Date('2026-12-02T11:59:50Z'), m)).toBe("à l'instant");
  });
});

describe('montants', () => {
  test('lit les écritures québécoise, anglaise et numérique', () => {
    expect(lireMontant('264 071,45 $')).toBe(264071.45);
    expect(lireMontant('264\u00a0071,45\u00a0$')).toBe(264071.45);
    expect(lireMontant('$1,234,567.89')).toBe(1234567.89);
    expect(lireMontant('45300')).toBe(45300);
    expect(lireMontant(31740)).toBe(31740);
  });
  test('zéro, vide et texte donnent null : la valeur est « non précisée »', () => {
    for (const v of ['', null, undefined, 'N/D', 0, '0.00']) expect(lireMontant(v)).toBeNull();
  });
  test('affiche en dollars canadiens ou « Non précisé »', () => {
    expect(afficherMontant(264071.45)).toBe('264 071 $');
    expect(afficherMontant(null)).toBe('Non précisé');
  });
});
