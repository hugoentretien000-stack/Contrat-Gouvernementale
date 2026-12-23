// Crée le compte du propriétaire, ou redéfinit un mot de passe. Interactif ; variables COMPTE_* pour l'automatiser.
import { createInterface } from 'node:readline/promises';
import { bassin } from '../src/bd/connexion';
import { creerProprietaire, definirMotDePasse } from '../src/services/authentification';

const rl = createInterface({ input: process.stdin, output: process.stdout });
const demander = async (cle: string, q: string) => process.env[cle] ?? (await rl.question(`${q} : `));
const existe = (await bassin().query('select courriel from utilisateurs')).rows;
const courriel = await demander('COMPTE_COURRIEL', 'Courriel');
if (existe.length > 0) {
  await definirMotDePasse(bassin(), courriel, await demander('COMPTE_MOT_DE_PASSE', 'Nouveau mot de passe (12 caractères ou plus)'));
  console.log('Mot de passe changé. Réactive la double vérification dans Réglages.');
} else {
  const nom = await demander('COMPTE_NOM', 'Ton prénom');
  await creerProprietaire(bassin(), { organisation: 'Hugo Entretien', nom, courriel, motDePasse: await demander('COMPTE_MOT_DE_PASSE', 'Mot de passe (12 caractères ou plus)') });
  console.log('Compte créé. Active la double vérification dans Réglages.');
}
rl.close();
await bassin().end();
