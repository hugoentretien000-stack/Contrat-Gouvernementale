import type { Connecteur } from '@/services/collecte';
import { achatscanada } from './achatscanada';
import { seao } from './seao';

/** Connecteurs actifs et leur horaire (heure du Québec). */
export const CONNECTEURS: { connecteur: Connecteur; cron: string }[] = [
  { connecteur: seao, cron: '23 3,9,15,21 * * *' },
  { connecteur: achatscanada, cron: '24 6-22/2 * * *' },
];
