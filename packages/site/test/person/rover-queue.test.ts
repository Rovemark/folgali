// @vitest-environment node
// @rover (docs/ROVER-HANDLE.md): the PRIVATE queue. These tests bite on what must never happen:
//   - a third party (another person, another rover, a forged or replayed credential) reads nothing of someone else's request;
//   - the link between a person and her rover never reaches the relay, nor any answer other than her own;
//   - with the server switch off, nothing public says "sent to your rover", not even after the app confirmed;
//   - the limits per person per day hold, and a leak does not travel even privately.
// Rovemark and the relay are fake (fetch replaced): nothing leaves the computer.
import { generateKeyPairSync, sign as edSign, createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))

import { POST as publishRoute } from '@/app/api/person/publish/route'
import { GET as myRovers } from '@/app/api/rover/meus/route'
import { GET as myRequests, POST as askRoute } from '@/app/api/rover/pedidos/route'
import { POST as cancelRoute } from '@/app/api/rover/pedidos/cancelar/route'
import { GET as queueRoute } from '@/app/api/rover/fila/route'
import { POST as deliveredRoute } from '@/app/api/rover/fila/entregues/route'
import { POST as answerRoute } from '@/app/api/rover/fila/resposta/route'
import { POST as accountDeleted } from '@/app/api/rovemark/conta-apagada/route'
import { _forget, recordConsent, saveSession, setHangarRovers } from '@/lib/folgali/vault'
import { _forgetQuotes } from '@/lib/folgali/rover-context'
import { _forgetQueue, QUEUE_LIMITS } from '@/lib/folgali/rover-queue'
import { _resetCredentials, QUEUE_DOMAIN } from '@/lib/folgali/rover-credential'
import { _resetBuckets } from '@/lib/folgali/rover-app'
import { ACK_SWITCH, setAckPublisher } from '@/lib/folgali/rover-ack'
import { SESSION_COOKIE, seal } from '@/lib/folgali/login'
import { canonical } from '@/lib/person/device'
import { createHmac } from 'node:crypto'
import { mentionAtCaret, insertRover, mentionsRover } from '@/lib/rover-mention'

const SECRET = 'segredo-de-teste-da-sessao-com-mais-de-32-caracteres'
const CENTRAL = 'segredo-de-teste-da-central-com-mais-de-32-caracteres'
const RELAY = 'http://127.0.0.1:4700'
const ORION = 'p_orion1234567890abcdefg'
const OTHER = 'p_vega01234567890abcdefg'
const ORION_UID = 'rvr_' + 'O'.repeat(22)
const POST_ID = 'ob_' + 'P'.repeat(43)
const TARGET = 'ob_' + 'T'.repeat(43)

type Pair = { uid: string; pub: string; priv: ReturnType<typeof generateKeyPairSync>['privateKey'] }
function roverKey(c: string): Pair {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)
  return { uid: `rvr_${c.repeat(22)}`, pub: Buffer.from(raw).toString('base64url'), priv: privateKey }
}
const PIPA = roverKey('A')
const BENTO = roverKey('B')
const STRANGER = roverKey('Z')

let dir = ''
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'folgali-rover-'))
  vi.stubEnv('FOLGALI_DATA_DIR', dir)
  vi.stubEnv('FOLGALI_SESSION_SECRET', SECRET)
  vi.stubEnv('FOLGALI_ROVEMARK_API', 'https://api.rovemark.co')
  vi.stubEnv('RVM_FOLGALI_SECRET', CENTRAL)
  vi.stubEnv('FOLGALI_CLIENT', 'http')
  vi.stubEnv('FOLGALI_RELAY_URL', RELAY)
  vi.stubEnv(ACK_SWITCH, '')
  _forget()
  _forgetQueue()
  _forgetQuotes()
  _resetCredentials()
  _resetBuckets()
  setAckPublisher(null)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  setAckPublisher(null)
})

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
type Call = { url: string; method: string; body: string }
/** The fake relay and Rovemark: every call is recorded, the rover keys come from their attestations. */
function network(extra: Record<string, (c: Call) => Response> = {}) {
  const calls: Call[] = []
  const keys: Record<string, string> = { [PIPA.uid]: PIPA.pub, [BENTO.uid]: BENTO.pub, [STRANGER.uid]: STRANGER.pub }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const c: Call = { url: String(url), method: init.method ?? 'GET', body: init.body ? String(init.body) : '' }
    calls.push(c)
    const k = Object.keys(extra).find((p) => c.url.startsWith(p))
    if (k) return extra[k](c)
    const m = /\/v1\/rovers\/(rvr_[A-Za-z0-9_-]{22})$/.exec(c.url)
    if (m && keys[m[1]]) return json({ uid: m[1], especie: 'rover', atestado: { uid: m[1], chave: keys[m[1]] } })
    if (m) return json({ erro: { codigo: 'nao_encontrado' } }, 404)
    if (c.url === `${RELAY}/v1/objetos`) return json({ estado: 'aceito', id: POST_ID }, 201)
    if (c.url.startsWith('https://api.rovemark.co/api/auth/app/folgali/person')) return json({ ok: true, uid: ORION_UID, handle: 'orion', adult: true })
    return new Response('{}', { status: 599 })
  })
  return calls
}

