# État du projet

Mis à jour le 23 décembre 2026. **Règle :** rien n'est « vérifié » sans avoir été exécuté.

## Vérifié (exécuté, avec preuve)
| Fonction | Preuve |
|---|---|
| Lecture automatique du SEAO | Fichier hebdomadaire téléchargé et lu depuis l'image Docker (5 768 avis). Relecture du même fichier : 0 nouveau, 0 modifié. |
| Historique du SEAO, mars 2021 à décembre 2026 | 851 912 lignes lues en 194 s par le vrai connecteur, à partir des fichiers officiels téléchargés pendant la session. |
| Lecture automatique d'AchatsCanada | Les trois vrais fichiers, 23 009 lignes en 40 s. |
| Filtre de pertinence | 318 vrais avis annotés : rappel d'au moins 98 % et précision d'au moins 85 % sur les deux jeux (`tests/noyau/evaluation.test.ts`). **Étiquettes posées par l'IA à partir des titres : à valider par Hugo.** |
| Occasion réelle détectée | Un avis de lavage de vitres réellement ouvert, dans le territoire, avec la bonne date de fermeture. |
| Alerte par courriel, **en local** | Ce même avis a produit un courriel complet, reçu dans une boîte d'essai locale. |
| Site sur téléphone et ordinateur | 13 pages avec les vraies données : aucune erreur, aucun débordement, 2,0 s au premier chargement et moins de 1,5 s ensuite. Captures dans `prive/captures/`. |
| Connexion, double vérification, isolation des données | Tests automatisés. |
| Exportation et reconstruction | Archive de 11,6 Mo. Reconstruction dans un dossier et une base neufs, sans cache Docker : **80 secondes** (cible : 30 minutes). 37 tables et 24 504 avis identiques, puis tous les tests réussis dans le projet reconstruit. |
| **Veille en service, sans serveur** | Page privée remplie avec les vraies données et vraie alerte reçue dans le Gmail de Hugo le 23 décembre 2026. Voir `VEILLE.md`. |
| Règle « 4 étages ou moins » | 25 cas réels testés. Sur les 175 avis de vitres de l'historique : 61 conviennent, 101 ont une hauteur à confirmer, 13 sont trop hauts. |
| Dépôt public sans renseignement privé | `npm run verifier` refuse tout ce qui figure dans la liste privée ; essai fait avec un vrai numéro. |
| Installation d'un serveur en une commande | Essayée dans un Ubuntu 24.04 neuf : installation neuve en 85 s, relance sans doublon, HTTPS, connexion dans un navigateur, pare-feu avec le bon port SSH. **Certificat public et vrai serveur pas encore essayés.** |
| Seuils et tarifs datés | 12 valeurs confirmées à la source officielle, affichées dans Surveillance. |

## Partiel
| Fonction | Ce qui manque |
|---|---|
| Rapidité des alertes québécoises | Avec les données ouvertes seules, un avis peut arriver jusqu'à une semaine après sa publication. Il faut l'abonnement aux courriels du SEAO, puis le connecteur de courriels (phase 2). |
| « À venir » | Dates estimées avec une règle générale. Confiance faible : les cycles passés ne sont pas encore exploités. |
| Organismes | Un même organisme peut avoir deux noms (« CISSS de Laval » et « Santé Québec Laval »). Fusion à faire. |
| Dossier d'entreprise | Consultable, à remplir par Hugo dans le site. |
| Sauvegarde quotidienne | Faite chaque nuit sur le serveur, 14 copies gardées. **Pas de copie externe chiffrée.** |
| Salaires du décret | 23,83 $ et 24,49 $ non confirmés : LégisQuébec refuse l'accès. |

## Bloqué, en attente de Hugo
| Quoi | Accès requis |
|---|---|
| Mise en ligne et adresse du site | Serveur et domaine |
| Alertes envoyées par le site complet | Compte d'envoi de courriels (la veille passe déjà par le Gmail de Hugo) |
| Alertes officielles du SEAO | Abonnement |

**La phase 1 n'est donc pas terminée.** Critères : reconstruction réussie ✔ ; vrais avis en production ✘ ; vraie alerte envoyée à Hugo ✔ (par la veille, pas encore par le site).

## Non commencé
Phases 2 à 6, dans l'ordre de `docs/TACHES.md` : courriels du SEAO, lecture des documents et exigences, score d'admissibilité, préparation des soumissions, calcul des coûts, Gmail.
