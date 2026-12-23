import { DateTime } from 'luxon';
import type pg from 'pg';
import { afficherMoment, FUSEAU, joursRestants } from '@/noyau/dates';
import { afficherMontant } from '@/noyau/montants';
import type { Expediteur, Message } from './courriel';

const SEUILS_RAPPEL = [1, 3, 7, 14];

/** Ce qui peut être montré comme occasion : preuve publique, territoire, un service que Hugo offre, 4 étages ou moins (ou hauteur à confirmer), pas un doublon. */
export const VISIBLE = `a.doublon_de is null and a.processus_public_verifie and a.pertinence in ('coeur', 'connexe') and a.batiment <> 'trop_haut' and a.statut_territoire <> 'hors'`;

export async function preparerNotifications(pool: pg.Pool, maintenant = new Date()): Promise<void> {
  // Nouveautés. Immédiat : cœur de métier dans le territoire. Le reste attend le résumé du matin.
  await pool.query(
    `insert into notifications (organisation_id, avis_id, type, cle, titre, priorite, cree_le)
     select p.organisation_id, a.id, 'nouveau', 'nouveau:' || a.id, a.titre,
       case when ${VISIBLE} and a.pertinence = 'coeur' and a.statut_territoire in ('dans', 'inconnu') then 'immediate' else 'resume' end, $1
     from avis a cross join profil_entreprise p
     where a.doublon_de is null and a.pertinence in ('coeur', 'connexe', 'a_verifier') and a.batiment <> 'trop_haut' and a.statut_territoire <> 'hors' and a.statut = 'ouvert'
       and (a.ferme_le is null or a.ferme_le > $1)
       and (a.zone is null or a.zone = 'peripherie' or a.zone = any(p.zones))
     on conflict (organisation_id, cle) do nothing`,
    [maintenant],
  );
  // Report, addenda, annulation sur un avis que Hugo n'a pas écarté.
  await pool.query(
    `insert into notifications (organisation_id, avis_id, type, cle, titre, priorite, cree_le)
     select p.organisation_id, a.id, 'changement', 'changement:' || v.id, a.titre, 'immediate', $1
     from versions_avis v join avis a on a.id = v.avis_id cross join profil_entreprise p
     left join suivis_avis s on s.avis_id = a.id and s.organisation_id = p.organisation_id
     where v.important and v.vu_le > $1::timestamptz - interval '7 days' and ${VISIBLE}
       and (a.pertinence = 'coeur' or s.decision is not null) and s.decision is distinct from 'passer'
       -- Seulement ce qui change APRÈS la première alerte envoyée (elle porte déjà les bonnes dates) :
       -- l'historique importé d'un coup ne doit rien envoyer.
       and (s.decision is not null or exists (select 1 from notifications n where n.organisation_id = p.organisation_id and n.avis_id = a.id and n.type = 'nouveau' and n.envoyee_le <= v.vu_le))
     on conflict (organisation_id, cle) do nothing`,
    [maintenant],
  );
}

export async function preparerRappels(pool: pg.Pool, maintenant = new Date()): Promise<void> {
  const r = await pool.query(
    `select p.organisation_id, a.id, a.titre, a.ferme_le, a.visite_le, a.detecte_le
     from avis a cross join profil_entreprise p left join suivis_avis s on s.avis_id = a.id and s.organisation_id = p.organisation_id
     where ${VISIBLE} and a.statut = 'ouvert' and (a.ferme_le > $1 or a.visite_le > $1)
       and (s.decision in ('repondre', 'etudier', 'surveiller') or (s.decision is null and a.pertinence = 'coeur' and a.statut_territoire = 'dans'))`,
    [maintenant],
  );
  for (const a of r.rows) {
    for (const [type, echeance] of [['rappel', a.ferme_le], ['rappel_visite', a.visite_le]] as [string, Date | null][]) {
      if (!echeance || echeance <= maintenant) continue;
      const seuil = SEUILS_RAPPEL.find((s) => joursRestants(echeance, maintenant) <= s);
      // Avis découvert une fois ce seuil passé : l'alerte de nouveauté a déjà dit l'essentiel.
      if (!seuil || joursRestants(echeance, a.detecte_le) <= seuil) continue;
      await pool.query(
        `insert into notifications (organisation_id, avis_id, type, cle, titre, priorite, cree_le) values ($1, $2, $3, $4, $5, $6, $7) on conflict (organisation_id, cle) do nothing`,
        [a.organisation_id, a.id, type, `${type}:${a.id}:${seuil}:${echeance.toISOString()}`, a.titre, seuil <= 3 ? 'immediate' : 'resume', maintenant],
      );
    }
  }
}

// ---------------------------------------------------------------- Rédaction
const echapper = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const NOMS_CHAMPS: Record<string, string> = { ferme_le: 'Fermeture', questions_avant: 'Fin des questions', visite_le: 'Visite', statut: 'État', documents: 'Nouveau document', titre: 'Titre', valeur_estimee: 'Valeur estimée' };
const valeurLisible = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? afficherMoment(new Date(v)) : v === null ? 'aucun' : String(v));
const ENTETES: Record<string, string> = { nouveau: 'Nouveau', changement: 'Changement', rappel: 'Fermeture bientôt', rappel_visite: 'Visite bientôt' };

interface Element {
  id: string;
  avis_id: string;
  type: string;
  cle: string;
  titre: string;
  organisme: string;
  ferme_le: Date | null;
  visite_le: Date | null;
  valeur_estimee: number | null;
  lien_officiel: string | null;
  processus_public_verifie: boolean;
  pertinence: string;
  changements: Record<string, { avant: unknown; apres: unknown }> | null;
}

