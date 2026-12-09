import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { roverGallery } from '@/lib/folgali/rover-gallery'

const { accessFromRequest, consentOf, hangarRoversOwnedBy, personFromRovemark, readPlanEntitlement, fetchRelay } = vi.hoisted(() => ({
  accessFromRequest: vi.fn(), consentOf: vi.fn(), hangarRoversOwnedBy: vi.fn(),
  personFromRovemark: vi.fn(), readPlanEntitlement: vi.fn(), fetchRelay: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/folgali/session', () => ({ accessFromRequest }))
vi.mock('@/lib/folgali/vault', () => ({ consentOf, hangarRoversOwnedBy }))
vi.mock('@/lib/folgali/plan-benefits-server', () => ({ readPlanEntitlement }))
vi.mock('@/lib/site', () => ({ urlBase: () => 'https://folgali.fixture.test' }))
vi.mock('@/lib/folgali/issuers', () => ({
  issuersReady: () => ({ login: {}, relay: 'http://127.0.0.1:9123' }),
  personFromRovemark,
  failureBody: ({ code }: { code: string }) => ({ erro: { codigo: code } }),
  IssuerFailure: class IssuerFailure extends Error {},
}))

const uid = 'rvr_' + 'p'.repeat(22)
const hash = '0'.repeat(64)
const token = 'g'.repeat(48)
const person = { pessoa: 'p_fixture_gallery', at: 'synthetic-account-access' }
const req = (method = 'GET', init?: ConstructorParameters<typeof NextRequest>[1]) =>
  new NextRequest('https://folgali.fixture.test/api/rover/galeria/' + uid, { ...init, method })

describe('Folgali rover gallery bridge', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal('fetch', fetchRelay)
    vi.stubEnv('FOLGALI_PRIVATE_ROVER_GALLERY', 'sim')
    vi.stubEnv('FOLGALI_ROVER_GALLERY_TOKEN', token)
    accessFromRequest.mockResolvedValue(person)
    consentOf.mockReturnValue({})
    hangarRoversOwnedBy.mockReturnValue([{ id: uid }])
    personFromRovemark.mockResolvedValue({ adult: true })
    readPlanEntitlement.mockResolvedValue({ status: 'confirmed', plan: 'plus' })
    fetchRelay.mockImplementation(async () => Response.json({ fotos: [], usadas: 0, antes: null }))
  })
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

  it('requires the private flag, current consent and a unique Hangar link before consulting Rovemark', async () => {
    vi.stubEnv('FOLGALI_PRIVATE_ROVER_GALLERY', '')
    expect((await roverGallery(req(), uid, undefined, 'list')).status).toBe(404)
    vi.stubEnv('FOLGALI_PRIVATE_ROVER_GALLERY', 'sim')
    consentOf.mockReturnValueOnce(null)
    expect((await roverGallery(req(), uid, undefined, 'list')).status).toBe(404)
    hangarRoversOwnedBy.mockReturnValueOnce([])
    expect((await roverGallery(req(), uid, undefined, 'list')).status).toBe(404)
    expect(personFromRovemark).not.toHaveBeenCalled()
    expect(fetchRelay).not.toHaveBeenCalled()
  })

  it('blocks an unknown age, missing plan and unexpected origin only for a write', async () => {
    const upload = () => req('PUT', { body: new Uint8Array([1, 2]) })
    personFromRovemark.mockResolvedValueOnce({ adult: null })
    expect((await roverGallery(upload(), uid, undefined, 'put')).status).toBe(403)
    readPlanEntitlement.mockResolvedValueOnce({ status: 'unavailable' })
    expect((await roverGallery(upload(), uid, undefined, 'put')).status).toBe(503)
    expect((await roverGallery(req('PUT', { headers: { origin: 'https://other.fixture.test' } }), uid, undefined, 'put')).status).toBe(404)
    expect(fetchRelay).not.toHaveBeenCalled()
    expect((await roverGallery(req('DELETE'), uid, hash, 'remove')).status).toBe(200)
  })

  it('binds the server limit to the account and only forwards the derived owner and scoped service credential', async () => {
    const put = req('PUT', { body: new Uint8Array([1, 2]), headers: {
      'x-folgali-galeria-cota': 'ilimitado', 'x-folgali-galeria-titular': 'client-owner',
    } })
    expect((await roverGallery(put, uid, undefined, 'put')).status).toBe(200)
    const [url, request] = fetchRelay.mock.calls[0]
    expect(url).toBe('http://127.0.0.1:9123/interno/folgali/galeria/' + uid)
    expect(request.headers).toMatchObject({ authorization: 'Bearer ' + token, 'x-folgali-galeria-cota': '30' })
    expect(request.headers['x-folgali-galeria-titular']).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(JSON.stringify(request)).not.toContain(person.at)
    expect(JSON.stringify(request)).not.toContain(person.pessoa)
    hangarRoversOwnedBy.mockReturnValueOnce([{ id: uid }]).mockReturnValueOnce([])
    expect((await roverGallery(req(), uid, hash, 'show')).status).toBe(404)
    expect(fetchRelay).toHaveBeenCalledTimes(1)
  })
})
