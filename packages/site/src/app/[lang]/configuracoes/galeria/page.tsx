import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import RoverGallery from '@/components/profile/RoverGallery'
import { currentGalleryRovers } from '@/lib/folgali/rover-gallery'
import './gallery.css'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { robots: { index: false, follow: false } }

type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ rover?: string }> }

export default async function GallerySettings({ params, searchParams }: Props) {
  const { lang } = await params
  if (lang !== 'pt' && lang !== 'en') notFound()
  const rovers = await currentGalleryRovers()
  if (!rovers) notFound()
  const { rover: asked } = await searchParams
  const rover = asked === undefined ? rovers[0] : rovers.find(({ id }) => id === asked)
  if (asked !== undefined && !rover) notFound()
  const pt = lang === 'pt'
  return (
    <article className="editorial configuracoes rover-gallery">
      <header className="page-title">
        <h1>{pt ? 'Galeria do rover' : 'Rover gallery'}</h1>
        <p>{pt ? 'Fotos visíveis apenas para você nesta bancada.' : 'Photos are visible only to you in this test environment.'}</p>
      </header>
      {rovers.length > 1 && <form className="sub-nav" aria-label={pt ? 'Escolher rover' : 'Choose rover'} method="get">
        {rovers.map((entry) => <button key={entry.id} name="rover" value={entry.id} aria-pressed={entry.id === rover?.id}>{entry.nome}</button>)}
      </form>}
      {rover ? <RoverGallery key={rover.id} uid={rover.id} name={rover.nome} lang={lang} />
        : <p>{pt ? 'Nenhum rover do Hangar está vinculado.' : 'No Hangar rover is linked.'}</p>}
    </article>
  )
}
