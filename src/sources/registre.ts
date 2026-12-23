import type pg from 'pg';

/** Registre des sources. Une source n'est « automatisée » qu'après un essai réel et la lecture de ses conditions. Détails : docs/SOURCES.md */
export interface SourceDuRegistre {
  id: string;
  nom: string;
  statut: 'officielle' | 'relais_officiel' | 'secondaire' | 'manuelle';
  acces: 'api' | 'fichier' | 'rss' | 'courriel' | 'html' | 'manuel';
  decision: 'automatisee' | 'courriel' | 'manuelle' | 'proposee' | 'rejetee';
  adresse: string;
  licence: string | null;
  couverture: string;
  frequence: string;
  intervalle_minutes: number | null;
  silence_apres_heures: number | null;
  limites: string;
  conditions_lues_le: string | null;
}

export const REGISTRE: SourceDuRegistre[] = [
  { id: 'seao-donnees', nom: 'SEAO, données ouvertes', statut: 'officielle', acces: 'fichier', decision: 'automatisee', adresse: 'https://www.donneesquebec.ca/recherche/dataset/systeme-electronique-dappel-doffres-seao', licence: 'CC-BY 4.0, Secrétariat du Conseil du trésor', couverture: 'Tout le Québec public : ministères, sociétés d’État (SQDC, SAQ, Loto-Québec, Hydro-Québec), villes, écoles, santé. Depuis mars 2021.', frequence: 'Fichier hebdomadaire, le lundi vers 2 h', intervalle_minutes: 360, silence_apres_heures: 240, limites: 'Un avis peut paraître ici jusqu’à une semaine après sa publication. De février 2022 à mars 2024, de 10 à 24 % des avis ont été publiés sans contenu par la source.', conditions_lues_le: '2026-12-23' },
  { id: 'achatscanada', nom: 'AchatsCanada', statut: 'officielle', acces: 'fichier', decision: 'automatisee', adresse: 'https://canadabuys.canada.ca/', licence: 'Contient de l’information visée par la Licence du gouvernement ouvert – Canada', couverture: 'Gouvernement fédéral, tout le Canada', frequence: 'Nouveaux avis toutes les deux heures, de 6 h 15 à 22 h 15', intervalle_minutes: 120, silence_apres_heures: 96, limites: 'Les avis québécois relayés sur le site ne sont pas dans les fichiers.', conditions_lues_le: '2026-12-23' },
  { id: 'seao-alertes', nom: 'SEAO, alertes par courriel', statut: 'officielle', acces: 'courriel', decision: 'courriel', adresse: 'https://seao.gouv.qc.ca/service-accompagnement/grille-tarifs', licence: null, couverture: 'Les mêmes avis que les données ouvertes, dès le lendemain', frequence: 'Une fois par jour', intervalle_minutes: null, silence_apres_heures: null, limites: 'Exige ton abonnement (6,95 $ par mois et 0,35 $ par avis reçu, grille lue le 23 décembre 2026) et une boîte courriel dédiée. Aucune visite automatique du site : ses conditions ne s’affichent qu’avec un compte.', conditions_lues_le: '2026-12-23' },
  { id: 'sqdc-fournisseurs', nom: 'SQDC, registre des fournisseurs', statut: 'officielle', acces: 'manuel', decision: 'manuelle', adresse: 'https://www.sqdc.ca/fr-CA/a-propos/faire-affaire-avec-la-sqdc', licence: null, couverture: 'Invitations de la SQDC', frequence: 'Selon le site', intervalle_minutes: null, silence_apres_heures: null, limites: 'Le site refuse les visites automatiques. Les appels d’offres publics de la SQDC sont déjà dans les données du SEAO. L’inscription au registre se fait à la main.', conditions_lues_le: null },
  { id: 'saq-fournisseurs', nom: 'SAQ, registre des fournisseurs', statut: 'officielle', acces: 'manuel', decision: 'manuelle', adresse: 'https://www.saq.com/fr/fournisseurs', licence: null, couverture: 'Invitations de la SAQ', frequence: 'Selon le site', intervalle_minutes: null, silence_apres_heures: null, limites: 'Les appels d’offres publics sont déjà dans les données du SEAO (25 avis de septembre à novembre 2026). L’inscription au registre se fait à la main.', conditions_lues_le: null },
  { id: 'hydro-fournisseurs', nom: 'Hydro-Québec, espace fournisseurs', statut: 'officielle', acces: 'manuel', decision: 'manuelle', adresse: 'https://www.hydroquebec.com/fournisseurs/', licence: null, couverture: 'Avis et invitations d’Hydro-Québec', frequence: 'Selon le site', intervalle_minutes: null, silence_apres_heures: null, limites: 'Exige un compte. Les avis publics sont déjà dans les données du SEAO (301 de septembre à novembre 2026).', conditions_lues_le: null },
  { id: 'cag-plan', nom: 'Plan des acquisitions gouvernementales', statut: 'officielle', acces: 'manuel', decision: 'manuelle', adresse: 'https://www.quebec.ca/gouvernement/ministeres-organismes/centre-acquisitions-gouvernementales/publications/pag', licence: null, couverture: 'Achats regroupés de l’État pour les deux prochaines années', frequence: 'Une fois par an', intervalle_minutes: null, silence_apres_heures: null, limites: 'Document annuel : à lire une fois par an, au printemps.', conditions_lues_le: null },
  { id: 'laval-contrats', nom: 'Ville de Laval, contrats octroyés', statut: 'officielle', acces: 'fichier', decision: 'rejetee', adresse: 'https://www.donneesquebec.ca/recherche/dataset/contrats-octroyes', licence: null, couverture: 'Contrats de la Ville de Laval de 2012 à mars 2021', frequence: 'Arrêté en 2021', intervalle_minutes: null, silence_apres_heures: null, limites: 'Le fichier s’arrête au 31 mars 2021. Les données du SEAO couvrent la suite, y compris les contrats de gré à gré.', conditions_lues_le: '2026-12-23' },
  { id: 'villes-sites', nom: 'Sites des villes du territoire', statut: 'officielle', acces: 'manuel', decision: 'manuelle', adresse: 'https://www.laval.ca/', licence: null, couverture: 'Procès-verbaux et pages d’approvisionnement', frequence: 'Selon le site', intervalle_minutes: null, silence_apres_heures: null, limites: 'Le site de Laval refuse les visites automatiques. Les avis, invitations et contrats des villes du territoire sont déjà dans les données du SEAO. Les procès-verbaux restent à consulter à la main.', conditions_lues_le: null },
  { id: 'merx', nom: 'MERX, bids&tenders et Biddingo', statut: 'secondaire', acces: 'html', decision: 'proposee', adresse: 'https://www.merx.com/', licence: null, couverture: 'Certains avis fédéraux et ontariens', frequence: 'Non mesurée', intervalle_minutes: null, silence_apres_heures: null, limites: 'Pas encore testés. Utiles seulement pour un avis public absent du SEAO et d’AchatsCanada.', conditions_lues_le: null },
];

const COLONNES = ['id', 'nom', 'statut', 'acces', 'decision', 'adresse', 'licence', 'couverture', 'frequence', 'intervalle_minutes', 'silence_apres_heures', 'limites', 'conditions_lues_le'] as const;

/** Met la table à jour à chaque démarrage. La colonne « active » appartient au propriétaire : elle n'est jamais touchée. */
export async function synchroniserRegistre(pool: Pick<pg.Pool, 'query'>): Promise<void> {
  const maj = COLONNES.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ');
  const places = COLONNES.map((_, i) => `$${i + 1}`).join(', ');
  for (const s of REGISTRE) {
    await pool.query(`insert into sources (${COLONNES.join(', ')}) values (${places}) on conflict (id) do update set ${maj}`, COLONNES.map((c) => s[c]));
  }
}
