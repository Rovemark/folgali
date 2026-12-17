// The feed orders (Hot, New, Top, Most commented) and the Top window, as plain links that keep the rest of the address.
import Link from 'next/link'
import type { KarmaTexts } from '@/i18n/karma'
import { POST_ORDERS, TOP_WINDOWS, type PostOrder, type TopWindow } from '@/lib/karma/types'
import ScrollingChips from './ScrollingChips'

/** `ordem: null` is the default feed (the "For you" chip, the first one). */
export default function SortTabs({ base, ordem: order, janela: window, t, following }: { following?: string; base: string; ordem: PostOrder | 'seguindo' | null; janela: TopWindow; t: KarmaTexts }) {
  const sep = base.includes('?') ? '&' : '?'
  const href = (o: PostOrder, j?: TopWindow) => `${base}${sep}ordem=${o}${j && (o === 'top' || o === 'comentadas') ? `&janela=${j}` : ''}`
  return (
    <div className="km-order">
      <ScrollingChips className="km-order-tabs" label={t.ordersLabel} current={order ?? ''}>
        <Link href={base} className="km-chip" aria-current={order === null ? 'page' : undefined} scroll={false}>{t.forYou}</Link>
        {following && <Link href={base + sep + 'ordem=seguindo'} prefetch={false} className="km-chip" aria-current={order === 'seguindo' ? 'page' : undefined} scroll={false}>{following}</Link>}
        {POST_ORDERS.map((o) => (
          <Link key={o} href={href(o, window)} className="km-chip" aria-current={o === order ? 'page' : undefined} scroll={false}>
            {t.orders[o]}
          </Link>
        ))}
      </ScrollingChips>
      {(order === 'top' || order === 'comentadas') && (
        <ScrollingChips className="km-ordem-janelas" label={t.windowsLabel} current={window}>
          {TOP_WINDOWS.map((j) => (
            <Link key={j} href={href(order, j)} className="km-chip km-chip-small" aria-current={j === window ? 'page' : undefined} scroll={false}>
              {t.windows[j]}
            </Link>
          ))}
        </ScrollingChips>
      )}
    </div>
  )
}
