import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';

const DOSSIER = join(process.cwd(), 'db');

/** Applique les migrations manquantes, puis les droits. Retourne le nom de celles appliquées. */
export async function migrer(url: string): Promise<string[]> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    // Un seul processus migre à la fois (le site et le travailleur démarrent ensemble).
    await client.query('select pg_advisory_lock(761115)');
    await client.query('create table if not exists migrations (nom text primary key, empreinte text not null, le timestamptz not null default now())');
    const faites = new Map((await client.query('select nom, empreinte from migrations')).rows.map((r) => [r.nom as string, r.empreinte as string]));
    const fichiers = (await readdir(join(DOSSIER, 'migrations'))).filter((f) => f.endsWith('.sql')).sort();
    const appliquees: string[] = [];
    for (const nom of fichiers) {
      const sql = await readFile(join(DOSSIER, 'migrations', nom), 'utf8');
      const empreinte = createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');
      const connue = faites.get(nom);
      if (connue === empreinte) continue;
      if (connue) throw new Error(`La migration ${nom} a été modifiée après coup. Ajoute plutôt une nouvelle migration.`);
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query('insert into migrations (nom, empreinte) values ($1, $2)', [nom, empreinte]);
        await client.query('commit');
      } catch (e) {
        await client.query('rollback');
        throw e;
      }
      appliquees.push(nom);
    }
    await client.query(await readFile(join(DOSSIER, 'droits.sql'), 'utf8'));
    return appliquees;
  } finally {
    await client.end();
  }
}
