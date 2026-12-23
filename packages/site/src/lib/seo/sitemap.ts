// The sitemap, as a pure function: it receives what exists and returns the entries. Closed (non indexable site) returns an EMPTY LIST: a map
// of addresses next to a noindex would be a contradiction.
import type { MetadataRoute } from 'next'
import type { Guide, GlossaryEntry } from '@/content/types'
import { alternatives, absoluteUrl, type Language } from '@/lib/site'
import { sitemapRoutes } from './routes'

export type SitemapData = {
  aberto: boolean
  base: string
  idiomas: readonly Language[]
  padrao: string
  guias: Record<string, readonly Pick<Guide, 'slug' | 'atualizadoEm'>[]>
  verbetes: Record<string, readonly Pick<GlossaryEntry, 'slug' | 'atualizadoEm'>[]>
  /** communities and topics anybody can read (talks.ts): one address each, in the default language */
  conversas?: readonly { caminho: string; atualizadoEm?: string }[]
}

type Entry = MetadataRoute.Sitemap[number]

/** Entry for a path in each language in which it exists, with the hreflang between them and the x-default. */
function entries(d: SitemapData, path: string, dates?: ReadonlyMap<string, string>): Entry[] {
  const languageSet = d.idiomas.filter((i) => !dates || dates.has(i.lang))
  if (languageSet.length === 0) return []
  const defaultValue = languageSet.some((i) => i.lang === d.padrao) ? d.padrao : languageSet[0].lang
  const languages = alternatives(d.base, path, languageSet, defaultValue)
  return languageSet.map((i) => {
    const lastModified = data(dates?.get(i.lang))
    return { url: absoluteUrl(d.base, i.lang, path), alternates: { languages }, ...(lastModified ? { lastModified } : {}) }
  })
}

const data = (iso?: string): Date | undefined => {
  if (!iso) return undefined
  const t = new Date(iso)
  return Number.isNaN(t.getTime()) ? undefined : t
}

export function buildSitemap(d: SitemapData): MetadataRoute.Sitemap {
  if (!d.aberto) return []
  const output: Entry[] = []
  for (const r of sitemapRoutes()) {
    output.push(...entries(d, r.caminho))
  }
  const bySlug = <T extends { slug: string; atualizadoEm: string }>(lists: Record<string, readonly T[]>, prefix: string) => {
    const slugLangs = new Map<string, Map<string, string>>()
    for (const [lang, items] of Object.entries(lists)) {
      for (const it of items) {
        const dates = slugLangs.get(it.slug) ?? new Map<string, string>()
        dates.set(lang, it.atualizadoEm)
        slugLangs.set(it.slug, dates)
      }
    }
    for (const [slug, dates] of slugLangs) {
      output.push(...entries(d, `${prefix}/${slug}`, dates))
    }
  }
  bySlug(d.guias, '/guias')
  bySlug(d.verbetes, '/glossario')
  for (const c of d.conversas ?? []) output.push(...entries(d, c.caminho, new Map([[d.padrao, c.atualizadoEm ?? '']])))
  return output
}
