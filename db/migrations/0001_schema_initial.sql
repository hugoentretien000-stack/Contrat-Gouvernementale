-- Schéma initial. Données publiques (avis, organismes) partagées ;
-- données d'entreprise isolées par organisation_id (voir la fin du fichier).

create table organisations (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  cree_le timestamptz not null default now()
);

create table roles (
  code text primary key,
  description text not null
);
insert into roles values
  ('proprietaire', 'Tout faire, y compris exporter et régler'),
  ('collaborateur', 'Consulter et travailler sur les avis et les soumissions'),
  ('lecture', 'Consulter seulement');

create table utilisateurs (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  courriel text not null check (courriel = lower(courriel)),
  nom text not null,
  role text not null references roles(code),
  mot_de_passe text not null,
  totp_secret text,
  totp_actif boolean not null default false,
  totp_dernier_pas bigint,
  essais_rates int not null default 0,
  bloque_jusqua timestamptz,
  desactive_le timestamptz,
  cree_le timestamptz not null default now(),
  unique (courriel)
);

create table sessions (
  empreinte text primary key,
  utilisateur_id uuid not null references utilisateurs(id) on delete cascade,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null
);
create index on sessions (utilisateur_id);

-- ---------------------------------------------------------------- Sources
create table sources (
  id text primary key,
  nom text not null,
  statut text not null check (statut in ('officielle', 'relais_officiel', 'secondaire', 'manuelle')),
  acces text not null check (acces in ('api', 'fichier', 'rss', 'courriel', 'html', 'manuel')),
  decision text not null check (decision in ('automatisee', 'courriel', 'manuelle', 'proposee', 'rejetee')),
  adresse text not null,
  licence text,
  couverture text not null default '',
  frequence text not null default 'Non mesurée',
  intervalle_minutes int,
  silence_apres_heures int,
  limites text not null default '',
  conditions_lues_le date,
  active boolean not null default true
);

create table executions_source (
  id bigint generated always as identity primary key,
  source_id text not null references sources(id),
  debut timestamptz not null default now(),
  fin timestamptz,
  etat text not null default 'en_cours' check (etat in ('en_cours', 'reussie', 'inchangee', 'echec')),
  lus int not null default 0,
  nouveaux int not null default 0,
  modifies int not null default 0,
  retenus int not null default 0,
  erreur text
);
create index on executions_source (source_id, debut desc);

-- Un fichier ou une réponse reçue. L'empreinte rend l'importation rejouable sans doublon.
create table donnees_brutes (
  id bigint generated always as identity primary key,
  source_id text not null references sources(id),
  nom text not null,
  adresse text not null,
  empreinte text not null,
  taille bigint not null,
  etag text,
  modifie_le text,
  publie_le timestamptz,
  recu_le timestamptz not null default now(),
  traite_le timestamptz,
  unique (source_id, nom, empreinte)
);

-- Signe de vie du travailleur : s'il se tait, le site et la surveillance externe le signalent.
create table battements (
  service text primary key,
  vu_le timestamptz not null
);

-- ---------------------------------------------------------------- Avis
create table organismes_publics (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  nom_normalise text not null unique,
  type text,
  identifiant text,
  ville text,
  code_postal text,
  zone text,
  site text,
  procedure_inscription text,
  cree_le timestamptz not null default now()
);

create table contacts (
  id uuid primary key default gen_random_uuid(),
  organisme_id uuid not null references organismes_publics(id) on delete cascade,
  nom text,
  fonction text,
  courriel text,
  telephone text,
  source text not null,
  unique nulls not distinct (organisme_id, nom, courriel)
);

create table avis (
  id uuid primary key default gen_random_uuid(),
  source_id text not null references sources(id),
  identifiant_source text not null,
  numero text not null,
  organisme_id uuid not null references organismes_publics(id),
  titre text not null,
  description text,
  nature text check (nature in ('services', 'travaux', 'biens')),
  type_procedure text,
  statut text not null check (statut in ('ouvert', 'ferme', 'attribue', 'annule')),
  publie_le timestamptz,
  ferme_le timestamptz,
  questions_avant timestamptz,
  visite_le timestamptz,
  debut_contrat timestamptz,
  fin_contrat timestamptz,
  duree_mois int,
  options_mois int[] not null default '{}',
  valeur_estimee numeric(14,2),
  devise text not null default 'CAD',
  taxes_incluses boolean,
  lien_officiel text,
  codes text[] not null default '{}',
  regions text[] not null default '{}',
  zone text,
  statut_territoire text not null default 'inconnu' check (statut_territoire in ('dans', 'peripherie', 'hors', 'inconnu')),
  -- Règle prioritaire : sans preuve, l'avis reste dans « À vérifier ».
  processus_public_verifie boolean not null,
  preuve_manques text[] not null default '{}',
  pertinence text not null check (pertinence in ('coeur', 'connexe', 'secondaire', 'a_verifier', 'rejete')),
  volet_vitres boolean not null default false,
  motifs text[] not null default '{}',
  version_filtre int not null,
  empreinte text not null,
  -- Date de la version publiée : un vieux fichier relu plus tard n'écrase pas une donnée récente.
  version_source_le timestamptz,
  doublon_de uuid references avis(id) on delete set null,
  detecte_le timestamptz not null default now(),
  alerte_le timestamptz,
  modifie_le timestamptz not null default now(),
  texte_recherche text not null default '',
  recherche tsvector generated always as (to_tsvector('french', texte_recherche)) stored,
  unique (source_id, identifiant_source),
  check (not processus_public_verifie or (lien_officiel is not null and type_procedure is not null))
);
create index on avis using gin (recherche);
create index on avis (numero);
create index on avis (organisme_id);
create index on avis (ferme_le) where pertinence <> 'rejete';
create index on avis (pertinence, statut, publie_le desc);

