import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type pg from 'pg';

/**
 * Faits à réunir pour soumissionner. Le dépôt est public : aucune valeur ici.
 * Celles déjà connues viennent de prive/faits.json, hors de Git. Le reste s'affiche « À FOURNIR ».
 * Rien n'est confirmé tant que Hugo ne l'a pas fait.
 */
export const FAITS_INITIAUX: { code: string; question: string }[] = [
  { code: 'nom_legal', question: 'Nom légal exact au Registraire des entreprises' },
  { code: 'neq', question: "Numéro d'entreprise du Québec (NEQ)" },
  { code: 'assurance_montant', question: "Montant de l'assurance responsabilité civile" },
  { code: 'assurance_protections', question: 'Protections comprises dans la police' },
  { code: 'tps', question: 'Numéro de TPS' },
  { code: 'tvq', question: 'Numéro de TVQ' },
  { code: 'cnesst', question: 'Numéro de dossier CNESST' },
  { code: 'attestation_rq', question: 'Attestation de Revenu Québec' },
  { code: 'formation_hauteur', question: 'Formations pour le travail en hauteur' },
  { code: 'hauteur_max', question: 'Hauteur maximale que tu peux laver' },
  { code: 'equipement', question: 'Équipement' },
  { code: 'nacelle_corde', question: 'Nacelle ou accès par corde' },
  { code: 'travailleurs', question: 'Nombre de travailleurs disponibles' },
  { code: 'references_publiques', question: 'Références de contrats publics' },
  { code: 'cautionnement', question: 'Capacité de cautionnement' },
];

export async function preparerDossier(pool: Pick<pg.Pool, 'query'>, organisationId: string, racine = process.cwd()): Promise<void> {
  const texte = await readFile(join(racine, 'prive', 'faits.json'), 'utf8').catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT') return '{}';
    throw e;
  });
  const connus: Record<string, string> = JSON.parse(texte);
  for (const f of FAITS_INITIAUX) {
    await pool.query('insert into faits_entreprise (organisation_id, code, question, valeur) values ($1, $2, $3, $4) on conflict do nothing', [organisationId, f.code, f.question, connus[f.code] ?? null]);
  }
}
