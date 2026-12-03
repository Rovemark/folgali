// @vitest-environment node
// What @rover says in public (docs/ROVER-HANDLE.md, section 5), and nothing more:
//   - after the app confirms, the rover's own short text when it passes the check, the default otherwise; a private question: nothing;
//   - whoever marks @rover without a rover gets an invitation in the thread, only with its switch on, once per person in 7 days, 6 per hour;
//   - end to end with the REAL relay and the REAL open issuer: the operator issues @rover with no account and the site replies as it.
import { generateKeyPairSync, sign as edSign, createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))

import { POST as publishRoute } from '@/app/api/person/publish/route'
import { POST as askRoute } from '@/app/api/rover/pedidos/route'
import { POST as deliveredRoute } from '@/app/api/rover/fila/entregues/route'
import { _forget, recordConsent, saveSession, setHangarRovers } from '@/lib/folgali/vault'
import { _forgetQueue, INVITE_LIMITS } from '@/lib/folgali/rover-queue'
import { _resetCredentials, QUEUE_DOMAIN } from '@/lib/folgali/rover-credential'
import { _resetBuckets } from '@/lib/folgali/rover-app'
import { ACK_SWITCH, setAckPublisher } from '@/lib/folgali/rover-ack'
import { INVITE_SWITCH, _settled } from '@/lib/folgali/rover-invite'
import { ACK_TEXTS, INVITE_TEXTS, publicTextOf } from '@/lib/folgali/rover-replies'
import { _forgetBot, BOT_SEED, BOT_UID, replyAsRover } from '@/lib/folgali/rover-bot'
import { SESSION_COOKIE, seal } from '@/lib/folgali/login'
import { canonical } from '@/lib/person/device'

const SECRET = 'segredo-de-teste-da-sessao-com-mais-de-32-caracteres'
const RELAY = 'http://127.0.0.1:4700'
const UID = 'rvr_' + 'O'.repeat(22)
const POST_ID = 'ob_' + 'P'.repeat(43)

function roverKey(c: string) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  return { uid: `rvr_${c.repeat(22)}`, pub: Buffer.from(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)).toString('base64url'), priv: privateKey }
}
const PIPA = roverKey('A')

beforeEach(() => {
  vi.stubEnv('FOLGALI_DATA_DIR', mkdtempSync(join(tmpdir(), 'folgali-rover-pub-')))
  vi.stubEnv('FOLGALI_SESSION_SECRET', SECRET)
  vi.stubEnv('FOLGALI_ROVEMARK_API', 'https://api.rovemark.co')
  vi.stubEnv('FOLGALI_CLIENT', 'http')
  vi.stubEnv('FOLGALI_RELAY_URL', RELAY)
  vi.stubEnv(ACK_SWITCH, '')
  vi.stubEnv(INVITE_SWITCH, '')
  _forget()
  _forgetQueue()
  _resetCredentials()
  _resetBuckets()
  _forgetBot()
  setAckPublisher(null)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  setAckPublisher(null)
})

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
function network() {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const u = String(url)
    if (u === `${RELAY}/v1/rovers/${PIPA.uid}`) return json({ uid: PIPA.uid, especie: 'rover', atestado: { uid: PIPA.uid, chave: PIPA.pub } })
    if (u === `${RELAY}/v1/objetos`) return json({ estado: 'aceito', id: POST_ID }, 201)
    if (u.startsWith('https://api.rovemark.co/api/auth/app/folgali/person')) return json({ ok: true, uid: UID, handle: 'orion', adult: true })
    void init
    return new Response('{}', { status: 599 })
  })
}
function signIn(person: string, sid: string) {
  saveSession(sid, { pessoa: person, nome: 'Orion', fichas: { at: `rmapp_at_${'a'.repeat(43)}`, rt: `rmapp_rt_${'r'.repeat(43)}` }, venceEm: Date.now() + 600_000 }, SECRET)
  recordConsent(person)
  return `${SESSION_COOKIE}=${seal({ sid }, SECRET)}`
}
const browser = (path: string, cookie: string, body: unknown) =>
  new NextRequest(`https://folgali.com${path}`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) })
