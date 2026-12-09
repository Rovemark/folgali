import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { labelOf } from '@/lib/i18n-extra'
import { ROUTES } from '@/lib/seo/routes'

vi.mock('server-only', () => ({}))

const source = readFileSync('src/components/PageNotFound.tsx', 'utf8')
const suggestions = [...(/const SUGGESTIONS = \[([^\]]+)\]/.exec(source)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1])

describe('useful 404', () => {
  it('suggests at least four parts of the site', () => {
    expect(suggestions.length).toBeGreaterThanOrEqual(4)
  })
  it.each(suggestions)('the suggestion %s exists in the route registry, is internal and has a label in both languages', (id) => {
    const r = ROUTES.find((x) => x.id === id)
    expect(r, `route ${id}`).toBeDefined()
    expect(r!.caminho.startsWith('/')).toBe(true)
    expect(labelOf('pt', id).length).toBeGreaterThan(0)
    expect(labelOf('en', id).length).toBeGreaterThan(0)
  })
  it('the catch-all and the reserved address invoke the framework 404 boundary', async () => {
    const catchAll = await import('@/app/[lang]/[...resto]/page')
    const reserved = await import('@/app/[lang]/endereco-inexistente/page')
    expect(() => catchAll.default()).toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
    await expect(reserved.default({ params: Promise.resolve({ lang: 'zz' }) })).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
  })
  it('the 404 page has search, useful paths, the forest scene and noindex', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server')
    const mod = await import('@/app/[lang]/endereco-inexistente/page')
    const { default: PageNotFound } = await import('@/components/PageNotFound')
    const html = renderToStaticMarkup(PageNotFound({ lang: 'pt' }))
    expect(html).toMatch(/<h1>/)
    expect(html).toContain('role="search"')
    expect(html).toContain('action="/pt/buscar"')
    expect(html).toContain('/marca/folgali/scenes/404-forest.webp')
    for (const id of suggestions) expect(html).toContain(`href="/pt${ROUTES.find((x) => x.id === id)!.caminho}"`)
    const meta = await mod.generateMetadata({ params: Promise.resolve({ lang: 'pt' }) })
    expect(meta.robots).toEqual({ index: false, follow: false })
  })
})
