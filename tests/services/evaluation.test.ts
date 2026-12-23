import { expect, test } from 'vitest';
import { evaluer } from '@/services/evaluation';

const m = new Date('2026-12-02T15:00:00Z');
const base = { pertinence: 'coeur' as const, voletVitres: false, zone: 'laval' as const, statutTerritoire: 'dans' as const, valeur: null, dureeMois: null, fermeLe: new Date('2027-01-15T19:00:00Z'), soumissionnairesPasses: null };

test('avis de vitres à Laval, temps suffisant : à étudier, jamais « répondre » sans exigences connues', () => {
  const e = evaluer(base, m);
  expect(e.decision).toBe('etudier');
  expect(e.admissibilite).toBe('information_manquante');
  expect(e.score.score).toBe(100);
  expect(e.score.confiance).toBeLessThan(60);
  expect(e.raisons).toHaveLength(3);
  expect(e.risque).toMatch(/exigences/i);
});
test('fermeture demain : passer', () => expect(evaluer({ ...base, fermeLe: new Date('2026-12-03T19:00:00Z') }, m).decision).toBe('passer'));
test('en périphérie : surveiller', () => expect(evaluer({ ...base, zone: 'peripherie', statutTerritoire: 'peripherie' }, m).decision).toBe('surveiller'));
test('ménage sans volet de vitres : surveiller ; avec volet : à étudier', () => {
  expect(evaluer({ ...base, pertinence: 'secondaire' }, m).decision).toBe('surveiller');
  expect(evaluer({ ...base, pertinence: 'secondaire', voletVitres: true }, m).decision).toBe('etudier');
});
test('peu de soumissionnaires dans le passé améliore le score de concurrence', () => {
  const pts = (n: number) => evaluer({ ...base, soumissionnairesPasses: n }, m).score.details.find((d) => d.critere === 'concurrence')!.points!;
  expect(pts(1)).toBeGreaterThan(pts(6));
});
test('aucune probabilité de gagner n’est affichée', () => expect(JSON.stringify(evaluer(base, m))).not.toMatch(/probabilité|chance/i));
