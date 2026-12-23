import { readFile } from 'node:fs/promises';
import type { Connecteur, FichierSource } from '@/services/collecte';
import type { AvisNormalise } from './types';

/**
 * SEAO, données ouvertes du Secrétariat du Conseil du trésor sur Données Québec (CC-BY 4.0).
 * On lit le catalogue .jsonld plutôt que l'API : robots.txt exclut /recherche/api/ et demande 10 secondes entre deux visites.
 */
const CATALOGUE = 'https://www.donneesquebec.ca/recherche/dataset_series/d23b2e02-085d-43e5-9e6e-e1d558ebfdd5.jsonld';

interface Partie { id?: string; name?: string; roles?: string[]; address?: { locality?: string; postalCode?: string }; details?: { neq?: string } }
interface Classification { id?: string }
interface Diffusion {
  ocid?: string;
  id?: string;
  date?: string;
  parties?: Partie[];
  buyer?: { id?: string; name?: string };
  tender?: {
    id?: string;
    title?: string;
    status?: string;
    items?: { classification?: Classification; additionalClassifications?: Classification[] }[];
    procurementMethodDetails?: string;
    mainProcurementCategory?: string;
    tenderPeriod?: { startDate?: string; endDate?: string };
    tenderers?: { id?: string; name?: string }[];
    documents?: { url?: string }[];
    lots?: { id?: string; title?: string; contractPeriod?: { startDate?: string } }[];
  };
  bids?: { id?: string; value?: number; valueUnit?: string; relatedLots?: string[] }[];
  awards?: { id?: string; date?: string; value?: { amount?: number }; suppliers?: { id?: string; name?: string }[] }[];
  contracts?: { id?: string; awardID?: string; period?: { endDate?: string } }[];
}

const NATURES = { services: 'services', works: 'travaux', goods: 'biens' } as const;

