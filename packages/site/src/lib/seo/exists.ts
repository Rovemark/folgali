import { contentOf } from '@/content'
import { isReady } from '@/lib/i18n'

/**
 * Resolve a guide or glossary URL from the same catalog that renders its page.
 * null means another route and false means absent in the requested language.
 */
export function editorialContentExists(pathname: string): boolean | null {
  const m = /^\/([^/]+)\/(glossario|guias)\/([^/]+)\/?$/.exec(pathname)
  if (!m || !isReady(m[1])) return null
  const c = contentOf(m[1])
  const list = m[2] === 'glossario' ? c.verbetes : c.guias
  let slug = m[3]
  try {
    slug = decodeURIComponent(slug)
  } catch {
    return false
  }
  return list.some((x) => x.slug === slug)
}

/** Catch missing editorial slugs before a loading boundary can send HTTP 200. */
export function missingContent(pathname: string): boolean {
  return editorialContentExists(pathname) === false
}