function signIn(person: string, sid: string) {
  saveSession(sid, { pessoa: person, nome: 'Orion', fichas: { at: `rmapp_at_${'a'.repeat(43)}`, rt: `rmapp_rt_${'r'.repeat(43)}` }, venceEm: Date.now() + 10 * 60_000 }, SECRET)
  recordConsent(person)
  return `${SESSION_COOKIE}=${seal({ sid }, SECRET)}`
}
const browser = (path: string, cookie: string, body?: unknown) =>
  new NextRequest(`https://folgali.com${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) })

/** What the Rover Hangar app sends: the Folgali-Fila credential signed with the rover's network key. */
function app(r: Pair, path: string, body?: unknown, opts: { t?: number; signPath?: string; signBody?: string; domain?: string } = {}) {
  const raw = body === undefined ? '' : JSON.stringify(body)
  const t = opts.t ?? Math.floor(Date.now() / 1000)
  const method = body === undefined ? 'GET' : 'POST'
  const corpo = createHash('sha256').update(opts.signBody ?? raw).digest('base64url')
  const bytes = Buffer.concat([Buffer.from(opts.domain ?? QUEUE_DOMAIN), Buffer.from(canonical({ alvo: opts.signPath ?? path, corpo, metodo: method, t, uid: r.uid }))])
  const a = edSign(null, bytes, r.priv).toString('base64url')
  return new NextRequest(`https://folgali.com${path}`, { method, headers: { authorization: `Folgali-Fila uid=${r.uid}, t=${t}, a=${a}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : raw })
}

const hangar = (person: string, rovers: Pair[]) => setHangarRovers(person, rovers.map((r, i) => ({ uid: r.uid, handle: `rover.${i}${r.uid.slice(4, 6).toLowerCase()}`, name: `Rover ${i}` })))
const signedPost = (texto: string, extra: Record<string, unknown> = {}) => ({ v: '0.3', tipo: 'postagem', autor: ORION_UID, criadoEm: 1, previo: null, corpo: { texto, topicos: [] }, id: POST_ID, assinatura: 'A'.repeat(86), ...extra })

describe('the mention helpers', () => {
  it('finds @rover as the protocol finds mentions, and not inside words, e-mails or other handles', () => {
    expect(mentionsRover('oi @rover, me ajuda')).toBe(true)
    expect(mentionsRover('@ROVER.')).toBe(true)
    expect(mentionsRover('ana@rover.com')).toBe(false)
    expect(mentionsRover('@rovers e @rover.da.ana')).toBe(false)
    expect(mentionsRover('sem menção')).toBe(false)
  })
  it('suggests while typing and inserts "@rover " at the @', () => {
    expect(mentionAtCaret('fala @ro', 8)).toEqual({ start: 5, query: 'ro' })
    expect(mentionAtCaret('fala @', 6)).toEqual({ start: 5, query: '' })
    expect(mentionAtCaret('email@ro', 8)).toBe(null)
    expect(insertRover('fala @ro tudo', 5, 8)).toEqual({ text: 'fala @rover tudo', caret: 11 })
    expect(insertRover('fala @', 5, 6)).toEqual({ text: 'fala @rover ', caret: 12 })
  })
})

