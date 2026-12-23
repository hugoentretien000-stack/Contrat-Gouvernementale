# REPRISE : à lire en premier

## Message à copier dans une nouvelle IA
> « Tu reprends un projet existant. Ouvre le dépôt ou l'archive ci-jointe. Lis dans l'ordre REPRISE.md, AGENTS.md, docs/ETAT.md, docs/TACHES.md et docs/DECISIONS.md. Consulte prive/PROMPT_MAITRE.md pour les exigences complètes. Lance les tests pour vérifier l'état réel. Résume-moi en cinq lignes où on est rendu, puis continue la prochaine tâche. Ne recommence pas le projet et respecte les règles de sauvegarde. »

**Donne toujours l'archive ZIP avec ce message.** Le dépôt GitHub est public : il ne contient ni le mandat complet, ni la conversation, ni les renseignements de Hugo. L'archive les contient dans `prive/`.

## Le projet en bref
Site privé pour Hugo Entretien (lavage de vitres, Laval). Il lit les contrats publics officiels, garde ceux qui conviennent, envoie une alerte par courriel, prévoit les renouvellements et montre qui achète des vitres.

Un seul serveur, quatre conteneurs Docker :

```
Données Québec (SEAO) ─┐
                       ├─> travailleur ──> PostgreSQL ──> site (Next.js) ──> Caddy (HTTPS) ──> téléphone
AchatsCanada ──────────┘        └──> courriel (SMTP)
```

## Où on est rendu (23 décembre 2026)
- **Phase 0 : terminée.** Sources testées, décisions prises, continuité en place.
- **Phase 1 : construite et prouvée en local.** Vraies données, vraie détection, courriel reçu dans une boîte d'essai, reconstruction complète en 80 secondes.
- **Dépôt GitHub :** `hugoentretien000-stack/Contrat-Gouvernementale`, **public**, branche `main` (D-015).
- **En service dès maintenant, sans serveur :** page privée, vérification le lundi et le jeudi matin et courriel dans le Gmail de Hugo (`docs/VEILLE.md`).
- **Règle de Hugo :** vitres seulement, bâtiments de 4 étages ou moins (D-016).
- **Ce qui bloque la fin de la phase 1 :** les accès de Hugo (`docs/ACCES.md`). Le site complet n'est pas en ligne.

## Prochaine action
Première tâche ouverte de `docs/TACHES.md`. Si les accès ne sont pas encore là, avancer la phase 2 : tâches 8, 9, 10 et 11.

## Commandes
| Commande | Effet |
|---|---|
| `npm run demarrer` | Lance tout sur cette machine avec Docker, à http://localhost:3000 |
| `docker compose exec travailleur npm run compte` | Crée le compte de Hugo ou change son mot de passe |
| `npm ci && npm run verifier` | Types, tests et recherche de secrets (ajouter `-- --complet` pour la construction) |
| `npm run exporter-tout` | Crée l'archive complète dans `exports/` |
| `node importer-tout.mjs` | Dans l'archive décompressée : reconstruit tout |

## Où se trouve quoi
| Dossier | Contenu |
|---|---|
| `src/noyau/` | Règles pures : filtre, territoire, portée publique, score, renouvellements, dates, montants |
| `src/sources/` | Registre des sources et connecteurs |
| `src/services/` | Collecte, importation, alertes, lecture, exportation, connexion |
| `src/travailleur/` | Tâches planifiées |
| `src/app/` | Pages du site |
| `db/migrations/` | Schéma SQL, en ordre |
| `prive/` | Mandat, conversation, notes et coordonnées. **Hors de Git**, seulement dans l'archive |
| `tests/` | Tests ; `tests/echantillons/` contient de **vrais** extraits des sources |

## À savoir avant de toucher au code
- Après un changement du filtre : augmenter `VERSION_FILTRE`, relancer `tests/noyau/evaluation.test.ts`, comparer avant et après sur la vraie base. Le reclassement se fait seul au démarrage.
- Un fichier de source déjà lu n'est jamais retéléchargé (table `donnees_brutes`).
- L'archive ne contient aucun mot de passe : relancer `npm run compte` après une reconstruction.
- Construire l'image **après** le commit, sinon l'archive créée dans le conteneur contient l'ancien code (elle le signale).
- Lire un gros mois du SEAO demande environ 1 Go de mémoire : prévoir 4 Go sur le serveur.

## Problèmes connus
Voir la fin de `docs/TACHES.md` et la section « Partiel » de `docs/ETAT.md`.
