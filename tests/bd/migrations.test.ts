import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { baseDeTest } from '../aide/bd';
import { migrer } from '@/bd/migrer';
import { avecOrganisation } from '@/bd/connexion';

let bd: Awaited<ReturnType<typeof baseDeTest>>;
let a: string;
let b: string;

beforeAll(async () => {
  bd = await baseDeTest();
  const r = await bd.pool.query("insert into organisations (nom) values ('A'), ('B') returning id");
  [a, b] = r.rows.map((x) => x.id);
  await bd.pool.query("insert into taches (organisation_id, titre) values ($1, 'tâche de A'), ($2, 'tâche de B')", [a, b]);
});
afterAll(() => bd.fermer());

describe('migrations', () => {
  test('les tables exigées par le prompt maître (section 17) existent toutes', async () => {
    const exigees = 'organisations utilisateurs roles profil_entreprise faits_entreprise documents_entreprise sources executions_source donnees_brutes organismes_publics contacts avis versions_avis lots lieux documents_avis extractions exigences evaluations attributions soumissionnaires previsions_renouvellement inscriptions_fournisseur soumissions elements_conformite estimations_couts communications consentements taches notifications parametres_reglementaires couts_ia exports journal_audit'.split(' ');
    const r = await bd.pool.query("select tablename from pg_tables where schemaname = 'public'");
    const presentes = new Set(r.rows.map((x) => x.tablename));
    expect(exigees.filter((t) => !presentes.has(t))).toEqual([]);
  });
  test('relancer ne fait rien', async () => {
    expect(await migrer(bd.url)).toEqual([]);
  });
  test('une migration déjà appliquée puis modifiée est refusée', async () => {
    await bd.pool.query("update migrations set empreinte = 'autre' where nom like '0001%'");
    await expect(migrer(bd.url)).rejects.toThrow(/modifiée/);
    await bd.pool.query("delete from migrations where false");
  });
});

describe('isolation par organisation, appliquée par PostgreSQL', () => {
  test("une requête sans filtre ne voit que son organisation", async () => {
    const r = await avecOrganisation(bd.pool, a, (c) => c.query('select titre from taches'));
    expect(r.rows).toEqual([{ titre: 'tâche de A' }]);
  });
  test("impossible d'écrire chez une autre organisation", async () => {
    await expect(
      avecOrganisation(bd.pool, a, (c) => c.query("insert into taches (organisation_id, titre) values ($1, 'intrusion')", [b])),
    ).rejects.toThrow(/row-level security/);
    const r = await avecOrganisation(bd.pool, a, (c) => c.query("update taches set titre = 'piratée' where organisation_id = $1", [b]));
    expect(r.rowCount).toBe(0);
  });
  test('les mots de passe et les sessions sont illisibles pour le site', async () => {
    await expect(avecOrganisation(bd.pool, a, (c) => c.query('select mot_de_passe from utilisateurs'))).rejects.toThrow(/permission denied/);
    await expect(avecOrganisation(bd.pool, a, (c) => c.query('select * from sessions'))).rejects.toThrow(/permission denied/);
  });
  test("le journal d'audit ne se modifie pas", async () => {
    await expect(avecOrganisation(bd.pool, a, (c) => c.query("update journal_audit set action = 'x'"))).rejects.toThrow(/permission denied/);
  });
  test("un identifiant d'organisation piégé ne s'exécute pas", async () => {
    await expect(avecOrganisation(bd.pool, "x'; drop table taches; --", (c) => c.query('select 1 from taches'))).rejects.toThrow();
    expect((await bd.pool.query('select count(*)::int n from taches')).rows[0].n).toBe(2);
  });
});

describe('garde-fous inscrits dans la base', () => {
  test('un avis ne peut pas être « public vérifié » sans lien ni procédure', async () => {
    await bd.pool.query("insert into sources (id, nom, statut, acces, decision, adresse) values ('t', 't', 'officielle', 'fichier', 'automatisee', 'https://x')");
    const o = await bd.pool.query("insert into organismes_publics (nom, nom_normalise) values ('V', 'v') returning id");
    await expect(
      bd.pool.query(
        "insert into avis (source_id, identifiant_source, numero, organisme_id, titre, statut, processus_public_verifie, pertinence, version_filtre, empreinte) values ('t', '1', '1', $1, 'x', 'ouvert', true, 'coeur', 1, 'e')",
        [o.rows[0].id],
      ),
    ).rejects.toThrow(/check/);
  });
  test('un message ne peut pas être « envoyé » sans approbation', async () => {
    await expect(
      bd.pool.query("insert into communications (organisation_id, sens, objet, corps) values ($1, 'envoye', 'o', 'c')", [a]),
    ).rejects.toThrow(/check/);
  });
});
