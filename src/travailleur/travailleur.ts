import { mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type pg from 'pg';
import { PgBoss } from 'pg-boss';
import { FUSEAU } from '@/noyau/dates';
import { envoyerImmediates, envoyerResume, preparerNotifications, preparerRappels } from '@/services/alertes';
import { collecter, type Connecteur } from '@/services/collecte';
import type { Expediteur } from '@/services/courriel';
import { evaluerOuverts } from '@/services/evaluation';
import { exporterTout } from '@/services/exportation';

export interface OptionsTravailleur {
  url: string;
  pool: pg.Pool;
  connecteurs: { connecteur: Connecteur; cron: string }[];
  envoyer: Expediteur;
  racine: string;
  /** Adresse d'une surveillance externe, appelée chaque minute. */
  surveillanceUrl?: string;
}

export const journaliser = (ligne: Record<string, unknown>) => console.log(JSON.stringify({ le: new Date().toISOString(), ...ligne }));

/** Ne garde que les archives les plus récentes. */
async function limiter(dossier: string, garder: number) {
  const zips = (await readdir(dossier).catch(() => [] as string[])).filter((n) => n.endsWith('.zip')).sort();
  for (const n of zips.slice(0, Math.max(0, zips.length - garder))) await rm(join(dossier, n), { force: true });
}

export async function demarrerTravailleur(o: OptionsTravailleur): Promise<PgBoss> {
  const { pool } = o;
  const donnees = join(o.racine, 'donnees');
  const boss = new PgBoss({ connectionString: o.url, schema: 'pgboss' });
  boss.on('error', (e: unknown) => journaliser({ niveau: 'erreur', quoi: 'file de tâches', message: String(e) }));
  await boss.start();
  await boss.createQueue('echecs');

  const tache = async (nom: string, cron: string, fn: () => Promise<unknown>, expiration = 900) => {
    // « singleton » : une même tâche ne tourne jamais deux fois en même temps.
    await boss.createQueue(nom, { policy: 'singleton', retryLimit: 3, retryDelay: 60, retryBackoff: true, expireInSeconds: expiration, deadLetter: 'echecs' });
    await boss.work(nom, async () => {
      const debut = Date.now();
      try {
        await fn();
      } catch (e) {
        journaliser({ niveau: 'erreur', quoi: nom, message: e instanceof Error ? e.message : String(e), ms: Date.now() - debut });
        throw e;
      }
    });
    await boss.schedule(nom, cron, {}, { tz: FUSEAU });
  };

  const apresCollecte = async () => {
    await evaluerOuverts(pool);
    await preparerNotifications(pool);
    await envoyerImmediates(pool, o.envoyer);
  };

  for (const { connecteur, cron } of o.connecteurs) {
    await tache(`collecte-${connecteur.id}`, cron, async () => {
      const b = await collecter(pool, connecteur, { dossier: join(donnees, 'temporaire'), journal: journaliser });
      if (b.nouveaux + b.modifies > 0) await apresCollecte();
    }, 3 * 3600);
  }

  const signer = () => pool.query("insert into battements (service, vu_le) values ('travailleur', now()) on conflict (service) do update set vu_le = now()");
  await tache('minute', '* * * * *', async () => {
    await signer();
    if (o.surveillanceUrl) await fetch(o.surveillanceUrl, { signal: AbortSignal.timeout(10_000) }).catch(() => {});
    await traiterExports(o);
  });
  await tache('alertes', '*/5 * * * *', () => envoyerImmediates(pool, o.envoyer));
  await tache('heure', '0 * * * *', async () => {
    await preparerRappels(pool);
    await envoyerResume(pool, o.envoyer);
  });
  await tache('nuit', '10 3 * * *', async () => {
    await evaluerOuverts(pool);
    await pool.query('delete from sessions where expire_le < now()');
    await pool.query("delete from avis where pertinence = 'rejete' and coalesce(ferme_le, publie_le, detecte_le) < now() - interval '90 days' and not exists (select from suivis_avis s where s.avis_id = avis.id)");
    await mkdir(join(donnees, 'sauvegardes'), { recursive: true });
    const a = await exporterTout({ url: o.url, sortie: join(donnees, 'sauvegardes'), racine: o.racine });
    await limiter(join(donnees, 'sauvegardes'), 14);
    journaliser({ quoi: 'sauvegarde', taille: a.taille, empreinte: a.empreinte });
  }, 3600);
  await signer();
  return boss;
}

/** Bouton « Exporter tout mon projet » : le site dépose une demande, le travailleur prépare l'archive. */
export async function traiterExports(o: Pick<OptionsTravailleur, 'pool' | 'url' | 'racine'>): Promise<void> {
  const r = await o.pool.query("update exports set etat = 'en_cours' where id = (select id from exports where etat = 'en_attente' order by cree_le limit 1 for update skip locked) returning id");
  const id = r.rows[0]?.id;
  if (!id) return;
  const dossier = join(o.racine, 'donnees', 'exports');
  try {
    const a = await exporterTout({ url: o.url, sortie: dossier, racine: o.racine });
    await o.pool.query("update exports set etat = 'pret', fichier = $2, taille = $3, empreinte = $4, fini_le = now() where id = $1", [id, a.chemin.split(/[\\/]/).pop(), a.taille, a.empreinte]);
    await limiter(dossier, 3);
  } catch (e) {
    await o.pool.query("update exports set etat = 'echec', erreur = $2, fini_le = now() where id = $1", [id, e instanceof Error ? e.message : String(e)]);
    throw e;
  }
}
