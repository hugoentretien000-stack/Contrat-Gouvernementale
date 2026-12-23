import { rm } from 'node:fs/promises';
import { setTimeout as attendre } from 'node:timers/promises';
import type pg from 'pg';
import type { AvisNormalise } from '@/sources/types';
import { importer, type Bilan } from './importation';
import { telecharger } from './telechargement';

export interface FichierSource {
  /** Nom stable du fichier : sert à savoir s'il a déjà été traité. */
  nom: string;
  adresse: string;
  publieLe?: Date | null;
}

export interface Connecteur {
  id: string;
  /** Seuls ces sites peuvent être appelés. */
  origines: string[];
  /** Attente entre deux demandes, quand le site le demande. */
  pauseMs?: number;
  /** Fichiers à vérifier, du plus ancien au plus récent. */
  lister(ctx: { lireJson(adresse: string): Promise<unknown>; dejaTraites: Set<string> }): Promise<FichierSource[]>;
  /** `signaler` consigne un défaut de la source qui n'empêche pas l'importation. */
  lire(chemin: string, signaler?: (message: string) => void): Promise<AvisNormalise[]>;
}

export interface OptionsCollecte {
  dossier: string;
  maintenant?: Date;
  delaiBaseMs?: number;
  journal?: (ligne: Record<string, unknown>) => void;
}

/** Visite une source, importe ce qui est nouveau et consigne l'exécution, réussie ou non. */
export async function collecter(pool: pg.Pool, k: Connecteur, o: OptionsCollecte): Promise<Bilan> {
  const maintenant = () => o.maintenant ?? new Date();
  const commun = { origines: k.origines, dossier: o.dossier, delaiBaseMs: o.delaiBaseMs };
  const execution = (await pool.query('insert into executions_source (source_id, debut) values ($1, $2) returning id', [k.id, maintenant()])).rows[0].id;
  const total: Bilan = { lus: 0, nouveaux: 0, modifies: 0, retenus: 0 };
  let fichiersLus = 0;
  const avertissements: string[] = [];
  const conclure = (etat: string, erreur: string | null) =>
    pool.query('update executions_source set fin = $2, etat = $3, lus = $4, nouveaux = $5, modifies = $6, retenus = $7, erreur = $8, avertissement = $9 where id = $1', [execution, maintenant(), etat, total.lus, total.nouveaux, total.modifies, total.retenus, erreur, avertissements.join('\n').slice(0, 5_000) || null]);
  try {
    const traites = await pool.query('select distinct on (nom) nom, etag, modifie_le from donnees_brutes where source_id = $1 and traite_le is not null order by nom, recu_le desc', [k.id]);
    const connus = new Map(traites.rows.map((r) => [r.nom as string, r as { etag: string | null; modifie_le: string | null }]));
    const lireJson = async (adresse: string) => {
      const r = await telecharger(adresse, commun);
      if (r.etat !== 'recu') throw new Error(`Réponse vide de ${adresse}`);
      const { readFile } = await import('node:fs/promises');
      try {
        return JSON.parse(await readFile(r.chemin, 'utf8'));
      } finally {
        await rm(r.chemin, { force: true });
      }
    };
    for (const f of await k.lister({ lireJson, dejaTraites: new Set(connus.keys()) })) {
      const connu = connus.get(f.nom);
      if (k.pauseMs) await attendre(k.pauseMs);
      const r = await telecharger(f.adresse, { ...commun, etag: connu?.etag, modifieLe: connu?.modifie_le });
      if (r.etat === 'inchange') continue;
      try {
        const brut = await pool.query(
          `insert into donnees_brutes (source_id, nom, adresse, empreinte, taille, etag, modifie_le, publie_le, recu_le) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           on conflict (source_id, nom, empreinte) do update set etag = excluded.etag, modifie_le = excluded.modifie_le returning id, traite_le`,
          [k.id, f.nom, f.adresse, r.empreinte, r.taille, r.etag, r.modifieLe, f.publieLe ?? null, maintenant()],
        );
        if (brut.rows[0].traite_le) continue;
        const b = await importer(pool, k.id, await k.lire(r.chemin, (m) => avertissements.push(`${f.nom} : ${m}`)), maintenant());
        for (const c of Object.keys(total) as (keyof Bilan)[]) total[c] += b[c];
        await pool.query('update donnees_brutes set traite_le = $2 where id = $1', [brut.rows[0].id, maintenant()]);
        fichiersLus++;
        o.journal?.({ quoi: 'fichier importé', source: k.id, fichier: f.nom, ...b });
      } finally {
        await rm(r.chemin, { force: true });
      }
    }
    await conclure(fichiersLus > 0 ? 'reussie' : 'inchangee', null);
    return total;
  } catch (e) {
    await conclure('echec', (e instanceof Error ? e.message : String(e)).slice(0, 2_000));
    throw e;
  }
}
