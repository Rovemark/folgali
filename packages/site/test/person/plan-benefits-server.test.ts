import { describe, expect, it, vi } from 'vitest'
import { readPlanEntitlement } from '@/lib/folgali/plan-benefits-server'

vi.mock('server-only', () => ({}))
const cfg = { api: 'https://emissor.example.test', segredo: 'fixture', volta: '' }
const access = { pessoa: 'p_fixture', nome: 'Conta Teste', at: 'token-fixture' }

describe('Rovemark grants for the private preview', () => {
  it('reads a matching right freshly every time with the server access', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ ok: true, pessoa: access.pessoa, plano: 'max' }))
      .mockResolvedValueOnce(Response.json({ ok: true, pessoa: access.pessoa, plano: 'plus' }))
    await expect(readPlanEntitlement(access, cfg, fetcher)).resolves.toEqual({ status: 'confirmed', plan: 'max' })
    await expect(readPlanEntitlement(access, cfg, fetcher)).resolves.toEqual({ status: 'confirmed', plan: 'plus' })
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(fetcher).toHaveBeenLastCalledWith(cfg.api + '/api/auth/app/folgali/benefits', expect.objectContaining({
      headers: { authorization: 'Bearer token-fixture', accept: 'application/json' }, cache: 'no-store', redirect: 'error',
    }))
  })

  it.each([401, 403, 404, 503])('handles %i without a paid grant', async (status) => {
    const result = await readPlanEntitlement(access, cfg, vi.fn().mockResolvedValue(Response.json({}, { status })))
    expect(result).toEqual({ status: status === 401 || status === 403 ? 'revoked' : 'unavailable' })
  })

  it('refuses a different person, unknown tier or broken issuer response', async () => {
    for (const body of [
      { ok: true, pessoa: 'p_other', plano: 'max' },
      { ok: true, pessoa: access.pessoa, plano: 'pessoal' },
      { plano: 'max' },
    ]) {
      await expect(readPlanEntitlement(access, cfg, vi.fn().mockResolvedValue(Response.json(body)))).resolves.toEqual({ status: 'unavailable' })
    }
    await expect(readPlanEntitlement(access, cfg, vi.fn().mockRejectedValue(Error('offline')))).resolves.toEqual({ status: 'unavailable' })
  })
})
