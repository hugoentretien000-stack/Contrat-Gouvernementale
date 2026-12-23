import { describe, expect, it } from 'vitest';
import { classer } from '@/noyau/filtre';
import { situer } from '@/noyau/territoire';
import { achatscanada } from '@/sources/achatscanada';

// VRAIES lignes des fichiers ouverts d'AchatsCanada du 22 décembre 2026. Les coordonnées de personnes ont été retirées.
const ouverts = () => achatscanada.lire('tests/echantillons/achatscanada-ouverts.csv');
const attributions = () => achatscanada.lire('tests/echantillons/achatscanada-attributions.csv');

describe('AchatsCanada : avis ouverts', () => {
  it('lit un avis, avec son heure de fermeture à l’heure de l’Est', async () => {
    const [edc] = await ouverts();
    expect(edc).toMatchObject({ identifiantSource: '22-EIS-750-4-14', statut: 'ouvert', nature: 'services', typeProcedure: 'Concurrentielle - Traditionnelle', lienOfficiel: 'https://www.merx.com/public/solicitations/4221406625/abstract?language=FR' });
    expect(edc!.fermeLe?.toISOString()).toBe('2027-01-04T18:00:00.000Z');
    expect(edc!.description).not.toContain('&rsquo;');
  });

  it('donne le lien de l’avis sur AchatsCanada quand aucun autre n’est fourni', async () => {
    const mdn = (await ouverts()).find((a) => a.identifiantSource === 'W1985-26B068')!;
    expect(mdn.lienOfficiel).toBe('https://canadabuys.canada.ca/fr/occasions-de-marche/appels-d-offres/cb-362-42341382');
    expect(mdn.typeProcedure).toMatch(/^Demande de proposition/);
    expect(mdn.codes).toEqual(['26121500', '26121600', '39121400']);
    expect(mdn.nature).toBe('biens');
    expect(mdn.documents!.length).toBeGreaterThan(0);
    expect(situer({ regions: mdn.regions }).zone).toBe('montreal');
  });

  it('ne place pas au hasard un avis qui vise tout le Québec ou tout le Canada', async () => {
    const m = (await ouverts()).find((a) => a.identifiantSource === 'EVC01-202003/C')!;
    expect(m.regions).not.toContain('Québec (sauf RCN)');
    expect(m.organisme.ville).toBeNull();
  });
});

describe('AchatsCanada : contrats attribués', () => {
  it('lit le gagnant, le montant total et les dates du contrat', async () => {
    const v = (await attributions()).find((a) => a.identifiantSource === 'WS5449379502')!;
    expect(v.statut).toBe('attribue');
    expect(v.attributions).toEqual([expect.objectContaining({ identifiant: 'CW2429401', fournisseur: 'Groupe Multi-Services Galipeau', montant: 567418.2 })]);
    expect(v.attributions![0]!.fin?.toISOString()).toBe('2028-04-30T04:00:00.000Z');
    expect(classer({ titre: v.titre, description: v.description, codes: v.codes, nature: v.nature }).pertinence).toBe('coeur');
    expect(situer({ regions: v.regions, texte: v.titre }).statut).toBe('hors');
  });

  it('réunit les contrats d’un même appel', async () => {
    const v = (await attributions()).filter((a) => a.identifiantSource === 'W8486-270956/SV');
    expect(v).toHaveLength(1);
    expect(v[0]!.attributions).toHaveLength(3);
  });

  it('reconnaît un contrat annulé', async () => {
    expect((await attributions()).find((a) => a.identifiantSource === 'PRCP0003124')!.statut).toBe('annule');
  });

  it('refuse un fichier dont les colonnes ont changé', async () => {
    await expect(achatscanada.lire('AGENTS.md')).rejects.toThrow(/format/i);
  });

  it('échoue tout de suite si le fichier est absent, au lieu de bloquer', async () => {
    await expect(achatscanada.lire('absent.csv')).rejects.toThrow(/ENOENT/);
  }, 3000);
});

describe('AchatsCanada : choix des fichiers', () => {
  const lister = (dejaTraites: string[] = []) => achatscanada.lister({ lireJson: async () => { throw new Error('inutile'); }, dejaTraites: new Set(dejaTraites) });

  it('visite les avis chaque fois, et le gros fichier d’attributions une fois par semaine', async () => {
    const noms = (await lister()).map((f) => f.nom);
    expect(noms).toHaveLength(3);
    expect(noms[2]).toMatch(/^attributions@\d{4}-S\d\d$/);
    expect((await lister(noms)).map((f) => f.nom)).toEqual(noms.slice(0, 2));
  });
});
