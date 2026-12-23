import { describe, expect, test } from 'vitest';
import { avisSynthetique } from '../aide/avis';
import { documents, ETAT_VIDE, mettreAJour, rediger, type Etat } from '@/services/veille';
import type { AvisNormalise } from '@/sources/types';

const jour = new Date('2026-12-02T12:00:00Z');
const plus = (j: number) => new Date(jour.getTime() + j * 86_400_000);
const passe = (etat: Etat, avis: AvisNormalise[], quand = jour, suivi = {}) => mettreAJour(etat, [{ source: 'seao-donnees', statut: 'officielle', avis }], suivi, quand);
const types = (r: ReturnType<typeof passe>) => r.alertes.map((a) => `${a.type}:${a.avis.numero}`);

describe('veille sans serveur', () => {
  test('un nouvel avis de vitres est gardé et signalé une seule fois', () => {
    const un = passe(ETAT_VIDE, [avisSynthetique()]);
    expect(types(un)).toEqual(['nouveau:SYNTH-001']);
    expect(un.etat.ouverts[0]).toMatchObject({ numero: 'SYNTH-001', pertinence: 'coeur', territoire: 'dans', decision: 'etudier', verifie: true, detecteLe: jour.toISOString() });
    const deux = passe(un.etat, [avisSynthetique()], plus(1));
    expect(types(deux)).toEqual([]);
    expect(deux.etat.ouverts[0]!.detecteLe).toBe(jour.toISOString());
  });
  test('l’avis reste suivi même s’il n’est plus dans les fichiers suivants, puis sort à la fermeture', () => {
    const un = passe(ETAT_VIDE, [avisSynthetique()]);
    expect(passe(un.etat, [], plus(1)).etat.ouverts).toHaveLength(1);
    expect(passe(un.etat, [], new Date('2027-01-16T12:00:00Z')).etat.ouverts).toHaveLength(0);
  });
  test('rejeté, hors territoire ou déjà fermé : rien', () => {
    const r = passe(ETAT_VIDE, [
      avisSynthetique({ identifiantSource: 'a', titre: 'Déneigement' }),
      avisSynthetique({ identifiantSource: 'b', regions: ['Outaouais'], organisme: { nom: 'Ville de Gatineau', ville: 'Gatineau' } }),
      avisSynthetique({ identifiantSource: 'c', fermeLe: new Date('2026-11-01T15:00:00Z') }),
    ]);
    expect(r.alertes).toEqual([]);
    expect(r.etat.ouverts).toEqual([]);
  });
  test('sans preuve d’un processus public, l’avis est « à vérifier », jamais présenté comme une occasion', () => {
    const r = passe(ETAT_VIDE, [avisSynthetique({ typeProcedure: null })]);
    expect(r.etat.ouverts[0]).toMatchObject({ verifie: false, manques: ['type de procédure'] });
  });
  test('seuls les contrats que Hugo peut faire sont signalés : vitres, 4 étages ou moins', () => {
    const r = passe(ETAT_VIDE, [
      avisSynthetique({ identifiantSource: 'e', numero: 'E', organisme: { nom: 'Centre de services scolaire de Laval', ville: 'Laval' } }),
      avisSynthetique({ identifiantSource: 'h', numero: 'H', titre: 'Lavage de vitres dans des bâtiments de 4 étages et plus' }),
      avisSynthetique({ identifiantSource: 'm', numero: 'M', titre: 'Entretien ménager de la bibliothèque' }),
      avisSynthetique({ identifiantSource: 'i', numero: 'I' }),
    ]);
    expect(types(r)).toEqual(['nouveau:E', 'nouveau:I']);
    expect(Object.fromEntries(r.etat.ouverts.map((a) => [a.numero, a.rubrique]))).toEqual({ E: 'pour_toi', I: 'a_confirmer', H: 'ecarte', M: 'ecarte' });
    expect(r.etat.ouverts.find((a) => a.numero === 'H')!.motif).toContain('4 étages et plus');
    expect(r.etat.ouverts.map((a) => a.numero).slice(0, 2)).toEqual(['E', 'I']);
  });
  test('un avis écarté devient signalé si Hugo choisit de le suivre', () => {
    const un = passe(ETAT_VIDE, [avisSynthetique({ titre: 'Entretien ménager' })]);
    const cle = un.etat.ouverts[0]!.cle;
    const deux = passe(un.etat, [avisSynthetique({ titre: 'Entretien ménager', fermeLe: new Date('2027-01-22T19:00:00Z') })], plus(1), { [cle]: { decision: 'etudier' } });
    expect(types(deux)).toEqual(['report:SYNTH-001']);
  });
  test('un report de fermeture est signalé avec avant et après ; une version plus ancienne n’écrase rien', () => {
    const un = passe(ETAT_VIDE, [avisSynthetique({ versionLe: plus(-3) })]);
    const deux = passe(un.etat, [avisSynthetique({ fermeLe: new Date('2027-01-22T19:00:00Z'), versionLe: plus(1) })], plus(1));
    expect(types(deux)).toEqual(['report:SYNTH-001']);
    expect(rediger(deux.alertes, 'https://page', plus(1))!.texte).toMatch(/15 janvier 2027[^]*22 janvier 2027/);
    const trois = passe(deux.etat, [avisSynthetique({ versionLe: plus(-5) })], plus(2));
    expect(trois.alertes).toEqual([]);
    expect(trois.etat.ouverts[0]!.fermeLe).toBe('2027-01-22T19:00:00.000Z');
  });
  test('une annulation est signalée et l’avis sort de la liste', () => {
    const un = passe(ETAT_VIDE, [avisSynthetique()]);
    const deux = passe(un.etat, [avisSynthetique({ statut: 'annule' })], plus(1));
    expect(types(deux)).toEqual(['annule:SYNTH-001']);
    expect(deux.etat.ouverts).toEqual([]);
  });
  test('rappels à 14, 7, 3 et 1 jour, une fois chacun ; aucun si Hugo passe', () => {
    let etat = passe(ETAT_VIDE, [avisSynthetique()]).etat;
    const vus: string[] = [];
    for (let j = 1; j <= 44; j++) {
      const r = passe(etat, [], plus(j));
      etat = r.etat;
      vus.push(...r.alertes.map((a) => `${a.type}${a.jours}`));
    }
    expect(vus).toEqual(['rappel14', 'rappel7', 'rappel3', 'rappel1']);
    const un = passe(ETAT_VIDE, [avisSynthetique()]);
    expect(passe(un.etat, [], new Date('2027-01-14T12:00:00Z'), { [un.etat.ouverts[0]!.cle]: { decision: 'passer' } }).alertes).toEqual([]);
  });
  test('un contrat attribué va dans « À venir », avec une date estimée', () => {
    const r = passe(ETAT_VIDE, [avisSynthetique({ statut: 'attribue', fermeLe: plus(-60), attributions: [{ identifiant: 'x', fournisseur: 'F', montant: 1000, fin: new Date('2028-06-30T04:00:00Z') }] })]);
    expect(r.alertes).toEqual([]);
    expect(r.etat.contrats[0]).toMatchObject({ fin: '2028-06-30T04:00:00.000Z', fournisseurs: [{ nom: 'F', montant: 1000 }] });
    expect(r.etat.contrats[0]!.prochainDebut! < r.etat.contrats[0]!.prochainFin!).toBe(true);
  });
  test('le courriel échappe tout texte venu des sources et ne part pas s’il n’y a rien', () => {
    expect(rediger([], 'https://page', jour)).toBeNull();
    const c = rediger(passe(ETAT_VIDE, [avisSynthetique({ titre: 'Lavage de vitres <img src=x onerror=alert(1)>' })]).alertes, 'https://page', jour)!;
    expect(c.html).not.toContain('<img');
    expect(c.objet).toContain('Lavage de vitres');
    expect(c.texte).toContain('https://exemple.invalid/avis/1');
  });
});

test('relit les documents exportés par la page, un par ligne, ou un simple fichier JSON', () => {
  expect(documents('{"notice":"…","id":"veille","data":{"ouverts":[]},"version":3}\n{"id":"b","data":{"decision":"passer"},"version":1}\n')).toEqual({ veille: { ouverts: [] }, b: { decision: 'passer' } });
  expect(documents('{\n "ouverts": []\n}')).toEqual({ '': { ouverts: [] } });
  expect(documents('')).toEqual({});
  expect(() => documents('pas du JSON')).toThrow();
});
