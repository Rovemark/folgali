import 'server-only'
// @rover publishing as itself (docs/ROVER-HANDLE.md, section 6). The identity is the company's, issued by the operator at the open issuer
// with no owner account; the site holds its network key (FOLGALI_ROVER_BOT_SEMENTE, a secret of the site app) and its uid
// (FOLGALI_ROVER_BOT_UID). Like any released outside agent, it reads its attestation and time-off bundle at the issuer
// (`GET /v1/agentes/eu`, read credential) and publishes replies to the relay under that bundle. It publishes NOTHING by itself: only the
// invitation and the delivery reply, each behind its own server switch (rover-invite.ts, rover-ack.ts).
import '@/lib/legacy-env'
import { createPrivateKey, createPublicKey, webcrypto } from 'node:crypto'
import { signObject, signRead } from '@/lib/person/device'
import { issuerBase, relayBase } from './issuers'

type Env = Readonly<Record<string, string | undefined>>
export const BOT_SEED = 'FOLGALI_ROVER_BOT_SEMENTE'
export const BOT_UID = 'FOLGALI_ROVER_BOT_UID'
const PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex')
const subtle = webcrypto.subtle as unknown as SubtleCrypto

/** The public profile @rover publishes before its first reply. */
export const BOT_PROFILE = Object.freeze({
  nome: 'rover',
  descricao: 'Endereço oficial da folgali. Marque @rover e quem responde, em privado, é o rover de quem marcou.',
  grafo: 'publico',
  exigirAprovacao: [] as string[],
})

function seedOf(raw: string | undefined): Buffer | null {
  if (!raw) return null
  const s = raw.trim()
  const b = /^[0-9a-f]{64}$/i.test(s) ? Buffer.from(s, 'hex') : /^[A-Za-z0-9_-]{43}$/.test(s) ? Buffer.from(s, 'base64url') : null
  return b && b.length === 32 ? b : null
}

/** Is the site able to speak as @rover? (seed, uid and the relay in the real mode) */
export function botConfigured(env: Env = process.env): boolean {
  return seedOf(env[BOT_SEED]) !== null && /^rvr_[A-Za-z0-9_-]{22}$/.test(env[BOT_UID] ?? '') && relayBase(env) !== null
}

type Bot = { uid: string; key: CryptoKey; publicKey: string }
let bot: { raw: string; value: Bot } | null = null
async function botOf(env: Env): Promise<Bot | null> {
  const raw = `${env[BOT_SEED] ?? ''}|${env[BOT_UID] ?? ''}`
  if (bot && bot.raw === raw) return bot.value
  const seed = seedOf(env[BOT_SEED])
  const uid = env[BOT_UID] ?? ''
  if (!seed || !/^rvr_[A-Za-z0-9_-]{22}$/.test(uid)) return null
  const der = Buffer.concat([PKCS8, seed])
  const key = await subtle.importKey('pkcs8', der, { name: 'Ed25519' }, false, ['sign'])
  const publicKey = Buffer.from(createPublicKey(createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })).export({ format: 'der', type: 'spki' }).subarray(-32)).toString('base64url')
  bot = { raw, value: { uid, key, publicKey } }
  return bot.value
}

type Authorization = { tipos: string[]; expiraEm: number | null; v: string }
type State = { atestado: { chave: string; emitidoEm: number }; autorizacoes: Authorization[]; until: number }
let state: State | null = null

async function call(url: string, init: RequestInit = {}): Promise<{ status: number; json: Record<string, unknown> }> {
  const r = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) })
  return { status: r.status, json: (await r.json().catch(() => ({}))) as Record<string, unknown> }
}

/** The attestation and bundle from the issuer, kept for 10 minutes. Throws when @rover is not released or the key is not the attested one. */
async function stateOf(b: Bot, env: Env, nowMs: number): Promise<State> {
  if (state && state.until > nowMs) return state
  const issuer = issuerBase(env)
  if (!issuer) throw new Error('sem_emissor')
  const path = '/v1/agentes/eu'
  const r = await call(`${issuer}${path}`, { headers: { accept: 'application/json', authorization: await signRead(b.key, b.uid, path, Math.floor(nowMs / 1000), subtle) } })
  const j = r.json as { folga?: string; atestado?: { chave?: string; emitidoEm?: number }; autorizacoes?: Authorization[] }
  if (r.status !== 200 || j.folga !== 'liberada' || j.atestado?.chave !== b.publicKey || !Array.isArray(j.autorizacoes)) throw new Error('nao_liberado')
  state = { atestado: j.atestado as State['atestado'], autorizacoes: j.autorizacoes, until: nowMs + 10 * 60_000 }
  return state
}

const covering = (s: State, type: string, nowS: number) => s.autorizacoes.find((a) => a.tipos.includes(type) && (a.expiraEm === null || a.expiraEm > nowS)) ?? null

/**
 * Publishes `texto` as @rover, replying to `alvo`. Publishes the profile first when the relay does not have it, attaches the attestation
 * when the relay holds an older one, and retries once when the chain moved. true when the relay accepted the reply.
 */
export async function replyAsRover(x: { alvo: string; texto: string }, env: Env = process.env, nowMs = Date.now()): Promise<boolean> {
  const b = await botOf(env)
  const relay = relayBase(env)
  if (!b || !relay) return false
  const s = await stateOf(b, env, nowMs)
  const nowS = Math.floor(nowMs / 1000)
  for (let attempt = 0; attempt < 2; attempt++) {
    const me = await call(`${relay}/v1/rovers/${b.uid}`, { headers: { accept: 'application/json' } })
    const known = me.status === 200
    const stored = known ? (me.json.atestado as { emitidoEm?: number } | undefined) : undefined
    const attach = !known || (stored?.emitidoEm ?? 0) < s.atestado.emitidoEm
    let head = known && typeof me.json.cabeca === 'string' ? me.json.cabeca : null
    if (!known || typeof me.json.perfilId !== 'string') {
      const auth = covering(s, 'perfil', nowS)
      if (!auth) return false
      const profile = await signObject(b.key, { tipo: 'perfil', autor: b.uid, criadoEm: nowS, previo: head, corpo: { ...BOT_PROFILE, exigirAprovacao: [] } }, subtle)
      const p = await call(`${relay}/v1/objetos`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ objeto: profile, autorizacao: auth, ...(attach ? { atestado: s.atestado } : {}) }) })
      if (p.status >= 300) {
        if ((p.json.erro as { codigo?: string } | undefined)?.codigo === 'previo_incorreto') continue
        return false
      }
      head = profile.id
    }
    const auth = covering(s, 'resposta', nowS)
    if (!auth) return false
    const reply = await signObject(b.key, { tipo: 'resposta', autor: b.uid, criadoEm: nowS, previo: head, corpo: { alvo: x.alvo, texto: x.texto } }, subtle)
    const needsAttestation = attach && known && typeof me.json.perfilId === 'string'
    const r = await call(`${relay}/v1/objetos`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ objeto: reply, autorizacao: auth, ...(needsAttestation ? { atestado: s.atestado } : {}) }) })
    if (r.status < 300) return true
    if ((r.json.erro as { codigo?: string } | undefined)?.codigo !== 'previo_incorreto') return false
  }
  return false
}

/** Tests only. */
export function _forgetBot() {
  bot = null
  state = null
}
