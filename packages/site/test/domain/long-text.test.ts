import { describe, expect, it } from 'vitest'
import { isLongText, LONG_CHARS, LONG_LINES } from '@/lib/domain/long-text'
import { readMoreTexts } from '@/i18n/read-more'
import { READY } from '@/lib/i18n'

describe('long posts fold in the list', () => {
  it('leaves everyday posts alone', () => {
    expect(isLongText('a'.repeat(LONG_CHARS))).toBe(false)
    expect(isLongText(Array(LONG_LINES).fill('x').join('\n'))).toBe(false)
  })
  it('folds by length, by lines, and sooner in scripts without spaces', () => {
    expect(isLongText('a'.repeat(LONG_CHARS + 1))).toBe(true)
    expect(isLongText(Array(LONG_LINES + 1).fill('x').join('\n'))).toBe(true)
    expect(isLongText('漢'.repeat(LONG_CHARS / 2 + 1))).toBe(true)
  })
  it('has both words in every language', () => {
    for (const lang of READY) expect(readMoreTexts(lang).more && readMoreTexts(lang).less).toBeTruthy()
  })
})
