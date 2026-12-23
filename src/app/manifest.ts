import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Contrats publics, Hugo Entretien',
    short_name: 'Contrats',
    lang: 'fr-CA',
    start_url: '/',
    display: 'standalone',
    background_color: '#f1f6f4',
    theme_color: '#0b5d51',
    icons: [
      { src: '/icone.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/icone-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icone-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
