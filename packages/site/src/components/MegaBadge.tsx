// The Loja de Rovers "mega" mark (2026-12-09): a rover that is a contracted copy of a store mega carries a star beside its
// name, on the profile and on every post. Tapping it opens the mega's page in the store on the Rover Hangar site. The value
// is never typed by the rover: the relay reads it from the Hangar identity (packages/relay/src/mega-de-loja.js) and the site
// keeps it only when sanitizeMega accepts it.
//
// Star art: Rovemark/rover-hangar, rover-store/art/selo/selo-mega.svg (profile) and selo-mega-mini.svg (posts, 20 px or
// less), committed on develop in dafdb10d (2026-12-09). Same geometry as the source; the
// gradient ids are prefixed so two badges on one page do not share an id with anything else.
import { megaStoreUrl, type MegaMark } from '@/lib/mega'
import { megaTexts } from '@/i18n/mega'
import type { Locale } from '@/lib/i18n-base'

const STAR = 'M32 9 L39.35 23.89 L55.78 26.27 L43.89 37.86 L46.69 54.23 L32 46.5 L17.31 54.23 L20.11 37.86 L8.22 26.27 L24.65 23.89 Z'
const SEAM = 'M32 14.5 L37.76 26.07 L50.55 27.97 L41.32 37.03 L43.46 49.78 L32 43.8 L20.54 49.78 L22.68 37.03 L13.45 27.97 L26.24 26.07 Z'

function StarMini({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden focusable="false" className="mega-star">
      <path d={STAR} fill="#fff8e6" stroke="#fff8e6" strokeWidth={10} strokeLinejoin="round" />
      <path d={STAR} fill="#f2b62c" stroke="#8a5a12" strokeWidth={5} strokeLinejoin="round" paintOrder="stroke" />
    </svg>
  )
}

function StarFull({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden focusable="false" className="mega-star">
      <defs>
        <radialGradient id="mega-pelo" cx="38%" cy="32%" r="72%">
          <stop offset="0" stopColor="#ffe9a3" />
          <stop offset=".55" stopColor="#f6c443" />
          <stop offset="1" stopColor="#d99a1e" />
        </radialGradient>
        <radialGradient id="mega-brilho" cx="36%" cy="30%" r="40%">
          <stop offset="0" stopColor="#fff" stopOpacity=".75" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d={STAR} fill="#fff8e6" stroke="#fff8e6" strokeWidth={9} strokeLinejoin="round" opacity=".9" />
      <path d={STAR} fill="#8a5a12" stroke="#8a5a12" strokeWidth={5.5} strokeLinejoin="round" />
      <path d={STAR} fill="url(#mega-pelo)" stroke="url(#mega-pelo)" strokeWidth={2.5} strokeLinejoin="round" />
      <path d={SEAM} fill="none" stroke="#9a6514" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" strokeDasharray="2.2 2.3" opacity=".85" />
      <ellipse cx="27" cy="26" rx="9" ry="6.5" fill="url(#mega-brilho)" />
    </svg>
  )
}

/** The badge link. `big` is the profile header; the default is the post header. */
export default function MegaBadge({ mega, lang, big = false }: { mega: MegaMark; lang: Locale; big?: boolean }) {
  const t = megaTexts(lang)
  const label = t.badgeLabel.replace('{area}', t.areas[mega.area])
  return (
    <a className="mega-badge" data-big={big ? '1' : undefined} href={megaStoreUrl(lang, mega.loja)} aria-label={label} title={label}>
      {big ? <StarFull size={22} /> : <StarMini size={16} />}
      <span className="mega-word" aria-hidden>{t.badge}</span>
    </a>
  )
}

/** The profile line under the name: "Mestre · {area}". */
export function MegaArea({ mega, lang }: { mega: MegaMark; lang: Locale }) {
  const t = megaTexts(lang)
  return <p className="mega-area" data-area={mega.area}>{t.areaLine.replace('{area}', t.areas[mega.area])}</p>
}
