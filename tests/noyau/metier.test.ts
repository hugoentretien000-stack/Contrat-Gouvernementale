import { describe, expect, test } from 'vitest';
import { verifierPortee } from '@/noyau/portee';
import { situer } from '@/noyau/territoire';
import { sontDoublons } from '@/noyau/doublons';
import { calculerFins, fenetreProchainAppel } from '@/noyau/renouvellement';
import { calculerScore, POIDS_INITIAUX } from '@/noyau/score';

describe('portée publique', () => {
  const base = { organisme: 'Ville de Laval', lienOfficiel: 'https://seao.gouv.qc.ca/avis/1', typeProcedure: "Appel d'offres public", sourceStatut: 'officielle' as const };
  test('lien officiel et procédure : vérifié', () => {
    expect(verifierPortee(base)).toEqual({ verifie: true, manques: [] });
  });
  test('sans lien officiel : à vérifier', () => {
    const r = verifierPortee({ ...base, lienOfficiel: null });
    expect(r.verifie).toBe(false);
    expect(r.manques).toContain('lien officiel');
  });
  test('sans type de procédure : à vérifier', () => {
    expect(verifierPortee({ ...base, typeProcedure: ' ' }).manques).toContain('type de procédure');
  });
  test("un agrégateur privé ne sert jamais de preuve", () => {
    expect(verifierPortee({ ...base, sourceStatut: 'secondaire' }).verifie).toBe(false);
  });
  test('un lien non https est refusé', () => {
    expect(verifierPortee({ ...base, lienOfficiel: 'javascript:alert(1)' }).verifie).toBe(false);
  });
});

describe('territoire', () => {
  test.each([
    [{ codePostal: 'H7V 1A1' }, 'laval'],
    [{ ville: 'Montréal' }, 'montreal'],
    [{ codePostal: 'h2x 1y4' }, 'montreal'],
    [{ ville: 'Blainville' }, 'laurentides'],
    [{ ville: 'SAINT-JÉRÔME' }, 'laurentides'],
    [{ ville: 'Terrebonne' }, 'lanaudiere'],
    [{ ville: 'Joliette' }, 'lanaudiere'],
    [{ texte: 'Office municipal d’habitation de Laval' }, 'laval'],
    [{ regions: ['Laurentides'] }, 'laurentides'],
  ])('%o est dans le territoire', (lieu, zone) => {
    expect(situer(lieu)).toMatchObject({ statut: 'dans', zone });
  });
  test('Longueuil est en périphérie', () => expect(situer({ ville: 'Longueuil' }).statut).toBe('peripherie'));
  test('Québec est hors territoire', () => expect(situer({ ville: 'Québec', codePostal: 'G1R 4S9' }).statut).toBe('hors'));
  test('sans information : inconnu, pas « hors »', () => expect(situer({}).statut).toBe('inconnu'));
  test("« Mont-Laurier » ne se confond pas avec « Laval » ni « Montréal »", () => expect(situer({ ville: 'Mont-Laurier' }).zone).toBe('laurentides'));
  test('un acheteur de Québec avec des travaux à Laval est dans le territoire', () => {
    expect(situer({ codePostal: 'G1R 4S9', regions: ['Laval'] }).statut).toBe('dans');
  });
});

describe('doublons', () => {
  const a = { numero: '20127774', organisme: 'Société québécoise du cannabis', titre: 'Entretien ménager des succursales', fermeture: new Date('2026-04-21T19:00:00Z') };
  test('même numéro officiel', () => expect(sontDoublons(a, { ...a, titre: 'Janitorial' })).toBe(true));
  test('numéros différents mais même organisme, titre proche et même fermeture', () => {
    expect(sontDoublons(a, { ...a, numero: 'cb-1', titre: 'Entretien ménager - succursales' })).toBe(true);
  });
  test("un petit numéro interne identique chez deux organismes n'est pas un doublon", () => {
    expect(sontDoublons({ ...a, numero: '2026-01' }, { ...a, numero: '2026-01', organisme: 'Ville de Joliette', titre: 'Déneigement' })).toBe(false);
  });
  test('le numéro de référence du SEAO est unique, même si les noms sont traduits', () => {
    expect(sontDoublons(a, { ...a, organisme: 'Quebec Cannabis Corporation', titre: 'Janitorial' })).toBe(true);
  });
  test('organisme différent', () => expect(sontDoublons(a, { ...a, numero: 'x', organisme: 'Ville de Laval' })).toBe(false));
  test('fermeture à un autre moment : deux avis distincts', () => {
    expect(sontDoublons(a, { ...a, numero: 'x', fermeture: new Date('2027-04-21T19:00:00Z') })).toBe(false);
  });
});

describe('renouvellements', () => {
  test('trois ans fermes et deux options d’un an', () => {
    const f = calculerFins({ debut: new Date('2024-09-01T04:00:00Z'), dureeMois: 36, options: [12, 12] });
    expect(f.finFerme?.toISOString().slice(0, 10)).toBe('2027-09-01');
    expect(f.finMaximale?.toISOString().slice(0, 10)).toBe('2029-09-01');
  });
  test('une fin publiée a priorité sur le calcul', () => {
    const f = calculerFins({ debut: new Date('2025-01-01T05:00:00Z'), fin: new Date('2027-12-31T05:00:00Z'), dureeMois: 12, options: [] });
    expect(f.finFerme?.toISOString().slice(0, 10)).toBe('2027-12-31');
  });
  test('sans durée ni fin : rien n’est estimé', () => {
    expect(calculerFins({ debut: new Date('2025-01-01T05:00:00Z'), options: [] })).toEqual({ finFerme: null, finMaximale: null });
  });
  test('la fenêtre du prochain appel précède la fin de 2 à 6 mois par défaut, confiance faible', () => {
    const p = fenetreProchainAppel({ finFerme: new Date('2027-09-01T04:00:00Z'), avancesPassees: [] });
    expect(p).toMatchObject({ statut: 'estime', confiance: 'faible' });
    expect(p?.debut.toISOString().slice(0, 7)).toBe('2027-03');
    expect(p?.fin.toISOString().slice(0, 7)).toBe('2027-07');
  });
  test("les cycles passés du même organisme resserrent la fenêtre", () => {
    const p = fenetreProchainAppel({ finFerme: new Date('2027-09-01T04:00:00Z'), avancesPassees: [90, 100, 95] });
    expect(p?.confiance).toBe('moyenne');
    expect(p?.methode).toMatch(/3 cycles/);
  });
});

describe('score', () => {
  test('les poids initiaux totalisent 100', () => {
    expect(Object.values(POIDS_INITIAUX).reduce((a, b) => a + b, 0)).toBe(100);
  });
  test('tout parfait donne 100 avec confiance 100', () => {
    const notes = Object.fromEntries(Object.keys(POIDS_INITIAUX).map((k) => [k, { note: 1, raison: 'ok' }])) as never;
    expect(calculerScore(notes)).toMatchObject({ score: 100, confiance: 100 });
  });
  test('une donnée manquante baisse la confiance, pas le score', () => {
    const r = calculerScore({ service: { note: 1, raison: 'Lavage de vitres' }, distance: { note: 1, raison: 'Laval' } });
    expect(r.score).toBe(100);
    expect(r.confiance).toBe(40);
    expect(r.details.find((d) => d.critere === 'valeur')?.raison).toBe('Non précisé');
  });
  test('sans aucune donnée : pas de score', () => {
    expect(calculerScore({}).score).toBeNull();
  });
});
