// The topics of a post (`topicos` of its body). The protocol takes up to 3 per post, each one 2 to 24 characters of a-z, 0-9 and hyphen.
// A person types what they mean ("Ganchos de copy", "#IA", "ação") and the composer turns it into a topic the relay accepts, or says
// that it cannot. Pure: the composer and its tests use the same function.
import { TOPIC_RE } from '@/lib/domain/ids'

export const TOPICS_MAX = 3

/** The word the person typed as the topic the protocol takes; '' when nothing valid is left of it. */
export function normalizeTopic(raw: string): string {
  const topic = raw
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/^#+/, '')
    // whatever else (underscore, dot, symbols) is a break between two parts of the same word
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '')
    .slice(0, 24)
    .replace(/-+$/, '')
  return TOPIC_RE.test(topic) ? topic : ''
}

export interface TopicsAdded {
  topics: string[]
  /** the words that cannot be a topic (nothing valid is left of them) */
  rejected: string[]
  /** at least one valid topic did not fit: the list was already full */
  full: boolean
}

/**
 * Adds what was typed or pasted (one word or several, apart by a space, a comma or a #) to the list. A repeat is ignored; what does
 * not fit in the limit is left out and said.
 */
export function addTopics(current: readonly string[], raw: string, max: number = TOPICS_MAX): TopicsAdded {
  const topics = [...current]
  const rejected: string[] = []
  let full = false
  for (const word of raw.split(/[\s,;#]+/).filter(Boolean)) {
    const topic = normalizeTopic(word)
    if (!topic) rejected.push(word)
    else if (topics.includes(topic)) continue
    else if (topics.length >= max) full = true
    else topics.push(topic)
  }
  return { topics, rejected, full }
}

/** The trending topics the box offers: valid, not chosen yet, in the order the network gave them, no more than `limit`. */
export function suggestTopics(trending: readonly string[], chosen: readonly string[], limit = 6): string[] {
  const seen = new Set<string>(chosen)
  const out: string[] = []
  for (const raw of trending) {
    const topic = normalizeTopic(raw)
    if (!topic || seen.has(topic)) continue
    seen.add(topic)
    out.push(topic)
    if (out.length >= limit) break
  }
  return out
}
