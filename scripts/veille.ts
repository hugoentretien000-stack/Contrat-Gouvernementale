// Veille sans serveur : lit les sources officielles, met à jour deux documents JSON et prépare le courriel s'il y a du nouveau.
//   npx tsx scripts/veille.ts --veille ancien.json --contrats anciens.json [--suivi suivi.json] --page https://… --sortie dossier
// Écrit dans le dossier de sortie : veille.json, contrats.json et, seulement s'il y a quelque chose à dire, courriel.json.
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as attendre } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import type { AvisNormalise } from '../src/sources/types';
import type { Connecteur } from '../src/services/collecte';
import { telecharger } from '../src/services/telechargement';
import { documents, ETAT_VIDE, mettreAJour, rediger, type Etat, type EtatSource, type Lecture, type Suivi } from '../src/services/veille';
import { CONNECTEURS } from '../src/sources/index';
import { REGISTRE } from '../src/sources/registre';

const { values: o } = parseArgs({ options: { veille: { type: 'string' }, contrats: { type: 'string' }, suivi: { type: 'string' }, page: { type: 'string', default: '' }, sortie: { type: 'string', default: 'donnees/veille' } } });
const lire = async (chemin?: string) => {
  if (!chemin) return {};
  // Un état annoncé mais introuvable ferait tout renvoyer comme nouveau : mieux vaut s'arrêter.
  if (!existsSync(chemin)) throw new Error(`Fichier introuvable : ${chemin}`);
  return documents(await readFile(chemin, 'utf8'));
};
const premier = (d: Record<string, Record<string, unknown>>) => Object.values(d)[0] as Record<string, any> | undefined;
const maintenant = new Date();
/** Au-delà, la source a sans doute republié tout son historique : on lit les plus récents seulement. */
const FICHIERS_MAX = 6;

async function lireSource(k: Connecteur, ancien: EtatSource | undefined): Promise<{ avis: AvisNormalise[]; etat: EtatSource }> {
  const fichiers = { ...ancien?.fichiers };
  const commun = { origines: k.origines, dossier: join(tmpdir(), 'veille') };
  const lireJson = async (adresse: string) => {
    const r = await telecharger(adresse, commun);
    if (r.etat !== 'recu') throw new Error(`Réponse vide de ${adresse}`);
    const t = await readFile(r.chemin, 'utf8');
    await rm(r.chemin, { force: true });
    return JSON.parse(t);
  };
  const liste = await k.lister({ lireJson, dejaTraites: new Set(Object.keys(fichiers)) });
  const avis: AvisNormalise[] = [];
  for (const f of liste.slice(0, -FICHIERS_MAX)) fichiers[f.nom] = { etag: null, modifieLe: null };
  for (const f of liste.slice(-FICHIERS_MAX)) {
    if (k.pauseMs) await attendre(k.pauseMs);
    const r = await telecharger(f.adresse, { ...commun, etag: fichiers[f.nom]?.etag, modifieLe: fichiers[f.nom]?.modifieLe });
    if (r.etat === 'inchange') continue;
    const lus = await k.lire(r.chemin);
    await rm(r.chemin, { force: true });
    console.log(`${k.id} : ${f.nom}, ${lus.length} avis lus`);
    avis.push(...lus);
    fichiers[f.nom] = { etag: r.etag, modifieLe: r.modifieLe };
  }
  const quand = maintenant.toISOString();
  return { avis, etat: { verifieLe: quand, nouveauteLe: avis.length > 0 ? quand : (ancien?.nouveauteLe ?? null), erreur: null, fichiers } };
}

const veille = premier(await lire(o.veille));
const anciensContrats = premier(await lire(o.contrats));
const etat: Etat = { ...ETAT_VIDE, ...veille, contrats: anciensContrats?.contrats ?? [] };
const suivi = (await lire(o.suivi)) as Suivi;

const lectures: Lecture[] = [];
const sources = { ...etat.sources };
let pannes = 0;
for (const { connecteur: k } of CONNECTEURS) {
  try {
    const r = await lireSource(k, sources[k.id]);
    sources[k.id] = r.etat;
    lectures.push({ source: k.id, statut: REGISTRE.find((s) => s.id === k.id)!.statut, avis: r.avis });
  } catch (e) {
    pannes++;
    const erreur = e instanceof Error ? e.message : String(e);
    console.error(`${k.id} : EN PANNE. ${erreur}`);
    sources[k.id] = { ...(sources[k.id] ?? { verifieLe: null, nouveauteLe: null, fichiers: {} }), erreur };
  }
}

const r = mettreAJour({ ...etat, sources }, lectures, suivi, maintenant);
await mkdir(o.sortie!, { recursive: true });
const { contrats, ...reste } = r.etat;
await writeFile(join(o.sortie!, 'veille.json'), JSON.stringify({ maj: maintenant.toISOString(), ...reste }));
await writeFile(join(o.sortie!, 'contrats.json'), JSON.stringify({ maj: maintenant.toISOString(), contrats }));
const courriel = rediger(r.alertes, o.page!, maintenant);
await rm(join(o.sortie!, 'courriel.json'), { force: true });
if (courriel) await writeFile(join(o.sortie!, 'courriel.json'), JSON.stringify(courriel, null, 2));
const n = (x: string) => r.etat.ouverts.filter((a) => a.rubrique === x).length;
console.log(`Ouverts : ${n('pour_toi')} pour toi, ${n('a_confirmer')} à confirmer, ${n('a_verifier')} à vérifier, ${n('autre')} autres, ${n('ecarte')} écartés. Contrats suivis : ${contrats.length}.`);
console.log(courriel ? `COURRIEL À ENVOYER : ${courriel.objet}` : 'Aucun courriel à envoyer.');
// Les deux sources en panne : l'état n'a rien appris, le passage est un échec.
if (pannes === CONNECTEURS.length) process.exitCode = 1;
