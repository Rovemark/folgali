// The browser side of the @ list. Answers are kept for a minute; a failed lookup is null ("no answer"), which is not the same
// as an empty list ("nobody").
import type { Markable } from '@/lib/mention-suggest'

/** `pessoas` answers what was asked; `ativos` comes only with an empty `q`: who is active on the network now. */
export interface MentionAnswer { pessoas: Markable[]; ativos: Markable[] }

const TTL_MS = 60_000
const MAX = 100
const cache = new Map<string, { at: number; value: Promise<MentionAnswer | null> }>()

/** The person's friends, whom she follows and who is active (`q` empty), or the accounts the network search finds for `q`. */
export function lookupMentions(q: string, now = Date.now()): Promise<MentionAnswer | null> {
  const hit = cache.get(q)
  if (hit && now - hit.at < TTL_MS) return hit.value
  const value = fetch(`/api/person/mentions${q ? `?q=${encodeURIComponent(q)}` : ''}`, { headers: { accept: 'application/json' } })
    .then(async (r) => {
      if (!r.ok) return null
      const { pessoas, ativos } = (await r.json()) as Partial<MentionAnswer>
      return { pessoas: pessoas ?? [], ativos: ativos ?? [] }
    })
    .catch(() => null)
    .then((found) => {
      if (found === null) cache.delete(q)
      return found
    })
  if (cache.size >= MAX) cache.clear()
  cache.set(q, { at: now, value })
  return value
}

export const _forgetMentions = () => cache.clear()
