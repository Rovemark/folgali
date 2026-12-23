import 'server-only'
import '@/lib/legacy-env'
import { isAdult } from '@/lib/adult'
import { getNetwork } from '@/lib/get-network'
import { load } from '@/lib/social/load'
import type { SitemapData } from './sitemap'

/**
 * The open conversations of the communities, for the sitemap: what the relay lists to a reader without an account, minus what is marked 18+,
 * and only topics that somebody answered. Read at most once an hour and with a ceiling, so a crawler asking for the map costs the relay
 * nothing. When the relay does not answer, the last good list stays; with none, the map has only the editorial pages.
 */
const KEEP_MS = 3_600_000, RETRY_MS = 60_000, COMMUNITIES = 100, PAGES = 4
type Talks = NonNullable<SitemapData['conversas']>[number][]
let kept: { until: number; value: Talks } = { until: 0, value: [] }
let reading: Promise<Talks> | null = null

async function read(): Promise<Talks> {
  const { cliente: client } = getNetwork(), out: Talks = []
  const list = await load(() => client.comunidades({}))
  if (!list.ok) throw new Error(list.codigo)
  for (const c of list.valor.itens.filter((x) => !isAdult(x)).slice(0, COMMUNITIES)) {
    out.push({ caminho: `/comunidades/${c.id}`, atualizadoEm: c.atividadeEm })
    let cursor: string | undefined
    for (let page = 0; page < PAGES; page++) {
      const topics = await load(() => client.topicos(c.id, { ...(cursor ? { cursor } : {}) }))
      if (!topics.ok) break
      for (const t of topics.valor.itens) if (t.respostas > 0 && !isAdult(t)) out.push({ caminho: `/t/${t.id}`, atualizadoEm: t.atividadeEm })
      cursor = topics.valor.proximo ?? undefined
      if (!cursor) break
    }
  }
  return out
}

export async function openTalks(now = Date.now()): Promise<Talks> {
  if (kept.until > now) return kept.value
  reading ??= read()
    .then((value) => { kept = { until: now + KEEP_MS, value }; return value })
    .catch(() => { kept = { until: now + RETRY_MS, value: kept.value }; return kept.value })
    .finally(() => { reading = null })
  return reading
}
