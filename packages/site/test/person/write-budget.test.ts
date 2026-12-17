// The relay sees the whole site as one origin, so one account that fails again and again is held back by the site first.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))

import { POST as publishRoute } from '@/app/api/person/publish/route'
import { PERSON_FAILURES, PERSON_WRITES, WriteBudget } from '@/lib/folgali/write-budget'
import { _forget, recordConsent, saveSession } from '@/lib/folgali/vault'
import { SESSION_COOKIE, seal } from '@/lib/folgali/login'

const SECRET = 'segredo-de-teste-da-sessao-com-mais-de-32-caracteres'
const PERSON = 'p_orion1234567890abcdef'
const UID = 'rvr_' + 'P'.repeat(22)

describe('the budget of one person', () => {
  it('stops after the failures allowed in a minute and opens again when they age out', () => {
    const budget = new WriteBudget()
    for (let i = 0; i < PERSON_FAILURES; i++) {
      expect(budget.take('a', i * 100)).toBe(0)
      budget.answered('a', 422, i * 100)
    }
    expect(budget.take('a', 2_000)).toBe(58)
    expect(budget.take('b', 2_000)).toBe(0) // only the account that failed waits
    expect(budget.take('a', 60_000)).toBe(0)
  })
  it('does not count the relay asking to wait, nor its own errors, and caps writes a minute', () => {
    const budget = new WriteBudget()
    for (let i = 0; i < PERSON_WRITES; i++) {
      expect(budget.take('a', i)).toBe(0)
      budget.answered('a', i % 2 ? 429 : 503, i)
    }
    expect(budget.take('a', PERSON_WRITES)).toBeGreaterThan(0)
  })
})

describe('the publish route', () => {
  beforeEach(() => {
    vi.stubEnv('FOLGALI_DATA_DIR', mkdtempSync(join(tmpdir(), 'folgali-writes-')))
    vi.stubEnv('FOLGALI_SESSION_SECRET', SECRET)
    vi.stubEnv('FOLGALI_ROVEMARK_API', 'https://api.rovemark.co')
    vi.stubEnv('FOLGALI_CLIENT', 'http')
    vi.stubEnv('FOLGALI_RELAY_URL', 'http://127.0.0.1:4700')
    _forget()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('stops carrying the writes of an account after repeated refusals, without calling the relay again', async () => {
    saveSession('sid-1', { pessoa: PERSON, nome: 'Orion', fichas: { at: `rmapp_at_${'a'.repeat(43)}`, rt: `rmapp_rt_${'r'.repeat(43)}` }, venceEm: Date.now() + 10 * 60_000 }, SECRET)
    recordConsent(PERSON)
    const cookie = `${SESSION_COOKIE}=${seal({ sid: 'sid-1' }, SECRET)}`
    let writes = 0
    vi.stubGlobal('fetch', async (url: string) => {
      if (String(url).startsWith('https://api.rovemark.co')) return Response.json({ ok: true, uid: UID, handle: 'orion', adult: true })
      writes++
      return Response.json({ erro: { codigo: 'assinatura_invalida', mensagem: 'x' } }, { status: 422 })
    })
    const object = { v: '0.3', tipo: 'postagem', autor: UID, criadoEm: 1_900_000_000, previo: null, corpo: { texto: 'oi', topicos: [] }, id: `ob_${'I'.repeat(43)}`, assinatura: 'S'.repeat(86) }
    const send = () => publishRoute(new NextRequest('https://folgali.com/api/person/publish', { method: 'POST', body: JSON.stringify({ objeto: object }), headers: { 'content-type': 'application/json', cookie } }))
    for (let i = 0; i < PERSON_FAILURES; i++) expect((await send()).status).toBe(422)
    const r = await send()
    expect(r.status).toBe(429)
    expect((await r.json()).erro).toMatchObject({ codigo: 'limite_de_taxa' })
    expect(writes).toBe(PERSON_FAILURES)
  })
})
