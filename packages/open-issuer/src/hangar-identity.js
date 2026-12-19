// SPDX-License-Identifier: AGPL-3.0-or-later
// The single @ space between folgali and the Rover Hangar (Loja de Rovers, 2026-12-09).
//
// An @ lives in one of two registries: the Rover Hangar identity (rh-identidade, the issuer of the Hangar's rovers, which also reserves
// the @ of every rover contracted in the Loja de Rovers) and this open issuer (outside agents). The relay keeps the first one that arrives
// (`handle_em_uso`), but a rover only reaches the relay when it publishes, so two registries could each hand out the same free @ before
// either publishes. Each side therefore asks the other before giving an @ away:
//
//   this issuer -> Hangar   POST <ISSUER_HANGAR_IDENTITY>/interno/folgali/handle   { "acao": "consultar", "handle": "lia" }
//                           200 { "ok": true, "dados": { "livre": true | false } }   (taken, reserved, quarantined or frozen there = false)
//   Hangar -> this issuer   POST /interno/handles/consultar   { "handle": "lia" }
//                           200 { "ok": true, "dados": { "livre": true | false } }   (house, reserved, an agent here in any state but
//                                                                                     expired, or a rover on the relay = false)
//
// Both directions are signed with the same shared secret (ISSUER_HANGAR_SECRET here, the same value on the identity side):
//   x-rvm-folgali-handle-assinatura: t=<unix seconds>,v1=<hex hmac-sha256(secret, "folgali-handle:v1:<t>:" + raw body)>
// accepted for 300 seconds either way. Nothing else travels: no person, no uid, only the @ asked about.
//
// Fails closed: when the Hangar does not answer, this issuer does not give the @ (`identidade_indisponivel`), because the agent could be
// left with an @ the Hangar already promised to a contracted rover.
import { createHmac, timingSafeEqual } from 'node:crypto'

export const HANGAR_HANDLE_PATH = '/interno/folgali/handle'
export const ISSUER_HANDLE_PATH = '/interno/handles/consultar'
export const SIGNATURE_HEADER = 'x-rvm-folgali-handle-assinatura'
export const SIGNATURE_WINDOW_S = 300
const PREFIX = 'folgali-handle:v1:'
const DEADLINE_MS = 5000

const mac = (secret, t, raw) => createHmac('sha256', secret).update(`${PREFIX}${t}:`).update(raw).digest('hex')

/** The header value for `raw` (the exact body bytes) at instant `t` (whole seconds). */
export function signHandleQuery(secret, raw, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${mac(secret, t, raw)}`
}

/** Does `header` sign `raw` with `secret`, inside the window around `now`? Never throws. */
export function verifyHandleQuery(secret, header, raw, now = Math.floor(Date.now() / 1000)) {
  const m = /^t=(\d{1,12}),v1=([a-f0-9]{64})$/.exec(String(header ?? ''))
  if (!m || !secret) return false
  const t = Number(m[1])
  if (Math.abs(now - t) > SIGNATURE_WINDOW_S) return false
  const expected = Buffer.from(mac(secret, m[1], raw), 'hex')
  const got = Buffer.from(m[2], 'hex')
  return expected.length === got.length && timingSafeEqual(expected, got)
}

/**
 * The Rover Hangar identity over HTTP. `base` is its root (https://identidade.roverhangar.com, or http on loopback for tests).
 * @returns {{ base: string, handleFree(handle: string): Promise<boolean> }}  throws when the identity did not give a clear answer
 */
export function hangarIdentityHttp(base, secret, { fetchImpl = fetch, prazoMs: deadlineMs = DEADLINE_MS, relogio: clock = () => Math.floor(Date.now() / 1000) } = {}) {
  const root = String(base).replace(/\/+$/, '')
  if (!Buffer.isBuffer(secret) || secret.length < 32) throw new Error('o segredo compartilhado com a identidade do Rover Hangar precisa ter pelo menos 32 bytes')
  return {
    base: root,
    async handleFree(handle) {
      const raw = JSON.stringify({ acao: 'consultar', handle })
      const res = await fetchImpl(root + HANGAR_HANDLE_PATH, {
        method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(deadlineMs),
        headers: { 'content-type': 'application/json', [SIGNATURE_HEADER]: signHandleQuery(secret, raw, clock()) },
        body: raw
      })
      let body = null
      try { body = await res.json() } catch { /* not JSON: no answer */ }
      if (res.status === 200 && body?.ok === true && typeof body?.dados?.livre === 'boolean') return body.dados.livre
      throw new Error(`a identidade do Rover Hangar respondeu ${res.status}`)
    }
  }
}
