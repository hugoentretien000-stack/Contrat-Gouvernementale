import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import pg from 'pg';
import yazl from 'yazl';
import { executer, executerPgDump } from './outils-pg';

export interface Archive {
  chemin: string;
  taille: number;
  empreinte: string;
  avertissements: string[];
}

const LISEZ_MOI = `HUGO ENTRETIEN : CONTRATS PUBLICS
Archive complète du projet. PRIVÉE : ne la publie pas et ne la mets pas sur GitHub.

RECONSTRUIRE
1. Installe Git, Node 22 ou plus récent, et Docker (Docker Desktop sous Windows et macOS).
2. Décompresse cette archive.
3. Dans le dossier obtenu, lance :  node importer-tout.mjs
4. Suis les questions. Les mots de passe et les clés ne sont jamais dans l'archive.

CONTINUER AVEC UNE AUTRE IA
Donne-lui cette archive et le message qui se trouve en haut de code/REPRISE.md.

CONTENU
code/           copie lisible du code et de la documentation
projet.bundle   tout l'historique Git (git clone projet.bundle)
base/base.sql   la base complète, en SQL PostgreSQL standard
fichiers/       les documents téléversés, s'il y en a
prive/          prompt complet, conversation et coordonnées : absents de GitHub, à ne jamais publier
manifeste.json  versions, nombre de lignes par table, empreintes SHA-256
`;

async function lister(dossier: string): Promise<string[]> {
  if (!existsSync(dossier)) return [];
  const e = await readdir(dossier, { recursive: true, withFileTypes: true });
  return e.filter((x) => x.isFile()).map((x) => relative(dossier, join(x.parentPath, x.name)).split(sep).join('/'));
}

/** Le code : depuis Git sur un poste de travail, depuis la copie préparée à la construction dans un conteneur. */
async function lireCode(racine: string, avertissements: string[]): Promise<{ bundle: Buffer; fichiers: Map<string, Buffer>; commit: string }> {
  const prepare = join(racine, '.transfert');
  const fichiers = new Map<string, Buffer>();
  if (existsSync(join(prepare, 'projet.bundle'))) {
    if ((await readFile(join(prepare, 'modifies'), 'utf8').catch(() => '')).trim()) avertissements.push("Cette version du site a été construite avec des changements qui ne sont pas enregistrés dans Git : ils manquent dans l'archive.");
    for (const n of await lister(join(prepare, 'code'))) fichiers.set(n, await readFile(join(prepare, 'code', n)));
    return { bundle: await readFile(join(prepare, 'projet.bundle')), fichiers, commit: (await readFile(join(prepare, 'commit'), 'utf8')).trim() };
  }
  const git = async (...args: string[]) => {
    const r = await executer('git', args, { dossier: racine });
    if (r.code !== 0) throw new Error(`git ${args[0]} a échoué : ${r.erreurs.trim()}`);
    return r.sortie;
  };
  if ((await git('status', '--porcelain')).length > 0) avertissements.push("Des changements ne sont pas enregistrés dans Git : l'historique de l'archive ne les contient pas, la copie du dossier code/ oui.");
  for (const n of (await git('ls-files', '-z')).toString().split('\0').filter(Boolean)) if (existsSync(join(racine, n))) fichiers.set(n, await readFile(join(racine, n)));
  return { bundle: await git('bundle', 'create', '-', '--all'), fichiers, commit: (await git('rev-parse', 'HEAD')).toString().trim() };
}

