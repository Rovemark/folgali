import { expect, it, vi } from 'vitest'
import { HttpClient } from '@/lib/http-client'
import { isSignable } from '@/lib/person/signable'
import { newestId } from '@/lib/domain/newest'

const base = 'https://relay.invalid'
it('loads discovery in one request and refuses a forged cursor', async () => {
  const buscar = vi.fn(async () => Response.json({ itens: [], proximo: null }))
  await new HttpClient({ base, buscar }).feed(false, '1&uid=other')
  expect(buscar).toHaveBeenCalledTimes(1)
  expect(buscar).toHaveBeenCalledWith(base + '/v1/linha/para-voce', expect.anything())
  expect(isSignable('/v1/linha/seguindo?antes=1&uid=other')).toBe(false)
})

it('only requests following with the device signature for that page', async () => {
  const buscar = vi.fn(async () => Response.json({ itens: [], proximo: null }))
  const note = vi.fn()
  const path = '/v1/linha/seguindo?antes=32'
  await expect(new HttpClient({ base, buscar, semCredencial: note }).feed(true, '32')).rejects.toMatchObject({ codigo: 'proibido' })
  expect(note).toHaveBeenCalledWith(path, false)
  expect(buscar).not.toHaveBeenCalled()
  expect(isSignable(path)).toBe(true)
  const credencial = vi.fn(async () => 'signed')
  await new HttpClient({ base, buscar, credencial }).feed(true, '32')
  expect(credencial).toHaveBeenCalledWith('GET', path)
  expect(buscar).toHaveBeenCalledTimes(1)
})

it('keeps page updates on the line, with the page name, and finds the newest item of a ranked line', async () => {
  const ob = (c: string) => 'ob_' + c.repeat(43)
  const autor = { uid: 'rvr_' + 'a'.repeat(22), handle: 'rover.orion', nome: 'Orion' }
  const item = (id: string, tipo: string, criadoEm: number, corpo: Record<string, unknown>) => ({
    envelope: { objeto: { id, tipo, autor: autor.uid, criadoEm, corpo } }, autor, contagens: { respostas: 0, reacoes: {} },
    pagina: tipo === 'pagina-publicar' ? { id: ob('p'), nome: 'Receitas' } : null,
  })
  const buscar = vi.fn(async () => Response.json({ proximo: 7, itens: [
    item(ob('m'), 'postagem', 1_800_000_000, { texto: 'Bom dia', topicos: [] }),
    item(ob('u'), 'pagina-publicar', 1_800_000_060, { pagina: ob('p'), texto: 'Bolo de fubá', tags: [] }),
  ] }))
  const page = await new HttpClient({ base, buscar }).feed(false)
  expect(page.proximo).toBe('7')
  expect(page.itens[0]).toMatchObject({ tipo: 'postagem', postagem: { texto: 'Bom dia' } })
  expect(page.itens[1]).toMatchObject({ tipo: 'atualizacao', atualizacao: { pageName: 'Receitas', texto: 'Bolo de fubá' } })
  expect(newestId(page.itens)).toBe(ob('u'))
})
