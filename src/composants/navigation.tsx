'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const trait = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const PAGES = [
  { href: '/', nom: "Aujourd'hui", d: 'M5 4h14v16H5zM5 12h14M12 4v16' },
  { href: '/occasions', nom: 'Occasions', d: 'M4 6h16M4 12h16M4 18h10' },
  { href: '/a-venir', nom: 'À venir', d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 3' },
  { href: '/organismes', nom: 'Organismes', d: 'M3 21h18M5 21V8l7-5 7 5v13M10 21v-6h4v6' },
  { href: '/plus', nom: 'Plus', d: 'M5 12h.01M12 12h.01M19 12h.01' },
];
const DANS_PLUS = ['/plus', '/dossier', '/surveillance', '/reglages'];

export function Navigation() {
  const ici = usePathname();
  const actif = (h: string) => (h === '/' ? ici === '/' : h === '/plus' ? DANS_PLUS.some((p) => ici.startsWith(p)) : ici.startsWith(h));
  return (
    <nav className="nav" aria-label="Navigation principale">
      <p className="marque">Contrats publics<br />Hugo Entretien</p>
      <ul>
        {PAGES.map((p) => (
          <li key={p.href}>
            <Link href={p.href} aria-current={actif(p.href) ? 'page' : undefined}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={p.d} {...trait} strokeWidth={p.href === '/plus' ? 4 : 2} /></svg>
              {p.nom}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
