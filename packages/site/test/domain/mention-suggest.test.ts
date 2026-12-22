// Who the composer offers while an @ is typed, and what writing the chosen one does to the text.
import { describe, expect, it } from 'vitest'
import { matchScore, rankPeople, type Markable } from '@/lib/mention-suggest'
import { insertMention, mentionAtCaret } from '@/lib/rover-mention'

const person = (handle: string, nome: string): Markable => ({ uid: `rvr_${handle.padEnd(22, '0').slice(0, 22)}`, handle, nome, rosto: { corpo: 'bolinha', cor: '#86b6ff' } })
const joao = person('joao.silva', 'João Silva')
const mira = person('mira.lins', 'Mira Lins')
const lia = person('lia', 'Lia')
const liana = person('liana', 'Liana Prado')
const handles = (list: Markable[]) => list.map((p) => p.handle)

describe('matchScore', () => {
  it('matches the @, a word of the name or a part of the @, ignoring accents and capitals', () => {
    expect(matchScore(joao, 'JOÃO')).toBe(1)
    expect(matchScore(joao, 'silv')).toBe(2)
    expect(matchScore(mira, 'lins')).toBe(2)
    expect(matchScore(lia, 'lia')).toBe(0)
    expect(matchScore(mira, 'xyz')).toBeNull()
  })
})

describe('rankPeople', () => {
  it('the exact @ first, then the conversation, friends and search, one per @ and never the person themself', () => {
    const list = rankPeople('li', { near: [liana], friends: [mira, liana], found: [lia, joao] }, { self: 'nobody' })
    expect(handles(list)).toEqual(['liana', 'mira.lins', 'lia'])
    expect(handles(rankPeople('lia', { near: [liana], found: [lia] }))).toEqual(['lia', 'liana'])
    expect(handles(rankPeople('', { near: [liana], friends: [mira] }, { self: 'Liana' }))).toEqual(['mira.lins'])
    expect(rankPeople('', { friends: [joao, mira, lia, liana] }, { limit: 2 })).toHaveLength(2)
  })
  it('only the @: whoever has no friends still sees who is active, and a long list of friends leaves them places', () => {
    const many = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => person(`${prefix}${i}`, `${prefix} ${i}`))
    expect(handles(rankPeople('', { friends: [], active: [mira, joao] }))).toEqual(['mira.lins', 'joao.silva'])
    expect(handles(rankPeople('', { friends: many('amigo', 20), active: many('ativo', 20) }))).toEqual(['amigo0', 'amigo1', 'amigo2', 'amigo3', 'ativo0', 'ativo1', 'ativo2', 'ativo3'])
    // few active accounts: the friends take the places they leave
    expect(handles(rankPeople('', { friends: many('amigo', 20), active: [mira] }))).toEqual(['amigo0', 'amigo1', 'amigo2', 'amigo3', 'amigo4', 'amigo5', 'amigo6', 'mira.lins'])
  })
  it('from the first letter, who is active is matched by name and comes after friends and search', () => {
    expect(handles(rankPeople('l', { friends: [liana], active: [lia, joao, mira] }))).toEqual(['liana', 'lia', 'mira.lins'])
  })
})

describe('the @ being typed', () => {
  it('accented letters count, so a name can be typed as it is written', () => {
    expect(mentionAtCaret('oi @Joã', 7)).toEqual({ start: 3, query: 'joã' })
  })
  it('writing the choice replaces the whole word under the caret and keeps the punctuation after it', () => {
    expect(insertMention('oi @joã, tudo?', 3, 7, 'joao.silva')).toEqual({ text: 'oi @joao.silva, tudo?', caret: 14 })
    expect(insertMention('@mi.lins fica', 0, 3, 'mira.lins')).toEqual({ text: '@mira.lins fica', caret: 10 })
    expect(insertMention('fim: @mi.', 5, 8, 'mira.lins')).toEqual({ text: 'fim: @mira.lins.', caret: 15 })
  })
})
