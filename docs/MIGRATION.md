# Déployer ou changer d'hébergeur

Même procédure pour la première mise en ligne et pour un déménagement. Il faut un serveur Linux avec Git, Node 22 et Docker, 2 cœurs et 4 Go de mémoire (la lecture des gros fichiers du SEAO demande environ 1 Go).

## A. Reconstruire à partir de l'archive
1. Copier l'archive sur le nouveau serveur et la décompresser.
2. Lancer `node importer-tout.mjs`. Le script vérifie les empreintes, restaure le code, l'historique Git, le dossier privé et la base, compte les lignes de chaque table, puis démarre tout. Il s'arrête sans rien toucher si une base existe déjà.
3. Répondre aux questions : adresse du site, domaine, courriel sortant. Ces valeurs vont seulement dans `.env`.
4. Définir le mot de passe : `docker compose exec travailleur npm run compte`.

## B. Mettre en ligne avec un domaine
1. Chez le registraire, faire pointer le domaine vers l'adresse IP du serveur (enregistrement A).
2. Dans `.env` : `DOMAINE=contrats.exemple.ca` et `URL_SITE=https://contrats.exemple.ca`.
3. Ouvrir seulement les ports 22, 80 et 443 sur le pare-feu.
4. Lancer `docker compose --profile production up -d --build`. Caddy obtient le certificat HTTPS tout seul.
5. Ouvrir le site, se connecter, activer la double vérification, puis envoyer un courriel d'essai dans Réglages.
6. Dans Surveillance, vérifier que chaque source passe à « Fonctionne ».

La première lecture du SEAO télécharge environ 3,9 Go d'historique avec 10 secondes entre les fichiers. Si la base vient de l'archive, l'historique y est déjà et seuls les nouveaux fichiers sont lus.

## C. Quitter l'ancien hébergeur
1. Arrêter l'ancien travailleur : `docker compose stop travailleur`. Deux travailleurs actifs enverraient les alertes en double.
2. Faire une dernière archive : `npm run exporter-tout`.
3. Reconstruire ailleurs (A), vérifier (B, étapes 5 et 6), puis changer l'adresse du domaine.
4. Garder l'ancien serveur une semaine avant de le fermer.

## Ce qui dépend d'un fournisseur, et par quoi le remplacer
| Élément | Aujourd'hui | Remplacement |
|---|---|---|
| Hébergement | N'importe quel serveur avec Docker | N'importe quel autre |
| Base | PostgreSQL 17 dans un conteneur | PostgreSQL géré : changer `DATABASE_URL` |
| Courriel | SMTP standard | Autre fournisseur : changer les quatre variables `SMTP_…` |
| HTTPS | Caddy | nginx, Traefik ou le service de l'hébergeur |
| Fichiers | Volume Docker `donnees` | Stockage compatible S3 (pas encore branché) |
| IA | Aucune pour l'instant | Sans objet |

## En cas de problème
| Signe | Vérification | Remède |
|---|---|---|
| Le site ne répond pas | `docker compose ps`, puis `docker compose logs web --tail 50` | `docker compose up -d` |
| « La surveillance ne répond pas » | `docker compose logs travailleur --tail 50` | `docker compose restart travailleur` |
| Une source est en panne | Message exact dans la page Surveillance | Trois nouveaux essais automatiques. Si le format a changé : corriger le connecteur et son test |
| Aucun courriel | Réglages, « Envoyer un courriel d'essai » : l'erreur s'affiche | Corriger les valeurs `SMTP_…` dans `.env`, puis `docker compose up -d` |
| Base perdue ou abîmée | Dernière archive : `docker compose exec travailleur ls donnees/sauvegardes` | Section A, sur un volume neuf |
