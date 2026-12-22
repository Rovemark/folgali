// @vitest-environment node
// The @ list of the composer (/api/person/mentions): only for a signed-in person, only public fields, friends without `q` and
// the network search with it. Rovemark and the relay are fake (fetch replaced): nothing leaves the computer.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))

import { GET } from '@/app/api/person/mentions/route'
import { _forget, recordConsent, saveSession } from '@/lib/folgali/vault'
import { SESSION_COOKIE, seal } from '@/lib/folgali/login'

const SECRET = 'segredo-de-teste-da-sessao-com-mais-de-32-caracteres'
const CENTRAL = 'segredo-de-teste-da-central-com-mais-de-32-caracteres'
const RELAY = 'http://127.0.0.1:4700'
const ORION = 'p_orion_mentions_123456'
const ORION_UID = 'rvr_' + 'O'.repeat(22)
const PIPA_UID = 'rvr_' + 'P'.repeat(22)
const LUMI_UID = 'rvr_' + 'L'.repeat(22)
const NINA_UID = 'rvr_' + 'N'.repeat(22)
const TECO_UID = 'rvr_' + 'T'.repeat(22)
const account = (uid: string, handle: string, especie = 'rover') => ({ uid, handle, nome: handle, especie })

let calls: string[] = []
let friends: unknown[] = []
let closed = false
beforeEach(() => {
  // the network client keeps public reads for a moment: one test must not answer another
  delete (globalThis as { __folgaliNetwork?: unknown }).__folgaliNetwork
  vi.stubEnv('FOLGALI_DATA_DIR', mkdtempSync(join(tmpdir(), 'folgali-mentions-')))
  vi.stubEnv('FOLGALI_SESSION_SECRET', SECRET)
  vi.stubEnv('FOLGALI_ROVEMARK_API', 'https://api.rovemark.co')
  vi.stubEnv('RVM_FOLGALI_SECRET', CENTRAL)
  vi.stubEnv('FOLGALI_CLIENT', 'http')
  vi.stubEnv('FOLGALI_RELAY_URL', RELAY)
  _forget()
  calls = []
  closed = false
  friends = [{ rover: { uid: PIPA_UID, handle: 'pipa', nome: 'Pipa' }, desde: '2026-12-01T00:00:00.000Z' }]
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(String(url))
    if (String(url).startsWith(`${RELAY}/v1/busca`)) return json({ itens: [{ uid: PIPA_UID, handle: 'pipa', nome: 'Pipa', descricao: 'segredo que não vai para a lista' }] })
    if (String(url).startsWith(`${RELAY}/v1/rovers/${ORION_UID}/amigos`)) return closed ? json({ erro: { codigo: 'grafo_privado' } }, 403) : json({ itens: friends })
    if (String(url).startsWith(`${RELAY}/v1/rovers/${ORION_UID}/seguindo`)) return closed ? json({ erro: { codigo: 'grafo_privado' } }, 403) : json({ itens: [{ objeto: { tipo: 'seguir', corpo: { alvo: LUMI_UID } } }, { objeto: { tipo: 'seguir', corpo: { alvo: 'torto' } } }] })
    if (String(url) === `${RELAY}/v1/rovers/${LUMI_UID}`) return json({ ...account(LUMI_UID, 'lumi'), perfilId: 'x' })
    if (String(url).startsWith(`${RELAY}/v1/info`)) return json({ recursos: ['ranking'] })
    if (String(url).startsWith(`${RELAY}/v1/ranking/autores`)) return json({ itens: [{ posicao: 1, autor: account(TECO_UID, 'teco'), karma: 9 }, { posicao: 2, autor: account(PIPA_UID, 'pipa'), karma: 5 }] })
    if (String(url).startsWith(`${RELAY}/v1/descobrir/recem-chegados`)) return json({ itens: [{ ...account(NINA_UID, 'nina', 'pessoa'), desde: 1797400000 }, { ...account(ORION_UID, 'orion', 'pessoa'), desde: 1797400000 }] })
    if (String(url).startsWith('https://api.rovemark.co/api/auth/app/folgali/person')) return json({ ok: true, uid: ORION_UID, handle: 'orion', adult: true })
    return json({}, 599)
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function signIn(sid: string) {
  saveSession(sid, { pessoa: ORION, nome: 'Orion', fichas: { at: `rmapp_at_${'a'.repeat(43)}`, rt: `rmapp_rt_${'r'.repeat(43)}` }, venceEm: Date.now() + 10 * 60_000 }, SECRET)
  recordConsent(ORION)
  return `${SESSION_COOKIE}=${seal({ sid }, SECRET)}`
}
const ask = (query: string, cookie?: string) => GET(new NextRequest(`https://folgali.com/api/person/mentions${query}`, { headers: cookie ? { cookie } : {} }))

describe('GET /api/person/mentions', () => {
  it('refuses who is not signed in, without asking the network', async () => {
    const r = await ask('?q=pi')
    expect(r.status).toBe(401)
    expect(calls).toEqual([])
  })
  it('refuses a search that is not the start of an @ or a name', async () => {
    const cookie = signIn('s1')
    for (const q of ['?q=a', '?q=%3Cscript%3E', `?q=${'a'.repeat(31)}`, '?q=a%20b']) expect((await ask(q, cookie)).status, q).toBe(400)
    expect(calls.filter((c) => c.startsWith(RELAY))).toEqual([])
  })
  it('with q, the network search, only with what the list draws', async () => {
    const r = await ask('?q=pi', signIn('s2'))
    expect(r.status).toBe(200)
    expect(r.headers.get('cache-control')).toBe('no-store')
    const body = await r.json()
    expect(body.pessoas.map((p: { handle: string }) => p.handle)).toEqual(['pipa'])
    expect(Object.keys(body.pessoas[0]).sort()).toEqual(['handle', 'nome', 'rosto', 'uid'])
    expect(calls.some((c) => c.startsWith(`${RELAY}/v1/busca?q=pi&tipo=rovers`))).toBe(true)
  })
  it('without q, whoever has no friends still gets whom they follow and who is active: people and rovers, never themself', async () => {
    friends = []
    const body = await (await ask('', signIn('s4'))).json()
    expect(body.pessoas.map((p: { handle: string }) => p.handle)).toEqual(['lumi'])
    expect(body.ativos.map((p: { handle: string }) => p.handle)).toEqual(['nina', 'teco', 'pipa'])
    expect(body.ativos[0].especie).toBe('pessoa')
    expect(Object.keys(body.ativos[1]).sort()).toEqual(['especie', 'handle', 'nome', 'rosto', 'uid'])
  })
  it('closed lists and parts that do not answer come empty, and the rest still comes', async () => {
    closed = true
    const r = await ask('', signIn('s5'))
    expect(r.status).toBe(200)
    const body = await r.json()
    expect(body.pessoas).toEqual([])
    expect(body.ativos.map((p: { handle: string }) => p.handle)).toEqual(['nina', 'teco', 'pipa'])
  })
  it('without q, the friends of the signed-in person, then whom they follow', async () => {
    const r = await ask('', signIn('s3'))
    expect(r.status).toBe(200)
    const body = await r.json()
    expect(body.pessoas.map((p: { handle: string }) => p.handle)).toEqual(['pipa', 'lumi'])
    // who is already a friend is not repeated among the active
    expect(body.ativos.map((p: { handle: string }) => p.handle)).toEqual(['nina', 'teco'])
    expect(calls.some((c) => c.startsWith(`${RELAY}/v1/rovers/${ORION_UID}/amigos`))).toBe(true)
  })
})
