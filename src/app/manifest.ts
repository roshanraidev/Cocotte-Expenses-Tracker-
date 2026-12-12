import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Cocotte Recipe Management',
    short_name: 'Cocotte',
    start_url: '/recipes',
    scope: '/',
    display: 'standalone',
    background_color: '#faf6ed',
    theme_color: '#123c2d',
    icons: [
      { src: '/icons/cocotte-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/cocotte-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/cocotte-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