/** Base complète en un seul fichier SQL. Mots de passe, secrets et sessions sont retirés. */
async function lireBase(url: string): Promise<{ sql: Buffer; tables: Record<string, number>; version: string }> {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    // Une seule photo de la base pour tous les morceaux, même si le travailleur écrit pendant ce temps.
    await c.query('begin isolation level repeatable read read only');
    const photo = (await c.query('select pg_export_snapshot() p')).rows[0].p;
    const commun = ['--no-owner', '--no-privileges', '--schema=public', `--snapshot=${photo}`];
    const structure = await executerPgDump(url, [...commun, '--section=pre-data']);
    const donnees = await executerPgDump(url, [...commun, '--section=data', '--exclude-table-data=utilisateurs', '--exclude-table-data=sessions']);
    const contraintes = await executerPgDump(url, [...commun, '--section=post-data']);
    const comptes = (await c.query('select id, organisation_id, courriel, nom, role, cree_le, desactive_le from utilisateurs')).rows;
    const l = (v: unknown) => (v === null ? 'null' : pg.escapeLiteral(v instanceof Date ? v.toISOString() : String(v)));
    const inserts = comptes.map((u) => `insert into public.utilisateurs (id, organisation_id, courriel, nom, role, cree_le, desactive_le, mot_de_passe) values (${[u.id, u.organisation_id, u.courriel, u.nom, u.role, u.cree_le, u.desactive_le].map(l).join(', ')}, 'A_REDEFINIR');`);
    const noms = (await c.query("select tablename from pg_tables where schemaname = 'public' order by 1")).rows.map((r) => r.tablename as string);
    const tables: Record<string, number> = {};
    for (const n of noms) if (n !== 'sessions') tables[n] = (await c.query(`select count(*)::int n from ${pg.escapeIdentifier(n)}`)).rows[0].n;
    const version = (await c.query('show server_version')).rows[0].server_version;
    await c.query('commit');
    const role = "do $$ begin if not exists (select from pg_roles where rolname = 'app_web') then create role app_web nologin; end if; end $$;\n";
    // « public » existe déjà dans une base neuve.
    const pre = structure.toString().replace(/^CREATE SCHEMA public;$/m, 'CREATE SCHEMA IF NOT EXISTS public;');
    return { sql: Buffer.concat([Buffer.from(role + pre), donnees, Buffer.from(`\n-- Comptes, sans mot de passe ni secret\n${inserts.join('\n')}\n\n`), contraintes]), tables, version };
  } finally {
    await c.end();
  }
}

export async function exporterTout(o: { url: string; sortie: string; racine: string; maintenant?: Date }): Promise<Archive> {
  const maintenant = o.maintenant ?? new Date();
  const avertissements: string[] = [];
  const [code, base] = await Promise.all([lireCode(o.racine, avertissements), lireBase(o.url)]);
  const contenu = new Map<string, Buffer>([
    ['LISEZ-MOI.txt', Buffer.from(LISEZ_MOI)],
    ['importer-tout.mjs', code.fichiers.get('scripts/importer-tout.mjs') ?? (await readFile(join(o.racine, 'scripts/importer-tout.mjs')))],
    ['projet.bundle', code.bundle],
    ['base/base.sql', base.sql],
  ]);
  for (const [n, b] of code.fichiers) contenu.set(`code/${n}`, b);
  const dossierFichiers = join(o.racine, 'donnees', 'fichiers');
  for (const n of await lister(dossierFichiers)) contenu.set(`fichiers/${n}`, await readFile(join(dossierFichiers, n)));

  // Hors de Git, car le dépôt est public : prompt, conversation, coordonnées. L'archive est leur seul moyen de transport.
  for (const n of await lister(join(o.racine, 'prive'))) contenu.set(`prive/${n}`, await readFile(join(o.racine, 'prive', n)));

  const manifeste = {
    projet: 'hugo-contrats-publics',
    cree_le: maintenant.toISOString(),
    commit: code.commit,
    versions: { node: process.version, postgresql: base.version, format: 1 },
    acces_a_reconnecter: 'code/docs/ACCES.md',
    tables: base.tables,
    fichiers: Object.fromEntries([...contenu].map(([n, b]) => [n, createHash('sha256').update(b).digest('hex')])),
    avertissements,
  };
  const zip = new yazl.ZipFile();
  for (const [n, b] of [['manifeste.json', Buffer.from(JSON.stringify(manifeste, null, 2))] as const, ...contenu]) zip.addBuffer(b, n, { mtime: maintenant });
  zip.end();
  await mkdir(o.sortie, { recursive: true });
  const horodatage = maintenant.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  const chemin = join(o.sortie, `hugo-contrats-publics_${horodatage}.zip`);
  await pipeline(zip.outputStream, createWriteStream(chemin));
  return { chemin, taille: (await stat(chemin)).size, empreinte: createHash('sha256').update(await readFile(chemin)).digest('hex'), avertissements };
}