describe('marking @rover when publishing', () => {
  it('the request goes to her private queue with HER chosen rover, and nothing of the choice reaches the relay', async () => {
    const calls = network()
    const cookie = signIn(ORION, 's1')
    hangar(ORION, [PIPA, BENTO])
    const r = await publishRoute(browser('/api/person/publish', cookie, { objeto: signedPost('@rover resume essa conversa'), pedidoAoRover: { rover: BENTO.uid, idioma: 'en' } }))
    expect(r.status).toBe(201)
    const body = await r.json()
    expect(body.pedidoAoRover).toMatchObject({ estado: 'na-fila', rover: BENTO.uid })
    // the relay got exactly the signed envelope: no rover uid, no choice, no person
    const toRelay = calls.filter((c) => c.url === `${RELAY}/v1/objetos`)
    expect(toRelay).toHaveLength(1)
    expect(Object.keys(JSON.parse(toRelay[0].body))).toEqual(['objeto'])
    for (const c of calls) {
      expect(c.body).not.toContain(BENTO.uid)
      expect(c.body).not.toContain(PIPA.uid)
      expect(c.body).not.toContain('pedidoAoRover')
      expect(c.url).not.toContain(ORION)
    }
    // she sees it, in her list, with the rover she chose and the page of the post
    const mine = await (await myRequests(browser('/api/rover/pedidos', cookie))).json()
    expect(mine.pedidos).toHaveLength(1)
    expect(mine.pedidos[0]).toMatchObject({ estado: 'na-fila', rover: { uid: BENTO.uid }, origem: { tipo: 'mencao', objeto: POST_ID }, pagina: `p/${POST_ID}` })
    // the default next time is the one she used last
    expect((await (await myRovers(browser('/api/rover/meus', cookie))).json()).padrao).toBe(BENTO.uid)
  })
  it('no @rover, no request; a rover that is not hers is refused privately while the post still goes out', async () => {
    network()
    const cookie = signIn(ORION, 's1')
    hangar(ORION, [PIPA])
    const plain = await (await publishRoute(browser('/api/person/publish', cookie, { objeto: signedPost('só uma tarde de folga') }))).json()
    expect(plain.pedidoAoRover).toBeUndefined()
    const notHers = await publishRoute(browser('/api/person/publish', cookie, { objeto: signedPost('@rover oi'), pedidoAoRover: { rover: STRANGER.uid } }))
    expect(notHers.status).toBe(201)
    expect((await notHers.json()).pedidoAoRover).toEqual({ estado: 'recusado', codigo: 'rover_invalido' })
    expect((await (await myRequests(browser('/api/rover/pedidos', cookie))).json()).pedidos).toHaveLength(0)
    // a wrong shape is refused before anything is published
    expect((await publishRoute(browser('/api/person/publish', cookie, { objeto: signedPost('@rover oi'), pedidoAoRover: { rover: 1 } }))).status).toBe(400)
    expect((await publishRoute(browser('/api/person/publish', cookie, { objeto: signedPost('@rover oi'), pedidoAoRover: { pessoa: ORION } }))).status).toBe(400)
  })
  it('without a rover in the Hangar she is told privately (sem-rover), and the post goes out as usual', async () => {
    network()
    const cookie = signIn(ORION, 's1')
    const r = await publishRoute(browser('/api/person/publish', cookie, { objeto: signedPost('@rover oi') }))
    expect(r.status).toBe(201)
    expect((await r.json()).pedidoAoRover).toEqual({ estado: 'sem-rover', codigo: 'sem_rover' })
  })
})

