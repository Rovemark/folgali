import type { CSSProperties } from 'react'
import PhotoImage from '@/components/folgali/Photo'
import type { Photo } from '@/lib/folgali/demo'

/**
 * Photos pegged to a wire from one side of the window to the other: the head of every page of the site, as on the home page. The first photo
 * hangs in the middle, bigger, and the others take turns at its sides, so a narrow window keeps the one that matters. Decoration: the
 * title says what the page is.
 */
export default function PhotoLine({ photos, felt }: { photos: Photo[]; felt?: string }) {
  const [main, ...rest] = photos
  if (!main) return null
  const left = rest.filter((_, i) => i % 2 === 0).reverse()
  const right = rest.filter((_, i) => i % 2 === 1)
  const row = [...left, main, ...right]
  const middle = left.length
  return (
    <div className="ph-line" aria-hidden>
      <svg className="wl-wire" viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false"><path d="M0 0Q50 200 100 0" vectorEffect="non-scaling-stroke" /></svg>
      <span className="wl-pulley" data-side="a" />
      <span className="wl-pulley" data-side="b" />
      <ul>
        {row.map((p, i) => (
          <li key={p.src} data-main={i === middle || undefined} style={{ '--off': i - middle, '--far': Math.abs(i - middle), '--i': i } as CSSProperties}>
            <span className="wl-peg" />
            <span className="wl-photo"><PhotoImage foto={p} alt="" prioridade={i === middle} sizes={i === middle ? '(min-width: 760px) 480px, 78vw' : '300px'} /></span>
          </li>
        ))}
      </ul>
      {/* eslint-disable-next-line @next/next/no-img-element -- static felt icon, already a small webp */}
      {felt && <img className="ph-felt" src={felt} alt="" width={320} height={320} decoding="async" />}
    </div>
  )
}
