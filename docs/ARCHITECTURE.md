# Architecture, coûts et risques

```mermaid
flowchart LR
  S[SEAO, données ouvertes] --> T[Travailleur permanent]
  A[AchatsCanada, fichiers ouverts] --> T
  T --> B[(PostgreSQL)]
  B --> W[Site web]
  W --> C[Caddy, HTTPS] --> H[Téléphone de Hugo]
  T --> M[Courriel SMTP] --> H
  T --> Z[Archive de nuit]
  T -. signe de vie chaque minute .-> X[Surveillance externe]
```

Tout tourne sur **un seul serveur**, dans des conteneurs Docker standards. Le choix et les options rejetées sont dans `docs/DECISIONS.md`, D-002 à D-008.

## Coût mensuel prévu
| Élément | Coût | Source |
|---|---|---|
| Serveur au Québec, 2 cœurs et 4 Go | environ 6 à 15 $ + taxes | [OVHcloud Canada](https://www.ovhcloud.com/en-ca/vps/), prix à confirmer à l'achat |
| Domaine | environ 1 à 2 $ (payé à l'année) | Estimation, selon le registraire |
| Courriel sortant | 0 $ | Forfait gratuit de [Brevo](https://www.brevo.com/pricing/) : 300 courriels par jour, à confirmer à l'inscription |
| Abonnement SEAO Spécialiste | 6,95 $ | [Grille officielle](https://seao.gouv.qc.ca/service-accompagnement/grille-tarifs), lue le 23 décembre 2026 |
| Alertes SEAO | 0,35 $ par avis reçu | Même grille |
| Copie externe des sauvegardes | moins de 2 $ | Estimation : archive de 12 Mo par jour |
| IA | 0 $ | Pas encore utilisée |
| **Total** | **environ 15 à 35 $ + taxes** | Limite fixée : 100 $ |

## Risques
| Risque | Effet | Parade |
|---|---|---|
| Données ouvertes publiées une fois par semaine | Un avis court peut être vu tard | Abonnement aux courriels du SEAO (phase 2) |
| Un seul serveur | Panne complète si la machine tombe | Reconstruction prouvée en 80 secondes, surveillance externe. **Copie externe encore à brancher** |
| Une source change de format | Avis manqués | Le connecteur s'arrête et affiche l'erreur au lieu d'importer du vide ; tests sur de vrais extraits |
| Une source se tait | Fausse impression que tout va bien | Statut « Anormalement silencieuse » |
| Filtre qui se trompe | Avis manqué ou bruit | Avis rejetés consultables 90 jours, jeu d'évaluation de 318 avis, corrections de Hugo |
| Avis publié vide par la source | Trou de 2022 à 2024 dans l'historique | Affiché dans Surveillance ; impossible à combler |
| Compte volé | Accès aux données de l'entreprise | Double vérification, sessions révocables, journal d'audit |
| Renseignements personnels (loi 25) | Contacts d'acheteurs publics gardés en base | Seulement les coordonnées professionnelles publiées dans les avis, serveur au Québec |
