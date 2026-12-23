import pg from 'pg';
import { randomBytes } from 'node:crypto';
import '@/bd/connexion';
import { migrer } from '@/bd/migrer';

export const URL_TEST = process.env.DATABASE_URL_TEST ?? 'postgres://postgres:postgres@127.0.0.1:54329/postgres';

/** Une vraie base PostgreSQL vide et migrée, détruite à la fin. Sans serveur, le test échoue : il n'est pas ignoré. */
export async function baseDeTest(options: { migree?: boolean } = {}) {
  const nom = `essai_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: URL_TEST });
  await admin.connect();
  await admin.query(`create database ${nom}`);
  const url = new URL(URL_TEST);
  url.pathname = `/${nom}`;
  if (options.migree !== false) await migrer(url.toString());
  const pool = new pg.Pool({ connectionString: url.toString(), max: 5 });
  // La base est détruite de force à la fin : les connexions encore en fermeture sont coupées, c'est voulu.
  pool.on('error', () => {});
  return {
    url: url.toString(),
    pool,
    async fermer() {
      await pool.end();
      await admin.query(`drop database ${nom} with (force)`);
      await admin.end();
    },
  };
}
