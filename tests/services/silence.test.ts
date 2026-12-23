import { afterAll, beforeAll, expect, test } from 'vitest';
import { baseDeTest } from '../aide/bd';
import { avisSynthetique } from '../aide/avis';
import { importer } from '@/services/importation';
import { etatSources, parametresEnVigueur } from '@/services/surveillance';

let bd: Awaited<ReturnType<typeof baseDeTest>>;
beforeAll(async () => {
  bd = await baseDeTest();
  await bd.pool.query(`insert into sources (id, nom, statut, acces, decision, adresse, silence_apres_heures) values
    ('ok', 'ok', 'officielle', 'fichier', 'automatisee', 'https://a', 24), ('muette', 'muette', 'officielle', 'fichier', 'automatisee', 'https://a', 24),
    ('panne', 'panne', 'officielle', 'fichier', 'automatisee', 'https://a', 24), ('jamais', 'jamais', 'officielle', 'fichier', 'automatisee', 'https://a', 24)`);
  await bd.pool.query(`insert into executions_source (source_id, debut, fin, etat, nouveaux, erreur) values
    ('ok', '2026-12-02 14:00Z', '2026-12-02 14:01Z', 'reussie', 3, null),
    ('muette', '2026-11-28 14:00Z', '2026-11-28 14:01Z', 'reussie', 3, null), ('muette', '2026-12-02 14:00Z', '2026-12-02 14:01Z', 'inchangee', 0, null),
    ('panne', '2026-12-02 13:00Z', '2026-12-02 13:01Z', 'reussie', 3, null), ('panne', '2026-12-02 14:00Z', '2026-12-02 14:01Z', 'echec', 0, 'HTTP 500')`);
});
afterAll(() => bd.fermer());

test('distingue une source saine, muette, en panne et jamais vérifiée', async () => {
  const e = await etatSources(bd.pool, new Date('2026-12-02T15:00:00Z'));
  expect(Object.fromEntries(e.map((s) => [s.id, s.sante]))).toEqual({ ok: 'saine', muette: 'muette', panne: 'panne', jamais: 'jamais_verifiee' });
});

test('l’avertissement de la dernière lecture qui a rapporté des avis reste visible', async () => {
  await bd.pool.query("update executions_source set avertissement = 'semaine 48 : 3 avis sans contenu' where source_id = 'muette' and nouveaux = 3");
  const e = await etatSources(bd.pool, new Date('2026-12-02T15:00:00Z'));
  expect(e.find((s) => s.id === 'muette')?.avertissement).toBe('semaine 48 : 3 avis sans contenu');
  expect(e.find((s) => s.id === 'ok')?.avertissement).toBeNull();
});

test('un seuil hors de ses dates disparaît, et un taux jamais confirmé reste signalé « à vérifier »', async () => {
  const en2026 = await parametresEnVigueur(bd.pool, '2026-12-23');
  expect(en2026.find((p) => p.code === 'seuil_aop_services_reseaux')).toMatchObject({ valeur: 139000, valideAu: '2027-12-31', aVerifier: false });
  expect(en2026.find((p) => p.code === 'salaire_decret_classe_c')).toMatchObject({ aVerifier: true });
  const en2028 = await parametresEnVigueur(bd.pool, '2028-01-01');
  expect(en2028.map((p) => p.code)).not.toContain('seuil_aop_services_reseaux');
});

test('le délai mesuré ignore l’historique rattrapé à la première lecture', async () => {
  const arrive = (n: string, publie: string, detecte: string) => importer(bd.pool, 'ok', [avisSynthetique({ identifiantSource: n, numero: n, publieLe: new Date(publie) })], new Date(detecte));
  await arrive('vieux', '2026-11-15T14:00:00Z', '2026-12-02T14:01:00Z');
  await arrive('neuf', '2026-12-03T14:00:00Z', '2026-12-03T20:00:00Z');
  const e = await etatSources(bd.pool, new Date('2026-12-04T15:00:00Z'));
  expect(e.find((s) => s.id === 'ok')?.delaiMedianHeures).toBe(6);
});
