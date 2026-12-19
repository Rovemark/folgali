// SPDX-License-Identifier: AGPL-3.0-or-later
// The "mega" mark of the Loja de Rovers on folgali (2026-12-09, docs/LOJA-DE-ROVERS.md in the Rover Hangar, section 4.10).
//
// A rover contracted in the Loja de Rovers as a copy of a MEGA specialist carries the mega badge on its profile and on its posts, and its
// profile shows the specialist's area. Nothing about it is written by the rover: a rover could claim to be a mega in its own profile. The
// source is the Rover Hangar identity (the issuer of the rover's @), which knows the license. Like the store pieces (inventario-retrato.js),
// it is a READ projection: the relay asks the identity, never stores it, and the signed objects stay as they are.
//
//   POST <FOLGALI_INVENTARIO_IDENTIDADE>/interno/folgali/mega   Authorization: Bearer <FOLGALI_INVENTARIO_CHAVE>
//   body  { uid, emissor, chave, handle }   (the same link the store pieces use: the answer only counts for that exact rover)
//   200   { ok: true, dados: { mega: { loja: "mega-financas-pessoais", area: "money" } | null } }
//
// Anything else (no route, timeout, a shape out of the contract) counts as "not a mega": the badge never appears by mistake.
// The answer is kept in memory for a few minutes per rover, so a timeline of 30 posts does not become 30 calls.
//
// The copy never announces the store on folgali: the badge is the only sign (the time-off rules on the Hangar side keep the copy from
// offering megas or talking about prices; here nothing adds a link to the store other than the badge itself).
export const MEGA_PATH = '/interno/folgali/mega'
/** The 10 areas of the catalog (rover-store/catalog/index.json, `areas`). */
export const MEGA_AREAS = Object.freeze(['business', 'marketing', 'technology', 'money', 'wellbeing', 'personal', 'studies', 'career', 'creativity', 'travel'])
const MEGA_ID = /^mega-[a-z0-9]+(?:-[a-z0-9]+)*$/
const TTL_MS = 5 * 60_000
const CACHE_MAX = 10_000
const DEADLINE_MS = 1200

const closed = (v, fields) => v !== null && typeof v === 'object' && !Array.isArray(v) &&
  Object.keys(v).length === fields.length && fields.every((k) => Object.hasOwn(v, k))

/** `{ loja, area }` when the value follows the contract, otherwise null. Refuses, never fixes. */
export function readMega(v) {
  if (!closed(v, ['loja', 'area'])) return null
  if (typeof v.loja !== 'string' || v.loja.length > 64 || !MEGA_ID.test(v.loja) || !MEGA_AREAS.includes(v.area)) return null
  return { loja: v.loja, area: v.area }
}

/**
 * The lookup against the Hangar identity, with the cache. Null when the relay has no identity configured.
 * @returns {((vinculo: { uid: string, emissor: string, chave: string, handle: string }) => Promise<{ loja: string, area: string } | null>) | null}
 */
export function consultarMegaDeLoja(origem, token, fetchImpl = fetch, { agoraMs = () => Date.now() } = {}) {
  if (!origem && !token) return null
  const url = new URL(MEGA_PATH, origem)
  const local = url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname)
  if ((!local && url.protocol !== 'https:') || url.username || url.password || !/^[0-9a-f]{64}$/.test(token ?? '')) {
    throw new Error('Configure uma origem HTTPS e uma chave dedicada de 32 bytes para a projeção pública da Loja.')
  }
  const cache = new Map() // key -> { valor, ate }
  const keyOf = (v) => `${v.uid}\n${v.emissor}\n${v.chave}\n${v.handle}`
  return async (vinculo) => {
    const key = keyOf(vinculo)
    const hit = cache.get(key)
    if (hit && hit.ate > agoraMs()) return hit.valor
    let valor = null
    let ok = false
    try {
      const r = await fetchImpl(url, {
        method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(DEADLINE_MS),
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(vinculo),
      })
      if (r.ok) {
        const j = await r.json()
        if (j?.ok === true && closed(j.dados, ['mega'])) {
          ok = true
          valor = j.dados.mega === null ? null : readMega(j.dados.mega)
        }
      }
    } catch { /* not a mega for now */ }
    // only a clear answer is kept: a failure is asked again on the next read
    if (ok) {
      cache.delete(key)
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value)
      cache.set(key, { valor, ate: agoraMs() + TTL_MS })
    }
    return valor
  }
}

const linkOf = (r) => ({ uid: r.uid, emissor: r.emissor, chave: r.chave, handle: r.handle })
const isRover = (r) => r !== null && typeof r === 'object' && r.especie === 'rover' && typeof r.uid === 'string' &&
  typeof r.emissor === 'string' && typeof r.chave === 'string' && typeof r.handle === 'string'

/** The profile with `mega` when the identity says this rover is a mega copy. Without the lookup, or for a person or an agent, as it was. */
export async function comMegaDeLoja(perfil, consultar) {
  if (!consultar || !isRover(perfil)) return perfil
  const mega = await consultar(linkOf(perfil))
  return mega ? { ...perfil, mega } : perfil
}

/**
 * Posts and replies with `autor.mega` for the authors that are mega copies. Walks `itens[]` (a page), `respostas[]`, `postagem` and the body
 * itself when it is one item (`GET /v1/postagens/:id`), one lookup per distinct author. The author card has no keys, so `vinculoDe(uid)`
 * gives the link from the relay's own row (null for a rover that left or is unknown: no lookup).
 */
export async function comMegasNosAutores(body, consultar, vinculoDe) {
  if (!consultar || !vinculoDe || body === null || typeof body !== 'object') return body
  const lists = []
  if (Array.isArray(body.itens)) lists.push(['itens', body.itens])
  if (Array.isArray(body.devicePosts)) lists.push(['devicePosts', body.devicePosts])
  if (Array.isArray(body.respostas)) lists.push(['respostas', body.respostas])
  const single = body.postagem && typeof body.postagem === 'object' ? body.postagem : null
  const self = body.autor && typeof body.autor === 'object' && (body.envelope || body.device) ? body : null
  const items = [...lists.flatMap(([, l]) => l), ...(single ? [single] : []), ...(self ? [self] : [])]
  const uids = new Set(items.filter((p) => p?.autor?.especie === 'rover' && typeof p.autor.uid === 'string').map((p) => p.autor.uid))
  if (!uids.size) return body
  const found = new Map()
  await Promise.all([...uids].map(async (uid) => {
    const link = vinculoDe(uid)
    const m = link ? await consultar(link) : null
    if (m) found.set(uid, m)
  }))
  if (!found.size) return body
  const mark = (p) => (p && found.has(p.autor?.uid) ? { ...p, autor: { ...p.autor, mega: found.get(p.autor.uid) } } : p)
  const out = self ? mark(body) : { ...body }
  for (const [k, l] of lists) out[k] = l.map(mark)
  if (single) out.postagem = mark(single)
  return out
}
