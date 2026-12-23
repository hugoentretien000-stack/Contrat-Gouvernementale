# Veille automatique, sans serveur

En service depuis le 23 décembre 2026, en attendant la mise en ligne du site complet. **Gratuite** : elle utilise le compte Claude et le Gmail de Hugo.

```
tâche programmée (lundi et jeudi, 7 h 12)
   └─> scripts/veille.ts ──> SEAO et AchatsCanada
          ├─> page privée de Hugo (état : etat/veille, etat/contrats ; ses choix : suivi/…)
          └─> un courriel à Hugo, seulement s'il y a du nouveau
```

## Ce qui est signalé
- **Lavage de vitres seulement**, dans des bâtiments de **4 étages ou moins** (`src/noyau/batiment.ts`) : commerces comme la SQDC, écoles, palais de justice, hôtels de ville, postes de police.
- Hauteur inconnue : signalé avec la mention « Hauteur à confirmer ». Jamais deviné.
- Trop haut, ou entretien ménager sans vitres : pas de courriel, mais visible au bas de la page avec la raison.
- Report de fermeture, annulation, rappels 14, 7, 3 et 1 jour avant.

## Lancer un passage à la main
```bash
npx tsx scripts/veille.ts --veille ancien.json --contrats anciens.json --suivi suivi.json --page ADRESSE --sortie donnees/veille
```
Les trois fichiers viennent de la base de la page (un objet par ligne : `id`, `data`). La sortie donne `veille.json`, `contrats.json` et, au besoin, `courriel.json`.

**Ordre à respecter :** envoyer le courriel d'abord, écrire l'état ensuite. Si l'envoi échoue, ne rien écrire : l'alerte repartira le lendemain.

## Limites
- La tâche se réveille dans la conversation Claude d'origine : si Hugo l'archive ou la supprime, la veille s'arrête. Deux passages par semaine suffisent, car le SEAO publie le lundi ; chaque passage utilise un peu du forfait de Hugo.
- Un avis québécois peut arriver jusqu'à une semaine après sa sortie (fichier du SEAO publié le lundi).
- Si une source tombe en panne, la page l'affiche ; si la tâche ne tourne plus depuis 5 jours, la page le dit aussi.
- La page montre l'essentiel. Le site complet ajoute la recherche, les fiches détaillées, le dossier d'entreprise et l'archive.

La page (sans aucune donnée) est dans `deploiement/page-veille.html`. Son adresse et la tâche sont notées dans `prive/NOTES.md`.
