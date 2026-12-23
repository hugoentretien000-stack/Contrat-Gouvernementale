import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { baseDeTest } from '../aide/bd';
import { CONNECTEURS } from '@/sources/index';
import { REGISTRE, synchroniserRegistre } from '@/sources/registre';

describe('registre des sources', () => {
  let b: Awaited<ReturnType<typeof baseDeTest>>;
  beforeAll(async () => { b = await baseDeTest(); });
  afterAll(() => b.fermer());

  it('écrit chaque source et se rejoue sans doublon', async () => {
    await synchroniserRegistre(b.pool);
    await synchroniserRegistre(b.pool);
    expect((await b.pool.query('select count(*)::int n from sources')).rows[0].n).toBe(REGISTRE.length);
  });

  it('respecte une source que le propriétaire a désactivée', async () => {
    await b.pool.query('update sources set active = false where id = $1', [REGISTRE[0]!.id]);
    await synchroniserRegistre(b.pool);
    expect((await b.pool.query('select active from sources where id = $1', [REGISTRE[0]!.id])).rows[0].active).toBe(false);
  });

  it('ne déclare « automatisée » que les sources qui ont un vrai connecteur, et inversement', () => {
    const automatisees = REGISTRE.filter((s) => s.decision === 'automatisee').map((s) => s.id).sort();
    expect(CONNECTEURS.map((c) => c.connecteur.id).sort()).toEqual(automatisees);
  });

  it('exige que les conditions aient été lues avant toute automatisation', () => {
    for (const s of REGISTRE.filter((s) => s.decision === 'automatisee')) {
      expect(s.conditions_lues_le, s.id).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(s.licence, s.id).toBeTruthy();
    }
  });
});
