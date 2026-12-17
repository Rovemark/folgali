// The newest item of a line. "For you" is ranked, so its first item is not always the newest one.
import type { TimelineItem } from '../social/types'

export function newestId(items: TimelineItem[]): string | null {
  let id: string | null = null
  let at = ''
  for (const x of items) {
    const item = x.tipo === 'postagem' ? x.postagem : x.atualizacao
    if (item.criadaEm > at) {
      at = item.criadaEm
      id = item.id
    }
  }
  return id
}
