import type pg from 'pg';
import { normaliser } from '@/noyau/texte';
import { VISIBLE } from './alertes';

type C = Pick<pg.PoolClient, 'query'>;

export interface Ligne {
  id: string;
  titre: string;
  organisme: string;
  numero: string;
  statut: string;
  pertinence: string;
  volet_vitres: boolean;
  batiment: 'convient' | 'a_confirmer' | 'trop_haut';
  zone: string | null;
  statut_territoire: string;
  publie_le: Date | null;
  ferme_le: Date | null;
  detecte_le: Date;
  valeur_estimee: number | null;
  montant: number | null;
  score: number | null;
  confiance: number | null;
  details: { decision: string; raisons: string[]; risque: string; criteres: { critere: string; poids: number; points: number | null; raison: string }[] } | null;
  decision: string | null;
}

const COLONNES = `a.id, a.titre, o.nom organisme, a.numero, a.statut, a.pertinence, a.batiment, a.volet_vitres, a.zone, a.statut_territoire, a.publie_le, a.ferme_le, a.detecte_le,
  a.valeur_estimee, (select sum(montant) from attributions t where t.avis_id = a.id) montant, e.score, e.confiance, e.details, s.decision`;
const DEPUIS = `from avis a join organismes_publics o on o.id = a.organisme_id left join evaluations e on e.avis_id = a.id left join suivis_avis s on s.avis_id = a.id`;
export const OUVERT = `a.statut = 'ouvert' and (a.ferme_le is null or a.ferme_le > now())`;
/** « À vérifier » : pertinence incertaine ou preuve publique incomplète. Jamais mêlé aux occasions. */
const A_VERIFIER = `a.doublon_de is null and a.statut_territoire <> 'hors' and a.pertinence <> 'rejete' and (a.pertinence = 'a_verifier' or not a.processus_public_verifie)`;
const ACTIF = `${VISIBLE} and ${OUVERT} and s.decision is distinct from 'passer'`;

export async function aujourdhui(c: C) {
  const [actifs, compte] = await Promise.all([
    c.query(`select ${COLONNES} ${DEPUIS} where ${ACTIF} order by a.pertinence = 'coeur' desc, a.ferme_le nulls last limit 200`),
    c.query(`select
      count(*) filter (where ${ACTIF})::int ouverts,
      count(*) filter (where ${ACTIF} and a.detecte_le > now() - interval '7 days')::int nouveaux,
      count(*) filter (where ${ACTIF} and a.ferme_le < now() + interval '7 days')::int bientot,
      count(*) filter (where ${ACTIF} and e.score >= 75 and a.pertinence in ('coeur', 'connexe'))::int potentiel,
      count(*) filter (where ${A_VERIFIER} and ${OUVERT})::int a_verifier,
      count(*) filter (where s.decision in ('etudier', 'repondre') and ${OUVERT})::int suivis
      ${DEPUIS}`),
  ]);
  return { actifs: actifs.rows as Ligne[], compte: compte.rows[0] as Record<'ouverts' | 'nouveaux' | 'bientot' | 'potentiel' | 'a_verifier' | 'suivis', number> };
}

export interface Filtres {
  q?: string;
  vue?: string;
  service?: string;
  zone?: string;
}

const VUES: Record<string, string> = {
  ouvertes: `${VISIBLE} and ${OUVERT} and s.decision is distinct from 'passer'`,
  nouvelles: `${ACTIF} and a.detecte_le > now() - interval '7 days'`,
  bientot: `${ACTIF} and a.ferme_le < now() + interval '7 days'`,
  potentiel: `${ACTIF} and e.score >= 75 and a.pertinence in ('coeur', 'connexe')`,
  suivies: `s.decision in ('etudier', 'repondre', 'surveiller') and ${OUVERT}`,
  a_verifier: `${A_VERIFIER} and ${OUVERT}`,
  terminees: `${VISIBLE} and not (${OUVERT})`,
  ecartees: `s.decision = 'passer' or ((a.pertinence in ('rejete', 'secondaire') or a.batiment = 'trop_haut') and ${OUVERT} and a.statut_territoire <> 'hors')`,
};

