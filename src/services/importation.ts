import { createHash } from 'node:crypto';
import type pg from 'pg';
import { jugerBatiment } from '@/noyau/batiment';
import { classer, VERSION_FILTRE } from '@/noyau/filtre';
import { sontDoublons } from '@/noyau/doublons';
import { verifierPortee } from '@/noyau/portee';
import { calculerFins, fenetreProchainAppel } from '@/noyau/renouvellement';
import { situer } from '@/noyau/territoire';
import { normaliser } from '@/noyau/texte';
import type { AvisNormalise } from '@/sources/types';

export interface Bilan {
  lus: number;
  nouveaux: number;
  modifies: number;
  retenus: number;
}

/** Les avis rejetés restent consultables 90 jours après leur fermeture ; plus vieux, ils ne servent à rien. */
const CONSERVATION_REJETS_MS = 90 * 86_400_000;

const COLONNES = {
  titre: 'titre', description: 'description', nature: 'nature', type_procedure: 'typeProcedure', statut: 'statut',
  publie_le: 'publieLe', ferme_le: 'fermeLe', questions_avant: 'questionsAvant', visite_le: 'visiteLe',
  debut_contrat: 'debutContrat', fin_contrat: 'finContrat', duree_mois: 'dureeMois', valeur_estimee: 'valeurEstimee',
  lien_officiel: 'lienOfficiel',
} as const satisfies Record<string, keyof AvisNormalise>;
type Colonne = keyof typeof COLONNES;
const DATES_CLES = new Set<string>(['ferme_le', 'questions_avant', 'visite_le']);

const enTexte = (v: unknown) => (v instanceof Date ? v.toISOString() : v === undefined || v === null ? null : v);

async function trouverOrganisme(c: pg.PoolClient, o: AvisNormalise['organisme'], zone: string | null): Promise<string> {
  const r = await c.query(
    `insert into organismes_publics (nom, nom_normalise, identifiant, ville, code_postal, zone) values ($1, $2, $3, $4, $5, $6)
     on conflict (nom_normalise) do update set
       identifiant = coalesce(organismes_publics.identifiant, excluded.identifiant),
       ville = coalesce(excluded.ville, organismes_publics.ville),
       code_postal = coalesce(excluded.code_postal, organismes_publics.code_postal),
       zone = coalesce(organismes_publics.zone, excluded.zone)
     returning id`,
    [o.nom.trim(), normaliser(o.nom), o.identifiant ?? null, o.ville ?? null, o.codePostal ?? null, zone],
  );
  return r.rows[0].id;
}

async function trouverOriginal(c: pg.PoolClient, sourceId: string, a: AvisNormalise): Promise<string | null> {
  const r = await c.query(
    `select a.id, a.numero, a.titre, a.ferme_le, o.nom from avis a join organismes_publics o on o.id = a.organisme_id
     where a.source_id <> $1 and a.doublon_de is null
       and (a.numero = $2 or a.ferme_le between $3::timestamptz - interval '1 day' and $3::timestamptz + interval '1 day')`,
    [sourceId, a.numero, a.fermeLe ?? null],
  );
  const moi = { numero: a.numero, organisme: a.organisme.nom, titre: a.titre, fermeture: a.fermeLe ?? null };
  return r.rows.find((x) => sontDoublons(moi, { numero: x.numero, organisme: x.nom, titre: x.titre, fermeture: x.ferme_le }))?.id ?? null;
}

/** Vieil avis hors sujet : inutile de le garder, ni même d'interroger la base. */
function estVieuxRejet(a: AvisNormalise, maintenant: Date): boolean {
  const dates = [a.fermeLe, a.publieLe, ...(a.attributions ?? []).map((x) => x.attribueLe)].filter((d): d is Date => Boolean(d)).map((d) => d.getTime());
  if (dates.length === 0 || maintenant.getTime() - Math.max(...dates) <= CONSERVATION_REJETS_MS) return false;
  return classer({ titre: a.titre, description: a.description, lots: a.lots?.map((l) => l.titre), codes: a.codes, nature: a.nature }).pertinence === 'rejete';
}

