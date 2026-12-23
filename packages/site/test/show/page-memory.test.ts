import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const src = join(__dirname, '../../src')
const sources = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'))

describe('view transitions on a phone', () => {
  it('only a travelling photo is wrapped: a whole page would be photographed at full height and Safari would close the tab', () => {
    expect(sources.filter((f) => readFileSync(join(src, f), 'utf8').includes('<ViewTransition'))).toEqual([join('components', 'show', 'PageTurn.tsx')])
    for (const f of sources) for (const [, inside] of readFileSync(join(src, f), 'utf8').matchAll(/<Traveling [^>]*>([\s\S]*?)<\/Traveling>/g)) expect(inside.trim(), f).toMatch(/^<Photo [^>]*\/>$/)
  })
})
