# Déployer ou changer d'hébergeur

Même procédure pour la première mise en ligne et pour un déménagement. Il faut un serveur **Ubuntu 24.04** neuf, avec 2 cœurs, 4 Go de mémoire et 40 Go de disque.

## A. Première mise en ligne
1. Chez le registraire, faire pointer le domaine vers l'adresse IP du serveur (enregistrement A).
2. Se connecter au serveur (`ssh ubuntu@ADRESSE-IP`), puis lancer :
   ```bash
   curl -fsSLO https://raw.githubusercontent.com/hugoentretien000-stack/Contrat-Gouvernementale/main/deploiement/installer.sh && sudo bash installer.sh
   ```
3. Répondre aux questions : domaine, courriel sortant (peut attendre), puis courriel et mot de passe du compte. Ces valeurs restent sur le serveur, dans `.env` et dans la base.
4. Ouvrir le site, activer la double vérification, puis envoyer un courriel d'essai dans Réglages.
5. Dans Surveillance, vérifier que chaque source passe à « Fonctionne ».

Le script installe Docker, règle le pare-feu (accès à distance, 80 et 443 seulement), active les mises à jour de sécurité et obtient le certificat HTTPS. On peut le relancer sans danger.

**Historique.** Une installation neuve télécharge environ 3,9 Go du SEAO, avec 10 secondes entre les fichiers. Avec l'archive privée, l'historique est déjà là.

## B. Installer avec l'archive privée
1. Depuis l'ordinateur, copier l'archive : `scp archive.zip ubuntu@ADRESSE-IP:`
2. Sur le serveur, même commande qu'en A, en ajoutant le nom de l'archive à la fin : `sudo bash installer.sh archive.zip`.

L'archive restaure la base et le dossier privé, puis le script prend la dernière version sur GitHub. Il s'arrête sans rien toucher si une base existe déjà.
Sans Ubuntu : décompresser l'archive, lancer `node importer-tout.mjs`, puis `docker compose --profile production up -d --build`.

## Commandes utiles sur le serveur
À lancer dans `/opt/contrats-publics` :

| Besoin | Commande |
|---|---|
| Installer la dernière version | `sudo bash deploiement/installer.sh` |
| Changer le courriel ou le domaine | `sudo node scripts/configurer.mjs`, puis `sudo docker compose --profile production up -d` |
| Redéfinir le mot de passe | `sudo docker compose exec travailleur npm run compte` |

## C. Quitter l'ancien hébergeur
1. Arrêter l'ancien travailleur : `docker compose stop travailleur`. Deux travailleurs actifs enverraient les alertes en double.
2. Faire une dernière archive : bouton « Exporter tout mon projet » dans Réglages.
3. Installer ailleurs avec l'archive (B), vérifier (A, étapes 4 et 5), puis changer l'adresse du domaine.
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
| Base perdue ou abîmée | Dernière archive : `docker compose exec travailleur ls donnees/sauvegardes` | Section B, sur un volume neuf |
