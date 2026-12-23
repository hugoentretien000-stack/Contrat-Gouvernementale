import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { baseDeTest } from '../aide/bd';
import { avisSynthetique } from '../aide/avis';
import { importer } from '@/services/importation';
import { enSilence, envoyerImmediates, envoyerResume, preparerNotifications, preparerRappels } from '@/services/alertes';
import type { Message } from '@/services/courriel';

let bd: Awaited<ReturnType<typeof baseDeTest>>;
let envois: Message[];
const envoyer = async (m: Message) => void envois.push(m);
const jour = new Date('2026-12-02T15:00:00Z'); // 10 h à Montréal
const matin = new Date('2026-12-03T12:00:00Z'); // 7 h à Montréal
const nuit = new Date('2026-12-03T04:00:00Z'); // 23 h à Montréal

beforeEach(async () => {
  bd = await baseDeTest();
  envois = [];
  await bd.pool.query("insert into sources (id, nom, statut, acces, decision, adresse) values ('off', 'Officielle', 'officielle', 'fichier', 'automatisee', 'https://a')");
  await bd.pool.query("with o as (insert into organisations (nom) values ('H') returning id) insert into profil_entreprise (organisation_id, nom_usage, courriel_alertes) select id, 'H', 'hugo@exemple.invalid' from o");
});
afterEach(() => bd.fermer());

const arrivee = async (plus = {}, quand = jour) => {
  await importer(bd.pool, 'off', [avisSynthetique(plus)], quand);
  await preparerNotifications(bd.pool, quand);
};

describe('alertes immédiates', () => {
  test('un nouvel avis de vitres dans le territoire part tout de suite, une seule fois', async () => {
    await arrivee();
    await envoyerImmediates(bd.pool, envoyer, jour);
    await preparerNotifications(bd.pool, jour);
    await envoyerImmediates(bd.pool, envoyer, jour);
    expect(envois).toHaveLength(1);
    expect(envois[0]).toMatchObject({ a: 'hugo@exemple.invalid' });
    expect(envois[0]!.objet).toContain('Lavage de vitres');
    expect(envois[0]!.texte).toContain('https://exemple.invalid/avis/1');
    expect(envois[0]!.texte).toContain('15 janvier 2027');
    expect((await bd.pool.query('select alerte_le from avis')).rows[0].alerte_le).toEqual(jour);
  });
  test('pas de courriel la nuit : il part à la fin des heures silencieuses', async () => {
    await arrivee({}, nuit);
    await envoyerImmediates(bd.pool, envoyer, nuit);
    expect(envois).toHaveLength(0);
    await envoyerImmediates(bd.pool, envoyer, new Date('2026-12-03T12:05:00Z'));
    expect(envois).toHaveLength(1);
  });
  test('un avis sans preuve publique ne déclenche jamais d’alerte immédiate', async () => {
    await arrivee({ typeProcedure: null });
    await envoyerImmediates(bd.pool, envoyer, jour);
    expect(envois).toHaveLength(0);
  });
  test('hors territoire, rejeté ou déjà fermé : aucune alerte', async () => {
    await arrivee({ identifiantSource: 'h', numero: 'h', regions: ['Outaouais'], organisme: { nom: 'Ville de Gatineau', ville: 'Gatineau' } });
    await arrivee({ identifiantSource: 'r', numero: 'r', titre: 'Déneigement' });
    await arrivee({ identifiantSource: 'f', numero: 'f', fermeLe: new Date('2026-11-01T15:00:00Z') });
    expect((await bd.pool.query('select count(*)::int n from notifications')).rows[0].n).toBe(0);
  });
  test('première importation de l’historique : les changements passés n’envoient rien', async () => {
    const vieux = { identifiantSource: 'v', numero: 'v', statut: 'attribue' as const, publieLe: new Date('2024-01-01T15:00:00Z') };
    await importer(bd.pool, 'off', [avisSynthetique({ ...vieux, fermeLe: new Date('2024-02-01T19:00:00Z') })], jour);
    await importer(bd.pool, 'off', [avisSynthetique({ ...vieux, fermeLe: new Date('2024-02-15T19:00:00Z') })], jour);
    // Un avis encore ouvert, déjà reporté une fois avant notre première alerte : un seul courriel, avec la bonne date.
    await importer(bd.pool, 'off', [avisSynthetique({ fermeLe: new Date('2027-01-05T19:00:00Z') })], jour);
    await importer(bd.pool, 'off', [avisSynthetique()], jour);
    await preparerNotifications(bd.pool, jour);
    expect((await bd.pool.query('select type from notifications')).rows).toEqual([{ type: 'nouveau' }]);
  });
  test('si l’envoi échoue, l’alerte reste en attente et l’erreur est visible', async () => {
    await arrivee();
    await expect(envoyerImmediates(bd.pool, async () => { throw new Error('SMTP en panne'); }, jour)).rejects.toThrow('SMTP');
    expect((await bd.pool.query('select envoyee_le, erreur from notifications')).rows).toEqual([{ envoyee_le: null, erreur: 'SMTP en panne' }]);
    await envoyerImmediates(bd.pool, envoyer, jour);
    expect(envois).toHaveLength(1);
  });
  test('un report de date déclenche une alerte prioritaire avec avant et après', async () => {
    await arrivee();
    await envoyerImmediates(bd.pool, envoyer, jour);
    await arrivee({ fermeLe: new Date('2027-01-22T19:00:00Z') });
    await envoyerImmediates(bd.pool, envoyer, jour);
    expect(envois).toHaveLength(2);
    expect(envois[1]!.texte).toMatch(/15 janvier 2027[^]*22 janvier 2027/);
  });
});

