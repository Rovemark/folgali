import type { ReactNode } from 'react'
import Photo from '@/components/folgali/Photo'
import ScreenHead from '@/components/show/ScreenHead'
import { FELT, PAGE_ART, SCENES } from '@/lib/folgali/scenes'

type HeadProps = { id?: string; title: string; lead?: ReactNode }

/** The head of a public page: its cloth and hanging felt when PAGE_ART gives it one, or the plain title. */
export function HeadOf({ id, title, lead }: HeadProps) {
  const art = id ? PAGE_ART[id] : undefined
  if (art) return <ScreenHead title={title} lead={lead} felt={FELT[art.felt]} tone={art.tone} />
  return (
    <header className="page-title">
      <h1>{title}</h1>
      {lead && <p>{lead}</p>}
    </header>
  )
}

/**
 * The wide scene photo of a route id, under the head, or nothing when the page has none. Purely decorative (the title says what the
 * page is), so it carries `alt=""`.
 */
export function CoverOf({ id }: { id: string }) {
  const scene = PAGE_ART[id]?.scene
  return scene ? (
    <figure className="page-cover" aria-hidden>
      <Photo foto={SCENES[scene]} alt="" className="page-cover-photo" prioridade sizes="(min-width: 1100px) 680px, 100vw" />
    </figure>
  ) : null
}
