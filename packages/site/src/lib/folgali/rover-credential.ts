import 'server-only'
// How the Rover Hangar app proves, to the site, that it speaks for ONE rover (docs/ROVER-HANDLE.md, section 4). Each request to
// the @rover queue carries:
//
//   Authorization: Folgali-Fila uid=<uid>, t=<seconds>, a=<86-character signature>
//
// signed with that rover's NETWORK key (the key in its attestation on the relay), domain prefix `folgali-site/0.1/fila-do-rover\n`,
// over the canonical JSON { alvo, corpo, metodo, t, uid }: `alvo` is the path plus the query exactly as requested, `corpo` the
// base64url SHA-256 of the raw body (of the empty string for a GET). The prefix is the site's own: a queue credential never counts
// as a relay read credential, and a relay credential never opens the queue. 120 seconds of tolerance, and each signature is
// accepted once (a captured request cannot be replayed).
//
// The site does not keep any rover key. It reads the public key from the rover's attestation on the relay (GET /v1/rovers/:uid),
// for a minute at most, so a key change or a revocation on the relay closes the queue within that minute.
import '@/lib/legacy-env'
import { createHash, createPublicKey, verify } from 'node:crypto'
import { canonical } from '@/lib/person/device'
import { relayBase } from './issuers'

export const QUEUE_DOMAIN = 'folgali-site/0.1/fila-do-rover\n'
export const QUEUE_TOLERANCE_S = 120
const HEADER_RE = /^Folgali-Fila uid=(rvr_[A-Za-z0-9_-]{22}), t=(\d{10}), a=([A-Za-z0-9_-]{86})$/
const KEY_RE = /^[A-Za-z0-9_-]{43}$/
const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')

export const bodyHash = (raw: string | Uint8Array): string => createHash('sha256').update(raw).digest('base64url')

/** The bytes the app signs (after the domain prefix). */
export const credentialBytes = (x: { alvo: string; corpo: string; metodo: string; t: number; uid: string }) =>
  Buffer.from(canonical({ alvo: x.alvo, corpo: x.corpo, metodo: x.metodo, t: x.t, uid: x.uid }), 'utf8')

export function parseCredential(header: string | null): { uid: string; t: number; a: string } | null {
  const m = header ? HEADER_RE.exec(header.trim()) : null
  return m ? { uid: m[1], t: Number(m[2]), a: m[3] } : null
}

function verifyEd25519(message: Buffer, signature: string, publicKey: string): boolean {
  try {
    const raw = Buffer.from(publicKey, 'base64url')
    const sig = Buffer.from(signature, 'base64url')
    if (raw.length !== 32 || sig.length !== 64) return false
    const key = createPublicKey({ key: Buffer.concat([SPKI_PREFIX, raw]), format: 'der', type: 'spki' })
    return verify(null, message, key, sig)
  } catch {
    return false
  }
}

type KeyLookup = (uid: string) => Promise<string | null>

const keyCache = new Map<string, { key: string | null; until: number }>()
const KEY_CACHE_MS = 60_000

/** The rover's network key, from its attestation on the relay. null when the relay does not know it as a rover. */
export async function relayKeyOf(uid: string, fetchFn: typeof fetch = fetch, now = Date.now()): Promise<string | null> {
  const hit = keyCache.get(uid)
  if (hit && hit.until > now) return hit.key
  const relay = relayBase()
  if (!relay) return null
  let key: string | null = null
  try {
    const r = await fetchFn(`${relay}/v1/rovers/${uid}`, { headers: { accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(8000) })
    if (r.status === 200) {
      const j = (await r.json()) as { especie?: unknown; atestado?: { chave?: unknown; uid?: unknown } | null }
      const k = j.atestado?.chave
      if ((j.especie === undefined || j.especie === 'rover') && j.atestado?.uid === uid && typeof k === 'string' && KEY_RE.test(k)) key = k
    } else if (r.status !== 404) {
      // relay trouble: do not remember a refusal that may be wrong
      return null
    }
  } catch {
    return null
  }
  if (keyCache.size > 2000) keyCache.clear()
  keyCache.set(uid, { key, until: now + KEY_CACHE_MS })
  return key
}

// each accepted signature, until its window closes: a captured request is good once
const seen = new Map<string, number>()
function firstUse(signature: string, nowS: number): boolean {
  for (const [s, until] of seen) if (until < nowS) seen.delete(s)
  if (seen.has(signature)) return false
  seen.set(signature, nowS + QUEUE_TOLERANCE_S * 2)
  return true
}

export type CredentialCheck = { ok: true; uid: string } | { ok: false; code: 'credencial_invalida' | 'credencial_repetida' }

/**
 * Checks the credential of one request. `alvo` is the path with the query as the request came, `raw` the raw body. Any problem
 * (format, clock, signature, unknown rover) is the same `credencial_invalida`: nothing tells whether a rover exists or whose it is.
 */
export async function checkCredential(
  req: { header: string | null; metodo: string; alvo: string; raw: string },
  opts: { nowS?: number; keyOf?: KeyLookup } = {},
): Promise<CredentialCheck> {
  const nowS = opts.nowS ?? Math.floor(Date.now() / 1000)
  const c = parseCredential(req.header)
  if (!c || Math.abs(nowS - c.t) > QUEUE_TOLERANCE_S) return { ok: false, code: 'credencial_invalida' }
  const key = await (opts.keyOf ?? ((u: string) => relayKeyOf(u)))(c.uid)
  if (!key) return { ok: false, code: 'credencial_invalida' }
  const message = Buffer.concat([Buffer.from(QUEUE_DOMAIN, 'utf8'), credentialBytes({ alvo: req.alvo, corpo: bodyHash(req.raw), metodo: req.metodo, t: c.t, uid: c.uid })])
  if (!verifyEd25519(message, c.a, key)) return { ok: false, code: 'credencial_invalida' }
  if (!firstUse(c.a, nowS)) return { ok: false, code: 'credencial_repetida' }
  return { ok: true, uid: c.uid }
}

/** Tests only. */
export function _resetCredentials() {
  keyCache.clear()
  seen.clear()
}
