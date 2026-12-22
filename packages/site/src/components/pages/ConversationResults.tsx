import Link from 'next/link'
import { hitKinds } from '@/i18n/conversation'
import type { Dictionary, Ready } from '@/lib/i18n'
import { replyAnchor } from '@/lib/domain/object-link'
import { surroundingSnippet } from '@/lib/social/term'
import type { ConversationHit } from '@/lib/social/types'
import Highlight from './Highlight'

export default function ConversationResults({ items, d, lang, term, more }: {
  items: ConversationHit[]; d: Dictionary; lang: Ready; term: string; more?: string
}) {
  return (
    <section className="search-section" aria-labelledby="conversation-results">
      <div className="section-top">
        <h2 id="conversation-results">{d.socForum.lista.titulo}</h2>
        {more && <Link href={more} prefetch={false}>{d.socBusca.verTodos}</Link>}
      </div>
      <ul className="results">
      {items.map(hit => {
        const path = hit.topico ? '/t/' + hit.topico + '#' + replyAnchor(hit.id)
          : (hit.tipo === 'topico' ? '/t/' : '/p/') + hit.id
        const kind = hitKinds[lang]
        const label = hit.tipo === 'topico' ? kind.topic : hit.tipo === 'postagem' ? kind.post : kind.reply
        return (
          <li key={hit.id}><article className="topic-mini">
            <div className="topic-mini-body">
              <p className="topic-mini-meta">{label} · <bdi>@{hit.autor.handle}</bdi></p>
              <h3 dir="auto">
                <Link href={'/' + lang + path} prefetch={false}>
                  <Highlight texto={surroundingSnippet(hit.titulo || hit.texto, term)} termo={term} />
                </Link>
              </h3>
              {hit.titulo && <p className="topic-mini-excerpt" dir="auto"><Highlight texto={surroundingSnippet(hit.texto, term)} termo={term} /></p>}
            </div>
          </article></li>
        )
      })}
      </ul>
    </section>
  )
}
