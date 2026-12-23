-- Hugo lave les vitres de bâtiments de 4 étages ou moins. Les avis donnent rarement la hauteur : « a_confirmer » par défaut.
alter table avis add column batiment text not null default 'a_confirmer' check (batiment in ('convient', 'a_confirmer', 'trop_haut'));
alter table avis add column batiment_raison text;
