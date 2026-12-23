import pg from 'pg';

// Montants en nombres : numeric(14,2) tient sans perte dans un nombre JavaScript.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

const memoire = globalThis as unknown as { __bassin?: pg.Pool };

/** Accès complet : travailleur, connexion et administration seulement. */
export function bassin(): pg.Pool {
  if (!memoire.__bassin) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL est absente. Voir .env.example.');
    memoire.__bassin = new pg.Pool({ connectionString: url, max: 10 });
    // Une connexion au repos coupée par le serveur ne doit pas arrêter le programme : le bassin en rouvre une.
    memoire.__bassin.on('error', (e) => console.error(JSON.stringify({ niveau: 'erreur', quoi: 'connexion PostgreSQL perdue', message: e.message })));
  }
  return memoire.__bassin;
}

/** Tout ce que fait le site passe ici : PostgreSQL lui-même limite la vue à une organisation. */
export async function avecOrganisation<T>(pool: pg.Pool, organisationId: string, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query("select set_config('app.organisation_id', $1, true)", [organisationId]);
    await c.query('set local role app_web');
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
