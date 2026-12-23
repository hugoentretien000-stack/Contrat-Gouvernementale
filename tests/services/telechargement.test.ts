import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { telecharger } from '@/services/telechargement';

let serveur: Server;
let origine: string;
let dossier: string;
let demandes: { url: string; entetes: Record<string, unknown> }[] = [];
let echecs = 0;
beforeAll(async () => {
  dossier = await mkdtemp(join(tmpdir(), 'tele-'));
  serveur = createServer((q, r) => {
    demandes.push({ url: q.url!, entetes: q.headers });
    if (q.url === '/instable' && echecs-- > 0) return void r.writeHead(503).end();
    if (q.url === '/interdit') return void r.writeHead(403).end();
    if (q.url === '/ailleurs') return void r.writeHead(302, { location: 'http://169.254.169.254/secret' }).end();
    if (q.headers['if-none-match'] === '"v1"') return void r.writeHead(304).end();
    r.writeHead(200, { etag: '"v1"', 'last-modified': 'Mon, 21 Dec 2026 10:00:00 GMT' }).end('contenu');
  });
  await new Promise<void>((ok) => serveur.listen(0, '127.0.0.1', ok));
  origine = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
});
beforeEach(() => { demandes = []; echecs = 0; });
afterAll(async () => { serveur.close(); await rm(dossier, { recursive: true }); });
const opts = () => ({ origines: [origine], dossier, delaiBaseMs: 1 });

test("enregistre le fichier, son empreinte et ses repères de version, en s'identifiant", async () => {
  const r = await telecharger(`${origine}/a`, opts());
  if (r.etat !== 'recu') throw new Error(r.etat);
  expect(await readFile(r.chemin, 'utf8')).toBe('contenu');
  expect(r).toMatchObject({ etag: '"v1"', modifieLe: 'Mon, 21 Dec 2026 10:00:00 GMT', taille: 7 });
  expect(r.empreinte).toMatch(/^[0-9a-f]{64}$/);
  expect(demandes[0]!.entetes['user-agent']).toMatch(/HugoContratsPublics/);
});
test('ne retélécharge pas un fichier inchangé', async () => {
  expect(await telecharger(`${origine}/a`, { ...opts(), etag: '"v1"' })).toEqual({ etat: 'inchange' });
});
test('réessaie une panne passagère', async () => {
  echecs = 2;
  expect((await telecharger(`${origine}/instable`, opts())).etat).toBe('recu');
  expect(demandes).toHaveLength(3);
});
test("un refus n'est jamais contourné ni réessayé", async () => {
  await expect(telecharger(`${origine}/interdit`, opts())).rejects.toThrow(/403/);
  expect(demandes).toHaveLength(1);
});
test('refuse un hôte hors liste, même par redirection', async () => {
  await expect(telecharger('http://169.254.169.254/latest', opts())).rejects.toThrow(/non autorisé/);
  await expect(telecharger(`${origine}/ailleurs`, opts())).rejects.toThrow(/non autorisé/);
});
test('coupe un fichier démesuré', async () => {
  await expect(telecharger(`${origine}/a`, { ...opts(), tailleMax: 3 })).rejects.toThrow(/trop gros/);
});
