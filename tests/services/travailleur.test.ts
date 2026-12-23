import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { SMTPServer } from 'smtp-server';
import type { PgBoss } from 'pg-boss';
import { baseDeTest } from '../aide/bd';
import { avisSynthetique } from '../aide/avis';
import { collecter, type Connecteur } from '@/services/collecte';
import { creerExpediteur } from '@/services/courriel';
import { demarrerTravailleur } from '@/travailleur/travailleur';

let bd: Awaited<ReturnType<typeof baseDeTest>>;
let site: Server;
let smtp: SMTPServer;
let connecteur: Connecteur;
let racine: string;
let boss: PgBoss | undefined;
let contenu = '"Lavage de vitres (synthétique)"';
const courriels: string[] = [];

beforeAll(async () => {
  bd = await baseDeTest();
  racine = await mkdtemp(join(tmpdir(), 'trav-'));
  site = createServer((_q, r) => (contenu === 'PANNE' ? r.writeHead(404).end() : r.writeHead(200).end(contenu)));
  smtp = new SMTPServer({ authOptional: true, disabledCommands: ['STARTTLS'], onData(f, _s, fini) { let t = ''; f.on('data', (d) => (t += d)); f.on('end', () => { courriels.push(t); fini(); }); } });
  await Promise.all([new Promise<void>((r) => site.listen(0, '127.0.0.1', r)), new Promise<void>((r) => smtp.listen(0, '127.0.0.1', r))]);
  const origine = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  connecteur = {
    id: 'synth', origines: [origine],
    lister: async () => [{ nom: 'avis.json', adresse: `${origine}/avis.json` }],
    lire: async (c) => [avisSynthetique({ titre: JSON.parse(await readFile(c, 'utf8')), fermeLe: new Date(Date.now() + 40 * 86_400_000) })],
  };
  await bd.pool.query("insert into sources (id, nom, statut, acces, decision, adresse) values ('synth', 'S', 'officielle', 'fichier', 'automatisee', 'https://a')");
  await bd.pool.query("with o as (insert into organisations (nom) values ('H') returning id) insert into profil_entreprise (organisation_id, nom_usage, courriel_alertes, silence_debut, silence_fin) select id, 'H', 'hugo@exemple.invalid', 0, 0 from o");
});
afterAll(async () => {
  await boss?.stop({ graceful: false });
  site.close(); smtp.close();
  await bd.fermer();
  await rm(racine, { recursive: true, force: true });
});
const executions = async () => (await bd.pool.query('select etat, nouveaux, erreur from executions_source order by id')).rows;

test('une source passe de la publication au courriel sans intervention', async () => {
  boss = await demarrerTravailleur({
    url: bd.url, pool: bd.pool, racine, connecteurs: [{ connecteur, cron: '0 0 1 1 *' }],
    envoyer: creerExpediteur({ SMTP_HOTE: '127.0.0.1', SMTP_PORT: String((smtp.server.address() as AddressInfo).port), COURRIEL_EXPEDITEUR: 'alertes@exemple.invalid' }),
  });
  await boss.send('collecte-synth', {});
  await vi.waitFor(() => expect(courriels).toHaveLength(1), { timeout: 15_000 });
  expect(courriels[0]).toContain('Subject:');
  const d = (await bd.pool.query('select extract(epoch from alerte_le - detecte_le)::float s from avis')).rows[0].s;
  expect(d).toBeLessThan(300);
  expect((await bd.pool.query('select score from evaluations')).rows[0].score).toBeGreaterThan(80);
}, 30_000);
test('le travailleur signe dès son démarrage, sans attendre la première minute', async () => {
  const r = await bd.pool.query("select now() - vu_le < interval '1 minute' recent from battements where service = 'travailleur'");
  expect(r.rows[0]?.recent).toBe(true);
});

test('un fichier identique n’est pas réimporté', async () => {
  await collecter(bd.pool, connecteur, { dossier: racine });
  expect((await executions()).at(-1)).toMatchObject({ etat: 'inchangee' });
});
test('une panne est consignée et remontée, puis la source reprend seule', async () => {
  contenu = 'PANNE';
  await expect(collecter(bd.pool, connecteur, { dossier: racine })).rejects.toThrow('404');
  expect((await executions()).at(-1)).toMatchObject({ etat: 'echec', erreur: expect.stringContaining('404') });
  contenu = '"Lavage de vitres et fenêtres (synthétique)"';
  await collecter(bd.pool, connecteur, { dossier: racine });
  expect((await executions()).at(-1)).toMatchObject({ etat: 'reussie' });
});
test('un format imprévu échoue sans rien abîmer', async () => {
  contenu = '<html>maintenance</html>';
  await expect(collecter(bd.pool, connecteur, { dossier: racine })).rejects.toThrow();
  expect((await bd.pool.query('select titre from avis')).rows).toEqual([{ titre: 'Lavage de vitres et fenêtres (synthétique)' }]);
});
