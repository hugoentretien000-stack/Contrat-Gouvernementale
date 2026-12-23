#!/usr/bin/env node
// Assistant : demande une à une les valeurs du fichier .env. N'utilise que Node.
// Avec --oui, garde les valeurs actuelles ou par défaut sans rien demander.
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';

const QUESTIONS = {
  DOMAINE: 'Nom de domaine, sans https:// (vide sur ton ordinateur)',
  URL_SITE: 'Adresse du site',
  SMTP_HOTE: 'Serveur de courriel sortant (vide pour plus tard)',
  SMTP_PORT: 'Port du serveur de courriel',
  SMTP_UTILISATEUR: 'Identifiant du courriel sortant',
  SMTP_MOT_DE_PASSE: 'Mot de passe du courriel sortant',
  COURRIEL_EXPEDITEUR: "Adresse d'expédition des alertes",
  SURVEILLANCE_URL: 'Adresse de surveillance externe (vide pour plus tard)',
};

const lire = (texte) => Object.fromEntries(texte.split(/\r?\n/).map((l) => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2]]));

export async function configurer(dossier, { silencieux = false } = {}) {
  const chemin = join(dossier, '.env');
  const modele = await readFile(join(dossier, '.env.example'), 'utf8');
  const valeurs = { ...lire(modele), ...(existsSync(chemin) ? lire(await readFile(chemin, 'utf8')) : {}) };
  valeurs.POSTGRES_PASSWORD ||= randomBytes(24).toString('hex');
  if (!silencieux && process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    console.log('Appuie sur Entrée pour garder la valeur entre crochets.\n');
    for (const [cle, question] of Object.entries(QUESTIONS)) {
      const secret = cle.includes('MOT_DE_PASSE');
      const actuelle = secret && valeurs[cle] ? 'déjà rempli' : valeurs[cle];
      const r = (await rl.question(`${question}${actuelle ? ` [${actuelle}]` : ''} : `)).trim();
      if (r) valeurs[cle] = r;
      if (cle === 'DOMAINE' && r) {
        valeurs.DOMAINE = r.replace(/^https?:\/\//, '').replace(/\/.*$/, '').toLowerCase();
        valeurs.URL_SITE = `https://${valeurs.DOMAINE}`;
      }
    }
    rl.close();
  }
  const sortie = modele.replace(/^([A-Z_]+)=.*$/gm, (_, cle) => `${cle}=${valeurs[cle] ?? ''}`);
  await writeFile(chemin, sortie, { mode: 0o600 });
  await chmod(chemin, 0o600).catch(() => {});
  return valeurs;
}

if (process.argv[1]?.endsWith('configurer.mjs')) {
  await configurer(process.cwd(), { silencieux: process.argv.includes('--oui') });
  console.log('Fichier .env prêt. Il reste sur cette machine : il n’est ni dans Git ni dans les archives.');
}
