import { createReadStream } from 'node:fs';
import { parse } from 'csv-parse';
import { DateTime } from 'luxon';
import { FUSEAU, versUtc } from '@/noyau/dates';
import type { Connecteur } from '@/services/collecte';
import type { AvisNormalise } from './types';

/**
 * AchatsCanada, fichiers CSV du gouvernement ouvert (Licence du gouvernement ouvert, Canada).
 * robots.txt interdit aux robots les pages d'avis : on ne lit que les fichiers, et le lien sert à l'humain.
 */
const BASE = 'https://canadabuys.canada.ca/opendata/pub';
const PAGE_AVIS = 'https://canadabuys.canada.ca/fr/occasions-de-marche/appels-d-offres/';
/** Trop larges pour dire où se font les travaux. */
const REGIONS_VAGUES = new Set(['Canada', 'Québec (sauf RCN)', 'Monde', 'À distance hors site', 'Sans objet']);
const NATURES: Record<string, 'services' | 'travaux' | 'biens'> = { SRV: 'services', SRVTGD: 'services', CNST: 'travaux', GD: 'biens' };
const ENTITES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', ndash: '–', mdash: '—', hellip: '…', bull: '•', eacute: 'é', egrave: 'è', agrave: 'à', ecirc: 'ê', ccedil: 'ç', ocirc: 'ô', icirc: 'î', ucirc: 'û', ugrave: 'ù', acirc: 'â', Eacute: 'É', oelig: 'œ' };

type Ligne = Record<string, string>;
/** Les en-têtes sont bilingues (« title-titre-fra ») : on ne garde que le début et la langue. */
const cle = (entete: string) => entete.replace(/^(\w+)(?:-.*?)?(-(?:eng|fra))?$/, '$1$2');
const texte = (v?: string) => (v ?? '').replace(/&(\w+);/g, (m, n) => ENTITES[n] ?? m).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).trim();
const ligne = (v?: string) => texte(v).replace(/\s+/g, ' ');
const liste = (v?: string) => (v ?? '').split('\n').map((x) => x.replace(/^\*/, '').trim()).filter(Boolean);
const nombre = (v?: string) => (v?.trim() && Number.isFinite(Number(v)) ? Number(v) : null);

function lireLigne(l: Ligne): AvisNormalise | null {
  const fr = (c: string) => l[`${c}-fra`]?.trim() || l[`${c}-eng`]?.trim() || '';
  const attribution = 'contractNumber' in l;
  const reference = ligne(l.referenceNumber);
  const identifiantSource = ligne(l.solicitationNumber) || reference;
  const titre = ligne(fr('title'));
  const organisme = ligne(fr('contractingEntityName'));
  if (!identifiantSource || !titre || !organisme) return null;

  const regions = liste(fr('regionsOfDelivery'));
  const precises = regions.filter((r) => !REGIONS_VAGUES.has(r));
  const statut = attribution ? (fr('awardStatus') === 'Annulé' ? 'annule' : 'attribue') : fr('tenderStatus') === 'Ouvert' ? 'ouvert' : fr('tenderStatus') === 'Annulé' ? 'annule' : 'ferme';
  const url = fr('noticeURL');
  return {
    identifiantSource,
    numero: identifiantSource,
    // L'acheteur fédéral est souvent à Ottawa : sa ville ne dit rien du lieu des travaux.
    organisme: { nom: organisme, ville: null },
    titre,
    description: texte(fr(attribution ? 'awardDescription' : 'tenderDescription')) || null,
    nature: NATURES[liste(l.procurementCategory)[0] ?? ''] ?? null,
    typeProcedure: ligne(fr('noticeType')) || ligne(fr('procurementMethod')) || null,
    statut,
    publieLe: attribution ? null : versUtc(l.publicationDate),
    fermeLe: versUtc(l.tenderClosingDate),
    debutContrat: versUtc(l.expectedContractStartDate),
    finContrat: versUtc(l.expectedContractEndDate),
    lienOfficiel: /^https:\/\//.test(url) ? url : reference ? PAGE_AVIS + encodeURIComponent(reference.toLowerCase()) : null,
    codes: liste(l.unspsc),
    // Régions précises : elles situent les travaux. Régions vagues seulement : le lieu reste inconnu.
    regions: precises,
    versionLe: versUtc(l.amendmentDate) ?? versUtc(l.publicationDate),
    documents: (fr('attachment') ? fr('attachment').split(',') : []).map((a) => a.trim()).filter((a) => a.startsWith('https://')).map((adresse) => ({ titre: decodeURIComponent(adresse.split(/[/?]/).filter(Boolean).at(-1)!), adresse })),
    attributions: attribution
      ? [{ identifiant: ligne(l.contractNumber) || reference, fournisseur: ligne(fr('supplierLegalName')) || null, montant: l.contractCurrency && l.contractCurrency !== 'CAD' ? null : nombre(l.totalContractValue) || null, attribueLe: versUtc(l.contractAwardDate), debut: versUtc(l.contractStartDate), fin: versUtc(l.contractEndDate) }]
      : [],
    contacts: [{ nom: ligne(l.contactInfoName) || null, courriel: ligne(l.contactInfoEmail) || null, telephone: ligne(l.contactInfoPhone) || null }],
  };
}

