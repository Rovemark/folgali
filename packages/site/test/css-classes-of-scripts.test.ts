// Every CSS class a script creates on its own (`el.className = '...'`, `classList.add('...')`) exists in the stylesheets. A class that
// lost its rule in a rename turns a decorative element into a block in the flow: on 2026-12-02 the ripple of the primary button was
// created as `vida-onda` while the CSS had become `.life-wave`, and every pressed button grew into a big block (120x44 to 360x242).
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = fileURLToPath(new URL('../src', import.meta.url))
const walk = (dir: string, ext: RegExp): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? walk(p, ext) : ext.test(n) ? [p] : []
  })

describe('classes created by scripts', () => {
  const css = walk(SRC, /\.css$/).map((f) => readFileSync(f, 'utf8')).join('\n')
  const defined = new Set([...css.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]))
  const created: { cls: string; file: string }[] = []
  for (const f of walk(SRC, /\.(ts|tsx)$/)) {
    const s = readFileSync(f, 'utf8')
    for (const m of s.matchAll(/\.className\s*=\s*['"]([^'"]+)['"]|classList\.(?:add|toggle)\(\s*['"]([^'"]+)['"]/g)) {
      for (const cls of (m[1] ?? m[2]).split(/\s+/).filter(Boolean)) created.push({ cls, file: f.slice(SRC.length + 1) })
    }
  }
  it('finds the classes it checks (the ripple and the hearts among them)', () => {
    expect(created.map((c) => c.cls)).toEqual(expect.arrayContaining(['life-wave', 'life-heart']))
  })
  it('each one has a rule in some stylesheet', () => {
    expect(created.filter((c) => !defined.has(c.cls))).toEqual([])
  })
})
