import type { ReactNode } from 'react';
import { Navigation } from '@/composants/navigation';
import { exigerUtilisateur } from '../session';

export default async function Cadre({ children }: { children: ReactNode }) {
  await exigerUtilisateur();
  return (
    <div className="cadre">
      <a className="passer" href="#contenu">Aller au contenu</a>
      <Navigation />
      <main id="contenu" className="contenu">{children}</main>
    </div>
  );
}
