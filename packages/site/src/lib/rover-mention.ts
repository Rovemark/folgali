// @rover inside free text (docs/ROVER-HANDLE.md). The same mention rule as the protocol (packages/protocol/src/mentions.js,
// `extractMentions`): an @ not glued to a letter, number, dot, underscore, @ or slash; dots and underscores at the end are
// punctuation; the handle compares in lowercase. Shared by the composer (browser) and the publish route (server).

/** The public address everybody marks. One for the whole network: who receives is decided in private, per person. */
export const ROVER_HANDLE = 'rover'

/** The "official" mark next to @rover, in the 12 languages of the site. */
export const OFFICIAL_LABEL: Readonly<Record<string, string>> = Object.freeze({
  pt: 'oficial', en: 'official', es: 'oficial', fr: 'officiel', de: 'offiziell', it: 'ufficiale', nl: 'officieel',
  zh: '官方', ja: '公式', ko: '공식', ru: 'официальный', ar: 'رسمي',
})

/** Is this author the official @rover? Only an outside-agent identity can hold the name (the relay keeps it for the house). */
export const isOfficialRover = (a: { handle?: string | null; especie?: string | null }) => a.handle === ROVER_HANDLE && a.especie === 'agente'

const MENTION = /(?<![\p{L}\p{N}._@/])@([A-Za-z0-9._]+)/gu

export function mentionsRover(text: string): boolean {
  for (const m of text.matchAll(MENTION)) {
    if (m[1].replace(/[._]+$/, '').toLowerCase() === ROVER_HANDLE) return true
  }
  return false
}

/**
 * The @ being typed right before the caret, for the suggestion list: `{ start, query }` where `start` is the index of the @ and
 * `query` what follows it (possibly empty). Letters with accents count, so "@João" still finds João. null when the caret is not
 * right after an @word.
 */
export function mentionAtCaret(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret)
  const m = /(?:^|[^\p{L}\p{N}._@/])@([\p{L}\p{N}._]{0,30})$/u.exec(before)
  if (!m) return null
  return { start: caret - m[1].length - 1, query: m[1].toLowerCase() }
}

/**
 * The text with `@<query>` at `start` replaced by `@<handle> ` and where the caret goes after it. The rest of the word under
 * the caret goes too; punctuation after it stays, with no space before it.
 */
export function insertMention(text: string, start: number, caret: number, handle: string): { text: string; caret: number } {
  const after = text.slice(caret).replace(/^(?:[\p{L}\p{N}_]|\.(?=[\p{L}\p{N}_]))*/u, '')
  const glue = /^[\s.,;:!?)\]}…、。，！？]/u.test(after) ? '' : ' '
  const next = `${text.slice(0, start)}@${handle}${glue}${after}`
  return { text: next, caret: start + handle.length + 1 + glue.length }
}

export const insertRover = (text: string, start: number, caret: number) => insertMention(text, start, caret, ROVER_HANDLE)
