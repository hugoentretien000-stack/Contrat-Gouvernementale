import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { classer } from '@/noyau/filtre';

interface Annote { titre: string; lots?: string[]; codes: string[]; nature: 'services' | 'travaux' | 'biens' | null; attendu: string; jeu: string }
const { avis } = JSON.parse(readFileSync('tests/echantillons/avis-annotes.json', 'utf8')) as { avis: Annote[] };

function mesurer(jeu: Annote[]) {
  const r = jeu.map((a) => ({ a, p: classer(a) }));
  const vitres = r.filter((x) => x.a.attendu === 'vitres' || x.a.attendu === 'menager_vitres');
  const prioritaires = r.filter((x) => x.p.pertinence === 'coeur');
  return {
    rappel: vitres.filter((x) => x.p.pertinence === 'coeur' || x.p.pertinence === 'a_verifier' || x.p.voletVitres).length / vitres.length,
    precision: prioritaires.filter((x) => x.a.attendu === 'vitres').length / prioritaires.length,
    manques: vitres.filter((x) => x.p.pertinence === 'rejete').map((x) => x.a.titre),
    nVitres: vitres.length,
  };
}

// Section 20 du mandat : rappel ≥ 98 %, précision des alertes prioritaires ≥ 85 %, au moins 100 avis réels annotés.
describe('évaluation du filtre sur des avis réels', () => {
  test('le jeu est assez grand et contient des faux positifs difficiles', () => {
    expect(avis.length).toBeGreaterThanOrEqual(100);
    expect(avis.filter((a) => a.attendu === 'autre').length).toBeGreaterThanOrEqual(40);
  });
  test.each(['reglage', 'temoin'])('jeu « %s » : rappel et précision', (jeu) => {
    const m = mesurer(avis.filter((a) => a.jeu === jeu));
    expect(m.manques).toEqual([]);
    expect(m.rappel).toBeGreaterThanOrEqual(0.98);
    expect(m.precision).toBeGreaterThanOrEqual(0.85);
  });
  test('un avis ambigu n’est jamais perdu', () => {
    for (const a of avis.filter((x) => x.attendu === 'ambigu')) expect(classer(a).pertinence).toBe('a_verifier');
  });
});
