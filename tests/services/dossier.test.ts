import { afterEach, beforeEach, expect, test } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { baseDeTest } from '../aide/bd';
import { FAITS_INITIAUX, preparerDossier } from '@/services/dossier';

let bd: Awaited<ReturnType<typeof baseDeTest>>;
let racine: string;
let org: string;
beforeEach(async () => {
  bd = await baseDeTest();
  racine = await mkdtemp(join(tmpdir(), 'dossier-'));
  org = (await bd.pool.query("insert into organisations (nom) values ('H') returning id")).rows[0].id;
});
afterEach(async () => { await bd.fermer(); await rm(racine, { recursive: true, force: true }); });
const valeurs = async () => Object.fromEntries((await bd.pool.query('select code, valeur from faits_entreprise')).rows.map((r) => [r.code, r.valeur]));

test('le code public ne contient aucun renseignement sur l’entreprise : tout est « À FOURNIR »', async () => {
  expect(FAITS_INITIAUX.filter((f) => 'valeur' in f)).toEqual([]);
  await preparerDossier(bd.pool, org, racine);
  expect(Object.values(await valeurs()).every((v) => v === null)).toBe(true);
});
test('les valeurs connues viennent du dossier privé, hors de Git', async () => {
  await mkdir(join(racine, 'prive'));
  await writeFile(join(racine, 'prive', 'faits.json'), JSON.stringify({ neq: '1111111111', inconnu: 'x' }));
  await preparerDossier(bd.pool, org, racine);
  expect(await valeurs()).toMatchObject({ neq: '1111111111', nom_legal: null });
  expect(await valeurs()).not.toHaveProperty('inconnu');
});
