import { expect, test, vi } from 'vitest'
import { HttpClient } from '@/lib/http-client'

test('a coleção ignora o cache interno de perfis e descarta a projeção inválida do relé', async () => {
  const uid = `rvr_${'R'.repeat(22)}`
  const peca = { id: 'qa-fundo', nome: 'Fundo de teste', tipo: 'fundo', raridade: 'comum', equipada: false,
    visual: { imagem: '/colecao/qa-fundo.png' } }
  const buscar = vi.fn()
    .mockResolvedValueOnce(Response.json({ pecas: [peca] }))
    .mockResolvedValueOnce(Response.json({ pecas: [] }))
    .mockResolvedValueOnce(Response.json({ pecas: [{ ...peca, saldo: 72 }] }))
  const cliente = new HttpClient({ base: 'https://rele.exemplo.invalid', cacheMs: 10_000, buscar })
  expect(await cliente.colecao(uid)).toEqual({ pecas: [peca] })
  expect(await cliente.colecao(uid)).toEqual({ pecas: [] })
  expect(await cliente.colecao(uid)).toEqual({ pecas: [] })
  expect(buscar).toHaveBeenCalledTimes(3)
  expect(buscar).toHaveBeenLastCalledWith(`https://rele.exemplo.invalid/v1/rovers/${uid}/colecao`, expect.objectContaining({
    cache: 'no-store', credentials: 'omit',
  }))
})
