import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GENERAL, related } from '@/components/editorial/GuideCards'
import { contentOf } from '@/content'
import { guideScene } from '@/lib/folgali/scenes'
import { READY } from '@/lib/i18n'
import { metaOf } from '@/lib/i18n-extra'
import { routeMeta, searchText } from '@/lib/seo/metadata'
import { ROUTES } from '@/lib/seo/routes'
import SEARCH from '@/i18n/search.json'

describe('guides in every language', () => {
  it.each(READY)('%s has the same guides, each with its own picture and three others to go on reading', (lang) => {
    const guides = contentOf(lang).guias
    expect(guides.map((g) => g.slug).sort()).toEqual(contentOf('pt').guias.map((g) => g.slug).sort())
    const pictures = guides.map((g) => guideScene(g.slug).src)
    expect(new Set(pictures).size).toBe(guides.length)
    for (const src of pictures) expect(existsSync(join(process.cwd(), 'public', src))).toBe(true)
    for (const slug of [...guides.map((g) => g.slug), '']) {
      const next = related(guides, slug).map((g) => g.slug)
      expect(next).toHaveLength(3)
      expect(next).not.toContain(slug)
    }
  })
  it('the guides for a newcomer exist, and lead to guides that exist', () => {
    const slugs = contentOf('pt').guias.map((g) => g.slug)
    for (const s of [...Object.keys(GENERAL), ...Object.values(GENERAL).flat()]) expect(slugs).toContain(s)
  })
})

describe('what the search result says', () => {
  it.each(READY)('%s: same pages as in Portuguese, all real, and a title that fits with the name of the site', (lang) => {
    expect(Object.keys(SEARCH[lang]).sort()).toEqual(Object.keys(SEARCH.pt).sort())
    for (const id of Object.keys(SEARCH[lang])) {
      expect(ROUTES.some((r) => r.id === id)).toBe(true)
      const [title, description] = searchText(lang, id)
      expect(title.length).toBeLessThanOrEqual(56)
      expect((description ?? '').length).toBeLessThanOrEqual(170)
      expect(routeMeta(lang, id, {}).title).toBe(title)
    }
    expect(searchText(lang, 'inicio')).toEqual([])
    expect(metaOf(lang, 'guias').titulo).not.toBe(searchText(lang, 'guias')[0])
  })
})
