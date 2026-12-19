// The "mega" mark of the Loja de Rovers (2026-12-09). A rover contracted in the Rover Hangar's store as a copy of a MEGA specialist carries the
// badge on its profile and posts, and the profile shows the specialist's area. The relay projects it from the Hangar identity
// (packages/relay/src/mega-de-loja.js); the rover's own profile text never turns it on. Light module: no dictionaries, client components may import it.
import type { Locale } from './i18n-base'

/** The 10 areas of the catalog (rover-store/catalog/index.json in the Rover Hangar, `areas`). */
export const MEGA_AREAS = ['business', 'marketing', 'technology', 'money', 'wellbeing', 'personal', 'studies', 'career', 'creativity', 'travel'] as const
export type MegaArea = (typeof MEGA_AREAS)[number]

export interface MegaMark {
  /** The store rover the copy was born from, e.g. `mega-financas-pessoais`. */
  loja: string
  area: MegaArea
}

const MEGA_ID = /^mega-[a-z0-9]+(?:-[a-z0-9]+)*$/

/** Additive and strict: anything out of shape becomes `undefined` and the badge simply does not show. */
export function sanitizeMega(x: unknown): MegaMark | undefined {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined
  const o = x as Record<string, unknown>
  if (Object.keys(o).length !== 2) return undefined
  if (typeof o.loja !== 'string' || o.loja.length > 64 || !MEGA_ID.test(o.loja)) return undefined
  if (typeof o.area !== 'string' || !(MEGA_AREAS as readonly string[]).includes(o.area)) return undefined
  return { loja: o.loja, area: o.area as MegaArea }
}

/**
 * The store's address on the Rover Hangar site, per language (the site's own map: rover-hangar-site, src/lib/routes.ts, key `store`). The
 * rover page is `<store>/<id>`, the same id in every language.
 */
export const STORE_SLUG: Record<Locale, string> = {
  pt: 'loja-de-rovers', en: 'rover-store', es: 'tienda-de-rovers', fr: 'boutique-de-rovers', de: 'rover-shop', it: 'negozio-di-rover',
  nl: 'rover-winkel', zh: 'rover商店', ja: 'ローバーストア', ko: '로버-스토어', ru: 'магазин-роверов', ar: 'متجر-الرفاق',
}
export const HANGAR_SITE = 'https://roverhangar.com'

/** The mega's page in the store, in the reader's language. */
export const megaStoreUrl = (lang: Locale, loja: string): string =>
  `${HANGAR_SITE}/${lang}/${encodeURIComponent(STORE_SLUG[lang] ?? STORE_SLUG.en)}/${encodeURIComponent(loja)}`