create table versions_avis (
  id bigint generated always as identity primary key,
  avis_id uuid not null references avis(id) on delete cascade,
  vu_le timestamptz not null default now(),
  -- { champ: { avant, apres } }
  changements jsonb not null,
  important boolean not null default false
);
create index on versions_avis (avis_id, vu_le desc);

create table lots (
  id uuid primary key default gen_random_uuid(),
  avis_id uuid not null references avis(id) on delete cascade,
  numero text not null,
  titre text not null,
  valeur_estimee numeric(14,2),
  unique (avis_id, numero)
);

create table lieux (
  id uuid primary key default gen_random_uuid(),
  avis_id uuid not null references avis(id) on delete cascade,
  nom text,
  adresse text,
  ville text,
  code_postal text,
  latitude double precision,
  longitude double precision
);
create index on lieux (avis_id);

create table documents_avis (
  id uuid primary key default gen_random_uuid(),
  avis_id uuid not null references avis(id) on delete cascade,
  titre text not null,
  adresse text not null,
  payant boolean,
  cout numeric(10,2),
  empreinte text,
  fichier text,
  unique (avis_id, adresse)
);

create table extractions (
  id uuid primary key default gen_random_uuid(),
  avis_id uuid not null references avis(id) on delete cascade,
  document_id uuid references documents_avis(id) on delete cascade,
  champ text not null,
  valeur text,
  page int,
  extrait text,
  confiance numeric(3,2) check (confiance between 0 and 1),
  verifie boolean not null default false,
  -- Une valeur affichée doit toujours pouvoir être retrouvée dans le document.
  check (valeur is null or (document_id is not null and page is not null and extrait is not null))
);
create index on extractions (avis_id);

create table exigences (
  id uuid primary key default gen_random_uuid(),
  avis_id uuid not null references avis(id) on delete cascade,
  texte text not null,
  obligatoire boolean not null,
  eliminatoire boolean not null default false,
  document_id uuid not null references documents_avis(id) on delete cascade,
  page int not null,
  extrait text not null
);
create index on exigences (avis_id);

create table attributions (
  id uuid primary key default gen_random_uuid(),
  avis_id uuid not null references avis(id) on delete cascade,
  identifiant text not null,
  fournisseur text,
  fournisseur_neq text,
  montant numeric(14,2),
  attribue_le timestamptz,
  debut timestamptz,
  fin timestamptz,
  lot text,
  unique (avis_id, identifiant)
);

create table soumissionnaires (
  id uuid primary key default gen_random_uuid(),
  avis_id uuid not null references avis(id) on delete cascade,
  nom text not null,
  neq text,
  montant numeric(14,2),
  gagnant boolean,
  unique (avis_id, nom)
);

create table previsions_renouvellement (
  avis_id uuid primary key references avis(id) on delete cascade,
  statut text not null check (statut in ('confirme', 'planifie', 'estime')),
  fin_ferme timestamptz,
  fin_maximale timestamptz,
  fenetre_debut timestamptz,
  fenetre_fin timestamptz,
  confiance text not null check (confiance in ('faible', 'moyenne', 'elevee')),
  methode text not null,
  calcule_le timestamptz not null default now()
);

create table parametres_reglementaires (
  id bigint generated always as identity primary key,
  code text not null,
  description text not null,
  valeur numeric not null,
  unite text not null,
  source text not null,
  valide_du date not null,
  valide_au date,
  verifie_le date,
  unique (code, valide_du)
);

-- ---------------------------------------------------------------- Entreprise (isolé)
create table profil_entreprise (
  organisation_id uuid primary key references organisations(id) on delete cascade,
  nom_usage text not null,
  zones text[] not null default '{laval,montreal,laurentides,lanaudiere}',
  poids_score jsonb,
  heure_resume int not null default 7 check (heure_resume between 0 and 23),
  silence_debut int not null default 21 check (silence_debut between 0 and 23),
  silence_fin int not null default 7 check (silence_fin between 0 and 23),
  courriel_alertes text,
  plafond_ia_jour numeric(8,2) not null default 2,
  plafond_ia_mois numeric(8,2) not null default 20
);

