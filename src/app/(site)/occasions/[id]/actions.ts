'use server';
import { revalidatePath } from 'next/cache';
import type { Reponse } from '@/composants/formulaire';
import { estUuid } from '@/services/lecture';
import { avecSession } from '../../../session';

async function ecrire(id: string, colonne: 'decision' | 'correction_pertinence' | 'note', valeur: string | null) {
  if (!estUuid(id)) throw new Error('Avis inconnu.');
  await avecSession(async (c, u) => {
    await c.query(`insert into suivis_avis (organisation_id, avis_id, ${colonne}, modifie_le) values ($1, $2, $3, now()) on conflict (organisation_id, avis_id) do update set ${colonne} = excluded.${colonne}, modifie_le = now()`, [u.organisationId, id, valeur]);
    await c.query('insert into journal_audit (organisation_id, utilisateur_id, action, details) values ($1, $2, $3, $4)', [u.organisationId, u.id, `avis_${colonne}`, { avis: id, ...(colonne === 'note' ? {} : { valeur }) }]);
  }, 'proprietaire', 'collaborateur');
  revalidatePath('/', 'layout');
}

export async function decider(id: string, d: FormData) {
  const v = String(d.get('decision'));
  if (['etudier', 'surveiller', 'passer'].includes(v)) await ecrire(id, 'decision', v);
}
export async function corriger(id: string, _a: Reponse, d: FormData): Promise<Reponse> {
  const v = String(d.get('correction'));
  if (!['coeur', 'connexe', 'secondaire', 'rejete'].includes(v)) return { ok: false, message: 'Choisis un classement.' };
  await ecrire(id, 'correction_pertinence', v);
  return { ok: true, message: 'Correction enregistrée.' };
}
export async function noter(id: string, _a: Reponse, d: FormData): Promise<Reponse> {
  await ecrire(id, 'note', String(d.get('note') ?? '').slice(0, 5_000) || null);
  return { ok: true, message: 'Note enregistrée.' };
}
