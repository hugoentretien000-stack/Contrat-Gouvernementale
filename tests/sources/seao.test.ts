import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { seao } from '@/sources/seao';

// VRAIS échantillons : Données Québec, SEAO, fichier du 14 au 20 décembre 2026 (CC-BY 4.0, Secrétariat du Conseil du trésor).
const HEBDO = 'tests/echantillons/seao-hebdo.json';
const catalogue = async () => JSON.parse(await readFile('tests/echantillons/seao-catalogue.jsonld', 'utf8'));
const avis = async (fin: string) => (await seao.lire(HEBDO)).find((a) => a.identifiantSource.endsWith(fin))!;

describe('SEAO : lecture des avis', () => {
  it('lit tous les avis du fichier', async () => {
    expect(await seao.lire(HEBDO)).toHaveLength(10);
  });

  it('lit un avis ouvert, avec sa fermeture reportée', async () => {
    const a = await avis('20179888');
    expect(a).toMatchObject({
      identifiantSource: 'ocds-ec9k95-20179888', numero: '15-631P', titre: 'Lavage de vitres - 2 lots', statut: 'ouvert', nature: 'services',
      typeProcedure: 'Avis d’appel d’offres', codes: ['76111504'],
      organisme: { nom: 'Centre de services scolaire de Montréal / BDA', identifiant: 'OP-81374', ville: 'Montréal', codePostal: 'H1V3R9' },
    });
    expect(a.publieLe?.toISOString()).toBe('2026-10-29T14:02:01.000Z');
    expect(a.fermeLe?.toISOString()).toBe('2027-01-11T19:00:00.000Z');
    expect(a.versionLe?.toISOString()).toBe('2026-12-16T16:47:12.000Z');
    expect(a.lienOfficiel).toBe('https://seao.gouv.qc.ca/avis-resultat-recherche/consulter?ItemId=45680513-6d6e-44c6-999d-83cf4c8cca1e');
  });

  it('lit un contrat attribué, avec sa fin et son gagnant', async () => {
    const a = await avis('20178766');
    expect(a.organisme.nom).toBe('Loto-Québec');
    expect(a.statut).toBe('attribue');
    expect(a.codes).toEqual(['76111504', '76110000', '76111501']);
    expect(a.attributions).toEqual([expect.objectContaining({ identifiant: '20186099', fournisseur: 'Performance Window Cleaning', montant: 1241730 })]);
    expect(a.attributions![0]!.fin?.toISOString()).toBe('2031-04-18T05:00:00.000Z');
    expect(a.soumissionnaires).toEqual([expect.objectContaining({ nom: 'Performance Window Cleaning', gagnant: true })]);
  });

  it('lit les cinq invités, les montants déposés et le gagnant d’un appel sur invitation', async () => {
    const a = await avis('20111789');
    expect(a.typeProcedure).toBe("Contrat à la suite d'un appel d’offres sur invitation");
    expect(a.soumissionnaires).toHaveLength(5);
    expect(a.soumissionnaires!.find((s) => s.nom === 'CARRERA SERVICES')).toEqual({ nom: 'CARRERA SERVICES', neq: '2273834772', montant: 27038.19, gagnant: true });
    expect(a.soumissionnaires!.find((s) => s.nom === 'LAVAGE DE VITRES IMPECCABLE INC.')).toMatchObject({ montant: null, gagnant: false });
    expect(a.attributions![0]!.fin).toBeNull();
  });

  it('relie chaque contrat à son lot quand la soumission le permet, sans additionner les lots', async () => {
    const a = (await seao.lire(HEBDO)).find((x) => x.numero === '1421-29-539')!;
    expect(a.lots).toEqual([{ numero: '83029', titre: 'Volet 01' }, { numero: '83030', titre: 'Volet 02' }]);
    expect(a.debutContrat?.toISOString()).toBe('2021-01-15T05:00:00.000Z');
    expect(a.attributions!.map((x) => x.lot)).toEqual(['Volet 02', 'Volet 01']);
    expect(a.soumissionnaires!.find((s) => s.nom === 'Les jardins W.G. Charlebois inc.')!.montant).toBeNull();
  });

  it('distingue annulé et fermé sans contrat', async () => {
    const tous = await seao.lire(HEBDO);
    expect(tous.find((a) => a.numero.startsWith('9303-25-0301'))?.statut).toBe('annule');
    expect(tous.find((a) => a.titre.startsWith("Acquisition d'une solution unique"))?.statut).toBe('ferme');
  });

  it('refuse un format inconnu au lieu d’importer n’importe quoi', async () => {
    await expect(seao.lire('package.json')).rejects.toThrow(/format/i);
  });
});

describe('SEAO : choix des fichiers', () => {
  const lister = async (dejaTraites: string[] = [], c?: unknown) => seao.lister({ lireJson: async () => c ?? (await catalogue()), dejaTraites: new Set(dejaTraites) });

  it('prend les mois complets, puis seulement les semaines plus récentes, du plus ancien au plus récent', async () => {
    expect((await lister()).map((f) => f.nom.split('@')[0])).toEqual(['mensuel_20261001_20261031.json', 'mensuel_20261101_20261130.json', 'hebdo_20261130_20261206.json', 'hebdo_20261207_20261213.json', 'hebdo_20261214_20261220.json']);
  });

  it('ne redemande pas un fichier déjà traité', async () => {
    const tous = await lister();
    expect(await lister(tous.slice(0, 4).map((f) => f.nom))).toEqual([tous[4]]);
  });

  it('reprend un fichier republié sous le même nom', async () => {
    const tous = await lister();
    const c = await catalogue();
    const x = c['@graph'].find((n: Record<string, unknown>) => n['dct:title'] === 'hebdo_20261214_20261220.json');
    x['dct:modified']['@value'] = '2026-12-22T09:00:00';
    expect((await lister(tous.map((f) => f.nom), c)).map((f) => f.adresse)).toEqual([tous[4]!.adresse]);
  });

  it('signale un catalogue vide au lieu de croire que tout va bien', async () => {
    await expect(lister([], { '@graph': [] })).rejects.toThrow(/aucun fichier/i);
  });
});

describe('SEAO : avis publiés sans contenu', () => {
  // Vrai défaut du fichier officiel : de 2022 à mars 2024, une partie des avis n'ont ni titre ni procédure.
  it('garde les bons avis et signale les avis vides au lieu de les cacher', async () => {
    const signes: string[] = [];
    const avis = await seao.lire('tests/echantillons/seao-avis-vides.json', (m) => signes.push(m));
    expect(avis).toHaveLength(3);
    expect(signes).toEqual([expect.stringMatching(/2 avis sur 5.*sans contenu/)]);
  });
});