create table documents_entreprise (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  type text not null,
  titre text not null,
  fichier text not null,
  empreinte text not null,
  expire_le date,
  supprime_le timestamptz,
  cree_le timestamptz not null default now()
);

create table faits_entreprise (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  code text not null,
  question text not null,
  -- null = « À FOURNIR ». Ne jamais remplir sans Hugo.
  valeur text,
  preuve_id uuid references documents_entreprise(id),
  confirme_le timestamptz,
  expire_le date,
  unique (organisation_id, code)
);

create table evaluations (
  organisation_id uuid not null references organisations(id) on delete cascade,
  avis_id uuid not null references avis(id) on delete cascade,
  admissibilite text not null default 'information_manquante'
    check (admissibilite in ('admissible', 'admissible_si', 'non_admissible', 'information_manquante')),
  score int check (score between 0 and 100),
  confiance int not null check (confiance between 0 and 100),
  details jsonb not null,
  calcule_le timestamptz not null default now(),
  primary key (organisation_id, avis_id)
);

-- Décision de Hugo sur un avis. Ses corrections nourrissent le jeu d'évaluation du filtre.
create table suivis_avis (
  organisation_id uuid not null references organisations(id) on delete cascade,
  avis_id uuid not null references avis(id) on delete cascade,
  decision text check (decision in ('repondre', 'etudier', 'surveiller', 'passer')),
  correction_pertinence text check (correction_pertinence in ('coeur', 'connexe', 'secondaire', 'rejete')),
  note text,
  modifie_le timestamptz not null default now(),
  primary key (organisation_id, avis_id)
);

create table inscriptions_fournisseur (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  organisme_id uuid not null references organismes_publics(id),
  etat text not null default 'a_faire' check (etat in ('a_faire', 'soumis', 'confirme', 'a_renouveler')),
  soumis_le date,
  renouveler_le date,
  note text,
  unique (organisation_id, organisme_id)
);

create table soumissions (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  avis_id uuid not null references avis(id),
  etat text not null default 'a_etudier' check (etat in ('a_etudier', 'en_preparation', 'prete', 'deposee', 'gagnee', 'perdue')),
  -- Saisi par Hugo seulement.
  prix numeric(14,2),
  deposee_le timestamptz,
  preuve_depot text,
  unique (organisation_id, avis_id)
);

create table elements_conformite (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  soumission_id uuid not null references soumissions(id) on delete cascade,
  exigence_id uuid references exigences(id),
  texte text not null,
  obligatoire boolean not null,
  etat text not null default 'a_fournir' check (etat in ('a_fournir', 'en_cours', 'fourni', 'sans_objet')),
  preuve_id uuid references documents_entreprise(id),
  responsable text
);

create table estimations_couts (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  soumission_id uuid not null references soumissions(id) on delete cascade,
  poste text not null,
  quantite numeric not null,
  cout_unitaire numeric not null
);

create table communications (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  avis_id uuid references avis(id),
  organisme_id uuid references organismes_publics(id),
  sens text not null check (sens in ('recu', 'envoye', 'brouillon')),
  objet text not null,
  corps text not null,
  approuve_par uuid references utilisateurs(id),
  cree_le timestamptz not null default now(),
  -- Rien ne part sans approbation.
  check (sens <> 'envoye' or approuve_par is not null)
);

create table consentements (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  courriel text not null,
  type text not null check (type in ('expres', 'tacite', 'retire')),
  preuve text not null,
  le timestamptz not null default now()
);

create table taches (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  avis_id uuid references avis(id) on delete cascade,
  titre text not null,
  echeance timestamptz,
  faite_le timestamptz,
  cree_le timestamptz not null default now()
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  avis_id uuid references avis(id) on delete cascade,
  type text not null,
  -- Une même alerte ne part jamais deux fois.
  cle text not null,
  titre text not null,
  priorite text not null check (priorite in ('immediate', 'resume')),
  cree_le timestamptz not null default now(),
  envoyee_le timestamptz,
  erreur text,
  unique (organisation_id, cle)
);
create index on notifications (organisation_id) where envoyee_le is null;

create table couts_ia (
  id bigint generated always as identity primary key,
  organisation_id uuid not null references organisations(id) on delete cascade,
  modele text not null,
  version_prompt text not null,
  cout numeric(10,5) not null,
  duree_ms int not null,
  succes boolean not null,
  le timestamptz not null default now()
);

create table exports (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references organisations(id) on delete cascade,
  demande_par uuid references utilisateurs(id),
  etat text not null default 'en_attente' check (etat in ('en_attente', 'en_cours', 'pret', 'echec')),
  fichier text,
  taille bigint,
  empreinte text,
  erreur text,
  cree_le timestamptz not null default now(),
  fini_le timestamptz
);

create table journal_audit (
  id bigint generated always as identity primary key,
  organisation_id uuid not null references organisations(id) on delete cascade,
  utilisateur_id uuid references utilisateurs(id),
  action text not null,
  details jsonb not null default '{}',
  le timestamptz not null default now()
);
create index on journal_audit (organisation_id, le desc);
