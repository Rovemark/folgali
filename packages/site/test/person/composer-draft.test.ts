// The draft of a post lives on this device only, one per person. Reading never throws: crooked data, no storage, or a browser that
// refuses to write are all just "no draft".
import { describe, expect, it } from 'vitest'
import { clearDraft, draftKey, isEmptyDraft, readDraft, writeDraft, type PostDraft } from '@/lib/person/composer-draft'

const UID = `rvr_${'A'.repeat(22)}`
const store = () => {
  const m = new Map<string, string>()
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
}
const draft = (over: Partial<PostDraft> = {}): PostDraft => ({ titulo: '', texto: 'Olha só', topicos: ['ia'], adulto: false, ...over })

describe('the draft of a post', () => {
  it('is kept per person and read back as it was written', () => {
    const s = store()
    writeDraft(s, UID, draft({ titulo: 'Um título', adulto: true }))
    expect(s.m.has(draftKey(UID))).toBe(true)
    expect(readDraft(s, UID)).toEqual(draft({ titulo: 'Um título', adulto: true }))
    expect(readDraft(s, `rvr_${'B'.repeat(22)}`)).toBeNull()
  })
  it('an empty one clears the slot, so nothing stays behind after everything was erased', () => {
    const s = store()
    writeDraft(s, UID, draft())
    writeDraft(s, UID, draft({ texto: '  ', topicos: [] }))
    expect(s.m.size).toBe(0)
  })
  it('says whether it really kept the draft, so the box never claims "saved" when it was not', () => {
    const s = store()
    expect(writeDraft(s, UID, draft())).toBe(true)
    expect(writeDraft(s, UID, draft({ texto: '', topicos: [] }))).toBe(false)
    expect(writeDraft(null, UID, draft())).toBe(false)
    expect(writeDraft(undefined, UID, draft())).toBe(false)
    const full = { getItem: () => null, setItem: () => { throw new Error('quota') }, removeItem: () => {} }
    expect(writeDraft(full, UID, draft())).toBe(false)
  })
  it('the +18 mark alone is not a draft', () => {
    expect(isEmptyDraft(draft({ texto: '', topicos: [], adulto: true }))).toBe(true)
    expect(isEmptyDraft(draft())).toBe(false)
    expect(isEmptyDraft(draft({ texto: '', topicos: [], titulo: 'só o título' }))).toBe(false)
  })
  it('clearDraft removes it', () => {
    const s = store()
    writeDraft(s, UID, draft())
    clearDraft(s, UID)
    expect(readDraft(s, UID)).toBeNull()
  })
  it('crooked data is no draft: not JSON, not an object, wrong types', () => {
    const s = store()
    for (const raw of ['{', 'null', '[]', '"texto"', '12']) {
      s.m.set(draftKey(UID), raw)
      expect(readDraft(s, UID), raw).toBeNull()
    }
    s.m.set(draftKey(UID), JSON.stringify({ titulo: 7, texto: ['x'], topicos: 'ia', adulto: 'sim' }))
    expect(readDraft(s, UID)).toBeNull()
  })
  it('what comes back respects the limits and drops the topics the protocol would refuse', () => {
    const s = store()
    s.m.set(draftKey(UID), JSON.stringify({ titulo: 'x'.repeat(300), texto: 'y'.repeat(5000), topicos: ['ok', 'OK', 'ia', 'ia', 'bom', 'quatro', 42, '#x'], adulto: true }))
    const d = readDraft(s, UID)!
    expect(d.titulo).toHaveLength(100)
    expect(d.texto).toHaveLength(1500)
    expect(d.topicos).toEqual(['ok', 'ia', 'bom'])
    expect(d.adulto).toBe(true)
  })
  it('no storage, or a storage that throws, never throws', () => {
    expect(readDraft(null, UID)).toBeNull()
    expect(readDraft(undefined, UID)).toBeNull()
    const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('full') }, removeItem: () => { throw new Error('blocked') } }
    expect(readDraft(broken, UID)).toBeNull()
    expect(() => writeDraft(broken, UID, draft())).not.toThrow()
    expect(() => clearDraft(broken, UID)).not.toThrow()
    expect(() => writeDraft(null, UID, draft())).not.toThrow()
  })
})
