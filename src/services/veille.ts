import { afficherMoment, joursRestants } from '@/noyau/dates';
import { jugerBatiment, type Verdict } from '@/noyau/batiment';
import { classer, type Pertinence } from '@/noyau/filtre';
import { afficherMontant } from '@/noyau/montants';
import { verifierPortee, type PreuvePublique } from '@/noyau/portee';
import { calculerFins, fenetreProchainAppel } from '@/noyau/renouvellement';
import { NOMS_ZONES, situer, type Situation, type Zone } from '@/noyau/territoire';
import type { AvisNormalise } from '@/sources/types';
import type { Message } from './courriel';
import { evaluer } from './evaluation';

/**
 * Veille sans serveur ni base : tout l'état tient dans deux petits documents JSON.
 * Mêmes règles que le site complet (filtre, territoire, preuve publique, score). Sert en attendant la mise en ligne.
 */
/** pour_toi : vitres et type de bâtiment connu. a_confirmer : vitres, hauteur inconnue. autre : gouttières, pression. */
export type Rubrique = 'pour_toi' | 'a_confirmer' | 'a_verifier' | 'autre' | 'ecarte';

export interface AvisSuivi {
  rubrique: Rubrique;
  /** Pourquoi il est dans cette rubrique, en mots simples. */
  motif: string;
  cle: string;
  numero: string;
  titre: string;
  organisme: string;
  secteur: string | null;
  territoire: Situation['statut'];
  pertinence: Pertinence;
  voletVitres: boolean;
  verifie: boolean;
  manques: string[];
  procedure: string | null;
  lien: string | null;
  publieLe: string | null;
  fermeLe: string | null;
  valeur: number | null;
  score: number | null;
  confiance: number;
  decision: string;
  raisons: string[];
  detecteLe: string;
  versionLe: string | null;
}

export interface ContratSuivi {
  cle: string;
  numero: string;
  titre: string;
  organisme: string;
  secteur: string | null;
  pertinence: Pertinence;
  batiment: Verdict;
  motif: string;
  lien: string | null;
  fournisseurs: { nom: string; montant: number | null }[];
  soumissionnaires: number;
  attribueLe: string | null;
  fin: string | null;
  prochainDebut: string | null;
  prochainFin: string | null;
}

export interface EtatSource {
  verifieLe: string | null;
  nouveauteLe: string | null;
  erreur: string | null;
  fichiers: Record<string, { etag: string | null; modifieLe: string | null }>;
}

export interface Etat {
  ouverts: AvisSuivi[];
  contrats: ContratSuivi[];
  /** Clé d'alerte → date. Empêche tout envoi en double. */
  alertes: Record<string, string>;
  sources: Record<string, EtatSource>;
}

export const ETAT_VIDE: Etat = { ouverts: [], contrats: [], alertes: {}, sources: {} };

export interface Lecture {
  source: string;
  statut: PreuvePublique['sourceStatut'];
  avis: AvisNormalise[];
}

export type Suivi = Record<string, { decision?: string | null }>;

export interface Alerte {
  type: 'nouveau' | 'report' | 'annule' | 'rappel';
  cle: string;
  avis: AvisSuivi;
  jours?: number;
  avant?: string | null;
}

const RUBRIQUES: Rubrique[] = ['pour_toi', 'a_confirmer', 'a_verifier', 'autre', 'ecarte'];
const SEUILS = [1, 3, 7, 14];
const JOUR = 86_400_000;
/** Sert aussi d'identifiant de document : lettres, chiffres, tirets. */
const cleDe = (source: string, id: string) => `${source}_${id}`.replace(/[^\w-]/g, '_');
const texte = (d: Date | null | undefined) => d?.toISOString() ?? null;

