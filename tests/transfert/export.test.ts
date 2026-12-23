import { afterAll, beforeAll, expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { extraire } from '../aide/zip';
import { baseDeTest, URL_TEST } from '../aide/bd';
import { avisSynthetique } from '../aide/avis';
import { creerProprietaire, connecter, genererSecretTotp, definirMotDePasse } from '@/services/authentification';
import { exporterTout } from '@/services/exportation';
import { executerPsql } from '@/services/outils-pg';
import { importer } from '@/services/importation';
import { migrer } from '@/bd/migrer';

let bd: Awaited<ReturnType<typeof baseDeTest>>;
let dossier: string;
let f: Map<string, Buffer>;
let archive: Awaited<ReturnType<typeof exporterTout>>;
const totp = genererSecretTotp();

beforeAll(async () => {
  bd = await baseDeTest();
  dossier = await mkdtemp(join(tmpdir(), 'export-'));
  await creerProprietaire(bd.pool, { organisation: 'H', nom: 'Hugo', courriel: 'h@exemple.invalid', motDePasse: 'un mot de passe assez long' });
  await bd.pool.query('update utilisateurs set totp_secret = $1, totp_actif = true', [totp]);
  await bd.pool.query("insert into journal_audit (organisation_id, utilisateur_id, action) select organisation_id, id, 'essai' from utilisateurs");
  await bd.pool.query("insert into sources (id, nom, statut, acces, decision, adresse) values ('off', 'O', 'officielle', 'fichier', 'automatisee', 'https://a')");
  await importer(bd.pool, 'off', [avisSynthetique({ titre: "Lavage de vitres à l'Assomption; « été » \\. $1" })]);
  archive = await exporterTout({ url: bd.url, sortie: dossier, racine: process.cwd() });
  f = await extraire(archive.chemin);
}, 120_000);
afterAll(async () => { await bd.fermer(); await rm(dossier, { recursive: true, force: true }); });

test("l'archive contient tout le nécessaire", () => {
  for (const n of ['LISEZ-MOI.txt', 'importer-tout.mjs', 'manifeste.json', 'projet.bundle', 'base/base.sql', 'code/REPRISE.md', 'code/docs/ACCES.md', 'code/docker-compose.yml', 'code/.env.example']) {
    expect([...f.keys()], n).toContain(n);
  }
});
test('chaque fichier correspond à son empreinte du manifeste', () => {
  const m = JSON.parse(f.get('manifeste.json')!.toString());
  expect(Object.keys(m.fichiers).length).toBe(f.size - 1);
  for (const [n, h] of Object.entries(m.fichiers)) expect(createHash('sha256').update(f.get(n)!).digest('hex'), n).toBe(h);
  expect(m.tables.avis).toBe(1);
  expect(m.commit).toMatch(/^[0-9a-f]{40}$/);
});
test('aucun mot de passe, secret ni session ne voyage', async () => {
  const sql = f.get('base/base.sql')!.toString();
  const hache = (await bd.pool.query('select mot_de_passe from utilisateurs')).rows[0].mot_de_passe;
  expect(sql).not.toContain(hache);
  expect(sql).not.toContain(totp);
  expect([...f.keys()].filter((n) => /(^|\/)\.env$/.test(n))).toEqual([]);
});
test('la base se reconstruit à l’identique dans un PostgreSQL vide, puis Hugo redéfinit son mot de passe', async () => {
  const neuve = await baseDeTest({ migree: false });
  try {
    await executerPsql(neuve.url, f.get('base/base.sql')!);
    expect(await migrer(neuve.url)).toEqual([]);
    const lire = async (p: pg.Pool) => (await p.query('select titre, numero, ferme_le, pertinence, detecte_le from avis')).rows;
    expect(await lire(neuve.pool)).toEqual(await lire(bd.pool));
    expect((await neuve.pool.query('select action from journal_audit')).rows).toEqual([{ action: 'essai' }]);
    const id = { courriel: 'h@exemple.invalid', motDePasse: 'nouveau mot de passe long' };
    expect((await connecter(neuve.pool, { ...id, motDePasse: 'un mot de passe assez long' })).etat).toBe('refuse');
    await definirMotDePasse(neuve.pool, id.courriel, id.motDePasse);
    expect((await connecter(neuve.pool, id)).etat).toBe('ok');
  } finally {
    await neuve.fermer();
  }
});
test('le dossier privé voyage dans l’archive, mais jamais dans le code destiné au dépôt public', async () => {
  const racine = await mkdtemp(join(tmpdir(), 'prive-'));
  try {
    await mkdir(join(racine, '.transfert', 'code', 'scripts'), { recursive: true });
    await cp('scripts/importer-tout.mjs', join(racine, '.transfert', 'code', 'scripts', 'importer-tout.mjs'));
    await writeFile(join(racine, '.transfert', 'projet.bundle'), 'x');
    await writeFile(join(racine, '.transfert', 'commit'), '0'.repeat(40));
    await mkdir(join(racine, 'prive', 'captures'), { recursive: true });
    await writeFile(join(racine, 'prive', 'CONVERSATION.md'), 'journal');
    await writeFile(join(racine, 'prive', 'captures', 'a.png'), 'image');
    const g = await extraire((await exporterTout({ url: bd.url, sortie: racine, racine })).chemin);
    expect(g.get('prive/CONVERSATION.md')?.toString()).toBe('journal');
    expect(JSON.parse(g.get('manifeste.json')!.toString()).fichiers).toHaveProperty(['prive/captures/a.png']);
  } finally {
    await rm(racine, { recursive: true, force: true });
  }
  expect([...f.keys()].filter((n) => n.startsWith('code/prive'))).toEqual([]);
});
test('une image construite avec du code non enregistré dans Git le dit dans l’archive', async () => {
  const racine = await mkdtemp(join(tmpdir(), 'image-'));
  try {
    await mkdir(join(racine, '.transfert', 'code', 'scripts'), { recursive: true });
    await cp('scripts/importer-tout.mjs', join(racine, '.transfert', 'code', 'scripts', 'importer-tout.mjs'));
    await writeFile(join(racine, '.transfert', 'projet.bundle'), 'x');
    await writeFile(join(racine, '.transfert', 'commit'), '0'.repeat(40));
    await writeFile(join(racine, '.transfert', 'modifies'), '');
    expect((await exporterTout({ url: bd.url, sortie: racine, racine })).avertissements).toEqual([]);
    await writeFile(join(racine, '.transfert', 'modifies'), ' M src/noyau/filtre.ts\n');
    expect((await exporterTout({ url: bd.url, sortie: racine, racine })).avertissements.join()).toMatch(/pas enregistrés dans Git/);
  } finally {
    await rm(racine, { recursive: true, force: true });
  }
});
test('URL_TEST pointe vers un serveur jetable', () => expect(URL_TEST).toMatch(/127\.0\.0\.1|localhost/));
