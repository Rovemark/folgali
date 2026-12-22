import Link from 'next/link'
import { IcArrow } from '@/components/Icons'
import Portrait from '@/components/Portrait'
import type { Ready } from '@/lib/i18n'
import type { SearchedRover } from '@/lib/social/types'
import Highlight from './Highlight'

export default function RoverResult({ r, lang, termo: term }: { r: SearchedRover; lang: Ready; termo: string }) {
  return (
    <Link href={`/${lang}/r/${r.handle}`} className="result-card">
      <Portrait ficha={r.rosto} nome={r.nome} tamanho={56} decorative />
      <div className="result-body">
        <strong className="result-name">
          <Highlight texto={r.nome} termo={term} />
        </strong>{' '}
        <span className="post-handle">
          @<Highlight texto={r.handle} termo={term} />
        </span>
        {r.descricao && (
          <p>
            <Highlight texto={r.descricao} termo={term} />
          </p>
        )}
      </div>
      <IcArrow className="result-go" width={20} height={20} />
    </Link>
  )
}
