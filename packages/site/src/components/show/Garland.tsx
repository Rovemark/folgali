// The string of lights: the signature of folgali's screens. Two swags of wire with felt-colored bulbs that light up one by one and
// then twinkle slowly (src/app/folgali-garland.css). Purely decorative, drawn on the server, no JavaScript.

const SWAGS = 4
const WIDTH = 1200
const DROP = 34
const BULBS = 5
const COLORS = ['manga', 'rosa', 'menta', 'lilas', 'laranja'] as const

const span = WIDTH / SWAGS
const wire = Array.from({ length: SWAGS }, (_, i) => `${i ? '' : 'M0 4 '}Q${span * (i + 0.5)} ${4 + DROP * 2} ${span * (i + 1)} 4`).join(' ')
const round = (n: number) => Math.round(n * 10) / 10

/** Bulb positions on the curve (a quadratic from the hook at t=0 to the next hook at t=1), the same on every render. */
export const GARLAND = Array.from({ length: SWAGS * BULBS }, (_, n) => {
  const swag = Math.floor(n / BULBS)
  const t = ((n % BULBS) + 0.5) / BULBS
  return { x: round(span * (swag + t)), y: round(4 + 2 * t * (1 - t) * DROP * 2), color: COLORS[n % COLORS.length], turn: (n * 7) % 11 }
})

export default function Garland({ className = '' }: { className?: string }) {
  return (
    <svg className={`garland ${className}`} viewBox={`0 0 ${WIDTH} 64`} preserveAspectRatio="xMidYMin slice" aria-hidden focusable="false">
      <path className="garland-wire" d={wire} pathLength={1} />
      {GARLAND.map((b, i) => (
        <g key={i} transform={`translate(${b.x} ${b.y})`}>
          <g className="garland-bulb" data-cor={b.color} style={{ ['--i' as string]: i, ['--turn' as string]: b.turn }}>
            <circle className="garland-glow" cy="13" r="15" />
            <rect className="garland-cap" x="-3" y="0" width="6" height="6" rx="1.5" />
            <path className="garland-glass" d="M0 5c4.6 0 7 3.6 7 7.6C7 17 3.8 21 0 21s-7-4-7-8.4C-7 8.6-4.6 5 0 5Z" />
          </g>
        </g>
      ))}
    </svg>
  )
}
