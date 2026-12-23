import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './styles.css';

export const metadata: Metadata = {
  title: { default: 'Contrats publics', template: '%s | Contrats publics' },
  description: 'Contrats publics de lavage de vitres pour Hugo Entretien',
  robots: { index: false, follow: false },
  icons: { icon: '/icone.svg', apple: '/icone-192.png' },
};
export const viewport: Viewport = { themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f1f6f4' }, { media: '(prefers-color-scheme: dark)', color: '#0c1816' }] };
// Chaque page dépend de la session et du jeton de sécurité : jamais de page figée à la construction.
export const dynamic = 'force-dynamic';

export default function Racine({ children }: { children: ReactNode }) {
  return (
    <html lang="fr-CA">
      <body>{children}</body>
    </html>
  );
}