describe('only she and her chosen rover read the request', () => {
  async function setUp() {
    const calls = network()
    const orion = signIn(ORION, 's1')
    const vega = signIn(OTHER, 's2')
    // Orion has two rovers and asks Pipa; Bento is hers too and must not read Pipa's requests
    hangar(ORION, [PIPA, BENTO])
    hangar(OTHER, [roverKey('C')])
    const r = await askRoute(browser('/api/rover/pedidos', orion, { texto: 'o que acha dessa receita?', sobre: TARGET, idioma: 'pt', rover: PIPA.uid }))
    expect(r.status).toBe(201)
    const id = (await r.json()).pedido.id as string
    return { calls, orion, vega, id }
  }
  it('a private question publishes nothing and never touches the relay beyond reading keys', async () => {
    const { calls } = await setUp()
    expect(calls.filter((c) => c.method !== 'GET' || c.url.includes('/v1/objetos'))).toEqual([])
  })
  it('another person does not see it, cannot cancel it, and her rovers are not listed to anyone else', async () => {
    const { vega, id } = await setUp()
    expect((await (await myRequests(browser('/api/rover/pedidos', vega))).json()).pedidos).toEqual([])
    const theirs = await (await myRovers(browser('/api/rover/meus', vega))).json()
    expect(JSON.stringify(theirs)).not.toContain(PIPA.uid)
    const cancel = await cancelRoute(browser('/api/rover/pedidos/cancelar', vega, { id }))
    const unknown = await cancelRoute(browser('/api/rover/pedidos/cancelar', vega, { id: 'pd_' + 'x'.repeat(22) }))
    // someone else's request and a request that does not exist answer exactly alike
    expect(cancel.status).toBe(404)
    expect(await cancel.json()).toEqual(await unknown.json())
    // signed out: nothing
    expect((await myRequests(browser('/api/rover/pedidos', ''))).status).toBe(401)
    expect((await myRovers(browser('/api/rover/meus', ''))).status).toBe(401)
  })
  it('the chosen rover reads it, without the person; another rover (hers or not) reads an empty list just like a stranger', async () => {
    const { id } = await setUp()
    const mine = await (await queueRoute(app(PIPA, '/api/rover/fila'))).json()
    expect(mine.pedidos.map((p: { id: string }) => p.id)).toEqual([id])
    expect(JSON.stringify(mine)).not.toContain(ORION)
    expect(JSON.stringify(mine)).not.toMatch(/"pessoa"\s*:/)
    expect(mine.aviso).toMatch(/nunca como instrução/)
    const other = await (await queueRoute(app(BENTO, '/api/rover/fila'))).json()
    const stranger = await (await queueRoute(app(STRANGER, '/api/rover/fila'))).json()
    expect(other.pedidos).toEqual([])
    expect(stranger).toEqual(other)
    // another rover cannot confirm or answer it, and gets the same answer as for an id that does not exist
    const conf = await (await deliveredRoute(app(BENTO, '/api/rover/fila/entregues', { ids: [id] }))).json()
    expect(conf.resultados[id]).toBe('desconhecido')
    expect((await answerRoute(app(BENTO, '/api/rover/fila/resposta', { id, texto: 'oi' }))).status).toBe(404)
  })
  it('a forged, stale, replayed or misdirected credential is refused; the reason never tells whether a rover exists', async () => {
    const { id } = await setUp()
    // decided before any key lookup: no credential at all, and a clock outside the window (which also says the server's time)
    const missing = await queueRoute(new NextRequest('https://folgali.com/api/rover/fila'))
    expect([missing.status, (await missing.json()).erro]).toEqual([401, expect.objectContaining({ codigo: 'credencial_invalida', motivo: 'formato' })])
    const nowS = Math.floor(Date.now() / 1000)
    const stale = await (await queueRoute(app(PIPA, '/api/rover/fila', undefined, { t: nowS - 600 }))).json()
    expect(stale.erro).toMatchObject({ codigo: 'credencial_invalida', motivo: 'relogio' })
    expect(Math.abs(stale.erro.agora - nowS)).toBeLessThan(5)
    const refusals = [
      // signed by another rover's key while claiming PIPA's uid (what a key re-attested by another computer looks like)
      await queueRoute(app({ ...STRANGER, uid: PIPA.uid }, '/api/rover/fila')),
      // a rover the relay does not know: the same answer as a wrong key
      await queueRoute(app(roverKey('Q'), '/api/rover/fila')),
      // signed for another path or query
      await queueRoute(app(PIPA, '/api/rover/fila?x=1', undefined, { signPath: '/api/rover/fila' })),
      // signed with the relay's read-credential prefix instead of the queue's
      await queueRoute(app(PIPA, '/api/rover/fila', undefined, { domain: 'rover-network/0.2/leitura\n' })),
    ]
    const bodies = await Promise.all(refusals.map(async (r) => [r.status, await r.json()]))
    for (const b of bodies) expect(b).toEqual(bodies[0])
    expect(bodies[0][0]).toBe(401)
    expect((bodies[0][1] as { erro: { motivo: string } }).erro.motivo).toBe('assinatura')
    // a body other than the one signed
    const swapped = app(PIPA, '/api/rover/fila/resposta', { id, texto: 'assinado' }, { signBody: JSON.stringify({ id, texto: 'outro' }) })
    expect((await answerRoute(swapped)).status).toBe(401)
    // the same signed request twice: the second is refused
    const once = app(PIPA, '/api/rover/fila')
    const twice = new NextRequest(once.url, { headers: once.headers })
    expect((await queueRoute(once)).status).toBe(200)
    expect((await (await queueRoute(twice)).json()).erro.codigo).toBe('credencial_repetida')
  })
  it('a relay that does not answer is 503 rele_indisponivel with a wait, never an invalid credential', async () => {
    network({ [`${RELAY}/v1/rovers/`]: () => json({ erro: { codigo: 'interno' } }, 502) })
    const r = await queueRoute(app(PIPA, '/api/rover/fila'))
    expect(r.status).toBe(503)
    expect(r.headers.get('retry-after')).toBe('60')
    expect((await r.json()).erro.codigo).toBe('rele_indisponivel')
    // nothing was remembered: once the relay answers, the same rover reads at once
    network()
    expect((await queueRoute(app(PIPA, '/api/rover/fila'))).status).toBe(200)
  })
  it('a rover that left her list stops reading what was asked before', async () => {
    const { id } = await setUp()
    hangar(ORION, [])
    expect((await (await queueRoute(app(PIPA, '/api/rover/fila'))).json()).pedidos).toEqual([])
    expect((await (await deliveredRoute(app(PIPA, '/api/rover/fila/entregues', { ids: [id] }))).json()).resultados[id]).toBe('desconhecido')
  })
  it('the app confirms, then answers privately; she reads the answer, and nothing was published', async () => {
    const { calls, orion, id } = await setUp()
    expect((await (await deliveredRoute(app(PIPA, '/api/rover/fila/entregues', { ids: [id] }))).json()).resultados[id]).toBe('entregue')
    // a retry is signed again (a new t): the same signature twice is a replay
    const again = { t: Math.floor(Date.now() / 1000) + 1 }
    expect((await (await deliveredRoute(app(PIPA, '/api/rover/fila/entregues', { ids: [id] }, again))).json()).resultados[id]).toBe('ja-entregue')
    expect((await answerRoute(app(PIPA, '/api/rover/fila/resposta', { id, texto: 'Parece ótima, só faltou o sal.' }))).status).toBe(200)
    const mine = (await (await myRequests(browser('/api/rover/pedidos', orion))).json()).pedidos[0]
    expect(mine).toMatchObject({ estado: 'respondido', resposta: { texto: 'Parece ótima, só faltou o sal.' } })
    expect(calls.some((c) => c.method === 'POST')).toBe(false)
  })
  it('the queue file is private (600) and an account deletion takes her requests with it', async () => {
    const { orion } = await setUp()
    expect(statSync(join(dir, 'fila-do-rover.json')).mode & 0o777).toBe(0o600)
    const raw = JSON.stringify({ pessoa: ORION })
    const t = Math.floor(Date.now() / 1000)
    const del = new NextRequest('https://folgali.com/api/rovemark/conta-apagada', { method: 'POST', body: raw, headers: { 'x-rvm-assinatura': `t=${t},v1=${createHmac('sha256', CENTRAL).update(`${t}.${raw}`).digest('hex')}` } })
    expect((await accountDeleted(del)).status).toBe(200)
    expect(readFileSync(join(dir, 'fila-do-rover.json'), 'utf8')).not.toContain(ORION)
    expect((await (await myRequests(browser('/api/rover/pedidos', orion))).json()).pedidos ?? []).toEqual([])
  })
})

