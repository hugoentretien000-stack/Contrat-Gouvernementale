-- Un défaut de la source qui n'empêche pas l'importation (exemple : avis publiés sans contenu) est consigné, jamais caché.
alter table executions_source add column avertissement text;
