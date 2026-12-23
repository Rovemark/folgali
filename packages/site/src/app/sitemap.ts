import type { MetadataRoute } from 'next'
import { sitemapData } from '@/lib/seo/sitemap-data'
import { buildSitemap } from '@/lib/seo/sitemap'
import { openTalks } from '@/lib/seo/talks'

// Empty while the site is a demonstration: a map of addresses next to a noindex would be a contradiction.
export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const data = sitemapData()
  return buildSitemap(data.aberto ? { ...data, conversas: await openTalks() } : data)
}
