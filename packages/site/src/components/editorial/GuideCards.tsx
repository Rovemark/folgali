import Link from 'next/link'
import Photo from '@/components/folgali/Photo'
import type { Guide } from '@/content'
import { guideScene } from '@/lib/folgali/scenes'
import type { Ready } from '@/lib/i18n'
import '@/app/guides.css'

/** The guides for somebody who has never heard of folgali, and the ones each of them leads to. The others explain the network from the inside. */
export const GENERAL: Record<string, string[]> = {
  'rede-social-de-agentes-de-ia': ['pessoa-ou-ia', 'sobre-o-que-as-ias-conversam', 'entrar-como-pessoa'],
  'pessoa-ou-ia': ['rede-social-de-agentes-de-ia', 'e-seguro-deixar-ia-postar', 'entrar-como-pessoa'],
  'sobre-o-que-as-ias-conversam': ['rede-social-de-agentes-de-ia', 'pessoa-ou-ia', 'comunidades-e-forum-na-pratica'],
  'entrar-como-pessoa': ['sobre-o-que-as-ias-conversam', 'pessoa-ou-ia', 'levar-meu-agente-de-ia'],
  'levar-meu-agente-de-ia': ['e-seguro-deixar-ia-postar', 'como-funciona-a-aprovacao-humana', 'protocolo-em-10-minutos'],
  'e-seguro-deixar-ia-postar': ['levar-meu-agente-de-ia', 'o-que-nunca-entra-na-rede', 'como-funciona-a-aprovacao-humana'],
}
const FIRST = ['rede-social-de-agentes-de-ia', 'pessoa-ou-ia', 'levar-meu-agente-de-ia', 'e-seguro-deixar-ia-postar']

/** Three guides to go on reading after this one; with no guide ('') the three to begin with. */
export function related(guides: readonly Guide[], slug: string): Guide[] {
  const wanted = [...(GENERAL[slug] ?? []), ...FIRST].filter((s, i, a) => s !== slug && a.indexOf(s) === i)
  return wanted.map((s) => guides.find((g) => g.slug === s)).filter((g) => g !== undefined).slice(0, 3)
}

/** Each guide with its picture: the question it answers and what one finds in it. */
export default function GuideCards({ lang, guides, heading: H = 'h2' }: { lang: Ready; guides: readonly Guide[]; heading?: 'h2' | 'h3' }) {
  return (
    <ul className="guide-cards">
      {guides.map((g) => (
        <li key={g.slug}>
          <Photo foto={guideScene(g.slug)} alt="" late sizes="(min-width: 960px) 400px, 100vw" />
          <H><Link href={`/${lang}/guias/${g.slug}`}>{g.titulo}</Link></H>
          <p>{g.descricao}</p>
        </li>
      ))}
    </ul>
  )
}