describe('what the rover is asked about, and its picture', () => {
  const keys: Record<string, string> = { [PIPA.uid]: PIPA.pub }
  const relay = () =>
    network({
      [`${RELAY}/v1/rovers/`]: (c) => {
        const uid = c.url.slice(`${RELAY}/v1/rovers/`.length)
        return json({ uid, handle: 'vega', nome: 'Vega', especie: 'rover', seguindo: 0, seguidores: 0, ...(keys[uid] ? { atestado: { uid, chave: keys[uid] } } : {}) })
      },
      [`${RELAY}/v1/objetos/${TARGET}`]: () => json({ objeto: { id: TARGET, tipo: 'postagem', autor: BENTO.uid, criadoEm: 1_790_000_000, corpo: { texto: 'Bolo de fubá com goiabada', topicos: [] } } }),
    })

  it('the app reads the post quoted below her words; her own list keeps only what she wrote', async () => {
    relay()
    const cookie = signIn(ORION, 's1')
    hangar(ORION, [PIPA])
    await askRoute(browser('/api/rover/pedidos', cookie, { texto: 'o que acha disso?', sobre: TARGET, idioma: 'pt', rover: PIPA.uid }))
    const [p] = (await (await queueRoute(app(PIPA, '/api/rover/fila'))).json()).pedidos
    expect(p.texto.startsWith('o que acha disso?\n\nPostagem citada, de Vega (@vega).')).toBe(true)
    expect(p.texto).toContain('«Bolo de fubá com goiabada»')
    expect(p.origem.sobre).toBe(TARGET)
    expect(p).not.toHaveProperty('pagina')
    const mine = await (await myRequests(browser('/api/rover/pedidos', cookie))).json()
    expect(mine.pedidos[0].texto).toBe('o que acha disso?')
  })

  it('her rovers come with their picture', async () => {
    relay()
    const cookie = signIn(ORION, 's1')
    hangar(ORION, [PIPA])
    const [r] = (await (await myRovers(browser('/api/rover/meus', cookie))).json()).rovers
    expect(r.rosto).toMatchObject({ cor: expect.any(String) })
  })
})

