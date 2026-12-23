'use server';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { bassin } from '@/bd/connexion';
import type { Reponse } from '@/composants/formulaire';
import { activerTotp, secretEnAttente } from '@/services/authentification';
import { creerExpediteur } from '@/services/courriel';
import { avecSession, exigerUtilisateur, TEMOIN } from '../../session';

export async function enregistrerAlertes(_a: Reponse, d: FormData): Promise<Reponse> {
  const heure = (k: string) => Number(d.get(k));
  const h = [heure('resume'), heure('silenceDebut'), heure('silenceFin')];
  const zones = d.getAll('zones').map(String).filter((z) => ['laval', 'montreal', 'laurentides', 'lanaudiere'].includes(z));
  const courriel = String(d.get('courriel') ?? '').trim();
  if (h.some((x) => !Number.isInteger(x) || x < 0 || x > 23)) return { ok: false, message: 'Une heure est invalide.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(courriel)) return { ok: false, message: 'Le courriel est invalide.' };
  if (zones.length === 0) return { ok: false, message: 'Choisis au moins un secteur.' };
  await avecSession(async (c, u) => {
    await c.query('update profil_entreprise set courriel_alertes = $1, heure_resume = $2, silence_debut = $3, silence_fin = $4, zones = $5', [courriel, ...h, zones]);
    await c.query("insert into journal_audit (organisation_id, utilisateur_id, action) values ($1, $2, 'reglages_modifies')", [u.organisationId, u.id]);
  }, 'proprietaire');
  revalidatePath('/reglages');
  return { ok: true, message: 'Réglages enregistrés.' };
}

export async function essayerCourriel(): Promise<Reponse> {
  const a = await avecSession(async (c) => (await c.query('select courriel_alertes from profil_entreprise')).rows[0]?.courriel_alertes, 'proprietaire');
  if (!a) return { ok: false, message: "Enregistre d'abord un courriel." };
  try {
    const texte = "Ceci est un essai. Si tu lis ce message, tes alertes de contrats publics arriveront ici.";
    await creerExpediteur()({ a, objet: 'Essai des alertes de contrats publics', texte, html: `<p>${texte}</p>` });
    return { ok: true, message: `Courriel envoyé à ${a}. Vérifie aussi tes pourriels.` };
  } catch (e) {
    return { ok: false, message: `L'envoi a échoué : ${e instanceof Error ? e.message : e}` };
  }
}

/** La clé proposée dépend de la session : elle reste la même pendant qu'on la recopie, sans être stockée. */
export async function preparerVerification(): Promise<string> {
  await exigerUtilisateur('proprietaire');
  return secretEnAttente((await cookies()).get(TEMOIN)!.value);
}

export async function activerVerification(_a: Reponse, d: FormData): Promise<Reponse> {
  const u = await exigerUtilisateur('proprietaire');
  if (u.totpActif) return { ok: false, message: 'La double vérification est déjà active.' };
  const ok = await activerTotp(bassin(), u.id, await preparerVerification(), String(d.get('code') ?? '').replace(/\s/g, ''));
  if (ok) revalidatePath('/reglages');
  return ok ? { ok, message: 'Double vérification activée.' } : { ok, message: 'Ce code ne correspond pas. Vérifie la clé et réessaie avec le prochain code.' };
}

export async function demanderExport(): Promise<Reponse> {
  const cree = await avecSession(async (c, u) => {
    if ((await c.query("select 1 from exports where etat in ('en_attente', 'en_cours') and cree_le > now() - interval '1 hour'")).rowCount) return false;
    await c.query('insert into exports (organisation_id, demande_par) values ($1, $2)', [u.organisationId, u.id]);
    await c.query("insert into journal_audit (organisation_id, utilisateur_id, action) values ($1, $2, 'export_demande')", [u.organisationId, u.id]);
    return true;
  }, 'proprietaire');
  revalidatePath('/reglages');
  return cree ? { ok: true, message: 'Archive en préparation. Reviens sur cette page dans une ou deux minutes.' } : { ok: false, message: 'Une archive est déjà en préparation.' };
}
