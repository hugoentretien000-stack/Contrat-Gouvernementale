-- Rejoué après chaque migration et chaque restauration. Doit rester idempotent.
-- Le site travaille sous le rôle « app_web », soumis à l'isolation par organisation.
do $$ begin
  if not exists (select from pg_roles where rolname = 'app_web') then create role app_web nologin; end if;
end $$;
do $$ begin execute format('grant app_web to %I', current_user); end $$;

grant usage on schema public to app_web;
grant select on all tables in schema public to app_web;
revoke all on sessions, migrations from app_web;
revoke all on utilisateurs from app_web;
grant select (id, organisation_id, courriel, nom, role, totp_actif, desactive_le, cree_le) on utilisateurs to app_web;

do $$
declare t text;
begin
  foreach t in array array[
    'profil_entreprise', 'documents_entreprise', 'faits_entreprise', 'evaluations', 'suivis_avis',
    'inscriptions_fournisseur', 'soumissions', 'elements_conformite', 'estimations_couts', 'communications',
    'consentements', 'taches', 'notifications', 'couts_ia', 'exports', 'journal_audit', 'utilisateurs'
  ] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists isolation on %I', t);
    execute format(
      'create policy isolation on %I to app_web using (organisation_id = nullif(current_setting(''app.organisation_id'', true), '''')::uuid)', t);
    if t <> 'utilisateurs' then execute format('grant insert, update on %I to app_web', t); end if;
  end loop;
end $$;

alter table organisations enable row level security;
drop policy if exists isolation on organisations;
create policy isolation on organisations to app_web
  using (id = nullif(current_setting('app.organisation_id', true), '')::uuid);

-- Le journal d'audit ne se réécrit pas.
revoke update on journal_audit from app_web;
grant delete on elements_conformite, estimations_couts, taches to app_web;
grant usage on all sequences in schema public to app_web;
