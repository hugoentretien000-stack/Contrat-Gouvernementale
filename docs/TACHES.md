# Tâches, dans l'ordre

## Dès que Hugo donne les accès (fin de la phase 1)
1. [x] Relier le dépôt GitHub (public) et pousser `main`.
2. [ ] Mettre en ligne avec `docs/MIGRATION.md`. Hugo lance lui-même `deploiement/installer.sh` : l'environnement de l'IA n'a pas d'accès SSH.
3. [ ] Brancher le courriel sortant, envoyer un essai, puis confirmer que Hugo reçoit une vraie alerte.
4. [ ] Brancher la surveillance externe (`SURVEILLANCE_URL`) et vérifier l'avertissement en arrêtant le travailleur.
5. [ ] Copie externe chiffrée des sauvegardes, puis restauration réelle à partir de cette copie.
6. [ ] Refaire le test de reconstruction sur le vrai serveur et chronométrer.

## Phase 2 : détection fiable
7. [ ] Lecture des courriels d'alerte du SEAO (boîte dédiée, IMAP ou Gmail). Rapprocher l'avis du courriel et celui des données ouvertes, sans doublon.
8. [ ] Fusionner les noms d'un même organisme (Santé Québec, CISSS, « / BDA »).
9. [ ] Tester MERX, bids&tenders et Biddingo : conditions, avis québécois absents du SEAO.
10. [ ] Lire le Plan des acquisitions gouvernementales et inscrire les regroupements d'entretien.
11. [ ] Faire valider les 318 étiquettes par Hugo (page d'évaluation simple), puis utiliser ses corrections « Mal classé ? ».
12. [ ] Sept jours de fonctionnement et rapport de couverture.

## Phase 3 : analyse
13. [ ] Téléversement et lecture des documents, exigences avec page source, admissibilité, score complet.
14. [ ] Reconnaître dans les documents un lot ou un volet de vitres d'un contrat d'entretien ménager.

## Phase 4 : prévision et accès
15. [ ] Relier les contrats successifs d'un même organisme pour préciser les dates estimées.
16. [ ] Fiches des acheteurs et suivi des inscriptions aux registres de fournisseurs (détails dans `prive/NOTES.md`).

## Phases 5 et 6
17. [ ] Coffre-fort, conformité, coûts (sans jamais proposer un prix), Gmail en brouillon, rappels.
18. [ ] Accessibilité, sécurité, performance, restauration finale.

## Petits défauts connus
- « Gestion d'hygiène et salubrité, buanderie et lingerie » est classé en entretien ménager : à confirmer avec les documents.
- Le poids exact des taxes reste inconnu dans les montants du SEAO.
- La liste Organismes montre 200 noms au maximum.
