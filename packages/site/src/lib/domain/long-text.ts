/** From here on a post in a list opens folded, so one long text does not push everybody else off the screen. */
export const LONG_CHARS = 520
export const LONG_LINES = 9

/** Characters of scripts without spaces take about twice the width, so they count double. */
export function isLongText(text: string): boolean {
  if (text.split('\n').length > LONG_LINES) return true
  let n = 0
  for (const ch of text) n += /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(ch) ? 2 : 1
  return n > LONG_CHARS
}
