import { afterAll, beforeAll, expect, test } from 'vitest';
import { SMTPServer } from 'smtp-server';
import type { AddressInfo } from 'node:net';
import { creerExpediteur } from '@/services/courriel';

let serveur: SMTPServer;
const recus: string[] = [];
beforeAll(async () => {
  serveur = new SMTPServer({
    authOptional: true, disabledCommands: ['STARTTLS'],
    onData(flux, _s, fini) { let t = ''; flux.on('data', (d) => (t += d)); flux.on('end', () => { recus.push(t); fini(); }); },
  });
  await new Promise<void>((r) => serveur.listen(0, '127.0.0.1', r));
});
afterAll(() => new Promise<void>((r) => serveur.close(() => r())));

test('un vrai échange SMTP livre le message', async () => {
  const port = (serveur.server.address() as AddressInfo).port;
  const envoyer = creerExpediteur({ SMTP_HOTE: '127.0.0.1', SMTP_PORT: String(port), COURRIEL_EXPEDITEUR: 'alertes@exemple.invalid' });
  await envoyer({ a: 'hugo@exemple.invalid', objet: 'Essai', texte: 'Bonjour Hugo', html: '<p>Bonjour Hugo</p>' });
  expect(recus[0]).toContain('To: hugo@exemple.invalid');
  expect(recus[0]).toContain('Bonjour Hugo');
});
test('sans configuration, on le dit clairement au lieu de faire semblant', async () => {
  await expect(creerExpediteur({})({ a: 'x@x.invalid', objet: '', texte: '', html: '' })).rejects.toThrow(/SMTP_HOTE/);
});
