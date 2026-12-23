import { bassin } from '@/bd/connexion';
import { travailleurVivant } from '@/services/surveillance';

/** Pour la surveillance externe. Avec ?strict, répond 503 aussi quand le travailleur est muet. */
export async function GET(requete: Request) {
  try {
    const { vivant } = await travailleurVivant(bassin());
    const strict = new URL(requete.url).searchParams.has('strict');
    return Response.json({ base: true, travailleur: vivant }, { status: strict && !vivant ? 503 : 200 });
  } catch {
    return Response.json({ base: false }, { status: 503 });
  }
}
