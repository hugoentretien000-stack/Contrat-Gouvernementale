'use server';
import { revalidatePath } from 'next/cache';
import type { Reponse } from '@/composants/formulaire';
import { avecSession } from '../../session';

export async function enregistrerFait(code: string, _a: Reponse, d: FormData): Promise<Reponse> {
  const valeur = String(d.get('valeur') ?? '').trim().slice(0, 500) || null;
  const expire = String(d.get('expire') ?? '');
  if (expire && !/^\d{4}-\d{2}-\d{2}$/.test(expire)) return { ok: false, message: "La date d'expiration est invalide." };
  await avecSession(async (c, u) => {
    await c.query('update faits_entreprise set valeur = $2, expire_le = $3, confirme_le = case when $2::text is null then null else now() end where code = $1', [code, valeur, expire || null]);
    await c.query("insert into journal_audit (organisation_id, utilisateur_id, action, details) values ($1, $2, 'fait_confirme', $3)", [u.organisationId, u.id, { code }]);
  }, 'proprietaire');
  revalidatePath('/dossier');
  return { ok: true, message: valeur ? 'Information confirmée.' : 'Information remise à fournir.' };
}
