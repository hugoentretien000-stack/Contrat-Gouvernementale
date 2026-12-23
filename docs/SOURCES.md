# Registre des sources

Le registre vivant est dans `src/sources/registre.ts` et s'affiche dans la page Surveillance. Ce document garde les **preuves** et les **corrections** apportées aux faits de la section 5 du prompt maître.
Tests faits le 23 décembre 2026 avec les vrais fichiers. Agent utilisé : `HugoContratsPublics/0.1`, sans nom ni courriel.

## Décision par source

| Source | Décision | Pourquoi |
|---|---|---|
| **SEAO, données ouvertes** (Données Québec) | **Automatique**, 4 vérifications par jour | Licence CC-BY 4.0 lue. Fichier hebdomadaire publié le lundi vers 2 h, fichiers mensuels depuis mars 2021. |
| **AchatsCanada** | **Automatique**, toutes les 2 heures, de 6 h 24 à 22 h 24 | [Licence du gouvernement ouvert – Canada](https://ouvert.canada.ca/fr/licence-du-gouvernement-ouvert-canada) lue : usage commercial permis, avec mention de la source. |
| SEAO, alertes par courriel | Courriel, **attend l'abonnement de Hugo** | Seul moyen officiel de recevoir un avis dès le lendemain. Les conditions du site ne s'affichent qu'avec un compte : aucune visite automatique. |
| SQDC, registre des fournisseurs | À la main | Le site bloque les visites automatiques. Inscription par courriel. |
| SAQ, registre des fournisseurs | À la main | Formulaires à retourner par courriel. Avis publics déjà couverts par le SEAO. |
| Hydro-Québec | À la main | Compte exigé. Avis publics déjà couverts par le SEAO. |
| Plan des acquisitions gouvernementales | À la main, une fois par an | Document annuel, sans fichier de données. Contenu pas encore lu. |
| Ville de Laval, contrats octroyés | Rejetée | Le fichier s'arrête au 31 mars 2021. |
| Sites des villes | À la main | Laval bloque les visites automatiques. Avis, invitations et contrats déjà couverts par le SEAO. Les procès-verbaux ne le sont pas. |
| MERX, bids&tenders, Biddingo | Proposée | **Pas encore testés.** |

## Couverture prouvée du SEAO
Nombre d'avis trouvés dans les fichiers de septembre à novembre 2026 : Ville de Montréal 3 064, Laval 466, Longueuil 361, Saint-Jérôme 268, Blainville 215, Terrebonne 195, Repentigny 162, Mascouche 142, Saint-Eustache 111, Mirabel 106, Boisbriand 87, Joliette 77, SQI 2 051, Hydro-Québec 308, Centre d'acquisitions gouvernementales 187, Loto-Québec 45, SAQ 25, SQDC 3, réseau de la santé 7 514, centres de services scolaires 4 933, universités 8 231, cégeps et collèges 1 968.
Les **invitations** et les **contrats de gré à gré** y figurent aussi une fois conclus : c'est la base de « À venir » et d'« Organismes ».

## Corrections aux faits de départ
1. **Les sociétés d'État sont bien dans les données ouvertes du SEAO.** Le prompt disait le contraire.
2. **Montants :** la source ne dit pas si les taxes sont comprises. Un contrat vérifié les comprend (montant avant taxes × 1,14975), d'autres montants sont tout ronds. L'écran dit donc « La source ne précise pas si les taxes sont comprises ».
3. **Trou dans la source** : de février 2022 à mars 2024, de 10 à 24 % des avis de chaque mois ont été publiés sans titre ni procédure. Rien ne permet de les récupérer. Le connecteur les compte et l'affiche.
4. Seuils 2026-2027, exigences et tarifs du SEAO : **confirmés**, inscrits et datés dans `parametres_reglementaires`.
5. Taux du décret (23,83 $ et 24,49 $) : **non confirmés**, LégisQuébec refuse l'accès. Affichés « À vérifier ».
6. Les avis québécois relayés sur le site d'AchatsCanada ne sont pas dans ses fichiers.

Tous les contrats donnés en exemple dans le mandat ont été retrouvés dans les vraies données (détails dans `prive/NOTES.md`).

## Détails techniques
- `robots.txt` de Données Québec interdit `/recherche/api/` et demande 10 secondes entre les visites : le connecteur lit le catalogue `.jsonld` et respecte la pause.
- AchatsCanada : `robots.txt` interdit les pages d'avis aux robots. On lit seulement les trois fichiers ouverts. Celui des attributions (109 Mo) est lu une fois par semaine.
- Les deux sites donnent `ETag` et `Last-Modified` : un fichier inchangé n'est jamais retéléchargé.
- Codes UNSPSC vus avec le lavage de vitres : 76111504 surtout, puis 76110000, 76111500, 76111501, 76111505, 76101502, 76111600, 76111604, 76111601, 72153501.
