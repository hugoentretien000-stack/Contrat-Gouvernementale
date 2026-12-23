import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as attendre } from 'node:timers/promises';

export const AGENT = 'HugoContratsPublics/0.1 (veille de marches publics; donnees ouvertes)';

export interface OptionsTelechargement {
  /** Seules ces origines sont permises, redirections comprises. */
  origines: string[];
  dossier: string;
  etag?: string | null;
  modifieLe?: string | null;
  tailleMax?: number;
  essais?: number;
  delaiBaseMs?: number;
}

export type Telechargement = { etat: 'inchange' } | { etat: 'recu'; chemin: string; empreinte: string; taille: number; etag: string | null; modifieLe: string | null };

class Refus extends Error {}

async function demander(adresse: string, o: OptionsTelechargement): Promise<Response> {
  let url = new URL(adresse);
  for (let sauts = 0; sauts < 5; sauts++) {
    if (!o.origines.includes(url.origin)) throw new Refus(`Hôte non autorisé : ${url.origin}`);
    const entetes: Record<string, string> = { 'user-agent': AGENT };
    if (o.etag) entetes['if-none-match'] = o.etag;
    if (o.modifieLe) entetes['if-modified-since'] = o.modifieLe;
    const r = await fetch(url, { headers: entetes, redirect: 'manual', signal: AbortSignal.timeout(300_000) });
    const suite = r.status >= 300 && r.status < 400 && r.status !== 304 ? r.headers.get('location') : null;
    if (!suite) return r;
    await r.body?.cancel();
    url = new URL(suite, url);
  }
  throw new Refus('Trop de redirections');
}

/** Télécharge sur disque, sans charger en mémoire. Un refus (401, 403, 429…) n'est ni réessayé ni contourné. */
export async function telecharger(adresse: string, o: OptionsTelechargement): Promise<Telechargement> {
  const essais = o.essais ?? 4;
  for (let n = 1; ; n++) {
    try {
      return await essayer(adresse, o);
    } catch (e) {
      if (e instanceof Refus || n >= essais) throw e;
      await attendre((o.delaiBaseMs ?? 2_000) * 2 ** (n - 1));
    }
  }
}

async function essayer(adresse: string, o: OptionsTelechargement): Promise<Telechargement> {
  const r = await demander(adresse, o);
  if (r.status === 304) return { etat: 'inchange' };
  if (!r.ok || !r.body) {
    await r.body?.cancel();
    const message = `HTTP ${r.status} pour ${adresse}`;
    throw r.status >= 400 && r.status < 500 && r.status !== 408 ? new Refus(message) : new Error(message);
  }
  await mkdir(o.dossier, { recursive: true });
  const chemin = join(o.dossier, `${randomUUID()}.partiel`);
  const max = o.tailleMax ?? 300 * 2 ** 20;
  const hachage = createHash('sha256');
  let taille = 0;
  const compteur = new Transform({
    transform(bloc: Buffer, _enc, suite) {
      taille += bloc.length;
      hachage.update(bloc);
      suite(taille > max ? new Refus(`Fichier trop gros (plus de ${max} octets) : ${adresse}`) : null, bloc);
    },
  });
  try {
    await pipeline(Readable.fromWeb(r.body as never), compteur, createWriteStream(chemin));
  } catch (e) {
    await rm(chemin, { force: true });
    throw e;
  }
  return { etat: 'recu', chemin, empreinte: hachage.digest('hex'), taille, etag: r.headers.get('etag'), modifieLe: r.headers.get('last-modified') };
}
