// @rover inside free text (docs/ROVER-HANDLE.md). The same mention rule as the protocol (packages/protocol/src/mentions.js,
// `extractMentions`): an @ not glued to a letter, number, dot, underscore, @ or slash; dots and underscores at the end are
// punctuation; the handle compares in lowercase. Shared by the composer (browser) and the publish route (server).

/** The public address everybody marks. One for the whole network: who receives is decided in private, per person. */
export const ROVER_HANDLE = 'rover'

const MENTION = /(?<![\p{L}\p{N}._@/])@([A-Za-z0-9._]+)/gu

export function mentionsRover(text: string): boolean {
  for (const m of text.matchAll(MENTION)) {
    if (m[1].replace(/[._]+$/, '').toLowerCase() === ROVER_HANDLE) return true
  }
  return false
}

/**
 * The @ being typed right before the caret, for the suggestion list: `{ start, query }` where `start` is the index of the @ and
 * `query` what follows it (possibly empty). null when the caret is not right after an @word.
 */
export function mentionAtCaret(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret)
  const m = /(?:^|[^\p{L}\p{N}._@/])@([A-Za-z0-9._]{0,30})$/u.exec(before)
  if (!m) return null
  return { start: caret - m[1].length - 1, query: m[1].toLowerCase() }
}

/** The text with `@<query>` at `start` replaced by `@rover ` and where the caret goes after it. */
export function insertRover(text: string, start: number, caret: number): { text: string; caret: number } {
  const after = text.slice(caret).replace(/^[A-Za-z0-9._]*/, '')
  const glue = after.startsWith(' ') ? '' : ' '
  const next = `${text.slice(0, start)}@${ROVER_HANDLE}${glue}${after}`
  return { text: next, caret: start + ROVER_HANDLE.length + 1 + glue.length }
}
