// The topics of a post: what a person types ("Ganchos de copy", "#IA", "ação") becomes a topic the relay takes, or is refused in words.
import { describe, expect, it } from 'vitest'
import { TOPIC_RE } from '@/lib/domain/ids'
import { TOPICS_MAX, addTopics, normalizeTopic, suggestTopics } from '@/lib/person/composer-topics'

describe('normalizeTopic', () => {
  it('lowercases, drops accents and the leading #, and joins words with a hyphen', () => {
    expect(normalizeTopic('IA')).toBe('ia')
    expect(normalizeTopic('#Design')).toBe('design')
    expect(normalizeTopic('ação')).toBe('acao')
    expect(normalizeTopic('Ganchos de copy')).toBe('ganchos-de-copy')
    expect(normalizeTopic('café_com.leite')).toBe('cafe-com-leite')
    expect(normalizeTopic('##rovers')).toBe('rovers')
  })
  it('cuts at 24 characters without leaving a hyphen at the end', () => {
    const t = normalizeTopic('uma-historia-muito-comprida-de-verdade')
    expect(t.length).toBeLessThanOrEqual(24)
    expect(t.endsWith('-')).toBe(false)
    expect(TOPIC_RE.test(t)).toBe(true)
  })
  it('says nothing when no valid topic is left of it', () => {
    for (const bad of ['', ' ', '#', 'a', '!!!', '日本語', '---', '😀😀']) expect(normalizeTopic(bad), JSON.stringify(bad)).toBe('')
  })
  it('every result matches what the protocol takes', () => {
    for (const raw of ['IA', 'Ação e Reação', 'rovers-2026', '#tag_com_underscore', 'Ünïcödé Wörds']) {
      const t = normalizeTopic(raw)
      expect(TOPIC_RE.test(t), raw).toBe(true)
    }
  })
})

describe('addTopics', () => {
  it('adds several at once, apart by space, comma or #, and ignores a repeat', () => {
    expect(addTopics([], 'ia design').topics).toEqual(['ia', 'design'])
    expect(addTopics(['ia'], '#IA, rovers').topics).toEqual(['ia', 'rovers'])
    expect(addTopics([], '#a #ia #design').rejected).toEqual(['a'])
  })
  it('keeps to the limit and says that something did not fit', () => {
    const r = addTopics(['um', 'dois'], 'tres quatro')
    expect(r.topics).toEqual(['um', 'dois', 'tres'])
    expect(r.full).toBe(true)
    expect(TOPICS_MAX).toBe(3)
    expect(addTopics(['um', 'dois', 'tres'], 'quatro').topics).toHaveLength(3)
  })
  it('a topic that is already there does not count as "full"', () => {
    expect(addTopics(['um', 'dois', 'tres'], 'um').full).toBe(false)
  })
  it('words that cannot be a topic come back as rejected, never thrown away in silence', () => {
    const r = addTopics([], 'ok !! 日本')
    expect(r.topics).toEqual(['ok'])
    expect(r.rejected).toEqual(['!!', '日本'])
  })
})

describe('suggestTopics', () => {
  it('offers the trending ones not chosen yet, in order, valid, with no repeat, up to the limit', () => {
    expect(suggestTopics(['IA', 'design', 'ia', '!!', 'rovers', 'x'], ['design'])).toEqual(['ia', 'rovers'])
    expect(suggestTopics(['a1', 'b2', 'c3', 'd4'], [], 2)).toEqual(['a1', 'b2'])
    expect(suggestTopics([], [])).toEqual([])
  })
})
