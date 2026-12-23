#!/usr/bin/env node
// Reconstruit tout le projet à partir de l'archive décompressée. N'utilise que Node, Git et Docker.
//   node importer-tout.mjs [dossier de destination] [--oui]
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const debut = Date.now();
const ici = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const silencieux = args.includes('--oui');
const destination = resolve(args.find((a) => !a.startsWith('--')) ?? join(ici, '..', 'hugo-contrats-publics'));
const etape = (t) => console.log(`\n[${Math.round((Date.now() - debut) / 1000)} s] ${t}`);
const arreter = (t) => { console.error(`\nArrêt : ${t}`); process.exit(1); };
const lancer = (prog, a, o = {}) => execFileSync(prog, a, { cwd: destination, stdio: 'inherit', ...o });
const present = (prog, a = ['--version']) => spawnSync(prog, a, { stdio: 'ignore' }).status === 0;

if (!existsSync(join(ici, 'manifeste.json'))) arreter("lance ce fichier depuis l'archive décompressée.");
const manifeste = JSON.parse(readFileSync(join(ici, 'manifeste.json'), 'utf8'));

etape("Vérification de l'archive");
for (const [nom, attendu] of Object.entries(manifeste.fichiers)) {
  if (createHash('sha256').update(readFileSync(join(ici, nom))).digest('hex') !== attendu) arreter(`le fichier ${nom} est abîmé ou modifié.`);
}
console.log(`${Object.keys(manifeste.fichiers).length} fichiers intacts, créés le ${manifeste.cree_le}.`);

if (!present('docker', ['compose', 'version'])) arreter('Docker est absent. Installe Docker Desktop, puis relance.');
if (!present('docker', ['info'])) arreter('Docker est installé mais ne tourne pas. Démarre-le, puis relance.');
if (!present('git')) arreter('Git est absent. Installe-le, puis relance.');
if (existsSync(destination) && readdirSync(destination).length > 0) arreter(`le dossier ${destination} existe déjà et n'est pas vide. Rien n'a été touché.`);

etape(`Code et historique vers ${destination}`);
execFileSync('git', ['clone', '-q', join(ici, 'projet.bundle'), destination], { stdio: 'inherit' });
lancer('git', ['remote', 'remove', 'origin']);
if (existsSync(join(ici, 'prive'))) cpSync(join(ici, 'prive'), join(destination, 'prive'), { recursive: true });

const volumes = execFileSync('docker', ['volume', 'ls', '-q'], { encoding: 'utf8' }).split(/\r?\n/);
const projet = process.env.COMPOSE_PROJECT_NAME ?? 'hugo-contrats-publics';
if (volumes.includes(`${projet}_base`)) arreter(`une base « ${projet}_base » existe déjà sur cette machine. Rien n'a été touché.`);

etape('Configuration (mots de passe et clés à redonner)');
const { configurer } = await import(pathToFileURL(join(destination, 'scripts', 'configurer.mjs')).href);
await configurer(destination, { silencieux });

etape('Démarrage de PostgreSQL et restauration');
lancer('docker', ['compose', 'up', '-d', '--wait', 'db']);
lancer('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'hugo', '-d', 'hugo', '-v', 'ON_ERROR_STOP=1', '-q'], { input: readFileSync(join(ici, 'base', 'base.sql')), stdio: ['pipe', 'ignore', 'inherit'] });
for (const [table, attendu] of Object.entries(manifeste.tables)) {
  const n = Number(lancer('docker', ['compose', 'exec', '-T', 'db', 'psql', '-U', 'hugo', '-d', 'hugo', '-Atc', `select count(*) from "${table}"`], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' }));
  if (n !== attendu) arreter(`la table ${table} compte ${n} lignes au lieu de ${attendu}.`);
}
console.log(`${Object.keys(manifeste.tables).length} tables restaurées, nombre de lignes identique.`);

etape('Construction et démarrage du site et du travailleur');
if (existsSync(join(ici, 'fichiers'))) {
  mkdirSync(join(destination, 'donnees'), { recursive: true });
  cpSync(join(ici, 'fichiers'), join(destination, 'donnees', 'fichiers'), { recursive: true });
}
lancer('docker', ['compose', 'up', '-d', '--build', '--wait', 'web', 'travailleur']);
if (existsSync(join(ici, 'fichiers'))) lancer('docker', ['compose', 'cp', 'donnees/fichiers', 'web:/app/donnees/fichiers']);

etape(`Terminé en ${Math.round((Date.now() - debut) / 1000)} secondes.`);
console.log(`Site : http://localhost:${process.env.PORT_LOCAL ?? 3000}
Il reste à :
  1. redéfinir ton mot de passe :  docker compose exec travailleur npm run compte
  2. reconnecter les services listés dans docs/ACCES.md
  3. relier le dépôt GitHub :  git remote add origin <adresse> puis git push -u origin main`);
