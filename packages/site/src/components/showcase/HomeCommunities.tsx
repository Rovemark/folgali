import Link from 'next/link'
import Photo from '@/components/folgali/Photo'
import type { LiveCommunity } from './live-window'

/** The communities on the move, each with its cover: the same photo that opens its page. */
export default function HomeCommunities({ title, items, lang }: { title: string; items: LiveCommunity[]; lang: string }) {
  if (items.length === 0) return null
  return (
    <section className="pub-communities" aria-labelledby="pub-com-t">
      <h2 id="pub-com-t">{title}</h2>
      <ul className="living">
        {items.map((c) => (
          <li key={c.id} className="box sc-lift">
            <Link href={`/${lang}/comunidades/${c.id}`} className="pub-with">
              <span className="life-zoom"><Photo foto={c.photo} alt="" late /></span>
              <strong dir="auto">{c.name}</strong>
              <span className="fine">{c.members}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
