import { beforeEach, afterEach, describe, expect, test } from 'vitest';
import { baseDeTest } from '../aide/bd';
import { avisSynthetique } from '../aide/avis';
import { importer, reclasser } from '@/services/importation';

let bd: Awaited<ReturnType<typeof baseDeTest>>;
const maintenant = new Date('2026-12-02T15:00:00Z');
beforeEach(async () => {
  bd = await baseDeTest();
  await bd.pool.query(`insert into sources (id, nom, statut, acces, decision, adresse) values
    ('off', 'Officielle', 'officielle', 'fichier', 'automatisee', 'https://a'),
    ('rel', 'Relais', 'relais_officiel', 'fichier', 'automatisee', 'https://b')`);
});
afterEach(() => bd.fermer());
const tous = async () => (await bd.pool.query('select * from avis order by source_id, identifiant_source')).rows;

describe('importation', () => {
  test('un avis pertinent est classé, situé et vérifié', async () => {
    const r = await importer(bd.pool, 'off', [avisSynthetique()], maintenant);
    expect(r).toMatchObject({ lus: 1, nouveaux: 1, modifies: 0, retenus: 1 });
    expect((await tous())[0]).toMatchObject({ pertinence: 'coeur', zone: 'laval', statut_territoire: 'dans', processus_public_verifie: true, detecte_le: maintenant });
  });
  test('réimporter la même chose ne change rien', async () => {
    await importer(bd.pool, 'off', [avisSynthetique()], maintenant);
    const r = await importer(bd.pool, 'off', [avisSynthetique()], new Date('2026-12-09T15:00:00Z'));
    expect(r).toMatchObject({ nouveaux: 0, modifies: 0 });
    expect((await bd.pool.query('select count(*)::int n from versions_avis')).rows[0].n).toBe(0);
    expect((await tous())[0].detecte_le).toEqual(maintenant);
  });
  test('le même avis en double dans un seul fichier ne crée qu’une fiche', async () => {
    await importer(bd.pool, 'off', [avisSynthetique(), avisSynthetique()], maintenant);
    expect(await tous()).toHaveLength(1);
  });
  test('un report de fermeture garde l’avant et l’après et est important', async () => {
    await importer(bd.pool, 'off', [avisSynthetique()], maintenant);
    await importer(bd.pool, 'off', [avisSynthetique({ fermeLe: new Date('2027-01-22T19:00:00Z') })], maintenant);
    const v = (await bd.pool.query('select changements, important from versions_avis')).rows;
    expect(v).toEqual([{ important: true, changements: { ferme_le: { avant: '2027-01-15T19:00:00.000Z', apres: '2027-01-22T19:00:00.000Z' } } }]);
  });
  test('sans type de procédure : pas de vérification publique', async () => {
    await importer(bd.pool, 'off', [avisSynthetique({ typeProcedure: null })], maintenant);
    expect((await tous())[0]).toMatchObject({ processus_public_verifie: false, preuve_manques: ['type de procédure'] });
  });
  test('un avis présent dans deux sources donne une seule fiche visible', async () => {
    await importer(bd.pool, 'off', [avisSynthetique()], maintenant);
    await importer(bd.pool, 'rel', [avisSynthetique({ identifiantSource: 'r-9', numero: 'REL-9', titre: 'Lavage de vitres synthétique' })], maintenant);
    const [a, b] = await tous();
    expect(a.doublon_de).toBeNull();
    expect(b.doublon_de).toBe(a.id);
  });
  test('un avis rejeté est conservé avec son motif', async () => {
    const r = await importer(bd.pool, 'off', [avisSynthetique({ titre: 'Remplacement de fenêtres' })], maintenant);
    expect(r.retenus).toBe(0);
    expect((await tous())[0].motifs[0]).toMatch(/Faux positif/);
  });
  test("une attribution complète l'avis et prévoit le renouvellement", async () => {
    await importer(bd.pool, 'off', [avisSynthetique()], maintenant);
    await importer(bd.pool, 'off', [avisSynthetique({
      statut: 'attribue', debutContrat: new Date('2027-03-01T05:00:00Z'), finContrat: new Date('2030-02-28T05:00:00Z'),
      attributions: [{ identifiant: 'a1', fournisseur: 'Fournisseur synthétique', montant: 31740 }],
      soumissionnaires: [{ nom: 'Fournisseur synthétique', montant: 31740, gagnant: true }],
    })], maintenant);
    expect((await tous())[0].statut).toBe('attribue');
    expect((await bd.pool.query('select fournisseur, montant from attributions')).rows).toEqual([{ fournisseur: 'Fournisseur synthétique', montant: 31740 }]);
    const p = (await bd.pool.query('select * from previsions_renouvellement')).rows[0];
    expect(p).toMatchObject({ statut: 'estime', confiance: 'faible' });
    expect(p.fin_ferme.toISOString().slice(0, 10)).toBe('2030-02-28');
  });
  test("un avis incomplet publié plus tard n'efface pas une donnée connue", async () => {
    await importer(bd.pool, 'off', [avisSynthetique({ description: 'Détails' })], maintenant);
    await importer(bd.pool, 'off', [avisSynthetique({ statut: 'attribue', description: null, fermeLe: null })], maintenant);
    expect((await tous())[0]).toMatchObject({ description: 'Détails', statut: 'attribue', ferme_le: new Date('2027-01-15T19:00:00Z') });
  });
  test("relire un vieux fichier après un récent ne ramène pas l'ancienne date", async () => {
    const v = (j: string) => new Date(`2026-12-${j}T12:00:00Z`);
    await importer(bd.pool, 'off', [avisSynthetique({ versionLe: v('10'), fermeLe: new Date('2027-01-22T19:00:00Z') })], maintenant);
    const r = await importer(bd.pool, 'off', [avisSynthetique({ versionLe: v('01') })], maintenant);
    expect(r.modifies).toBe(0);
    expect((await tous())[0].ferme_le).toEqual(new Date('2027-01-22T19:00:00Z'));
  });
  test('un nouveau document (addenda) est un changement important', async () => {
    const doc = (n: number) => ({ titre: `Document ${n}`, adresse: `https://exemple.invalid/d${n}` });
    await importer(bd.pool, 'off', [avisSynthetique({ documents: [doc(1)] })], maintenant);
    await importer(bd.pool, 'off', [avisSynthetique({ documents: [doc(1), doc(2)] })], maintenant);
    const v = (await bd.pool.query('select changements, important from versions_avis')).rows;
    expect(v).toEqual([{ important: true, changements: { documents: { avant: null, apres: 'Document 2' } } }]);
  });
  test('un vieux contrat rejeté est daté par son attribution quand l’avis n’a pas de date', async () => {
    const b = await importer(bd.pool, 'off', [avisSynthetique({ identifiantSource: 'vieux-contrat', titre: 'Pavage (synthétique)', statut: 'attribue', publieLe: null, fermeLe: null, attributions: [{ identifiant: 'C1', attribueLe: new Date('2023-02-01T05:00:00Z') }] })], maintenant);
    expect(b).toMatchObject({ lus: 1, nouveaux: 0 });
  });
  test('les vieux avis rejetés de l’historique ne sont pas conservés', async () => {
    await importer(bd.pool, 'off', [avisSynthetique({ titre: 'Déneigement', publieLe: new Date('2022-01-01T15:00:00Z'), fermeLe: new Date('2022-02-01T15:00:00Z') })], maintenant);
    expect(await tous()).toHaveLength(0);
  });
  test("un titre piégé est traité comme du simple texte", async () => {
    await importer(bd.pool, 'off', [avisSynthetique({ titre: "Lavage de vitres'); drop table avis; -- <script>" })], maintenant);
    expect((await tous())[0].titre).toContain('drop table');
  });
});

