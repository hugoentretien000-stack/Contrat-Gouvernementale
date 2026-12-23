import type { Metadata } from 'next';
import Link from 'next/link';
import { seDeconnecter } from '../../connexion/actions';

export const metadata: Metadata = { title: 'Plus' };
const PAGES = [
  { href: '/dossier', nom: "Dossier d'entreprise", quoi: 'Ce qu’il faut pour soumissionner, et ce qui manque' },
  { href: '/surveillance', nom: 'Surveillance', quoi: 'État et fraîcheur de chaque source' },
  { href: '/reglages', nom: 'Réglages', quoi: 'Alertes, secteurs, sécurité, export complet' },
];

export default function Page() {
  return (
    <>
      <h1>Plus</h1>
      <ul className="liste">{PAGES.map((p) => <li key={p.href}><Link className="ligne" href={p.href}><div><h3>{p.nom}</h3><p className="doux">{p.quoi}</p></div></Link></li>)}</ul>
      <form action={seDeconnecter}><div className="boutons"><button className="bouton second">Me déconnecter</button></div></form>
    </>
  );
}
