import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { utilisateurCourant } from '../session';
import { FormulaireConnexion } from './formulaire';

export const metadata: Metadata = { title: 'Connexion' };

export default async function Page() {
  if (await utilisateurCourant()) redirect('/');
  return (
    <main className="connexion">
      <h1>Contrats publics<br />Hugo Entretien</h1>
      <FormulaireConnexion />
    </main>
  );
}