const date = (v?: string | null): Date | null => {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

/** L'identifiant d'une diffusion est l'instant de sa mise à jour, en temps universel : 20261216164712. */
const instant = (id?: string): Date | null => {
  const m = id?.match(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/);
  return m ? date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`) : null;
};

const net = (v?: string) => (v ?? '').replace(/\s+/g, ' ').trim();

/** Certains noms d'organismes se terminent par un point ajouté par le SEAO : « Loto-Québec . ». On garde celui de « inc. ». */
const nomPropre = (v?: string) => {
  const n = net(v);
  return /\b(?:inc|lt[ée]e|ltd|enr|corp|cie|s\.e\.[cn]|c)\.$/i.test(n) ? n : n.replace(/[ .]+$/, '');
};

export function lireDiffusion(x: Diffusion): AvisNormalise | null {
  const t = x.tender;
  const acheteur = x.buyer?.name ? x.buyer : x.parties?.find((p) => p.roles?.includes('buyer'));
  if (!x.ocid || !net(t?.title) || !t || !acheteur?.name) return null;
  const parties = new Map((x.parties ?? []).map((p) => [p.id, p]));
  const adresse = parties.get(acheteur.id)?.address;
  const lots = (t.lots ?? []).filter((l) => l.id).map((l) => ({ numero: l.id!, titre: net(l.title) || l.id! }));
  const offres = x.bids ?? [];

  const attributions = (x.awards ?? []).filter((a) => a.id).map((a) => {
    const f = a.suppliers?.[0];
    // Le lot n'est relié au contrat que si une soumission du même fournisseur, au même montant, le nomme.
    const reliees = offres.filter((o) => o.id === f?.id && o.value === a.value?.amount && o.relatedLots?.length === 1);
    const lot = reliees.length === 1 ? lots.find((l) => l.numero === reliees[0]!.relatedLots![0])?.titre : undefined;
    return {
      identifiant: a.id!,
      fournisseur: net(f?.name) || null,
      neq: parties.get(f?.id)?.details?.neq ?? null,
      montant: a.value?.amount ?? null,
      attribueLe: date(a.date),
      fin: date(x.contracts?.find((c) => c.awardID === a.id)?.period?.endDate),
      lot: lot ?? null,
    };
  });

  const gagnants = new Set((x.awards ?? []).flatMap((a) => (a.suppliers ?? []).map((s) => s.id)));
  const soumissionnaires = (t.tenderers ?? []).filter((s) => net(s.name)).map((s) => {
    const siennes = offres.filter((o) => o.id === s.id);
    return {
      nom: net(s.name),
      neq: parties.get(s.id)?.details?.neq ?? null,
      // Plusieurs lots : un seul montant serait trompeur. L'unité « 1 » est un montant total en dollars.
      montant: siennes.length === 1 && siennes[0]!.valueUnit === '1' ? (siennes[0]!.value ?? null) : null,
      gagnant: gagnants.size > 0 ? gagnants.has(s.id) : null,
    };
  });

  const debuts = (t.lots ?? []).map((l) => date(l.contractPeriod?.startDate)).filter((d) => d !== null).sort((a, b) => a.getTime() - b.getTime());
  const codes = (t.items ?? []).flatMap((i) => [i.classification?.id, ...(i.additionalClassifications ?? []).map((c) => c.id)]).filter((c): c is string => Boolean(c));
  return {
    identifiantSource: x.ocid,
    numero: net(t.id) || x.ocid.split('-').at(-1)!,
    organisme: { nom: nomPropre(acheteur.name), identifiant: acheteur.id ?? null, ville: net(adresse?.locality) || null, codePostal: net(adresse?.postalCode) || null },
    titre: net(t.title),
    nature: NATURES[t.mainProcurementCategory as keyof typeof NATURES] ?? null,
    typeProcedure: net(t.procurementMethodDetails) || null,
    statut: t.status === 'cancelled' ? 'annule' : t.status === 'active' ? 'ouvert' : attributions.length > 0 ? 'attribue' : 'ferme',
    publieLe: date(t.tenderPeriod?.startDate) ?? date(x.date),
    fermeLe: date(t.tenderPeriod?.endDate),
    debutContrat: debuts[0] ?? null,
    lienOfficiel: t.documents?.find((d) => d.url)?.url ?? null,
    codes: [...new Set(codes)],
    versionLe: instant(x.id),
    lots,
    attributions,
    soumissionnaires,
  };
}

async function lister({ lireJson, dejaTraites }: Parameters<Connecteur['lister']>[0]): Promise<FichierSource[]> {
  const c = (await lireJson(CATALOGUE)) as { '@graph'?: Record<string, any>[] };
  const parTitre = new Map<string, { genre: string; fin: string; modifie: string; fichier: FichierSource }>();
  for (const n of c['@graph'] ?? []) {
    const titre = String(n['dct:title'] ?? '');
    const m = titre.match(/^(mensuel|hebdo)_\d{8}_(\d{8})\.json$/);
    const adresse = n['dcat:accessURL']?.['@id'] ?? n['dcat:downloadURL']?.['@id'];
    if (!m || !adresse) continue;
    const modifie = String(n['dct:modified']?.['@value'] ?? n['dct:issued']?.['@value'] ?? '').slice(0, 19);
    const connu = parTitre.get(titre);
    if (connu && connu.modifie >= modifie) continue;
    // La date fait partie du nom : un fichier republié est donc relu, et un fichier déjà traité n'est jamais redemandé.
    parTitre.set(titre, { genre: m[1]!, fin: m[2]!, modifie, fichier: { nom: `${titre}@${modifie}`, adresse, publieLe: date(modifie && `${modifie}Z`) } });
  }
  const tous = [...parTitre.values()];
  if (tous.length === 0) throw new Error('Aucun fichier JSON du SEAO dans le catalogue : sa forme a peut-être changé.');
  const dernierMois = tous.filter((f) => f.genre === 'mensuel').map((f) => f.fin).sort().at(-1) ?? '';
  return tous
    .filter((f) => f.genre === 'mensuel' || f.fin > dernierMois)
    .sort((a, b) => a.fin.localeCompare(b.fin))
    .map((f) => f.fichier)
    .filter((f) => !dejaTraites.has(f.nom));
}

async function lire(chemin: string, signaler?: (message: string) => void): Promise<AvisNormalise[]> {
  const contenu = JSON.parse(await readFile(chemin, 'utf8')) as { releases?: Diffusion[] };
  if (!Array.isArray(contenu.releases)) throw new Error('Format inattendu du SEAO : la liste « releases » est absente.');
  const pleines = contenu.releases.filter((x) => x.tender);
  const vides = contenu.releases.length - pleines.length;
  if (vides > 0) signaler?.(`${vides} avis sur ${contenu.releases.length} publiés sans contenu par le SEAO dans ce fichier : ni titre, ni procédure.`);
  const avis = pleines.map(lireDiffusion).filter((a) => a !== null);
  if (avis.length < pleines.length * 0.95 || pleines.length < contenu.releases.length * 0.4) throw new Error(`Format inattendu du SEAO : ${contenu.releases.length - avis.length} avis illisibles sur ${contenu.releases.length}.`);
  return avis;
}

export const seao: Connecteur = { id: 'seao-donnees', origines: ['https://www.donneesquebec.ca'], pauseMs: 10_000, lister, lire };
