import { expect, test, vi } from 'vitest'
import { GET } from '@/app/api/rover/colecao/[uid]/route'

const { colecao } = vi.hoisted(() => ({ colecao: vi.fn() }))
vi.mock('@/lib/get-network', () => ({ getNetwork: () => ({ cliente: { modo: 'http', colecao } }) }))

test('o cliente HTTP compartilhado entre o perfil e a rota pode vir de módulos distintos', async () => {
  const uid = 'rvr_' + 'R'.repeat(22)
  const pecas = [{ id: 'qa-pin' }]
  colecao.mockResolvedValueOnce({ pecas }).mockResolvedValueOnce({ pecas: [] })
  const req = new Request('http://localhost/api/rover/colecao/' + uid)
  for (const esperado of [pecas, []]) {
    const r = await GET(req, { params: Promise.resolve({ uid }) })
    expect(r.status).toBe(200)
    expect(r.headers.get('cache-control')).toBe('no-store')
    expect(await r.json()).toEqual({ pecas: esperado })
  }
})
