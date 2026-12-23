// The sky of the home page: the page goes through one day as it scrolls, from the blue of the morning to the sunset over the village and
// the night with the lights on. The color belongs to the place in the page (src/app/sky.css), so what is written over it always has the same
// contrast; what floats is moved by SkyMotion.tsx. Everything here is decoration, drawn on the server.
import type { CSSProperties, ReactNode } from 'react'

const ART = '/marca/folgali/sky'
const CLOUDS = { a: [900, 547], b: [560, 314], c: [1000, 219] } as const

/** `x` and `y` in % of the stretch, `w` in % of the window; `depth` above 0 lags behind the scroll, below 0 runs ahead of it. */
export type Cloud = { kind: keyof typeof CLOUDS; x: number; y: number; w: number; depth: number; slide?: number; wide?: boolean }

export function Clouds({ items }: { items: Cloud[] }) {
  return (
    <div className="sky-clouds" aria-hidden>
      {items.map((c, i) => (
        <span key={i} className="sky-piece" data-depth={c.depth} data-slide={c.slide} data-wide={c.wide || undefined} style={{ '--x': `${c.x}%`, '--y': `${c.y}%`, '--w': c.w, '--i': i } as CSSProperties}>
          {/* eslint-disable-next-line @next/next/no-img-element -- brand art, already compressed to webp */}
          <img src={`${ART}/cloud-${c.kind}.webp`} alt="" width={CLOUDS[c.kind][0]} height={CLOUDS[c.kind][1]} fetchPriority="low" decoding="async" />
        </span>
      ))}
    </div>
  )
}

/** One hour of the sky, from side to side of the window, with its sections in the usual column. */
export function SkyBand({ hour, clouds = [], children }: { hour: 'day' | 'sunset' | 'night'; clouds?: Cloud[]; children: ReactNode }) {
  return (
    <div className="sky-band" data-hour={hour}>
      {hour === 'night' && <span className="sky-stars" aria-hidden><span className="sky-shooting" /></span>}
      <Clouds items={clouds} />
      {children}
    </div>
  )
}

/** What crosses the sky along a stretch of the page: the sun by day, the moon by night. */
export function SkyBody({ kind }: { kind: 'sun' | 'moon' }) {
  return (
    <div className={`sky-path sky-path-${kind}`} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element -- brand art, already compressed to webp */}
      <img src={`${ART}/${kind}.webp`} alt="" width={480} height={480} fetchPriority="low" decoding="async" />
    </div>
  )
}

export function Balloon() {
  return (
    <span className="sky-balloon" data-depth={-0.5} data-slide={0.34} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element -- brand art, already compressed to webp */}
      <img src={`${ART}/balloon.webp`} alt="" width={420} height={665} loading="lazy" decoding="async" />
    </span>
  )
}

/** Where the day ends: the sun goes behind the village and the night begins under it. */
export function Village({ children }: { children?: ReactNode }) {
  return (
    <div className="sky-village" aria-hidden>
      {children}
      {/* eslint-disable-next-line @next/next/no-img-element -- brand art, already compressed to webp */}
      <img src={`${ART}/village.webp`} alt="" width={2172} height={384} loading="lazy" decoding="async" />
    </div>
  )
}
