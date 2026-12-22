import type { ReactNode } from 'react'
import Garland from './Garland'

export type Tone = 'ceu' | 'manga' | 'rosa' | 'menta' | 'lilas' | 'laranja'

/**
 * The top of a screen: a colored felt cloth under the string of lights, with the screen's felt piece hanging from the wire. It keeps the
 * `page-title` contract (one h1 and one line), so the screen reads the same without styles or motion.
 */
export default function ScreenHead({ title, lead, felt, tone = 'ceu', children }: { title: ReactNode; lead?: ReactNode; felt: string; tone?: Tone; children?: ReactNode }) {
  return (
    <header className="page-title screen-head" data-tom={tone}>
      <Garland />
      <div className="screen-head-text">
        <h1>{title}</h1>
        {lead && <p>{lead}</p>}
        {children}
      </div>
      <span className="screen-head-hang" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element -- static brand art, already at the right size */}
        <img src={felt} alt="" width={320} height={320} decoding="async" />
      </span>
    </header>
  )
}
