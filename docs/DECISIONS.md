# Décisions

Chaque décision : la raison et ce qui a été rejeté. On n'efface pas une décision, on la remplace par une nouvelle.

## D-001 : dépôt Git local, puis GitHub (2026-12-23)
Le jeton GitHub de la session de travail est invalide. On travaille donc en dépôt local avec une archive ZIP à chaque étape (section 2.1 du prompt), et l'accès GitHub est demandé une seule fois.

## D-002 : architecture « un seul serveur, conteneurs standards » (2026-12-23)
| Critère | A. Serveur virtuel au Québec + Docker Compose | B. Vercel Pro + Supabase Pro + travailleur séparé | C. Plateforme gérée (type DigitalOcean/Render) |
|---|---|---|---|
| Coût mensuel indicatif | environ 6 à 15 $ + taxes | environ 45 $ US + travailleur | environ 25 à 35 $ US |
| Tâches longues, OCR | oui, sans limite de durée | non sur Vercel, travailleur à part | oui |
| Emplacement des données | Beauharnois (Québec) | Canada pour la base, web aux États-Unis par défaut | Toronto |
| Entretien | mises à jour du système à automatiser, sauvegardes à notre charge | très faible | faible |
| Transfert ailleurs | excellent : `docker compose up` n'importe où | moyen : trois fournisseurs | bon |
| Risque principal | une seule machine | dépendance et coût | coût |

**Retenu : A.** Meilleur coût, données au Québec (loi 25), aucune fonction à durée limitée, transfert trivial. Le risque « une seule machine » est couvert par la sauvegarde externe chiffrée et la reconstruction testée.
**Rejeté : forfaits gratuits.** Vercel Hobby est réservé à l'usage personnel non commercial. Supabase gratuit suspend les projets après une semaine d'inactivité.
**Réversible :** l'image Docker et PostgreSQL standard fonctionnent aussi avec B ou C.
Les prix sont indicatifs tant que la page du fournisseur n'a pas été lue au moment de l'achat.

## D-003 : Next.js + TypeScript (2026-12-23)
Rendu au serveur (rapide sur téléphone), très connu des autres IA, sortie autonome pour Docker. Rejeté : Fastify + gabarits (moins connu pour la reprise), application monopage (plus lente au premier affichage).

## D-004 : SQL pur et pilote `pg`, sans ORM (2026-12-23)
Les migrations sont de simples fichiers `.sql`, lisibles et transportables. Rejeté : Prisma et Drizzle (couche de plus à reprendre), API Supabase (dépendance difficile à quitter).

## D-005 : file de tâches `pg-boss` dans PostgreSQL (2026-12-23)
Durable, planification, reprises et file d'échecs, sans Redis. Tout part dans la même sauvegarde. Rejeté : BullMQ/Redis (un service de plus), cron du système (pas de reprise).

## D-006 : connexion intégrée, sans fournisseur externe (2026-12-23)
Mot de passe (scrypt), code à six chiffres (TOTP, RFC 6238), sessions aléatoires dont seule l'empreinte est stockée. Aucun compte tiers à migrer. Rejeté : Supabase Auth, Auth0, Clerk.

## D-007 : le filtre à règles décide, l'IA est facultative (2026-12-23)
La détection fonctionne sans IA et sans coût. L'IA servira aux avis ambigus et aux cahiers des charges (phase 3), derrière une couche remplaçable et plafonnée.

## D-008 : archive de transfert autoporteuse (2026-12-23)
ZIP contenant l'historique Git (`projet.bundle`), une copie lisible du code, la base en SQL standard, les fichiers, un manifeste SHA-256 et `importer-tout.mjs`, qui n'utilise que Node, sans dépendance.

## D-009 : lire le catalogue de Données Québec, pas son API (2026-12-23)
Le `robots.txt` interdit `/recherche/api/`. Le fichier `.jsonld` de la série de données contient la même liste et il est permis. Pause de 10 secondes entre deux visites. Rejeté : l'API suggérée dans le prompt.

## D-010 : aucune visite automatique du site du SEAO (2026-12-23)
Ses conditions d'utilisation ne s'affichent pas sans compte. On ne présume pas qu'elles le permettent. L'alerte rapide passera par le service officiel de courriels. SQDC et Ville de Laval : sites protégés contre les robots, donc consultation à la main.

## D-011 : un code UNSPSC seul ne suffit pas (2026-12-23)
Le code 76111504 (nettoyage de vitres) sans mot de vitres dans le titre passe de « cœur » à « à vérifier ». Raison : dans tout l'historique réel, un tel avis n'a jamais été du lavage de vitres. Un test a été changé pour cette raison, pas pour le faire passer.

## D-012 : l'historique importé n'envoie aucun courriel de changement (2026-12-23)
À la première importation, 19 changements sur de vieux avis seraient partis. Règle : un changement n'est signalé que s'il survient après la première alerte envoyée, ou si Hugo suit l'avis.

## D-013 : rénover un local de conciergerie n'est pas de l'entretien (2026-12-23)
Version 3 du filtre. Sur les vraies données : 30 avis retirés, tous des rénovations, aucun avis de vitres touché. Les avis déjà en base sont reclassés au démarrage du travailleur.

## D-014 : image Docker sans paquet système à installer (2026-12-23)
Tout vient d'images officielles. `pg_dump` est copié de l'image PostgreSQL : même version que le serveur, et une construction qui dépend de moins de sites.

## D-015 : dépôt public, renseignements privés hors de Git (2026-12-23)
Hugo a choisi de garder le dépôt GitHub public. Le mandat complet, la conversation, les captures, les coordonnées et les contrats visés vont donc dans `prive/`, ignoré par Git et transporté seulement par l'archive. L'historique publié repart d'un seul commit propre ; l'historique complet est dans `prive/historique-complet.bundle`. `npm run verifier` refuse tout fichier de `prive/` et tout renseignement de la liste `prive/a-ne-pas-publier.txt`. Remplace la règle du dépôt privé du mandat.

## D-016 : vitres seulement, 4 étages ou moins (2026-12-23)
Consigne de Hugo : petits commerces et établissements (écoles, palais de justice, hôtels de ville, postes de police), jamais d'immeubles de plus de 4 étages. L'entretien ménager sans vitres n'est plus présenté comme une occasion ; il reste consultable avec le motif. Deux tests ont été changés parce que la règle a changé. Les avis donnent rarement la hauteur : elle est « à confirmer », jamais devinée. Remplace la partie « services secondaires » du mandat.

## D-017 : veille sans serveur en attendant l'hébergement (2026-12-23)
Hugo demande que tout soit pris en charge sans rien acheter lui-même. Aucun hébergement gratuit permis ne convient (D-002). Une tâche programmée dans son compte Claude, le lundi et le jeudi matin, lit les sources, met à jour une page privée et lui écrit dans son propre Gmail. Mêmes règles que le site, état en JSON, aucun coût.

## D-018 : une publication remplace les contrats de la précédente (2026-12-23)
Le SEAO republie un contrat sous un nouveau numéro : les additionner doublait les montants (260 cas ou plus trouvés dans la vraie base). Chaque publication contient la liste complète, donc elle remplace l'ancienne.