async function importerUn(c: pg.PoolClient, sourceId: string, sourceStatut: 'officielle' | 'relais_officiel' | 'secondaire' | 'manuelle', a: AvisNormalise, maintenant: Date) {
  const ancien = (await c.query('select * from avis where source_id = $1 and identifiant_source = $2 for update', [sourceId, a.identifiantSource])).rows[0];
  const empreinte = createHash('sha256').update(JSON.stringify([VERSION_FILTRE, sourceStatut, a])).digest('hex');
  if (ancien?.empreinte === empreinte) return { etat: 'inchange' as const, retenu: ancien.pertinence !== 'rejete' };

  // Une version plus ancienne que celle connue peut combler un vide, jamais écraser.
  const perimee = Boolean(ancien?.version_source_le && a.versionLe && a.versionLe < ancien.version_source_le);
  const valeurs = {} as Record<Colonne, unknown>;
  const changements: Record<string, { avant: unknown; apres: unknown }> = {};
  for (const [col, champ] of Object.entries(COLONNES) as [Colonne, keyof AvisNormalise][]) {
    const neuf = a[champ] ?? null;
    const vieux = ancien?.[col] ?? null;
    valeurs[col] = perimee ? (vieux ?? neuf) : (neuf ?? vieux);
    if (ancien && enTexte(vieux) !== enTexte(valeurs[col])) changements[col] = { avant: enTexte(vieux), apres: enTexte(valeurs[col]) };
  }
  const liste = (col: 'codes' | 'regions') => (a[col]?.length && !perimee ? a[col] : (ancien?.[col] ?? a[col] ?? []));
  const codes = liste('codes') as string[];
  const regions = liste('regions') as string[];
  const options = a.optionsMois?.length ? a.optionsMois : (ancien?.options_mois ?? []);

  const classement = classer({ titre: valeurs.titre as string, description: valeurs.description as string | null, lots: a.lots?.map((l) => l.titre), codes, nature: valeurs.nature as never });
  const batiment = jugerBatiment({ titre: valeurs.titre as string, organisme: a.organisme.nom, lots: a.lots?.map((l) => l.titre) });
  const lieu = situer({ ville: a.organisme.ville, codePostal: a.organisme.codePostal, regions, organisme: a.organisme.nom, texte: valeurs.titre as string });
  const portee = verifierPortee({ organisme: a.organisme.nom, lienOfficiel: valeurs.lien_officiel as string | null, typeProcedure: valeurs.type_procedure as string | null, sourceStatut });
  const organismeId = await trouverOrganisme(c, a.organisme, lieu.zone);
  const doublonDe = ancien ? ancien.doublon_de : classement.pertinence === 'rejete' ? null : await trouverOriginal(c, sourceId, a);

  const ligne: Record<string, unknown> = {
    source_id: sourceId, identifiant_source: a.identifiantSource, numero: a.numero, organisme_id: organismeId, ...valeurs,
    codes, regions, options_mois: options, zone: lieu.zone, statut_territoire: lieu.statut,
    processus_public_verifie: portee.verifie, preuve_manques: portee.manques,
    pertinence: classement.pertinence, volet_vitres: classement.voletVitres, motifs: classement.motifs, version_filtre: VERSION_FILTRE,
    batiment: batiment.verdict, batiment_raison: batiment.raison,
    empreinte, version_source_le: perimee ? ancien.version_source_le : (a.versionLe ?? null), doublon_de: doublonDe,
    detecte_le: ancien?.detecte_le ?? maintenant, modifie_le: maintenant,
    texte_recherche: normaliser([valeurs.titre, a.organisme.nom, a.numero, valeurs.description, ...(a.lots ?? []).map((l) => l.titre), ...regions].join(' ')).slice(0, 20_000),
  };
  const cols = Object.keys(ligne);
  const { rows } = await c.query(
    `insert into avis (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})
     on conflict (source_id, identifiant_source) do update set ${cols.slice(2).map((x) => `${x} = excluded.${x}`).join(', ')}
     returning id`,
    Object.values(ligne),
  );
  const id: string = rows[0].id;

  for (const l of a.lots ?? []) {
    await c.query('insert into lots (avis_id, numero, titre, valeur_estimee) values ($1, $2, $3, $4) on conflict (avis_id, numero) do update set titre = excluded.titre, valeur_estimee = coalesce(excluded.valeur_estimee, lots.valeur_estimee)', [id, l.numero, l.titre, l.valeurEstimee ?? null]);
  }
  const nouveauxDocuments: string[] = [];
  for (const d of a.documents ?? []) {
    const r = await c.query('insert into documents_avis (avis_id, titre, adresse) values ($1, $2, $3) on conflict do nothing', [id, d.titre, d.adresse]);
    if (r.rowCount) nouveauxDocuments.push(d.titre);
  }
  if (ancien && nouveauxDocuments.length) changements.documents = { avant: null, apres: nouveauxDocuments.join(', ') };
  // Chaque publication donne la liste complète des contrats, parfois sous de nouveaux numéros. On remplace, sinon les montants doublent.
  if (perimee && ancien.statut === 'attribue') a = { ...a, attributions: [] };
  if (a.attributions?.length) await c.query('delete from attributions where avis_id = $1 and identifiant <> all($2)', [id, a.attributions.map((x) => x.identifiant)]);
  for (const x of a.attributions ?? []) {
    await c.query(
      `insert into attributions (avis_id, identifiant, fournisseur, fournisseur_neq, montant, attribue_le, debut, fin, lot) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (avis_id, identifiant) do update set fournisseur = coalesce(excluded.fournisseur, attributions.fournisseur), fournisseur_neq = coalesce(excluded.fournisseur_neq, attributions.fournisseur_neq),
         montant = coalesce(excluded.montant, attributions.montant), attribue_le = coalesce(excluded.attribue_le, attributions.attribue_le),
         debut = coalesce(excluded.debut, attributions.debut), fin = coalesce(excluded.fin, attributions.fin)`,
      [id, x.identifiant, x.fournisseur ?? null, x.neq ?? null, x.montant ?? null, x.attribueLe ?? null, x.debut ?? null, x.fin ?? null, x.lot ?? null],
    );
  }
  for (const s of a.soumissionnaires ?? []) {
    await c.query(
      `insert into soumissionnaires (avis_id, nom, neq, montant, gagnant) values ($1, $2, $3, $4, $5)
       on conflict (avis_id, nom) do update set montant = coalesce(excluded.montant, soumissionnaires.montant), gagnant = coalesce(excluded.gagnant, soumissionnaires.gagnant)`,
      [id, s.nom, s.neq ?? null, s.montant ?? null, s.gagnant ?? null],
    );
  }
  for (const k of a.contacts ?? []) {
    if (k.nom || k.courriel) await c.query('insert into contacts (organisme_id, nom, courriel, telephone, source) values ($1, $2, $3, $4, $5) on conflict do nothing', [organismeId, k.nom ?? null, k.courriel ?? null, k.telephone ?? null, `Avis ${a.numero}`]);
  }

  if (classement.pertinence !== 'rejete' && valeurs.statut !== 'annule') await prevoir(c, id, valeurs, options, a);

  if (Object.keys(changements).length > 0) {
    const important = Object.keys(changements).some((k) => DATES_CLES.has(k) || k === 'documents') || (changements.statut?.apres === 'annule');
    await c.query('insert into versions_avis (avis_id, vu_le, changements, important) values ($1, $2, $3, $4)', [id, maintenant, changements, important]);
  }
  return { etat: ancien ? (Object.keys(changements).length ? ('modifie' as const) : ('inchange' as const)) : ('nouveau' as const), retenu: classement.pertinence !== 'rejete' };
}

