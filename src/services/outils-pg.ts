import { spawn } from 'node:child_process';
import { once } from 'node:events';

export interface Execution {
  code: number;
  sortie: Buffer;
  erreurs: string;
}

export async function executer(programme: string, args: string[], o: { entree?: Buffer; env?: NodeJS.ProcessEnv; dossier?: string } = {}): Promise<Execution> {
  const p = spawn(programme, args, { env: o.env ?? process.env, cwd: o.dossier, windowsHide: true });
  const sortie: Buffer[] = [];
  let erreurs = '';
  p.stdout.on('data', (b) => sortie.push(b));
  p.stderr.on('data', (b) => (erreurs += b));
  p.stdin.on('error', () => {}); // Le programme a pu s'arrêter avant de tout lire : son code de sortie dira pourquoi.
  p.stdin.end(o.entree);
  const [code] = (await once(p, 'close')) as [number];
  return { code, sortie: Buffer.concat(sortie), erreurs };
}

/** Outils PostgreSQL : ceux de la machine s'ils conviennent, sinon ceux du conteneur (PG_CONTENEUR, ou « db » de Compose). */
async function commande(outil: 'pg_dump' | 'psql', url: string): Promise<{ programme: string; prefixe: string[]; env: NodeJS.ProcessEnv }> {
  const u = new URL(url);
  const local = await executer(outil, ['--version']).catch(() => null);
  const version = Number(local?.sortie.toString().match(/(\d+)\./)?.[1] ?? 0);
  const env = { ...process.env, PGPASSWORD: decodeURIComponent(u.password) };
  const identite = ['-U', decodeURIComponent(u.username), '-d', u.pathname.slice(1)];
  if (local?.code === 0 && version >= 17) return { programme: outil, prefixe: ['-h', u.hostname, '-p', u.port || '5432', ...identite], env };
  const conteneur = process.env.PG_CONTENEUR;
  return conteneur
    ? { programme: 'docker', prefixe: ['exec', '-i', conteneur, outil, ...identite], env: process.env }
    : { programme: 'docker', prefixe: ['compose', 'exec', '-T', 'db', outil, ...identite], env: process.env };
}

async function lancer(outil: 'pg_dump' | 'psql', url: string, args: string[], entree?: Buffer): Promise<Buffer> {
  const c = await commande(outil, url);
  const r = await executer(c.programme, [...c.prefixe, ...args], { entree, env: c.env });
  if (r.code !== 0) throw new Error(`${outil} a échoué : ${r.erreurs.trim().slice(0, 2_000)}`);
  return r.sortie;
}

export const executerPgDump = (url: string, args: string[]) => lancer('pg_dump', url, args);
export const executerPsql = (url: string, sql: Buffer) => lancer('psql', url, ['-v', 'ON_ERROR_STOP=1', '-q'], sql);
