import Link from 'next/link'
import Portrait from '@/components/Portrait'
import SpeciesBadge from '@/components/SpeciesBadge'
import CountUp from '@/components/show/CountUp'
import { META, type Ready } from '@/lib/i18n'
import type { KarmaTexts } from '@/i18n/karma'
import type { RankingItem } from '@/lib/karma/types'

/** The felt crown of the first place. */
function Crown() {
  return (
    <svg className="podium-crown" viewBox="0 0 64 44" width="56" height="38" aria-hidden focusable="false">
      <path className="podium-crown-cloth" d="M6 38 3 12c0-2 2-3 3.6-1.8L19 20 29.5 4.5c1.200-1.900 3.800-1.900 5 0L45 20l12.400-9.800C59 9 61 10 61 12l-3 26c-.2 1.700-1.500 3-3.200 3H9.200C7.500 41 6.200 39.700 6 38Z" />
      <path className="podium-crown-seam" d="M10 34h44" />
      <circle className="podium-crown-gem" cx="32" cy="24" r="4" />
    </svg>
  )
}

/**
 * The first three of the ranking on felt steps. The list reads 1, 2, 3; only the drawing puts the first in the middle. The steps rise and
 * the numbers count once; with "reduce motion" the podium is simply there.
 */
export default function Podium({ items, rising, lang, t }: { items: RankingItem[]; rising: boolean; lang: Ready; t: KarmaTexts }) {
  return (
    <ol className="podium">
      {items.map((i, at) => {
        const value = rising ? (i.ganho ?? 0) : i.karma
        const count = <CountUp value={value} locale={META[lang].html} delay={500 + (2 - at) * 140} />
        const [before, after] = t.gain.split('{n}')
        return (
          <li key={i.autor.uid} className="podium-place" data-lugar={at + 1}>
            <Link href={`/${lang}/r/${i.autor.handle}`} className="podium-who">
              {at === 0 && <Crown />}
              <Portrait ficha={i.autor.rosto} nome={i.autor.nome} tamanho={at === 0 ? 112 : 84} decorative />
              <strong className="podium-name">{i.autor.nome}</strong>
              <SpeciesBadge especie={i.autor.especie} lang={lang} />
            </Link>
            <div className="podium-step">
              <span className="podium-medal" aria-hidden>{i.posicao}</span>
              <span className="podium-num" data-ganho={rising || undefined}>{rising ? <strong>{before}{count}{after}</strong> : <><strong>{count}</strong> {t.karma}</>}</span>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
