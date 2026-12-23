import { afterAll, beforeAll, expect, test } from 'vitest';
import { baseDeTest } from '../aide/bd';
import { avisSynthetique } from '../aide/avis';
import { avecOrganisation } from '@/bd/connexion';
import { importer } from '@/services/importation';
import { evaluerOuverts } from '@/services/evaluation';
import { aujourdhui, aVenir, fiche, occasions, organisme, organismes } from '@/services/lecture';

let bd: Awaited<ReturnType<typeof baseDeTest>>;
let org: string;
const dans = (j: number) => new Date(Date.now() + j * 86_400_000);
beforeAll(async () => {
  bd = await baseDeTest();
  await bd.pool.query("insert into sources (id, nom, statut, acces, decision, adresse) values ('off', 'O', 'officielle', 'fichier', 'automatisee', 'https://a')");
  org = (await bd.pool.query("with o as (insert into organisations (nom) values ('H') returning id) insert into profil_entreprise (organisation_id, nom_usage) select id, 'H' from o returning organisation_id")).rows[0].organisation_id;
  const autre = (n: string, p: object) => avisSynthetique({ identifiantSource: n, numero: n, fermeLe: dans(30), organisme: { nom: `Organisme ${n}`, ville: 'Laval' }, ...p });
  await importer(bd.pool, 'off', [
    autre('1', { titre: 'Lavage de vitres été' }), autre('2', { titre: 'Lavage de vitres', typeProcedure: null }), autre('3', { titre: 'Déneigement' }),
    autre('4', { titre: 'Nettoyage extérieur', fermeLe: dans(3) }), autre('5', { titre: 'Entretien divers', description: 'avec lavage des vitres' }),
    autre('6', { titre: 'Lavage de vitres', statut: 'attribue', fermeLe: dans(-300), finContrat: dans(400), attributions: [{ identifiant: 'x', fournisseur: 'F', montant: 1000 }] }),
    autre('7', { titre: 'Entretien ménager' }), autre('8', { titre: 'Lavage de vitres de la tour' }),
  ]);
  await evaluerOuverts(bd.pool);
});
afterAll(() => bd.fermer());
const lire = <T>(fn: (c: never) => Promise<T>) => avecOrganisation(bd.pool, org, (c) => fn(c as never));
const numeros = (l: { numero: string }[]) => l.map((x) => x.numero).sort();

test('le tableau de bord ne montre que des avis publics vérifiés, pertinents et ouverts', async () => {
  const r = await lire(aujourdhui);
  expect(numeros(r.actifs)).toEqual(['1', '4']);
  expect(r.compte).toEqual({ ouverts: 2, nouveaux: 2, bientot: 1, potentiel: 2, a_verifier: 2, suivis: 0 });
});
test('chaque compteur ouvre une liste du même nombre', async () => {
  const { compte } = await lire(aujourdhui);
  for (const [vue, cle] of [['ouvertes', 'ouverts'], ['nouvelles', 'nouveaux'], ['bientot', 'bientot'], ['potentiel', 'potentiel'], ['a_verifier', 'a_verifier']] as const) {
    expect((await lire((c) => occasions(c, { vue }))).total, vue).toBe(compte[cle]);
  }
});
test('dans les occasions ouvertes, le lavage de vitres passe avant le reste, même s’il ferme plus tard', async () => {
  expect((await lire((c) => occasions(c, {}))).lignes.map((l) => l.numero)).toEqual(['1', '4']);
});
test('la recherche ignore les accents et trouve le numéro', async () => {
  expect(numeros((await lire((c) => occasions(c, { q: 'ete vitre' }))).lignes)).toEqual(['1']);
  expect(numeros((await lire((c) => occasions(c, { q: '4' }))).lignes)).toEqual(['4']);
  expect((await lire((c) => occasions(c, { q: "' or 1=1 --" }))).lignes).toHaveLength(0);
});
test('un rejet reste consultable avec son motif', async () => {
  // Déneigement, entretien ménager sans vitres, et une tour : Hugo ne fait que des vitres, 4 étages ou moins.
  expect(numeros((await lire((c) => occasions(c, { vue: 'ecartees' }))).lignes)).toEqual(['3', '7', '8']);
});
test('fiche, à venir et organismes se lisent sous le rôle restreint', async () => {
  const [l] = (await lire((c) => occasions(c, { vue: 'terminees' }))).lignes;
  const f = await lire((c) => fiche(c, l!.id));
  expect(f?.attributions[0]).toMatchObject({ fournisseur: 'F', montant: 1000 });
  expect(await lire(aVenir)).toHaveLength(1);
  const o = await lire((c) => organismes(c));
  expect(o.length).toBeGreaterThan(1);
  expect((await lire((c) => organisme(c, f!.a.organisme_id)))?.contrats).toHaveLength(1);
  expect(await lire((c) => fiche(c, 'pas-un-identifiant'))).toBeNull();
});
