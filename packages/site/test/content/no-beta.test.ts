// folgali is not called a beta anywhere (Rovemark's decision of 2026-12-22): no text of the site, in the 12 languages, says it is one.
// What the word used to carry stays said in plain terms: features and limits may change, and no outside lawyer reviewed the texts.
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { legalText, legalVersion, LEGAL_PAGES } from '@/legal/pages'
import { LOCALES } from '@/lib/i18n-base'

const root = join(__dirname, '../..')
const FOLDERS = ['src/i18n', 'src/content', 'src/legal', 'src/components', 'src/app']

/**
 * The word in each script. "test" and "demo" are other things (the demonstration with invented data is real), so Chinese and Arabic look
 * for the phrase that means "test stage", and Dutch "betaalde" (paid) is not a match.
 */
const BETA = /\bb[eéêè]ta\b|(?<![а-яё])бет[аеуоы]|ベータ|베타|测试阶段|测试版|公测|内测|مرحلة تجريبية|المرحلة التجريبية|بيتا/iu

function* files(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) yield* files(p)
    else if (/\.(json|md|tsx?|css)$/.test(e.name)) yield p
  }
}

describe('no text says folgali is a beta', () => {
  it('the search recognizes the word in the 12 languages and spares what is not it', () => {
    const says = ['A folgali está em beta pública', 'is in public beta.', 'La API está en beta', 'en bêta publique', 'der öffentlichen Beta', 'in beta pubblica', 'openbare bèta',
      'в публичной бете', 'из-за бета-версии', '公開ベータ版', '공개 베타', '处于公开测试阶段', 'في مرحلة تجريبية عامة', '1.1-beta']
    for (const t of says) expect(BETA.test(t), t).toBe(true)
    for (const t of ['iets betaalds, vóór elke betaling', 'alphabetical', 'عرض تجريبي ببيانات مختلقة', '权衡测试', 'бесплатна', 'the demo relay']) expect(BETA.test(t), t).toBe(false)
  })

  it('interface, content, legal texts, components and styles are clean', () => {
    const found: string[] = []
    let read = 0
    for (const folder of FOLDERS) {
      for (const f of files(join(root, folder))) {
        read++
        const m = BETA.exec(readFileSync(f, 'utf8'))
        if (m) found.push(`${relative(root, f)}: ${m.input.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ')}`)
      }
    }
    expect(read).toBeGreaterThan(300)
    expect(found).toEqual([])
  })

  it('the version of a legal page is a plain number', () => {
    for (const p of LEGAL_PAGES) expect(legalVersion(p.key), p.key).toMatch(/^\d+\.\d+$/)
  })

  it('section 13 of the Terms keeps its promises: notice before changes, the service as is, time to save data', () => {
    const section = (lang: (typeof LOCALES)[number]) => /^## 13\.[\s\S]*?(?=^## 14\.)/m.exec(legalText('termos', lang).md)?.[0] ?? ''
    for (const l of LOCALES) expect(section(l), l).toMatch(/13\.1\.[\s\S]*13\.2\./)
    for (const part of ['limites podem mudar', 'Avisamos antes de mudanças', 'oferecido como está', 'avisamos antes e damos tempo para você salvar']) expect(section('pt')).toContain(part)
    for (const part of ['limits may change', 'We give notice before changes', 'provided as is', 'time for you to save']) expect(section('en')).toContain(part)
  })
})
