import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { baseDeTest } from '../aide/bd';
import { codeTotp, connecter, creerProprietaire, deconnecter, lireSession, hacher, verifier, activerTotp, genererSecretTotp } from '@/services/authentification';

let bd: Awaited<ReturnType<typeof baseDeTest>>;
const MDP = 'un mot de passe assez long';
beforeAll(async () => {
  bd = await baseDeTest();
  await creerProprietaire(bd.pool, { organisation: 'Hugo Entretien', nom: 'Hugo', courriel: 'Hugo@Exemple.invalid', motDePasse: MDP });
});
afterAll(() => bd.fermer());

describe('mots de passe', () => {
  test('hachage salé et vérifiable', async () => {
    const h = await hacher(MDP);
    expect(h).not.toContain(MDP);
    expect(h).not.toBe(await hacher(MDP));
    expect(await verifier(MDP, h)).toBe(true);
    expect(await verifier('autre', h)).toBe(false);
  });
  test('un mot de passe court est refusé', async () => {
    await expect(creerProprietaire(bd.pool, { organisation: 'X', nom: 'X', courriel: 'x@x.invalid', motDePasse: 'court' })).rejects.toThrow(/12/);
  });
  test("un deuxième propriétaire ne peut pas être créé par la même porte", async () => {
    await expect(creerProprietaire(bd.pool, { organisation: 'Y', nom: 'Y', courriel: 'y@y.invalid', motDePasse: MDP })).rejects.toThrow(/existe déjà/);
  });
});

describe('codes à six chiffres (RFC 6238)', () => {
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // « 12345678901234567890 », vecteur officiel
  test.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1234567890, '005924'],
    [20000000000, '353130'],
  ])('à %i s : %s', (t, code) => expect(codeTotp(secret, Math.floor(t / 30))).toBe(code));
});

describe('connexion', () => {
  const t0 = new Date('2026-12-23T15:00:00Z');
  test('réussie, puis session lisible, puis déconnexion', async () => {
    const r = await connecter(bd.pool, { courriel: 'hugo@exemple.invalid', motDePasse: MDP }, t0);
    if (r.etat !== 'ok') throw new Error(r.etat);
    expect(await lireSession(bd.pool, r.jeton, t0)).toMatchObject({ nom: 'Hugo', role: 'proprietaire' });
    const enBase = await bd.pool.query('select empreinte from sessions');
    expect(enBase.rows[0].empreinte).not.toBe(r.jeton);
    await deconnecter(bd.pool, r.jeton);
    expect(await lireSession(bd.pool, r.jeton, t0)).toBeNull();
  });
  test('une session expire', async () => {
    const r = await connecter(bd.pool, { courriel: 'hugo@exemple.invalid', motDePasse: MDP }, t0);
    if (r.etat !== 'ok') throw new Error(r.etat);
    expect(await lireSession(bd.pool, r.jeton, new Date('2027-03-01T00:00:00Z'))).toBeNull();
  });
  test('même réponse pour un courriel inconnu et un mauvais mot de passe', async () => {
    expect(await connecter(bd.pool, { courriel: 'inconnu@exemple.invalid', motDePasse: MDP }, t0)).toEqual({ etat: 'refuse' });
    expect(await connecter(bd.pool, { courriel: 'hugo@exemple.invalid', motDePasse: 'mauvais' }, t0)).toEqual({ etat: 'refuse' });
  });
  test('cinq échecs bloquent 15 minutes, même avec le bon mot de passe', async () => {
    for (let i = 0; i < 5; i++) await connecter(bd.pool, { courriel: 'hugo@exemple.invalid', motDePasse: 'mauvais' }, t0);
    expect((await connecter(bd.pool, { courriel: 'hugo@exemple.invalid', motDePasse: MDP }, t0)).etat).toBe('bloque');
    const plusTard = new Date(t0.getTime() + 16 * 60_000);
    expect((await connecter(bd.pool, { courriel: 'hugo@exemple.invalid', motDePasse: MDP }, plusTard)).etat).toBe('ok');
  });
  test('avec la double vérification : code exigé, bon code accepté une seule fois', async () => {
    const t = new Date('2026-12-24T15:00:00Z');
    const pas = Math.floor(t.getTime() / 30_000);
    const secret = genererSecretTotp();
    const u = (await bd.pool.query('select id from utilisateurs')).rows[0].id;
    expect(await activerTotp(bd.pool, u, secret, '000000', t)).toBe(false);
    expect(await activerTotp(bd.pool, u, secret, codeTotp(secret, pas - 1), t)).toBe(true);
    const id = { courriel: 'hugo@exemple.invalid', motDePasse: MDP };
    expect(await connecter(bd.pool, id, t)).toEqual({ etat: 'code_requis' });
    expect((await connecter(bd.pool, { ...id, code: '000000' }, t)).etat).toBe('refuse');
    expect((await connecter(bd.pool, { ...id, code: codeTotp(secret, pas) }, t)).etat).toBe('ok');
    expect((await connecter(bd.pool, { ...id, code: codeTotp(secret, pas) }, t)).etat).toBe('refuse');
  });
});