function ranger(c: ReturnType<typeof classer>, verifie: boolean, manques: string[], b: ReturnType<typeof jugerBatiment>): { rubrique: Rubrique; motif: string } {
  if (c.pertinence === 'secondaire') return { rubrique: 'ecarte', motif: c.voletVitres ? 'Contrat d’entretien ménager complet, vitres comprises : pas un contrat de vitres seul' : 'Entretien ménager, sans vitres' };
  if (b.verdict === 'trop_haut') return { rubrique: 'ecarte', motif: `Trop haut pour toi. ${b.raison}` };
  if (!verifie) return { rubrique: 'a_verifier', motif: `Il manque la preuve d’un processus public : ${manques.join(', ')}` };
  if (c.pertinence === 'a_verifier') return { rubrique: 'a_verifier', motif: c.motifs[0] ?? 'Pertinence à confirmer' };
  if (c.pertinence === 'connexe') return { rubrique: 'autre', motif: 'Gouttières, lavage à pression ou nettoyage extérieur' };
  return { rubrique: b.verdict === 'convient' ? 'pour_toi' : 'a_confirmer', motif: b.raison };
}

function decrire(a: AvisNormalise, l: Lecture, ancien: AvisSuivi | undefined, maintenant: Date): AvisSuivi {
  const c = classer({ titre: a.titre, description: a.description, lots: a.lots?.map((x) => x.titre), codes: a.codes, nature: a.nature });
  const lieu = situer({ ville: a.organisme.ville, codePostal: a.organisme.codePostal, regions: a.regions ?? [], organisme: a.organisme.nom, texte: a.titre });
  const procedure = a.typeProcedure ?? ancien?.procedure ?? null;
  const lien = a.lienOfficiel ?? ancien?.lien ?? null;
  const portee = verifierPortee({ organisme: a.organisme.nom, lienOfficiel: lien, typeProcedure: procedure, sourceStatut: l.statut });
  const fermeLe = a.fermeLe ?? (ancien?.fermeLe ? new Date(ancien.fermeLe) : null);
  const valeur = a.valeurEstimee ?? ancien?.valeur ?? null;
  const e = evaluer({ pertinence: c.pertinence, voletVitres: c.voletVitres, zone: lieu.zone, statutTerritoire: lieu.statut, valeur, dureeMois: a.dureeMois ?? null, fermeLe, soumissionnairesPasses: null }, maintenant);
  const b = jugerBatiment({ titre: a.titre, organisme: a.organisme.nom, lots: a.lots?.map((x) => x.titre) });
  return {
    ...ranger(c, portee.verifie, portee.manques, b),
    cle: cleDe(l.source, a.identifiantSource),
    numero: a.numero, titre: a.titre, organisme: a.organisme.nom, secteur: lieu.zone && NOMS_ZONES[lieu.zone as Zone], territoire: lieu.statut,
    pertinence: c.pertinence, voletVitres: c.voletVitres, verifie: portee.verifie, manques: portee.manques, procedure, lien,
    publieLe: texte(a.publieLe) ?? ancien?.publieLe ?? null, fermeLe: texte(fermeLe), valeur,
    score: e.score.score, confiance: e.score.confiance, decision: e.decision,
    // Le nombre de jours change chaque matin : la page le calcule elle-même.
    raisons: e.raisons.filter((r) => !r.startsWith('Ferme')),
    detecteLe: ancien?.detecteLe ?? maintenant.toISOString(), versionLe: texte(a.versionLe),
  };
}

function contrat(a: AvisNormalise, s: AvisSuivi): ContratSuivi | null {
  const b = jugerBatiment({ titre: a.titre, organisme: a.organisme.nom, lots: a.lots?.map((x) => x.titre) });
  const attributions = a.attributions ?? [];
  if (attributions.length === 0) return null;
  const derniere = attributions.map((x) => x.fin).filter((d): d is Date => Boolean(d)).sort((x, y) => y.getTime() - x.getTime())[0];
  const { finFerme } = calculerFins({ debut: a.debutContrat ?? null, fin: a.finContrat ?? derniere ?? null, dureeMois: a.dureeMois ?? null, options: a.optionsMois ?? [] });
  const f = fenetreProchainAppel({ finFerme, avancesPassees: [] });
  return {
    cle: s.cle, numero: s.numero, titre: s.titre, organisme: s.organisme, secteur: s.secteur, pertinence: s.pertinence, batiment: b.verdict, motif: b.raison, lien: s.lien,
    fournisseurs: attributions.filter((x) => x.fournisseur).map((x) => ({ nom: x.fournisseur!, montant: x.montant ?? null })),
    soumissionnaires: a.soumissionnaires?.length ?? 0,
    attribueLe: texte(attributions.map((x) => x.attribueLe).filter((d): d is Date => Boolean(d)).sort((x, y) => y.getTime() - x.getTime())[0] ?? a.fermeLe), fin: texte(finFerme), prochainDebut: texte(f?.debut), prochainFin: texte(f?.fin),
  };
}

