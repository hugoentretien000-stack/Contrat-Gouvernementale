// Point d'entrée du travailleur permanent : npm run travailleur
import { existsSync } from 'node:fs';
import { bassin } from '@/bd/connexion';
import { migrer } from '@/bd/migrer';
import { creerExpediteur } from '@/services/courriel';
import { reclasser } from '@/services/importation';
import { CONNECTEURS } from '@/sources/index';
import { synchroniserRegistre } from '@/sources/registre';
import { demarrerTravailleur, journaliser } from './travailleur';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL est absent. Lance : npm run configurer');

await migrer(url);
const pool = bassin();
await synchroniserRegistre(pool);
const reclasses = await reclasser(pool);
if (reclasses > 0) journaliser({ quoi: 'avis reclassés avec le filtre actuel', nombre: reclasses });
const inactives = new Set((await pool.query('select id from sources where not active')).rows.map((r) => r.id as string));
const connecteurs = CONNECTEURS.filter((c) => !inactives.has(c.connecteur.id));
const boss = await demarrerTravailleur({ url, pool, connecteurs, envoyer: creerExpediteur(), racine: process.cwd(), surveillanceUrl: process.env.SURVEILLANCE_URL || undefined });
journaliser({ quoi: 'travailleur démarré', sources: connecteurs.map((c) => c.connecteur.id) });

let arret = false;
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, async () => {
    if (arret) return;
    arret = true;
    journaliser({ quoi: 'arrêt demandé', signal });
    await boss.stop({ graceful: true, timeout: 20_000 });
    await pool.end();
    process.exit(0);
  });
}
