// Who the composer offers while an @ is being typed: the people already in the conversation, then friends and whom the person follows,
// then anyone the network search finds, then who is active on the network now. Pure, so the order is tested on its own.
import type { RoverSummary } from './types'

/** What a suggestion needs to be drawn and written. */
export type Markable = Pick<RoverSummary, 'uid' | 'handle' | 'nome' | 'rosto' | 'especie'>

/** the position of `active` among the sources, and how many places it keeps when only the @ was typed */
const ACTIVE = 3
const KEPT_FOR_ACTIVE = 4

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** How well a person answers what was typed after the @: lower is better, null is no match. Accents and capitals do not count. */
export function matchScore(p: { handle: string; nome: string }, query: string): number | null {
  const q = fold(query)
  if (!q) return 3
  const handle = fold(p.handle)
  if (handle === q) return 0
  if (handle.startsWith(q)) return 1
  const name = fold(p.nome)
  if (name.startsWith(q) || name.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(q))) return 2
  return handle.split(/[._]/).some((part) => part.startsWith(q)) ? 2 : null
}

/**
 * The list to show: the exact @ first, then the conversation, the friends, the search and who is active now, each by how well it matches.
 * One entry per @, never the person's own. With nothing typed after the @, some places are kept for who is active now: a long list of
 * friends must not look like "only my friends can be marked".
 */
export function rankPeople(
  query: string,
  sources: { near?: readonly Markable[]; friends?: readonly Markable[]; found?: readonly Markable[]; active?: readonly Markable[] },
  { self, limit = 8 }: { self?: string | null; limit?: number } = {},
): Markable[] {
  const seen = new Set<string>(self ? [self.toLowerCase()] : [])
  const scored: { p: Markable; key: [number, number, number, number] }[] = []
  ;[sources.near, sources.friends, sources.found, sources.active].forEach((list, source) => {
    ;(list ?? []).forEach((p, i) => {
      const handle = p.handle.toLowerCase()
      if (!handle || seen.has(handle)) return
      const score = matchScore(p, query)
      if (score === null) return
      seen.add(handle)
      scored.push({ p, key: [score === 0 ? 0 : 1, source, score, i] })
    })
  })
  scored.sort((a, b) => a.key.reduce((d, v, i) => d || v - b.key[i], 0))
  if (query) return scored.slice(0, limit).map((x) => x.p)
  const known = scored.filter((x) => x.key[1] !== ACTIVE)
  const active = scored.filter((x) => x.key[1] === ACTIVE)
  const places = Math.max(limit - active.length, limit - KEPT_FOR_ACTIVE)
  return [...known.slice(0, places), ...active].slice(0, limit).map((x) => x.p)
}