export async function occasions(c: C, f: Filtres, limite = 100): Promise<{ lignes: Ligne[]; total: number }> {
  const conditions = [`(${VUES[f.vue ?? 'ouvertes'] ?? VUES.ouvertes})`];
  const valeurs: unknown[] = [];
  const ajouter = (sql: string, v: unknown) => { valeurs.push(v); conditions.push(sql.replaceAll('?', `$${valeurs.length}`)); };
  const q = normaliser(f.q);
  if (q) ajouter("(a.recherche @@ websearch_to_tsquery('french', ?) or a.numero = ?)", q.length > 200 ? q.slice(0, 200) : q);
  if (['coeur', 'connexe'].includes(f.service ?? '')) ajouter('a.pertinence = ?', f.service);
  if (['laval', 'montreal', 'laurentides', 'lanaudiere', 'peripherie'].includes(f.zone ?? '')) ajouter('a.zone = ?', f.zone);
  const ordre = f.vue === 'terminees' ? 'a.ferme_le desc nulls last' : "a.pertinence = 'coeur' desc, a.ferme_le nulls last";
  const r = await c.query(`select ${COLONNES}, count(*) over ()::int total ${DEPUIS} where ${conditions.join(' and ')} order by ${ordre} limit ${limite}`, valeurs);
  return { lignes: r.rows, total: r.rows[0]?.total ?? 0 };
}

export const estUuid = (s: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);

export async function fiche(c: C, id: string) {
  if (!estUuid(id)) return null;
  const a = (
    await c.query(
      `select a.*, o.nom organisme, o.id organisme_id, src.nom source_nom, e.score, e.confiance, e.admissibilite, e.details, s.decision, s.correction_pertinence, s.note,
         p.fin_ferme, p.fin_maximale, p.fenetre_debut, p.fenetre_fin, p.methode, p.statut prevision_statut, p.confiance prevision_confiance
       ${DEPUIS} join sources src on src.id = a.source_id left join previsions_renouvellement p on p.avis_id = a.id where a.id = $1`,
      [id],
    )
  ).rows[0];
  if (!a) return null;
  const lire = async (sql: string) => (await c.query(sql, [id])).rows;
  const [lots, documents, versions, attributions, soumissionnaires, contacts] = [
    await lire('select numero, titre, valeur_estimee from lots where avis_id = $1 order by numero'),
    await lire('select titre, adresse, payant, cout from documents_avis where avis_id = $1 order by titre'),
    await lire('select vu_le, changements, important from versions_avis where avis_id = $1 order by vu_le desc'),
    await lire('select fournisseur, montant, attribue_le, debut, fin, lot from attributions where avis_id = $1 order by attribue_le'),
    await lire('select nom, montant, gagnant from soumissionnaires where avis_id = $1 order by montant nulls last, nom'),
    (await c.query('select nom, courriel, telephone from contacts where organisme_id = $1 and source = $2', [a.organisme_id, `Avis ${a.numero}`])).rows,
  ];
  return { a, lots, documents, versions, attributions, soumissionnaires, contacts };
}

export async function aVenir(c: C) {
  const r = await c.query(
    `select a.id, a.titre, o.nom organisme, o.id organisme_id, a.pertinence, a.batiment, a.zone, p.*,
       (select string_agg(distinct fournisseur, ', ') from attributions t where t.avis_id = a.id) fournisseur, (select sum(montant) from attributions t where t.avis_id = a.id) montant
     from previsions_renouvellement p join avis a on a.id = p.avis_id join organismes_publics o on o.id = a.organisme_id
     where ${VISIBLE} and a.statut in ('attribue', 'ferme') and p.fenetre_fin > now()
     order by p.fenetre_debut, a.pertinence limit 300`,
  );
  return r.rows;
}

export async function organismes(c: C, q?: string) {
  const n = normaliser(q);
  const r = await c.query(
    `select o.id, o.nom, o.zone, count(*)::int contrats, count(*) filter (where a.pertinence = 'coeur')::int vitres, max(a.publie_le) dernier
     from organismes_publics o join avis a on a.organisme_id = o.id
     where ${VISIBLE} and ($1 = '' or o.nom_normalise like '%' || $1 || '%')
     group by o.id order by vitres desc, contrats desc, o.nom limit 200`,
    [n.replace(/[%_]/g, '')],
  );
  return r.rows;
}

export async function organisme(c: C, id: string) {
  if (!estUuid(id)) return null;
  const o = (await c.query('select id, nom, zone, ville, site from organismes_publics where id = $1', [id])).rows[0];
  if (!o) return null;
  const contrats = (
    await c.query(
      `select a.id, a.titre, a.pertinence, a.statut, a.publie_le, a.ferme_le, (select sum(montant) from attributions t where t.avis_id = a.id) montant,
         (select string_agg(distinct fournisseur, ', ') from attributions t where t.avis_id = a.id) fournisseur, (select count(*)::int from soumissionnaires s where s.avis_id = a.id) soumissionnaires
       from avis a where a.organisme_id = $1 and ${VISIBLE} order by a.publie_le desc nulls last limit 200`,
      [id],
    )
  ).rows;
  return { o, contrats };
}
