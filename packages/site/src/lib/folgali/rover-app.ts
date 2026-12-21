import 'server-only'
// The door of the Rover Hangar app to the @rover queue: reads the raw body, checks the rover's credential
// (src/lib/folgali/rover-credential.ts) and the limits, and answers every refusal the same way for everybody.
import type { NextRequest } from 'next/server'
import { answer } from './api'
import { checkCredential, type CredentialReason } from './rover-credential'

const MAX_BODY = 16_384
/** requests one rover makes per minute */
const PER_ROVER = 60
/** credential checks the whole site makes per minute (each unknown rover costs one read of the relay) */
const PER_SITE = 300

type Bucket = { n: number; until: number }
const buckets = new Map<string, Bucket>()
function take(key: string, max: number, nowMs: number): number | null {
  const b = buckets.get(key)
  if (!b || b.until <= nowMs) {
    if (buckets.size > 5000) buckets.clear()
    buckets.set(key, { n: 1, until: nowMs + 60_000 })
    return null
  }
  if (b.n >= max) return Math.max(1, Math.ceil((b.until - nowMs) / 1000))
  b.n++
  return null
}

const refused = (status: number, code: string, message: string, retryAfterS?: number, extra: Record<string, unknown> = {}) => {
  const r = answer({ erro: { codigo: code, mensagem: message, ...extra } }, status)
  if (retryAfterS) r.headers.set('retry-after', String(retryAfterS))
  return r
}

/**
 * 401 with the reason (rover-credential.ts, CredentialReason). `relogio` also says the server's time, so the app can tell how far off it is.
 * Called with no reason (other doors that reuse it), it says `assinatura`, the reason that reveals nothing.
 */
export const INVALID = (motivo: CredentialReason = 'assinatura', nowS = Math.floor(Date.now() / 1000)) =>
  refused(401, 'credencial_invalida', 'Assine o pedido com a chave de rede do rover: Folgali-Fila uid, t e a, cobrindo caminho, método e corpo.', undefined,
    { motivo, ...(motivo === 'relogio' ? { agora: nowS } : {}) })

/** The rover behind the request, or the response that refuses it. */
export async function roverFromRequest(req: NextRequest, nowMs = Date.now()): Promise<{ ok: true; uid: string; raw: string } | { ok: false; res: Response }> {
  const siteWait = take('site', PER_SITE, nowMs)
  if (siteWait) return { ok: false, res: refused(429, 'limite', 'Muitos pedidos agora. Tente daqui a pouco.', siteWait) }
  const raw = req.method === 'GET' ? '' : await req.text()
  if (raw.length > MAX_BODY) return { ok: false, res: refused(413, 'grande_demais', 'O pedido é grande demais.') }
  const url = new URL(req.url)
  const check = await checkCredential({ header: req.headers.get('authorization'), metodo: req.method, alvo: `${url.pathname}${url.search}`, raw }, { nowS: Math.floor(nowMs / 1000) })
  if (!check.ok) {
    if (check.code === 'credencial_repetida') return { ok: false, res: refused(401, 'credencial_repetida', 'Cada assinatura vale uma vez. Assine de novo.') }
    if (check.code === 'rele_indisponivel') return { ok: false, res: refused(503, 'rele_indisponivel', 'A rede não respondeu agora. Tente daqui a pouco.', 60) }
    return { ok: false, res: INVALID(check.motivo, Math.floor(nowMs / 1000)) }
  }
  const wait = take(`rover:${check.uid}`, PER_ROVER, nowMs)
  if (wait) return { ok: false, res: refused(429, 'limite', 'Muitos pedidos agora. Tente daqui a pouco.', wait) }
  return { ok: true, uid: check.uid, raw }
}

/** The JSON object of a POST body, or null. */
export function objectBody(raw: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(raw) as unknown
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Tests only. */
export function _resetBuckets() {
  buckets.clear()
}
