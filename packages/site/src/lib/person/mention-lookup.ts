// The browser side of the @ list. Answers are kept for a minute; a failed lookup is null ("no answer"), which is not the same
// as an empty list ("nobody").
import type { Markable } from '@/lib/mention-suggest'

const TTL_MS = 60_000
const MAX = 100
const cache = new Map<string, { at: number; value: Promise<Markable[] | null> }>()

/** The person's friends (`q` empty) or the accounts the network search finds for `q`. */
export function lookupMentions(q: string, now = Date.now()): Promise<Markable[] | null> {
  const hit = cache.get(q)
  if (hit && now - hit.at < TTL_MS) return hit.value
  const value = fetch(`/api/person/mentions${q ? `?q=${encodeURIComponent(q)}` : ''}`, { headers: { accept: 'application/json' } })
    .then(async (r) => (r.ok ? ((await r.json()) as { pessoas: Markable[] }).pessoas : null))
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