async function prevoir(c: pg.PoolClient, id: string, v: Record<Colonne, unknown>, options: number[], a: AvisNormalise) {
  const finAttribuee = a.attributions?.map((x) => x.fin).filter((d): d is Date => Boolean(d)).sort((x, y) => y.getTime() - x.getTime())[0];
  const fins = calculerFins({ debut: v.debut_contrat as Date | null, fin: (v.fin_contrat as Date | null) ?? finAttribuee ?? null, dureeMois: v.duree_mois as number | null, options });
  const f = fenetreProchainAppel({ finFerme: fins.finFerme, avancesPassees: [] });
  if (!f) return;
  await c.query(
    `insert into previsions_renouvellement (avis_id, statut, fin_ferme, fin_maximale, fenetre_debut, fenetre_fin, confiance, methode) values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (avis_id) do update set statut = excluded.statut, fin_ferme = excluded.fin_ferme, fin_maximale = excluded.fin_maximale,
       fenetre_debut = excluded.fenetre_debut, fenetre_fin = excluded.fenetre_fin, confiance = excluded.confiance, methode = excluded.methode, calcule_le = now()`,
    [id, f.statut, fins.finFerme, fins.finMaximale, f.debut, f.fin, f.confiance, f.methode],
  );
}

/** Importe un lot d'avis en une transaction. Rejouable sans doublon. */
export async function importer(pool: pg.Pool, sourceId: string, avis: AvisNormalise[], maintenant = new Date()): Promise<Bilan> {
  const bilan: Bilan = { lus: 0, nouveaux: 0, modifies: 0, retenus: 0 };
  const c = await pool.connect();
  try {
    const source = (await c.query('select statut from sources where id = $1', [sourceId])).rows[0];
    if (!source) throw new Error(`Source inconnue : ${sourceId}`);
    await c.query('begin');
    const connus = new Set((await c.query('select identifiant_source from avis where source_id = $1 and identifiant_source = any($2)', [sourceId, avis.map((a) => a.identifiantSource)])).rows.map((r) => r.identifiant_source));
    for (const a of avis) {
      if (!connus.has(a.identifiantSource) && estVieuxRejet(a, maintenant)) {
        bilan.lus++;
        continue;
      }
      connus.add(a.identifiantSource);
      const r = await importerUn(c, sourceId, source.statut, a, maintenant);
      bilan.lus++;
      if (r.etat === 'nouveau') bilan.nouveaux++;
      if (r.etat === 'modifie') bilan.modifies++;
      if (r.retenu) bilan.retenus++;
    }
    await c.query('commit');
    return bilan;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}

/** Applique le filtre actuel aux avis classés par une version plus ancienne. Les corrections de Hugo, gardées à part, ne bougent pas. */
export async function reclasser(pool: pg.Pool): Promise<number> {
  const { rows } = await pool.query(
    `select a.id, a.titre, a.description, a.codes, a.nature, o.nom organisme, array(select l.titre from lots l where l.avis_id = a.id order by l.numero) lots
     from avis a join organismes_publics o on o.id = a.organisme_id where a.version_filtre < $1`,
    [VERSION_FILTRE],
  );
  const c = rows.map((a) => ({ id: a.id, ...classer(a), b: jugerBatiment(a) }));
  for (let i = 0; i < c.length; i += 1_000) {
    const lot = c.slice(i, i + 1_000).map((x) => ({ id: x.id, pertinence: x.pertinence, volet_vitres: x.voletVitres, motifs: x.motifs, batiment: x.b.verdict, raison: x.b.raison }));
    await pool.query(
      `update avis a set pertinence = x.pertinence, volet_vitres = x.volet_vitres, motifs = array(select jsonb_array_elements_text(x.motifs)), version_filtre = $2,
         batiment = x.batiment, batiment_raison = x.raison
       from jsonb_to_recordset($1::jsonb) x(id uuid, pertinence text, volet_vitres boolean, motifs jsonb, batiment text, raison text) where a.id = x.id`,
      [JSON.stringify(lot), VERSION_FILTRE],
    );
  }
  return c.length;
}