/** Ajoute les nouvelles lectures à l'état et dit quoi signaler. Rejouable : la même lecture ne redonne jamais la même alerte. */
export function mettreAJour(etat: Etat, lectures: Lecture[], suivi: Suivi = {}, maintenant = new Date()): { etat: Etat; alertes: Alerte[] } {
  const ouverts = new Map(etat.ouverts.map((a) => [a.cle, a]));
  const contrats = new Map(etat.contrats.map((c) => [c.cle, c]));
  const envoyees = { ...etat.alertes };
  const alertes: Alerte[] = [];
  const passe = (cle: string) => suivi[cle]?.decision === 'passer';
  const suivre = (a: AvisSuivi) => !passe(a.cle) && (a.rubrique !== 'ecarte' || Boolean(suivi[a.cle]?.decision));
  const signaler = (x: Alerte) => {
    if (envoyees[x.cle]) return;
    envoyees[x.cle] = maintenant.toISOString();
    alertes.push(x);
  };

  for (const l of lectures) {
    for (const a of l.avis) {
      const cle = cleDe(l.source, a.identifiantSource);
      const ancien = ouverts.get(cle);
      if (ancien?.versionLe && a.versionLe && a.versionLe.getTime() < Date.parse(ancien.versionLe)) continue;
      const s = decrire(a, l, ancien, maintenant);
      if (s.pertinence === 'rejete' || s.territoire === 'hors') {
        ouverts.delete(cle);
        continue;
      }
      if (s.pertinence === 'coeur' || s.pertinence === 'connexe') {
        const c = contrat(a, s);
        if (c) contrats.set(cle, c);
      }
      const ferme = s.fermeLe !== null && Date.parse(s.fermeLe) <= maintenant.getTime();
      if (a.statut !== 'ouvert' || ferme) {
        if (ancien && a.statut === 'annule' && suivre(ancien)) signaler({ type: 'annule', cle: `annule:${cle}`, avis: s });
        ouverts.delete(cle);
        continue;
      }
      ouverts.set(cle, s);
      if (ancien && ancien.fermeLe !== s.fermeLe && suivre(s)) signaler({ type: 'report', cle: `report:${cle}:${s.fermeLe}`, avis: s, avant: ancien.fermeLe });
      if (!ancien && suivre(s)) signaler({ type: 'nouveau', cle: `nouveau:${cle}`, avis: s });
    }
  }

  for (const a of ouverts.values()) {
    if (!a.fermeLe) continue;
    if (Date.parse(a.fermeLe) <= maintenant.getTime()) {
      ouverts.delete(a.cle);
      continue;
    }
    const seuil = SEUILS.find((n) => joursRestants(new Date(a.fermeLe!), maintenant) <= n);
    // Avis découvert une fois ce seuil passé : l'alerte de nouveauté a déjà dit l'essentiel.
    if (seuil && suivre(a) && joursRestants(new Date(a.fermeLe), new Date(a.detecteLe)) > seuil) signaler({ type: 'rappel', cle: `rappel:${a.cle}:${seuil}:${a.fermeLe}`, avis: a, jours: seuil });
  }

  return {
    etat: {
      ouverts: [...ouverts.values()].sort((x, y) => RUBRIQUES.indexOf(x.rubrique) - RUBRIQUES.indexOf(y.rubrique) || (x.fermeLe ?? '9').localeCompare(y.fermeLe ?? '9')),
      contrats: [...contrats.values()].sort((x, y) => (x.fin ?? '9').localeCompare(y.fin ?? '9')),
      // Une alerte de plus d'un an ne peut plus revenir.
      alertes: Object.fromEntries(Object.entries(envoyees).filter(([, d]) => maintenant.getTime() - Date.parse(d) < 400 * JOUR)),
      sources: etat.sources,
    },
    alertes,
  };
}