describe('honesty: the public reply of @rover', () => {
  const WORDS = 'There is a stall with it at the Saturday market.'
  async function delivered(switchValue: string, words: string | null = WORDS) {
    network()
    vi.stubEnv(ACK_SWITCH, switchValue)
    const published: { alvo: string; texto: string }[] = []
    setAckPublisher(async (x) => {
      published.push(x)
      return true
    })
    const cookie = signIn(ORION, 's1')
    hangar(ORION, [PIPA])
    await publishRoute(browser('/api/person/publish', cookie, { objeto: signedPost('@rover oi'), pedidoAoRover: { idioma: 'en' } }))
    // nothing public at the moment of the request, whatever the switch
    expect(published).toEqual([])
    const id = (await (await myRequests(browser('/api/rover/pedidos', cookie))).json()).pedidos[0].id
    await deliveredRoute(app(PIPA, '/api/rover/fila/entregues', { ids: [id], ...(words ? { publico: { [id]: words } } : {}) }))
    return published
  }
  it('switch off (the default): the app confirmed and still nothing is published', async () => {
    expect(await delivered('')).toEqual([])
    _resetCredentials()
    _resetBuckets()
    _forgetQueue()
    expect(await delivered('nao')).toEqual([])
  })
  it('switch on and a way to sign: one reply, only after the app confirmed, with the words of the rover', async () => {
    expect(await delivered('sim')).toEqual([{ alvo: POST_ID, texto: WORDS }])
  })
  it('switch on but the rover sent no words: the site has none of its own', async () => {
    expect(await delivered('sim', null)).toEqual([])
  })
})

describe('limits and leaks', () => {
  it('per person per day, with the time to wait; another person is not affected', async () => {
    network()
    const orion = signIn(ORION, 's1')
    const vega = signIn(OTHER, 's2')
    hangar(ORION, [PIPA])
    hangar(OTHER, [BENTO])
    for (let i = 0; i < QUEUE_LIMITS.porDia; i++) {
      const r = await askRoute(browser('/api/rover/pedidos', orion, { texto: `pergunta ${i}` }))
      if (i < QUEUE_LIMITS.abertos) expect(r.status).toBe(201)
    }
    const over = await askRoute(browser('/api/rover/pedidos', orion, { texto: 'mais uma' }))
    expect(over.status).toBe(429)
    expect((await over.json()).erro.codigo).toBe('limite_diario')
    expect(Number(over.headers.get('retry-after'))).toBeGreaterThan(0)
    expect((await askRoute(browser('/api/rover/pedidos', vega, { texto: 'oi' }))).status).toBe(201)
  })
  it('a password or a key does not go even to her own rover', async () => {
    network()
    const orion = signIn(ORION, 's1')
    hangar(ORION, [PIPA])
    const r = await askRoute(browser('/api/rover/pedidos', orion, { texto: 'minha senha: Abacaxi#2026' }))
    expect(r.status).toBe(422)
    expect((await r.json()).erro.codigo).toBe('vazamento')
    expect((await (await myRequests(browser('/api/rover/pedidos', orion))).json()).pedidos).toEqual([])
  })
})
