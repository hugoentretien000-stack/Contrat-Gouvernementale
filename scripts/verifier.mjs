#!/usr/bin/env node
// Toutes les vérifications, en parallèle : types, tests, secrets, construction.
// Sans DATABASE_URL_TEST, un PostgreSQL jetable est créé dans Docker, puis supprimé.
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const env = { ...process.env };
let conteneur;
if (!env.DATABASE_URL_TEST) {
  conteneur = `verifier-${process.pid}`;
  execFileSync('docker', ['run', '-d', '--rm', '--name', conteneur, '-e', 'POSTGRES_PASSWORD=postgres', '-p', '127.0.0.1::5432', '--tmpfs', '/var/lib/postgresql/data', 'postgres:17-alpine', '-c', 'fsync=off'], { stdio: 'ignore' });
  const port = execFileSync('docker', ['port', conteneur, '5432'], { encoding: 'utf8' }).trim().split(':').pop();
  env.DATABASE_URL_TEST = `postgres://postgres:postgres@127.0.0.1:${port}/postgres`;
  env.PG_CONTENEUR = conteneur;
  for (let i = 0; i < 120 && spawnSync('docker', ['exec', conteneur, 'pg_isready', '-h', '127.0.0.1', '-q']).status !== 0; i++) await new Promise((r) => setTimeout(r, 500));
}

/** Cherche des secrets dans tout ce que Git suit ou s'apprête à suivre. */
function secrets() {
  const motifs = [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bgh[pousr]_[A-Za-z0-9]{30,}/, /\bsk-[A-Za-z0-9_-]{20,}/, /\bAKIA[0-9A-Z]{16}\b/, /\bAIza[0-9A-Za-z_-]{35}\b/, /\beyJ[\w-]{20,}\.[\w-]{20,}\.[\w-]{10,}/, /^(?:\w*(?:MOT_DE_PASSE|PASSWORD|SECRET|_CLE))=\S+/m];
  const fichiers = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  const trouves = [];
  // Le dépôt est public. Chaque ligne de cette liste privée (téléphone, NEQ, courriel…) est interdite dans Git.
  const liste = 'prive/a-ne-pas-publier.txt';
  const interdits = existsSync(liste) ? readFileSync(liste, 'utf8').split(/\r?\n/).map((l) => l.trim().toLowerCase()).filter(Boolean) : [];
  for (const f of fichiers) {
    if (f.startsWith('prive/')) trouves.push(`${f} : dossier privé suivi par Git`);
    if (/(^|\/)\.env(\.(?!example$).*)?$/.test(f)) trouves.push(`${f} : fichier .env suivi par Git`);
    let t;
    try { t = readFileSync(f, 'utf8'); } catch { continue; }
    for (const m of motifs) if (m.test(t)) trouves.push(`${f} : ${m}`);
    interdits.forEach((x, i) => { if (t.toLowerCase().includes(x)) trouves.push(`${f} : renseignement privé (ligne ${i + 1} de ${liste})`); });
  }
  return trouves;
}

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const lancer = (nom, args) =>
  new Promise((ok) => {
    const p = spawn(npx, args, { env, shell: process.platform === 'win32' });
    let t = '';
    p.stdout.on('data', (b) => (t += b));
    p.stderr.on('data', (b) => (t += b));
    p.on('close', (code) => ok({ nom, code, t }));
  });

const travaux = [lancer('types', ['tsc', '--noEmit']), lancer('tests', ['vitest', 'run'])];
if (process.argv.includes('--complet')) travaux.push(lancer('construction', ['next', 'build']));
const resultats = await Promise.all(travaux);
const s = secrets();
resultats.push({ nom: 'secrets', code: s.length ? 1 : 0, t: s.join('\n') });
if (conteneur) spawnSync('docker', ['rm', '-f', conteneur], { stdio: 'ignore' });

for (const r of resultats) {
  if (r.code !== 0) console.log(`\n--- ${r.nom} ---\n${r.t}`);
  const total = r.nom === 'tests' ? ` (${r.t.replace(/\u001b\[[\d;]*m/g, '').match(/Tests\s+(.*)/)?.[1] ?? '?'})` : '';
  console.log(`${r.code === 0 ? 'Réussi' : 'ÉCHEC '}  ${r.nom}${total}`);
}
process.exit(resultats.some((r) => r.code !== 0) ? 1 : 0);