/** Lit un export de la base de la page (un objet par ligne : id, data) ou un simple fichier JSON (clé vide). */
export function documents(texte: string): Record<string, Record<string, unknown>> {
  if (!texte.trim()) return {};
  try {
    const seul = JSON.parse(texte);
    return 'id' in seul && 'data' in seul ? { [seul.id]: seul.data } : { '': seul };
  } catch {
    return Object.fromEntries(texte.trim().split(/\r?\n/).map((l) => JSON.parse(l)).map((d) => [d.id, d.data]));
  }
}

const echapper = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const moment = (v: string | null | undefined) => (v ? afficherMoment(new Date(v)) : 'Non précisé');
const TITRES: Record<Alerte['type'], string> = { nouveau: 'Nouveau', report: 'Date de fermeture changée', annule: 'Annulé', rappel: 'Ferme bientôt' };
const NOMS_RUBRIQUES: Record<Rubrique, string> = { pour_toi: 'Pour toi', a_confirmer: 'À confirmer', a_verifier: 'À vérifier', autre: 'Autre service', ecarte: 'Suivi par toi' };
const poids = (a: Alerte) => RUBRIQUES.indexOf(a.avis.rubrique) * 10 + ['rappel', 'report', 'nouveau', 'annule'].indexOf(a.type);

/** Un seul courriel par passage. Null s'il n'y a rien d'utile à dire. */
export function rediger(alertes: Alerte[], page: string, maintenant = new Date()): Omit<Message, 'a'> | null {
  if (alertes.length === 0) return null;
  const triees = [...alertes].sort((x, y) => poids(x) - poids(y));
  const blocs = triees.map((x) => {
    const a = x.avis;
    const jours = a.fermeLe ? joursRestants(new Date(a.fermeLe), maintenant) : null;
    const lignes = [
      a.organisme,
      ...(a.secteur ? [a.secteur] : []),
      `${NOMS_RUBRIQUES[a.rubrique]} : ${a.motif}`,
      x.type === 'report' ? `Fermeture : ${moment(x.avant)} → ${moment(a.fermeLe)}` : x.type === 'annule' ? 'L’organisme a annulé cet avis.' : `Ferme le ${moment(a.fermeLe)}${jours === null ? '' : jours === 0 ? " (aujourd'hui)" : ` (dans ${jours} jour${jours > 1 ? 's' : ''})`}`,
      ...(a.valeur ? [`Valeur estimée : ${afficherMontant(a.valeur)}`] : []),
    ];
    return { titre: `${TITRES[x.type]} : ${a.titre}`, lignes, lien: a.lien };
  });
  return {
    objet: `${blocs[0]!.titre}${blocs.length > 1 ? ` (et ${blocs.length - 1} autre${blocs.length > 2 ? 's' : ''})` : ''}`.slice(0, 180),
    texte: `${blocs.map((b) => [b.titre, ...b.lignes, `Avis officiel : ${b.lien ?? 'Non précisé'}`].join('\n')).join('\n\n')}\n\nTa page : ${page}\nVérifie toujours la date et les addendas sur l'avis officiel.`,
    html: `${blocs.map((b) => `<p><strong>${echapper(b.titre)}</strong><br>${b.lignes.map(echapper).join('<br>')}${b.lien ? `<br><a href="${echapper(b.lien)}">Ouvrir l'avis officiel</a>` : ''}</p>`).join('')}<p><a href="${echapper(page)}">Ouvrir ta page</a><br>Vérifie toujours la date et les addendas sur l'avis officiel.</p>`,
  };
}