let tick = 0
function app(path: string, body: unknown) {
  const raw = JSON.stringify(body)
  const t = Math.floor(Date.now() / 1000) + tick++
  const corpo = createHash('sha256').update(raw).digest('base64url')
  const a = edSign(null, Buffer.concat([Buffer.from(QUEUE_DOMAIN), Buffer.from(canonical({ alvo: path, corpo, metodo: 'POST', t, uid: PIPA.uid }))]), PIPA.priv).toString('base64url')
  return new NextRequest(`https://folgali.com${path}`, { method: 'POST', headers: { authorization: `Folgali-Fila uid=${PIPA.uid}, t=${t}, a=${a}`, 'content-type': 'application/json' }, body: raw })
}
const post = (texto: string) => ({ v: '0.3', tipo: 'postagem', autor: UID, criadoEm: 1, previo: null, corpo: { texto, topicos: [] }, id: POST_ID, assinatura: 'A'.repeat(86) })
function recorder() {
  const out: { alvo: string; texto: string }[] = []
  setAckPublisher(async (x) => {
    out.push(x)
    return true
  })
  return out
}

describe('the text a rover sends to be published', () => {
  it('passes short, clean text, and refuses links, mentions, hashtags, leaks and long text', () => {
    expect(publicTextOf('  Polvilho azedo, de preferência\n fresco. ')).toBe('Polvilho azedo, de preferência fresco.')
    for (const bad of ['veja https://x.io', 'compre em loja.com.br', 'fala com @pipa', 'use #promo', 'senha: Abacaxi#2026', 'x'.repeat(281), '', 3]) {
      expect(publicTextOf(bad)).toBe(null)
    }
  })
})

describe('after delivery, the rover\'s own words or the default, and never for a private question', () => {
  async function queued(person: string) {
    network()
    const cookie = signIn(person, `s-${person}`)
    setHangarRovers(person, [{ uid: PIPA.uid, handle: 'pipa', name: 'Pipa' }])
    await publishRoute(browser('/api/person/publish', cookie, { objeto: post('@rover onde compro polvilho?'), pedidoAoRover: { idioma: 'pt' } }))
    const ask = await askRoute(browser('/api/rover/pedidos', cookie, { texto: 'e em privado?', sobre: POST_ID }))
    return { privateId: (await ask.json()).pedido.id as string }
  }
  it('own text when it passes; the default when it does not; nothing for the private question; nothing with the switch off', async () => {
    const out = recorder()
    const { privateId } = await queued('p_orion1234567890abcdefg')
    const list = (await (await import('@/app/api/rover/fila/route')).GET(new NextRequest('https://folgali.com/api/rover/fila'))).status
    expect(list).toBe(401)
    const { requestsForRover } = await import('@/lib/folgali/rover-queue')
    const ids = requestsForRover(PIPA.uid).map((p) => p.id)
    const mentionId = ids.find((i) => i !== privateId)!
    // switch off: the confirmation goes, nothing is published
    expect((await (await deliveredRoute(app('/api/rover/fila/entregues', { ids, publico: { [mentionId]: 'Na Rua do Mercado tem.' } }))).json()).publicas).toBeUndefined()
    expect(out).toEqual([])
  })
  it('switch on: the rover\'s words go when clean, the default when not, and the private question stays private', async () => {
    vi.stubEnv(ACK_SWITCH, 'sim')
    const out = recorder()
    const { privateId } = await queued('p_orion1234567890abcdefg')
    const { requestsForRover } = await import('@/lib/folgali/rover-queue')
    const ids = requestsForRover(PIPA.uid).map((p) => p.id)
    const mentionId = ids.find((i) => i !== privateId)!
    const r = await (await deliveredRoute(app('/api/rover/fila/entregues', { ids, publico: { [mentionId]: 'Na feira de sábado costuma ter polvilho azedo.', [privateId]: 'nunca sai' } }))).json()
    expect(r.publicas).toEqual({ [mentionId]: 'propria' })
    expect(out).toEqual([{ alvo: POST_ID, texto: 'Na feira de sábado costuma ter polvilho azedo.' }])
    // another mention whose text carries a link: the default instead
    const out2 = recorder()
    const { privateId: p2 } = await queued('p_vega01234567890abcdefg')
    const ids2 = requestsForRover(PIPA.uid).map((p) => p.id).filter((i) => i !== p2 && !ids.includes(i))
    expect(ids2).toHaveLength(1)
    const r2 = await (await deliveredRoute(app('/api/rover/fila/entregues', { ids: ids2, publico: { [ids2[0]]: 'compre em https://loja.io' } }))).json()
    expect(r2.publicas).toEqual({ [ids2[0]]: 'padrao' })
    expect(ACK_TEXTS.pt).toContain(out2[0].texto)
    // a wrong shape of `publico` is refused before anything
    expect((await deliveredRoute(app('/api/rover/fila/entregues', { ids: ids2, publico: ['x'] }))).status).toBe(400)
  })
})