describe('heures silencieuses', () => {
  test.each([[23, 21, 7, true], [6, 21, 7, true], [7, 21, 7, false], [13, 12, 14, true], [15, 12, 14, false], [3, 0, 0, false], [22, 22, 22, false]])('à %i h, silence de %i à %i : %s', (h, d, f, r) => expect(enSilence(h, d, f)).toBe(r));
});

describe('résumé du matin', () => {
  test('regroupe les avis moins urgents', async () => {
    await arrivee({ identifiantSource: '1', numero: '1', titre: 'Nettoyage de gouttières' });
    await arrivee({ identifiantSource: '2', numero: '2', titre: 'Nettoyage extérieur', organisme: { nom: 'Autre organisme', ville: 'Laval' } });
    await envoyerImmediates(bd.pool, envoyer, jour);
    expect(envois).toHaveLength(0);
    await envoyerResume(bd.pool, envoyer, jour);
    expect(envois).toHaveLength(0); // 10 h : ce n'est pas l'heure du résumé
    await envoyerResume(bd.pool, envoyer, matin);
    expect(envois).toHaveLength(1);
    expect(envois[0]!.texte).toMatch(/Nettoyage de gouttières[^]*Nettoyage extérieur|Nettoyage extérieur[^]*Nettoyage de gouttières/);
  });
  test('entretien ménager sans vitres ou bâtiment trop haut : aucun message', async () => {
    await arrivee({ identifiantSource: '1', numero: '1', titre: 'Entretien ménager' });
    await arrivee({ identifiantSource: '2', numero: '2', titre: 'Lavage de vitres, bâtiments de 4 étages et plus' });
    expect((await bd.pool.query('select count(*)::int n from notifications')).rows[0].n).toBe(0);
  });
  test("rien d'utile : aucun message", async () => {
    await envoyerResume(bd.pool, envoyer, matin);
    expect(envois).toHaveLength(0);
  });
});

describe('rappels avant fermeture', () => {
  test('14, 7, 3 et 1 jour avant, sans doublon', async () => {
    await arrivee();
    const cles = async () => (await bd.pool.query("select cle from notifications where type = 'rappel' order by cree_le")).rows.length;
    for (const d of ['2027-01-01', '2027-01-01', '2027-01-02', '2027-01-08', '2027-01-12', '2027-01-14']) await preparerRappels(bd.pool, new Date(`${d}T15:00:00Z`));
    expect(await cles()).toBe(4);
  });
  test('aucun rappel pour un avis que Hugo a écarté', async () => {
    await arrivee();
    await bd.pool.query("insert into suivis_avis (organisation_id, avis_id, decision) select o.id, a.id, 'passer' from organisations o, avis a");
    await preparerRappels(bd.pool, new Date('2027-01-08T15:00:00Z'));
    expect((await bd.pool.query("select count(*)::int n from notifications where type = 'rappel'")).rows[0].n).toBe(0);
  });
});
