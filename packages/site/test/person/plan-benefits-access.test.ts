import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { currentAccess, consentOf, notFound, readPlanEntitlement } = vi.hoisted(() => ({
  currentAccess: vi.fn<() => Promise<{ pessoa: string; nome: string; at: string } | null>>(),
  consentOf: vi.fn<(id: string) => object | null>(),
  notFound: vi.fn((): never => { throw Error('not found') }),
  readPlanEntitlement: vi.fn(),
}))
vi.mock('next/navigation', () => ({ notFound }))
vi.mock('@/lib/folgali/session', () => ({ currentAccess }))
vi.mock('@/lib/folgali/vault', () => ({ consentOf }))
vi.mock('@/lib/folgali/plan-benefits-server', () => ({ readPlanEntitlement }))
vi.mock('@/lib/folgali/rover-gallery', () => ({ galleryEnabled: () => false }))
vi.mock('@/lib/folgali/rover-badge', () => ({ roverBadgeEnabled: () => false }))

import BenefitsPreview from '@/app/[lang]/configuracoes/beneficios/page'

const props = { params: Promise.resolve({ lang: 'pt' }), searchParams: Promise.resolve({ plano: 'max' }) }

describe('access to the comparison', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    currentAccess.mockResolvedValue({ pessoa: 'synthetic', nome: 'Pessoa de teste', at: 'synthetic-token' })
    consentOf.mockReturnValue({})
    readPlanEntitlement.mockResolvedValue({ status: 'confirmed', plan: 'plus' })
  })
  afterEach(() => vi.unstubAllEnvs())

  it('does not consult the account when the preview is disabled', async () => {
    vi.stubEnv('FOLGALI_PRIVATE_PLAN_PREVIEW', '')
    await expect(BenefitsPreview(props)).rejects.toThrow('not found')
    expect(currentAccess).not.toHaveBeenCalled()
  })

  it('requires a valid session and current acceptance even when a plan is in the URL', async () => {
    vi.stubEnv('FOLGALI_PRIVATE_PLAN_PREVIEW', 'sim')
    currentAccess.mockResolvedValueOnce(null)
    await expect(BenefitsPreview(props)).rejects.toThrow('not found')
    expect(consentOf).not.toHaveBeenCalled()
    consentOf.mockReturnValueOnce(null)
    await expect(BenefitsPreview(props)).rejects.toThrow('not found')
    expect(consentOf).toHaveBeenCalledWith('synthetic')
    expect(readPlanEntitlement).not.toHaveBeenCalled()
    await expect(BenefitsPreview(props)).resolves.toMatchObject({ type: 'article' })
  })

  it('stops rendering the private preview if Rovemark revokes the access', async () => {
    vi.stubEnv('FOLGALI_PRIVATE_PLAN_PREVIEW', 'sim')
    readPlanEntitlement.mockResolvedValueOnce({ status: 'revoked' })
    await expect(BenefitsPreview(props)).rejects.toThrow('not found')
  })
})