test('quand le filtre change, les avis déjà en base sont reclassés sans relire la source', async () => {
  await importer(bd.pool, 'off', [avisSynthetique(), avisSynthetique({ identifiantSource: '2', numero: '2', titre: 'Entretien ménager', lots: [{ numero: '1', titre: 'Lavage de vitres' }] })], maintenant);
  await bd.pool.query("update avis set version_filtre = 0, pertinence = 'rejete', motifs = '{}'");
  expect(await reclasser(bd.pool)).toBe(2);
  expect((await tous()).map((a) => a.pertinence)).toEqual(['coeur', 'coeur']);
  expect((await tous())[0].detecte_le).toEqual(maintenant);
  expect(await reclasser(bd.pool)).toBe(0);
});

test('le SEAO republie un contrat sous un nouveau numéro : il remplace l’ancien, sans compter deux fois le montant', async () => {
  // Cas réel : Santé Québec Laval, 2024-0608-AO, puis Ville de Mont-Royal, SMP-2024-20.
  const contrat = (versionLe: string, attributions: { identifiant: string; fournisseur: string; montant: number }[]) => avisSynthetique({ statut: 'attribue', versionLe: new Date(versionLe), attributions });
  await importer(bd.pool, 'off', [contrat('2024-04-22T12:00:00Z', [{ identifiant: '3263395', fournisseur: 'F', montant: 82422.42 }])], maintenant);
  await importer(bd.pool, 'off', [contrat('2025-04-03T12:00:00Z', [{ identifiant: '701843', fournisseur: 'F', montant: 82422.42 }])], maintenant);
  const lire = async () => (await bd.pool.query('select identifiant, montant from attributions')).rows;
  expect(await lire()).toEqual([{ identifiant: '701843', montant: 82422.42 }]);
  // Une version plus ancienne, relue plus tard, ne ramène pas l'ancien contrat.
  await importer(bd.pool, 'off', [contrat('2024-04-22T12:00:00Z', [{ identifiant: '3263395', fournisseur: 'F', montant: 82422.42 }])], maintenant);
  expect(await lire()).toEqual([{ identifiant: '701843', montant: 82422.42 }]);
});

test('chaque avis dit si le bâtiment convient à Hugo, et un changement de règle s’applique aux anciens', async () => {
  await importer(bd.pool, 'off', [avisSynthetique({ titre: 'Lavage de vitres de l’école' }), avisSynthetique({ identifiantSource: '2', numero: '2', titre: 'Lavage de vitres de la tour' })], maintenant);
  const lire = async () => (await tous()).map((a) => a.batiment).sort();
  expect(await lire()).toEqual(['convient', 'trop_haut']);
  await bd.pool.query("update avis set version_filtre = 0, batiment = 'a_confirmer'");
  await reclasser(bd.pool);
  expect(await lire()).toEqual(['convient', 'trop_haut']);
});