function decrire(n: Element, maintenant: Date): { titre: string; lignes: string[]; fiche: string } {
  const jours = n.ferme_le ? joursRestants(n.ferme_le, maintenant) : null;
  const lignes = [n.organisme];
  if (!n.processus_public_verifie || n.pertinence === 'a_verifier') lignes.push('À vérifier : la preuve ou la pertinence est incomplète');
  lignes.push(n.ferme_le ? `Ferme le ${afficherMoment(n.ferme_le)} (${jours === 0 ? "aujourd'hui" : `dans ${jours} jour${jours! > 1 ? 's' : ''}`})` : 'Fermeture : Non précisé');
  if (n.type === 'rappel_visite' && n.visite_le) lignes.push(`Visite le ${afficherMoment(n.visite_le)}`);
  if (n.valeur_estimee) lignes.push(`Valeur estimée : ${afficherMontant(n.valeur_estimee)}`);
  if (n.type === 'changement') {
    for (const [k, v] of Object.entries(n.changements ?? {})) if (NOMS_CHAMPS[k]) lignes.push(`${NOMS_CHAMPS[k]} : ${valeurLisible(v.avant)} → ${valeurLisible(v.apres)}`);
  }
  return { titre: `${ENTETES[n.type] ?? ''} : ${n.titre}`, lignes, fiche: `${process.env.URL_SITE ?? 'http://localhost:3000'}/occasions/${n.avis_id}` };
}

function rediger(a: string, objet: string, elements: Element[], maintenant: Date): Message {
  const blocs = elements.map((n) => ({ ...decrire(n, maintenant), officiel: n.lien_officiel }));
  return {
    a,
    objet,
    texte: blocs.map((b) => [b.titre, ...b.lignes, `Fiche : ${b.fiche}`, `Avis officiel : ${b.officiel ?? 'Non précisé'}`].join('\n')).join('\n\n'),
    html: blocs
      .map((b) => `<div style="margin:0 0 24px;font-family:sans-serif;font-size:16px;line-height:1.5"><strong>${echapper(b.titre)}</strong><br>${b.lignes.map(echapper).join('<br>')}<br><a href="${echapper(b.fiche)}">Voir la fiche</a>${b.officiel ? ` &nbsp; <a href="${echapper(b.officiel)}">Avis officiel</a>` : ''}</div>`)
      .join(''),
  };
}

// ---------------------------------------------------------------- Envoi
async function envoyerGroupe(pool: pg.Pool, envoyer: Expediteur, maintenant: Date, priorites: string[], objet: (e: Element[]) => string, garder: (p: { silence_debut: number; silence_fin: number; heure_resume: number }) => boolean) {
  const profils = (await pool.query('select * from profil_entreprise where courriel_alertes is not null')).rows;
  let erreur: unknown;
  for (const p of profils) {
    if (!garder(p)) continue;
    const elements: Element[] = (
      await pool.query(
        `select n.id, n.avis_id, n.type, n.cle, a.titre, o.nom organisme, a.ferme_le, a.visite_le, a.valeur_estimee, a.lien_officiel, a.processus_public_verifie, a.pertinence, v.changements
         from notifications n join avis a on a.id = n.avis_id join organismes_publics o on o.id = a.organisme_id
         left join versions_avis v on n.type = 'changement' and v.id::text = split_part(n.cle, ':', 2)
         where n.organisation_id = $1 and n.envoyee_le is null and n.priorite = any($2)
         order by (a.pertinence = 'coeur') desc, a.ferme_le nulls last`,
        [p.organisation_id, priorites],
      )
    ).rows;
    if (elements.length === 0) continue;
    const ids = elements.map((e) => e.id);
    try {
      await envoyer(rediger(p.courriel_alertes, objet(elements), elements, maintenant));
      await pool.query('update notifications set envoyee_le = $2, erreur = null where id = any($1)', [ids, maintenant]);
      await pool.query('update avis set alerte_le = $2 where id = any($1) and alerte_le is null', [elements.map((e) => e.avis_id), maintenant]);
    } catch (e) {
      erreur = e;
      await pool.query('update notifications set erreur = $2 where id = any($1)', [ids, e instanceof Error ? e.message : String(e)]);
    }
  }
  // Remonter l'erreur : la file de tâches réessaiera et la panne sera visible.
  if (erreur) throw erreur;
}

const heureLocale = (d: Date) => DateTime.fromJSDate(d, { zone: FUSEAU }).hour;
/** Début égal à fin : aucune heure silencieuse. */
export const enSilence = (h: number, debut: number, fin: number) => (debut === fin ? false : debut < fin ? h >= debut && h < fin : h >= debut || h < fin);

export const envoyerImmediates = (pool: pg.Pool, envoyer: Expediteur, maintenant = new Date()) =>
  envoyerGroupe(pool, envoyer, maintenant, ['immediate'],
    (e) => (e.length === 1 ? `${ENTETES[e[0]!.type]} : ${e[0]!.titre}`.slice(0, 150) : `${e.length} alertes de contrats publics`),
    (p) => !enSilence(heureLocale(maintenant), p.silence_debut, p.silence_fin));

/** À lancer chaque heure : ne part qu'à l'heure choisie par chaque organisation. */
export const envoyerResume = (pool: pg.Pool, envoyer: Expediteur, maintenant = new Date()) =>
  envoyerGroupe(pool, envoyer, maintenant, ['immediate', 'resume'], (e) => `Résumé du matin : ${e.length} élément${e.length > 1 ? 's' : ''} à voir`,
    (p) => heureLocale(maintenant) === p.heure_resume);