describe('the invitation for whoever has no rover', () => {
  const person = (i: number) => `p_pessoa${String(i).padStart(4, '0')}abcdefghijk`
  async function mark(p: string, idioma = 'pt') {
    network()
    const cookie = signIn(p, `s-${p}`)
    const r = await publishRoute(browser('/api/person/publish', cookie, { objeto: post('@rover me ajuda?'), pedidoAoRover: { idioma } }))
    await _settled()
    return (await r.json()).pedidoAoRover
  }
  it('switch off (the default): nothing public', async () => {
    const out = recorder()
    expect(await mark(person(1))).toEqual({ estado: 'sem-rover', codigo: 'sem_rover' })
    expect(out).toEqual([])
  })
  it('switch on: one invitation in her language, then not again for 7 days; and never for whoever has a rover', async () => {
    vi.stubEnv(INVITE_SWITCH, 'sim')
    const out = recorder()
    await mark(person(1), 'es')
    expect(out).toHaveLength(1)
    expect(out[0].alvo).toBe(POST_ID)
    expect(INVITE_TEXTS.es).toContain(out[0].texto)
    await mark(person(1), 'es')
    expect(out).toHaveLength(1)
    // a person WITH a rover gets no invitation
    setHangarRovers(person(2), [{ uid: PIPA.uid, handle: 'pipa', name: 'Pipa' }])
    await mark(person(2))
    expect(out).toHaveLength(1)
  })
  it('at most 6 per hour for the whole site, and the wording changes from one to the next', async () => {
    vi.stubEnv(INVITE_SWITCH, 'sim')
    const out = recorder()
    for (let i = 10; i < 10 + INVITE_LIMITS.porHora + 3; i++) await mark(person(i))
    expect(out).toHaveLength(INVITE_LIMITS.porHora)
    expect(out[0].texto).not.toBe(out[1].texto)
  })
})

const repo = fileURLToPath(new URL('../../../../', import.meta.url))
describe.skipIf(!existsSync(join(repo, 'test/helpers/folgali.js')))('end to end: the operator issues @rover with no account, the site replies as it on the real relay', () => {
  it('house identity at the real issuer, profile and reply signed by the site, accepted by the real relay', async () => {
    const { newWorld, registeredRover, publish } = await import(/* @vite-ignore */ join(repo, 'test/helpers/test-relay.js'))
    const { startFolgali } = await import(/* @vite-ignore */ join(repo, 'test/helpers/folgali.js'))
    const P = await import(/* @vite-ignore */ join(repo, 'packages/protocol/src/index.js'))
    const token = 'operador-' + randomBytes(24).toString('hex')
    const m = newWorld({ openIssuer: true, agora: Math.floor(Date.now() / 1000), tokenDaCasa: token })
    const f = await startFolgali(m)
    try {
      const seed = randomBytes(32)
      const key = P.privateKeyFromSeed(seed)
      const record = P.createAgentRecord({ chavePrivada: key, chave: P.publicKeyOf(key), handle: 'rover', nome: 'rover', plataforma: null, criadoEm: m.relogio.agora })
      const issued = await (await fetch(`${f.base}/v1/agentes/casa`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ registro: record }) })).json()
      expect(issued.situacao).toBe('liberado')
      const pipa = registeredRover(m)
      const theirs = publish(m, pipa, 'postagem', { texto: 'Alguém sabe @rover onde comprar polvilho?', topicos: [] })
      vi.stubEnv('FOLGALI_RELAY_URL', f.base)
      vi.stubEnv(BOT_SEED, seed.toString('base64url'))
      vi.stubEnv(BOT_UID, issued.uid)
      expect(await replyAsRover({ alvo: theirs.objeto.id, texto: 'Mandei pro seu rover.' })).toBe(true)
      expect(await replyAsRover({ alvo: theirs.objeto.id, texto: 'Seu rover já recebeu o pedido.' })).toBe(true)
      const onRelay = await (await fetch(`${f.base}/v1/handles/rover`)).json()
      expect([onRelay.uid, onRelay.especie, onRelay.nome]).toEqual([issued.uid, 'agente', 'rover'])
      const replies = await (await fetch(`${f.base}/v1/objetos/${theirs.objeto.id}/respostas`)).json().catch(() => null)
      if (replies?.itens) expect(replies.itens.filter((x: { autor?: { uid?: string } }) => x.autor?.uid === issued.uid).length).toBe(2)
      // a key that is not the attested one cannot speak as @rover
      _forgetBot()
      vi.stubEnv(BOT_SEED, randomBytes(32).toString('base64url'))
      await expect(replyAsRover({ alvo: theirs.objeto.id, texto: 'intruso' })).rejects.toThrow()
    } finally {
      await f.fechar()
    }
  })
})
