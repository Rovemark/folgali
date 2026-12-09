import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const issuer = vi.hoisted(() => ({ read: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/folgali/issuers', async (original) => ({
  ...await original<typeof import('@/lib/folgali/issuers')>(),
  issuersReady: () => ({ relay: 'http://127.0.0.1:4747' }),
  knownUid: () => `rvr_${'A'.repeat(22)}`,
  readOnRelay: issuer.read,
}))

import { POST } from '@/app/api/person/read/render/route'
import { seal, SESSION_COOKIE } from '@/lib/folgali/login'
import { _forget, deleteSession, renderReadsOf, saveSession } from '@/lib/folgali/vault'

const PERSON = 'p_teste'
const SESSION = 'sessao-sintetica'
const SECRET = 'segredo exclusivo do teste para a sessão'
const UID = `rvr_${'A'.repeat(22)}`
const OTHER = `rvr_${'B'.repeat(22)}`
const COMMUNITY = `/v1/comunidades/ob_${'C'.repeat(43)}`
const TOPIC = `/v1/topicos/ob_${'D'.repeat(43)}`
const NOW = 1_900_000_000
const SIG = 'a'.repeat(86)
let dir: string

const request = (u = UID, paths = [COMMUNITY], signedIn = true) => new NextRequest('https://folgali.com/api/person/read/render', {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    ...(signedIn ? { cookie: `${SESSION_COOKIE}=${seal({ sid: SESSION }, SECRET)}` } : {}),
  },
  body: JSON.stringify({ u, r: paths.map((p) => [p, NOW, SIG]) }),
})

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW * 1000)
  dir = mkdtempSync(join(tmpdir(), 'folgali-render-read-'))
  vi.stubEnv('FOLGALI_DATA_DIR', dir)
  vi.stubEnv('FOLGALI_SESSION_SECRET', SECRET)
  _forget()
  issuer.read.mockReset()
  saveSession(SESSION, { pessoa: PERSON, nome: 'Teste', fichas: { at: 'at', rt: 'rt' }, venceEm: Date.now() + 600_000 }, SECRET)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  _forget()
})

describe('render reads over the existing session', () => {
  it('seals only the checked exact reads for the current session and returns no relay content', async () => {
    issuer.read.mockResolvedValue({ status: 200, json: { nome: 'texto de teste privado' } })
    const r = await POST(request())
    expect(r.status).toBe(200)
    expect(r.headers.get('set-cookie')).toBeNull()
    expect(r.headers.get('cache-control')).toBe('no-store')
    expect(await r.json()).toEqual({ refresh: true })
    expect(issuer.read).toHaveBeenCalledExactlyOnceWith('http://127.0.0.1:4747', COMMUNITY, `Rover-Assinatura uid=${UID}, t=${NOW}, a=${SIG}`)
    const raw = readFileSync(join(dir, 'cofre.json'), 'utf8')
    expect(raw).not.toContain(COMMUNITY)
    expect(raw).not.toContain(SIG)
    expect(raw).not.toContain('texto de teste privado')
    expect(renderReadsOf(SESSION, PERSON, SECRET, NOW)).toMatchObject([{ path: COMMUNITY, until: NOW + 100 }])
    expect(renderReadsOf(SESSION, PERSON, SECRET, NOW + 100)).toEqual([])
    expect(renderReadsOf('outra-sessao', PERSON, SECRET, NOW)).toEqual([])
    expect(renderReadsOf(SESSION, 'outra-pessoa', SECRET, NOW)).toEqual([])
  })

  it('refuses anonymous sessions, other signers and another person’s own lists before calling the relay', async () => {
    expect((await POST(request(UID, [COMMUNITY], false))).status).toBe(401)
    expect((await POST(request(OTHER))).status).toBe(403)
    expect((await POST(request(UID, [`/v1/rovers/${OTHER}/comunidades`]))).status).toBe(403)
    expect((await POST(request(UID, ['/v1/inicio']))).status).toBe(400)
    expect(issuer.read).not.toHaveBeenCalled()
  })

  it('a relay 404 records a short attempt without a credential and does not request a reload', async () => {
    issuer.read.mockResolvedValue({ status: 404, json: {} })
    const r = await POST(request())
    expect(await r.json()).toEqual({ refresh: false })
    expect(renderReadsOf(SESSION, PERSON, SECRET, NOW)).toEqual([{ path: COMMUNITY, until: NOW + 10 }])
    expect(renderReadsOf(SESSION, PERSON, SECRET, NOW + 10)).toEqual([])
  })

  it('stops the batch at 429 and leaves the reads eligible for a future attempt', async () => {
    issuer.read.mockResolvedValue({ status: 429, json: {} })
    expect((await POST(request(UID, [COMMUNITY, TOPIC]))).status).toBe(429)
    expect(issuer.read).toHaveBeenCalledTimes(1)
    expect(renderReadsOf(SESSION, PERSON, SECRET, NOW)).toEqual([])
  })

  it('a session deleted during verification cannot be recreated by the late relay response', async () => {
    issuer.read.mockImplementation(async () => {
      deleteSession(SESSION)
      return { status: 200, json: {} }
    })
    expect((await POST(request())).status).toBe(401)
    expect(renderReadsOf(SESSION, PERSON, SECRET, NOW)).toEqual([])
  })
})
