import { existsSync } from 'node:fs';
import { exporterTout } from '../src/services/exportation';

if (existsSync('.env')) process.loadEnvFile('.env');
// Hors conteneur, Compose publie la base sous le nom « db » : on passe par une adresse locale temporaire si elle existe.
const url = process.env.DATABASE_URL;
if (!url) {
  // La base n'est pas exposée hors de Docker : l'export se fait alors dans le conteneur, puis l'archive est copiée ici.
  const { execFileSync } = await import('node:child_process');
  const { mkdirSync } = await import('node:fs');
  const nom = execFileSync('docker', ['compose', 'exec', '-T', 'travailleur', 'npm', 'run', '-s', 'exporter-tout'], { encoding: 'utf8' }).match(/hugo-contrats-publics_[\d-]+\.zip/)?.[0];
  if (!nom) throw new Error("L'export dans le conteneur n'a pas donné d'archive.");
  mkdirSync('exports', { recursive: true });
  execFileSync('docker', ['compose', 'cp', `travailleur:/app/donnees/exports/${nom}`, `exports/${nom}`], { stdio: 'ignore' });
  console.log(`Archive prête : exports/${nom}`);
} else {
  const a = await exporterTout({ url, sortie: existsSync('/app/.transfert') ? 'donnees/exports' : 'exports', racine: process.cwd() });
  for (const x of a.avertissements) console.warn(`Attention : ${x}`);
  console.log(`Archive prête : ${a.chemin} (${(a.taille / 2 ** 20).toFixed(1)} Mo)\nSHA-256 : ${a.empreinte}`);
}
