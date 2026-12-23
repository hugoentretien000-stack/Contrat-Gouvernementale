import { createHash, createHmac, randomBytes, scrypt as scryptRappel, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type pg from 'pg';
import { preparerDossier } from './dossier';

const scrypt = promisify(scryptRappel) as (mdp: string, sel: Buffer, n: number, o: object) => Promise<Buffer>;
const COUT = { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 2 ** 20 };
const DUREE_SESSION_JOURS = 30;
const ESSAIS_MAX = 5;
const BLOCAGE_MIN = 15;

export type Role = 'proprietaire' | 'collaborateur' | 'lecture';
export interface Utilisateur {
  id: string;
  organisationId: string;
  nom: string;
  courriel: string;
  role: Role;
  totpActif: boolean;
}

// ---------------------------------------------------------------- Mots de passe
export async function hacher(mdp: string): Promise<string> {
  const sel = randomBytes(16);
  return `scrypt$${sel.toString('base64')}$${(await scrypt(mdp, sel, 32, COUT)).toString('base64')}`;
}

export async function verifier(mdp: string, stocke: string): Promise<boolean> {
  const [, sel, attendu] = stocke.split('$');
  if (!sel || !attendu) return false;
  const a = Buffer.from(attendu, 'base64');
  return timingSafeEqual(a, await scrypt(mdp, Buffer.from(sel, 'base64'), a.length, COUT));
}

// ---------------------------------------------------------------- Codes à six chiffres (RFC 6238)
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function genererSecretTotp(): string {
  return [...randomBytes(32)].map((o) => BASE32[o % 32]).join('');
}

export function codeTotp(secret: string, pas: number): string {
  const bits = [...secret].map((c) => BASE32.indexOf(c).toString(2).padStart(5, '0')).join('');
  const cle = Buffer.from((bits.match(/.{8}/g) ?? []).map((o) => parseInt(o, 2)));
  const compteur = Buffer.alloc(8);
  compteur.writeBigUInt64BE(BigInt(pas));
  const h = createHmac('sha1', cle).update(compteur).digest();
  const debut = h[h.length - 1]! & 0xf;
  return String((h.readUInt32BE(debut) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** Retourne le pas de 30 s auquel le code correspond (tolérance d'un pas), ou null. */
function pasValide(secret: string, code: string, maintenant: Date, dernier: number | null): number | null {
  const pas = Math.floor(maintenant.getTime() / 30_000);
  for (const p of [pas, pas - 1, pas + 1]) {
    if (p > (dernier ?? -1) && code.length === 6 && timingSafeEqual(Buffer.from(codeTotp(secret, p)), Buffer.from(code.padEnd(6).slice(0, 6)))) return p;
  }
  return null;
}

export async function activerTotp(pool: pg.Pool, utilisateurId: string, secret: string, code: string, maintenant = new Date()): Promise<boolean> {
  const pas = /^\d{6}$/.test(code) ? pasValide(secret, code, maintenant, null) : null;
  if (pas === null) return false;
  await pool.query('update utilisateurs set totp_secret = $2, totp_actif = true, totp_dernier_pas = $3 where id = $1', [utilisateurId, secret, pas]);
  return true;
}

// ---------------------------------------------------------------- Comptes
export async function creerProprietaire(pool: pg.Pool, p: { organisation: string; nom: string; courriel: string; motDePasse: string }): Promise<string> {
  if (p.motDePasse.length < 12) throw new Error('Le mot de passe doit avoir au moins 12 caractères.');
  const mdp = await hacher(p.motDePasse);
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query('lock table utilisateurs in exclusive mode');
    if ((await c.query('select 1 from utilisateurs limit 1')).rowCount) throw new Error('Un propriétaire existe déjà.');
    const org = (await c.query('insert into organisations (nom) values ($1) returning id', [p.organisation])).rows[0].id;
    await c.query('insert into profil_entreprise (organisation_id, nom_usage, courriel_alertes) values ($1, $2, $3)', [org, p.organisation, p.courriel.toLowerCase()]);
    await c.query("insert into utilisateurs (organisation_id, courriel, nom, role, mot_de_passe) values ($1, $2, $3, 'proprietaire', $4)", [org, p.courriel.toLowerCase(), p.nom, mdp]);
    await preparerDossier(c, org);
    await c.query('commit');
    return org;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}

// ---------------------------------------------------------------- Sessions
const empreinte = (jeton: string) => createHash('sha256').update(jeton).digest('hex');
let leurre: Promise<string> | undefined;

export type ResultatConnexion = { etat: 'ok'; jeton: string; expireLe: Date } | { etat: 'refuse' | 'bloque' | 'code_requis' };

export async function connecter(pool: pg.Pool, p: { courriel: string; motDePasse: string; code?: string }, maintenant = new Date()): Promise<ResultatConnexion> {
  const u = (await pool.query('select * from utilisateurs where courriel = $1 and desactive_le is null', [p.courriel.trim().toLowerCase()])).rows[0];
  if (!u) {
    // Même durée que pour un vrai compte : on ne révèle pas quels courriels existent.
    leurre ??= hacher(randomBytes(16).toString('hex'));
    await verifier(p.motDePasse, await leurre);
    return { etat: 'refuse' };
  }
  if (u.bloque_jusqua && u.bloque_jusqua > maintenant) return { etat: 'bloque' };

  const echec = async (): Promise<ResultatConnexion> => {
    await pool.query(
      `update utilisateurs set
         essais_rates = case when essais_rates + 1 >= $2 then 0 else essais_rates + 1 end,
         bloque_jusqua = case when essais_rates + 1 >= $2 then $3::timestamptz else null end
       where id = $1`,
      [u.id, ESSAIS_MAX, new Date(maintenant.getTime() + BLOCAGE_MIN * 60_000)],
    );
    return { etat: 'refuse' };
  };

  if (!(await verifier(p.motDePasse, u.mot_de_passe))) return echec();
  if (u.totp_actif) {
    if (!p.code) return { etat: 'code_requis' };
    const pas = pasValide(u.totp_secret, p.code.replace(/\s/g, ''), maintenant, u.totp_dernier_pas);
    if (pas === null) return echec();
    // Condition dans la requête : deux connexions simultanées ne peuvent pas utiliser le même code.
    const maj = await pool.query('update utilisateurs set totp_dernier_pas = $2 where id = $1 and coalesce(totp_dernier_pas, -1) < $2', [u.id, pas]);
    if (!maj.rowCount) return echec();
  }
  await pool.query('update utilisateurs set essais_rates = 0, bloque_jusqua = null where id = $1', [u.id]);
  const jeton = randomBytes(32).toString('base64url');
  const expireLe = new Date(maintenant.getTime() + DUREE_SESSION_JOURS * 86_400_000);
  await pool.query('insert into sessions (empreinte, utilisateur_id, expire_le) values ($1, $2, $3)', [empreinte(jeton), u.id, expireLe]);
  return { etat: 'ok', jeton, expireLe };
}

export async function lireSession(pool: pg.Pool, jeton: string, maintenant = new Date()): Promise<Utilisateur | null> {
  const r = await pool.query(
    `select u.id, u.organisation_id, u.nom, u.courriel, u.role, u.totp_actif from sessions s join utilisateurs u on u.id = s.utilisateur_id
     where s.empreinte = $1 and s.expire_le > $2 and u.desactive_le is null`,
    [empreinte(jeton), maintenant],
  );
  const u = r.rows[0];
  return u ? { id: u.id, organisationId: u.organisation_id, nom: u.nom, courriel: u.courriel, role: u.role, totpActif: u.totp_actif } : null;
}

export async function deconnecter(pool: pg.Pool, jeton: string): Promise<void> {
  await pool.query('delete from sessions where empreinte = $1', [empreinte(jeton)]);
}

/** Après une reconstruction, ou en cas d'oubli : nouveau mot de passe, double vérification à refaire, sessions fermées. */
export async function definirMotDePasse(pool: pg.Pool, courriel: string, motDePasse: string): Promise<void> {
  if (motDePasse.length < 12) throw new Error('Le mot de passe doit avoir au moins 12 caractères.');
  const r = await pool.query(
    'update utilisateurs set mot_de_passe = $2, totp_secret = null, totp_actif = false, totp_dernier_pas = null, essais_rates = 0, bloque_jusqua = null where courriel = $1 returning id',
    [courriel.trim().toLowerCase(), await hacher(motDePasse)],
  );
  if (!r.rowCount) throw new Error(`Aucun compte pour ${courriel}.`);
  await pool.query('delete from sessions where utilisateur_id = $1', [r.rows[0].id]);
}

/** Clé TOTP proposée avant activation : dérivée du jeton de session, donc stable d'un affichage à l'autre. */
export function secretEnAttente(jeton: string): string {
  return [...createHmac('sha256', jeton).update('totp').digest()].map((o) => BASE32[o % 32]).join('');
}
