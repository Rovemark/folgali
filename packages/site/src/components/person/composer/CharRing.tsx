// The ring that fills while the person writes: it shows how much of the limit is used, and turns to warning and then to danger near the
// end. The number of what is left appears only near the limit (the ring alone says enough before that), and a screen reader hears it at
// a few marks (100, 50, 20, 10, 5 and 0 left), never on every key.
import { fill } from './types'

const RADIUS = 9
const LENGTH = 2 * Math.PI * RADIUS
const MARKS = new Set([100, 50, 20, 10, 5, 0])

export default function CharRing({ used, max, text }: { used: number; max: number; /** the "{n} left" text */ text: string }) {
  const left = max - used
  const ratio = Math.min(1, Math.max(0, used / max))
  const level = left <= 0 ? 'full' : left <= 20 ? 'near' : left <= Math.max(40, max * 0.1) ? 'warn' : 'ok'
  const near = left <= 100
  const said = fill(text, { n: String(left) })
  return (
    <span className="cp-ring" data-level={level} title={said}>
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden focusable="false">
        <circle className="cp-ring-track" cx="12" cy="12" r={RADIUS} />
        <circle className="cp-ring-bar" cx="12" cy="12" r={RADIUS} strokeDasharray={`${(LENGTH * ratio).toFixed(2)} ${LENGTH.toFixed(2)}`} transform="rotate(-90 12 12)" />
      </svg>
      {near && <span className="cp-ring-n" aria-hidden>{left}</span>}
      <span className="reader-only" role="status">{MARKS.has(left) ? said : ''}</span>
    </span>
  )
}
