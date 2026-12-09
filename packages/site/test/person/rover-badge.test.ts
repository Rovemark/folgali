import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/rover/selo/[uid]/route'
import { GET as getVerified } from '@/app/api/rover/verificado/[uid]/route'
import { publicRoverBadge, publicRoverVerified } from '@/lib/folgali/rover-badge'
import { recordConsent, saveSession, readSession, setHangarRovers, setRoverBadgePreference, unlink, _forget } from '@/lib/folgali/vault'

const { accessForSession, readPlanEntitlement, fetchRelay } = vi.hoisted(() => ({
  accessForSession: vi.fn(), readPlanEntitlement: vi.fn(), fetchRelay: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/folgali/issuers', () => ({ issuersReady: () => ({ login: { api: 'http://127.0.0.1:9922' }, relay: 'http://127.0.0.1:9911' }) }))
vi.mock('@/lib/folgali/session', () => ({ accessForSession }))
vi.mock('@/lib/folgali/plan-benefits-server', () => ({ readPlanEntitlement }))

const uid = 'rvr_' + 'r'.repeat(22)
const rover = { uid, handle: 'pipa.qa', name: 'Pipa' }
const view = { uid, handle: rover.handle, especie: 'rover', listado: true, grafo: 'publico', chave: 'key-fixture', emissor: 'issuer-fixture' }
const first = { id: 'p_owner_fixture_a', sid: 'sid-a' }
const second = { id: 'p_owner_fixture_b', sid: 'sid-b' }
const preference = (owner: typeof first, show = true) => setRoverBadgePreference(uid, owner.id, owner.sid, show)
let dir: string

beforeEach(() => {
  vi.resetAllMocks()
  dir = mkdtempSync(join(tmpdir(), 'folgali-badge-qa-'))
  vi.stubEnv('FOLGALI_DATA_DIR', dir)
  vi.stubEnv('FOLGALI_PUBLIC_ROVER_BADGE', 'sim')
  vi.stubGlobal('fetch', fetchRelay)
  for (const owner of [first, second]) {
    recordConsent(owner.id)
    saveSession(owner.sid, { pessoa: owner.id, nome: 'Conta sintética', fichas: { at: 'fixture-at', rt: 'fixture-rt' }, venceEm: Date.now() + 900_000 }, 'fixture secret')
  }
  setHangarRovers(first.id, [rover])
  fetchRelay.mockImplementation(async () => Response.json(view))
  accessForSession.mockImplementation(async (sid: string) => {
    const session = readSession(sid)
    return session ? { pessoa: session.pessoa, at: 'fixture-at' } : null
  })
  readPlanEntitlement.mockResolvedValue({ status: 'confirmed', plan: 'plus' })
})
afterEach(() => {
  _forget()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  rmSync(dir, { recursive: true, force: true })
})

it('starts hidden and publishes only the opted-in current badge without cookies, owner fields or cache', async () => {
  expect(await publicRoverBadge(uid)).toBeNull()
  expect(fetchRelay).not.toHaveBeenCalled()
  expect(preference(second)).toBe(false)
  expect(preference(first)).toBe(true)
  const res = await GET(new Request('https://fixture.test/api/rover/selo/' + uid), { params: Promise.resolve({ uid }) })
  expect(res.headers.get('cache-control')).toBe('no-store')
  expect(await res.json()).toEqual({ selo: 'Plus' })
  readPlanEntitlement.mockResolvedValueOnce({ status: 'confirmed', plan: 'max' })
  expect(await publicRoverBadge(uid)).toBe('Max')
  for (const deny of [{ status: 'confirmed', plan: 'gratis' }, { status: 'revoked' }, { status: 'unavailable' }]) {
    readPlanEntitlement.mockResolvedValueOnce(deny)
    expect(await publicRoverBadge(uid)).toBeNull()
  }
  expect(preference(first, false)).toBe(true)
  expect(await publicRoverBadge(uid)).toBeNull()
  expect(preference(first)).toBe(true)
  vi.stubEnv('FOLGALI_PUBLIC_ROVER_BADGE', '')
  expect(await publicRoverBadge(uid)).toBeNull()
})

it('requires the Collection public-profile gates again before serving a badge', async () => {
  expect(preference(first)).toBe(true)
  for (const change of [{ grafo: 'privado' }, { listado: false }, { especie: 'pessoa' }, { especie: 'agente' }]) {
    fetchRelay.mockResolvedValueOnce(Response.json({ ...view, ...change }))
    expect(await publicRoverBadge(uid)).toBeNull()
  }
  fetchRelay.mockResolvedValueOnce(Response.json(view)).mockResolvedValueOnce(Response.json({ ...view, chave: 'other' }))
  expect(await publicRoverBadge(uid)).toBeNull()
  readPlanEntitlement.mockImplementationOnce(async () => {
    unlink(first.id, 'rover', uid)
    return { status: 'confirmed', plan: 'pro' }
  })
  expect(await publicRoverBadge(uid)).toBeNull()
})

it('does not transfer the old holder preference and detects revocation or subject mismatch', async () => {
  expect(preference(first)).toBe(true)
  setHangarRovers(second.id, [rover])
  expect(await publicRoverBadge(uid)).toBeNull()
  expect(preference(second)).toBe(false)
  setHangarRovers(first.id, [])
  expect(await publicRoverBadge(uid)).toBeNull()
  expect(preference(second)).toBe(true)
  accessForSession.mockResolvedValueOnce({ pessoa: first.id, at: 'fixture-wrong-subject' })
  expect(await publicRoverBadge(uid)).toBeNull()
  accessForSession.mockResolvedValueOnce(null)
  expect(await publicRoverBadge(uid)).toBeNull()
  expect(await publicRoverBadge(uid)).toBe('Plus')
})

it('shows Verificado only for the live bound holder and returns no owner data to the visitor', async () => {
  expect(await publicRoverVerified(uid)).toBe(false)
  expect(preference(first)).toBe(true)
  fetchRelay.mockImplementation(async (url: string, options: RequestInit) => {
    if (url.endsWith('/verification')) {
      expect(options.cache).toBe('no-store')
      expect(JSON.parse(String(options.body))).toEqual({ uid, handle: rover.handle, chave: view.chave, emissor: view.emissor })
      return Response.json({ ok: true, pessoa: first.id, verificado: true })
    }
    return Response.json(view)
  })
  const res = await getVerified(new Request('https://fixture.test'), { params: Promise.resolve({ uid }) })
  expect(res.headers.get('cache-control')).toBe('no-store')
  expect(await res.json()).toEqual({ verificado: true })
  fetchRelay.mockResolvedValueOnce(Response.json(view))
    .mockResolvedValueOnce(Response.json({ ok: true, pessoa: second.id, verificado: true }))
  expect(await publicRoverVerified(uid)).toBe(false)
  fetchRelay.mockResolvedValueOnce(Response.json(view)).mockResolvedValueOnce(Response.json({}, { status: 401 }))
  expect(await publicRoverVerified(uid)).toBe(false)
  fetchRelay.mockResolvedValueOnce(Response.json(view))
    .mockResolvedValueOnce(Response.json({ ok: true, pessoa: first.id, verificado: true }))
    .mockResolvedValueOnce(Response.json({ ...view, chave: 'new-key' }))
  expect(await publicRoverVerified(uid)).toBe(false)
  setHangarRovers(second.id, [rover])
  expect(await publicRoverVerified(uid)).toBe(false)
})
