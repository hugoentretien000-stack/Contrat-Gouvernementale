# Historique des versions

## 0.1.0 (23 décembre 2026) : première version complète en local, pas encore en ligne
- Connecteurs réels : SEAO (données ouvertes) et AchatsCanada, avec pause entre les visites, reprise et détection de format changé.
- Filtre de pertinence version 3, évalué sur 318 vrais avis ; territoire vérifié avec de vraies adresses ; preuve publique obligatoire.
- Pages Aujourd'hui, Occasions, Fiche, À venir, Organismes, Dossier, Surveillance et Réglages, pour téléphone d'abord.
- Alertes immédiates, résumé du matin, rappels, heures de silence.
- Connexion avec double vérification, isolation par organisation, journal d'audit.
- Exportation complète, reconstruction en une commande, sauvegarde de nuit.
- Seuils, tarifs et taux datés avec leur source.
- Corrigé après essai sur les vraies données : 19 faux courriels de changement évités à la première importation, délai de détection faussé par l'historique, 30 rénovations classées comme entretien, vitres placées en premier.
- Dépôt public : renseignements privés sortis du code et de Git, avec un contrôle automatique avant chaque envoi.
- Installation du serveur en une commande : `deploiement/installer.sh`.

## 0.2.0 (23 décembre 2026)
- Vitres seulement, bâtiments de 4 étages ou moins ; le reste est écarté avec la raison.
- Veille en service sans serveur : page privée, vérification automatique et courriel.
- Corrigé : montants comptés deux fois quand le SEAO republie un contrat.
