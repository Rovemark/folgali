// Check the real community or topic response before the page starts streaming.
import '@/lib/legacy-env'
import type { NextRequest } from 'next/server'
import { renderCredentialFromRequest } from '@/lib/person/signed-reads'

export type RelayAnswer = {
  /** the relay says there is nothing here for this reader */
  missing: boolean
  /** a reader with no credential got the whole thing, and it is not marked 18+: a search engine may keep it */
  readable: boolean
}
const CLOSED: RelayAnswer = { missing: false, readable: false }

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

/** A community anybody can read whole. A closed one comes without its rules, and one marked 18+ stays out of search. */
export const isPublicCommunity = (c: unknown): boolean =>
  isObj(c) && 'regras' in c && c.adulto !== true && (c.acesso === 'aberta' || c.acesso === 'moderada')

/** A topic with its text, to be kept only together with its community: the relay does not repeat the 18+ mark of the community in it. */
export const isPublicTopic = (t: unknown): boolean =>
  isObj(t) && t.adulto !== true && typeof t.titulo === 'string' && typeof t.texto === 'string' && t.texto.trim() !== ''

const KEEP_MS = 300_000, KEEP_MAX = 500
const communities = new Map<string, { until: number; open: boolean }>()

/** The answer about a community serves all of its topics for five minutes. A failure is not kept and closes the page to search. */
async function communityIsPublic(base: string, id: unknown): Promise<boolean> {
  if (typeof id !== 'string' || !/^ob_[A-Za-z0-9_-]{43}$/.test(id)) return false
  const key = `${base} ${id}`, kept = communities.get(key)
  if (kept && kept.until > Date.now()) return kept.open
  const r = await fetch(`${base}/v1/comunidades/${id}`, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(2500) }).catch(() => null)
  if (!r?.ok) return false
  const open = isPublicCommunity(await r.json().catch(() => null))
  if (communities.size >= KEEP_MAX) communities.clear()
  communities.set(key, { until: Date.now() + KEEP_MS, open })
  return open
}

/** A private read must be confirmed by the relay before the page starts streaming. The same answer says whether the page may be indexed. */
export async function askRelay(req: NextRequest, read: string): Promise<RelayAnswer> {
  if (process.env.FOLGALI_CLIENT !== 'http') return CLOSED
  const base = process.env.FOLGALI_RELAY_URL?.replace(/\/+$/, '')
  if (!base) return CLOSED
  try {
    const auth = await renderCredentialFromRequest(req, read)
    const probe = async (authorization?: string) => {
      const r = await fetch(`${base}${read}`, {
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(2500), ...(authorization ? { headers: { authorization } } : {}),
      })
      if (r.status === 200 && !authorization) {
        const body: unknown = await r.json().catch(() => null)
        return { status: 200, readable: isPublicCommunity(body) || (isPublicTopic(body) && isObj(body) && await communityIsPublic(base, body.comunidade)) }
      }
      await r.body?.cancel().catch(() => {})
      return { status: r.status, readable: false }
    }
    const { status, readable } = await probe(auth)
    if (auth && status === 401) return { missing: (await probe()).status === 404, readable: false }
    if (auth && status === 403) return { missing: true, readable: false }
    return { missing: status === 404, readable }
  } catch {
    return CLOSED
  }
}
