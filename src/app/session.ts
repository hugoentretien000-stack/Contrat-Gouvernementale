import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import type pg from 'pg';
import { avecOrganisation, bassin } from '@/bd/connexion';
import { lireSession, type Role, type Utilisateur } from '@/services/authentification';

export const TEMOIN = 'session';

export const utilisateurCourant = cache(async (): Promise<Utilisateur | null> => {
  const jeton = (await cookies()).get(TEMOIN)?.value;
  return jeton ? lireSession(bassin(), jeton) : null;
});

export async function exigerUtilisateur(...roles: Role[]): Promise<Utilisateur> {
  const u = await utilisateurCourant();
  if (!u) redirect('/connexion');
  if (roles.length > 0 && !roles.includes(u.role)) throw new Error("Ton rôle ne permet pas cette action.");
  return u;
}

/** Lit ou écrit au nom de l'utilisateur, limité à son organisation par PostgreSQL. */
export async function avecSession<T>(fn: (c: pg.PoolClient, u: Utilisateur) => Promise<T>, ...roles: Role[]): Promise<T> {
  const u = await exigerUtilisateur(...roles);
  return avecOrganisation(bassin(), u.organisationId, (c) => fn(c, u));
}
