import Link from 'next/link';

export default function Introuvable() {
  return <><h1>Avis introuvable</h1><p>Il a peut-être été retiré des avis écartés, qui sont gardés 90 jours.</p><div className="boutons"><Link className="bouton" href="/occasions">Voir les occasions</Link></div></>;
}
