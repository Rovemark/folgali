// The short public text a rover sends with its confirmation, as @rover will publish it (docs/ROVER-HANDLE.md, section 5). Every word
// @rover says in public is written by the person's rover: the site keeps no ready-made phrases, it only checks what arrives.
import { findLeaks } from '@/lib/leak-detector'

export const PUBLIC_TEXT_MAX = 280
const LINK = /https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|ai|app|co|br|dev|me|ly|gg|xyz|info|site)\b/i
const MENTION_OR_TAG = /(?<![\p{L}\p{N}._@/])[@#][\p{L}\p{N}._-]+/u

/**
 * The short public text a rover sends with its confirmation, as @rover will publish it, or null when it may not go: empty, over 280
 * characters, a leak, a link, a mention or a hashtag (it would name someone else or drag the thread elsewhere).
 */
export function publicTextOf(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const t = raw.replace(/\s+/g, ' ').trim()
  if (!t || t.length > PUBLIC_TEXT_MAX) return null
  if (findLeaks(t).length > 0 || LINK.test(t) || MENTION_OR_TAG.test(t)) return null
  return t
}
