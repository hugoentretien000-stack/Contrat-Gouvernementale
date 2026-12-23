import type { AvisNormalise } from '@/sources/types';

/** SYNTHÉTIQUE : avis inventé pour les tests seulement. Les tests de contrat utilisent de vrais échantillons. */
export function avisSynthetique(plus: Partial<AvisNormalise> = {}): AvisNormalise {
  return {
    identifiantSource: 'synth-1',
    numero: 'SYNTH-001',
    organisme: { nom: 'Organisme synthétique de Laval', ville: 'Laval' },
    titre: 'Lavage de vitres (synthétique)',
    description: null,
    nature: 'services',
    typeProcedure: "Appel d'offres public",
    statut: 'ouvert',
    publieLe: new Date('2026-12-01T14:00:00Z'),
    fermeLe: new Date('2027-01-15T19:00:00Z'),
    lienOfficiel: 'https://exemple.invalid/avis/1',
    codes: [],
    regions: ['Laval'],
    ...plus,
  };
}
