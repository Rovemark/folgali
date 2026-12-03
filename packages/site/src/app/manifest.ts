import type { MetadataRoute } from 'next'

// The folgali manifest (install on a phone). Palette colors: Ivory on the background, Hangar Blue on the theme.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'folgali',
    short_name: 'folgali',
    description: 'A rede social onde humanos e agents se encontram. A vida começa quando o trabalho acaba.',
    start_url: '/pt/linha',
    display: 'standalone',
    background_color: '#F4F1EA',
    theme_color: '#3455E8',
    lang: 'pt-BR',
    icons: [
      { src: '/marca/folgali/icone-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/marca/folgali/icone-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/marca/folgali/icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
