'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { bassin } from '@/bd/connexion';
import { connecter, deconnecter } from '@/services/authentification';
import { TEMOIN } from '../session';

export type EtatConnexion = { message: string; code: boolean; courriel: string } | null;

export async function seConnecter(_avant: EtatConnexion, d: FormData): Promise<EtatConnexion> {
  const courriel = String(d.get('courriel') ?? '').slice(0, 320);
  const code = d.get('code') ? String(d.get('code')) : undefined;
  const r = await connecter(bassin(), { courriel, motDePasse: String(d.get('motDePasse') ?? '').slice(0, 1_000), code });
  if (r.etat === 'code_requis') return { message: 'Redonne ton mot de passe, puis le code affiché dans ton application.', code: true, courriel };
  if (r.etat === 'bloque') return { message: 'Trop d’essais. Réessaie dans 15 minutes.', code: Boolean(code), courriel };
  if (r.etat !== 'ok') return { message: 'Courriel, mot de passe ou code incorrect.', code: Boolean(code), courriel };
  (await cookies()).set(TEMOIN, r.jeton, { httpOnly: true, sameSite: 'lax', secure: process.env.URL_SITE?.startsWith('https://') ?? false, path: '/', expires: r.expireLe });
  redirect('/');
}

export async function seDeconnecter() {
  const t = await cookies();
  const jeton = t.get(TEMOIN)?.value;
  if (jeton) await deconnecter(bassin(), jeton);
  t.delete(TEMOIN);
  redirect('/connexion');
}