async function lire(chemin: string): Promise<AvisNormalise[]> {
  const lecteur = parse({ bom: true, columns: (e: string[]) => e.map(cle), relax_column_count: true, relax_quotes: true, skip_empty_lines: true });
  // pipe() seul ne transmet pas les erreurs de lecture : la boucle attendrait sans fin.
  const fichier = createReadStream(chemin);
  fichier.on('error', (e) => lecteur.destroy(e));
  fichier.pipe(lecteur);
  const avis = new Map<string, AvisNormalise>();
  let lues = 0;
  let illisibles = 0;
  for await (const l of lecteur as AsyncIterable<Ligne>) {
    if (lues++ === 0 && !['solicitationNumber', 'title-fra', 'contractingEntityName-fra', 'unspsc'].every((c) => c in l)) throw new Error("Format inattendu d'AchatsCanada : des colonnes manquent.");
    const a = lireLigne(l);
    if (!a) {
      illisibles++;
      continue;
    }
    const connu = avis.get(a.identifiantSource);
    if (!connu) {
      avis.set(a.identifiantSource, a);
      continue;
    }
    // Un même appel peut donner plusieurs contrats, sur plusieurs lignes.
    connu.attributions!.push(...a.attributions!.filter((x) => !connu.attributions!.some((y) => y.identifiant === x.identifiant)));
    if (a.statut === 'attribue') connu.statut = 'attribue';
  }
  if (lues === 0) throw new Error("Format inattendu d'AchatsCanada : le fichier est vide.");
  if (illisibles > lues * 0.05) throw new Error(`Format inattendu d'AchatsCanada : ${illisibles} lignes illisibles sur ${lues}.`);
  return [...avis.values()];
}

export const achatscanada: Connecteur = {
  id: 'achatscanada',
  origines: ['https://canadabuys.canada.ca'],
  pauseMs: 5_000,
  lire,
  async lister({ dejaTraites }) {
    const semaine = DateTime.now().setZone(FUSEAU).toFormat("kkkk-'S'WW");
    return [
      { nom: 'nouveaux', adresse: `${BASE}/newTenderNotice-nouvelAvisAppelOffres.csv` },
      { nom: 'ouverts', adresse: `${BASE}/openTenderNotice-ouvertAvisAppelOffres.csv` },
      // Plus de 100 Mo : une fois par semaine suffit pour l'historique.
      { nom: `attributions@${semaine}`, adresse: `${BASE}/awardNoticeComplete-avisAttributionComplet.csv` },
    ].filter((f) => !f.nom.startsWith('attributions') || !dejaTraites.has(f.nom));
  },
};
