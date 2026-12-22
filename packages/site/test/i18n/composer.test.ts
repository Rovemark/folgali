// The texts of the post box exist in the 12 languages, with the same placeholders, none empty, no dash that gives a text away as a
// machine's, the brand in lowercase, and each language with its own words (none is the Portuguese or the English copied).
import { describe, expect, it } from 'vitest'
import { COMPOSER_TEXTS, composerTexts } from '@/i18n/composer'
import { LOCALES } from '@/lib/i18n-base'

const leaves = (o: unknown, path = ''): [string, string][] =>
  typeof o === 'string' ? [[path, o]] : Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k))
const marks = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join('|')
const pt = leaves(COMPOSER_TEXTS.pt)

describe('composer texts', () => {
  it('same keys, same placeholders, nothing empty, no dash, the brand in lowercase', () => {
    expect(Object.keys(COMPOSER_TEXTS).sort()).toEqual([...LOCALES].sort())
    expect(pt.length).toBeGreaterThan(25)
    for (const l of LOCALES) {
      const own = leaves(COMPOSER_TEXTS[l])
      expect(own.map(([k]) => k), l).toEqual(pt.map(([k]) => k))
      for (const [i, [k, v]] of own.entries()) {
        expect(v.trim().length, `${l}.${k}`).toBeGreaterThan(0)
        expect(marks(v), `${l}.${k}`).toBe(marks(pt[i][1]))
        expect(v, `${l}.${k}`).not.toMatch(/[—–]/)
        expect(v, `${l}.${k}`).not.toMatch(/Folgali|FOLGALI/)
      }
    }
  })
  it('each language has its own words, not the English or the Portuguese copied', () => {
    const en = leaves(COMPOSER_TEXTS.en)
    // the few words that are the same on purpose: Spanish and Portuguese share Latin roots, "Moment" is English, French, German and
    // Dutch, "Post" is English and Italian, and Dutch screens say "Topics" and "Trending" in English
    const same: Record<string, string[]> = {
      es: ['kindMoment', 'toolTitle', 'titleLabel', 'shortcut'],
      fr: ['kindMoment'],
      de: ['kindMoment'],
      it: ['kindPost', 'kindMoment'],
      nl: ['kindMoment', 'toolTopics', 'topicsLabel', 'topicTrending'],
    }
    for (const l of LOCALES.filter((x) => x !== 'pt' && x !== 'en')) {
      const own = leaves(COMPOSER_TEXTS[l])
      const copied = own.filter(([k, v], i) => !(same[l] ?? []).includes(k) && (v === en[i][1] || v === pt[i][1])).map(([k]) => k)
      expect(copied, l).toEqual([])
    }
    expect(leaves(COMPOSER_TEXTS.en).filter(([, v], i) => v === pt[i][1]).map(([k]) => k)).toEqual([])
  })
  it('the number a sentence states is the same in every language (2 to 24 characters)', () => {
    const numbers = (s: string) => (s.match(/\d+/g) ?? []).sort().join(',')
    for (const l of LOCALES) for (const [i, [k, v]] of leaves(COMPOSER_TEXTS[l]).entries()) expect(numbers(v), `${l}.${k}`).toBe(numbers(pt[i][1]))
  })
  it('an unknown language falls back to Portuguese', () => {
    expect(composerTexts('xx')).toBe(COMPOSER_TEXTS.pt)
    expect(composerTexts('en')).toBe(COMPOSER_TEXTS.en)
  })
})
