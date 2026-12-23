# Accès et comptes

Aucune valeur secrète ici : seulement les **noms**. Les valeurs vont dans le fichier `.env` du serveur, jamais dans Git.

| Service | Rôle | Propriétaire du compte | État | Clés requises (noms) |
|---|---|---|---|---|
| GitHub `hugoentretien000-stack` | Source de vérité du code | Hugo | Dépôt **public** `Contrat-Gouvernementale`, branche `main` | aucune dans l'application |
| Serveur virtuel (OVHcloud Beauharnois suggéré) | Hébergement du site, de la base et du travailleur | Hugo | **À ouvrir (dépense)** | accès SSH |
| Nom de domaine | Adresse du site | Hugo | **À choisir (dépense)** | `DOMAINE` |
| Courriel sortant (SMTP) | Alertes | Hugo | **À créer** | `SMTP_HOTE`, `SMTP_PORT`, `SMTP_UTILISATEUR`, `SMTP_MOT_DE_PASSE` |
| Stockage externe compatible S3 | Copie externe des sauvegardes (code pas encore écrit) | Hugo | **À créer** | `S3_POINT_ACCES`, `S3_SEAU`, `S3_CLE`, `S3_SECRET`, `SAUVEGARDE_CLE` |
| SEAO | Alertes officielles par courriel | Hugo | **À ouvrir (dépense)** | aucune |
| Surveillance externe (ex. Healthchecks) | Avertir si le travailleur s'arrête | Hugo | **À créer (gratuit)** | `SURVEILLANCE_URL` |
| Fournisseur d'IA | Analyse des documents (phase 3) | Hugo | Plus tard | `IA_FOURNISSEUR`, `IA_CLE` |
| Gmail (OAuth) | Brouillons et suivi (phase 5) | Hugo | Plus tard | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
