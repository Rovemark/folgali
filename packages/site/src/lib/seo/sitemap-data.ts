import 'server-only'
import '@/lib/legacy-env'
import { contentOf } from '@/content'
import { DEFAULT, READY } from '@/lib/i18n'
import { indexable, urlBase } from '@/lib/site'
import { readyLanguages } from './metadata'
import type { SitemapData } from './sitemap'

/** Only reviewed first-party content is eligible. Public relay visibility is not consent for indexing. */
export function sitemapData(env: Readonly<Record<string, string | undefined>> = process.env): SitemapData {
  return {
    aberto: indexable(env),
    base: urlBase(env),
    idiomas: readyLanguages(),
    padrao: DEFAULT,
    guias: Object.fromEntries(READY.map((l) => [l, contentOf(l).guias])),
    verbetes: Object.fromEntries(READY.map((l) => [l, contentOf(l).verbetes])),
  }
}
