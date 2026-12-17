import { afterEach, expect, it, vi } from 'vitest'
import { HttpClient } from '@/lib/http-client'
import { demoId } from '@/lib/domain/ids'

const options = { base: 'https://relay.test', cacheMs: 10_000 }
const uid = demoId('rvr', 'orion')
const profile = (nome = 'Orion') => Response.json({ uid, handle: 'orion', nome })
const failure = (status: number) => new Response(null, { status })

afterEach(() => vi.useRealTimers())

it('shares one identical public miss and refresh, and never refreshes the age of a fallback', async () => {
  vi.useFakeTimers()
  const send = vi.fn(async () => profile())
  const client = new HttpClient({ ...options, buscar: send })
  const batch = () => Promise.all(Array.from({ length: 40 }, () => client.getRover(uid)))
  expect(await batch()).toHaveLength(40)
  await client.getRover(uid)
  expect(send).toHaveBeenCalledTimes(1)
  send.mockResolvedValueOnce(failure(429)).mockResolvedValueOnce(failure(502)).mockRejectedValueOnce(new DOMException('Late', 'TimeoutError'))
  vi.advanceTimersByTime(10_000)
  expect((await batch()).every(r => r.nome === 'Orion')).toBe(true)
  expect(send).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(50_000)
  expect((await client.getRover(uid)).nome).toBe('Orion')
  expect((await client.getRover(uid)).nome).toBe('Orion')
  vi.advanceTimersByTime(1)
  send.mockResolvedValueOnce(failure(503))
  await expect(client.getRover(uid)).rejects.toMatchObject({ codigo: 'indisponivel' })
  await client.getRover(uid)
  expect(send).toHaveBeenCalledTimes(6)
})

it.each([401, 403, 404, 410])('invalidates on %i, even when the next refresh fails temporarily', async status => {
  vi.useFakeTimers()
  const send = vi.fn(async () => profile())
  const client = new HttpClient({ ...options, buscar: send })
  await client.getRover(uid)
  vi.advanceTimersByTime(10_001)
  send.mockResolvedValueOnce(failure(status)).mockResolvedValueOnce(failure(503))
  await expect(client.getRover(uid)).rejects.toThrow()
  await expect(client.getRover(uid)).rejects.toThrow()
})

it('a publication discards pending results and an earlier live portrait is never reused', async () => {
  const send = vi.fn(async () => profile())
  const first = Promise.withResolvers<Response>()
  send.mockReturnValueOnce(first.promise)
  const client = new HttpClient({ ...options, buscar: send })
  const pending = client.getRover(uid)
  client.esquecerCache()
  await client.getRover(uid)
  first.resolve(profile('Old'))
  await pending
  expect((await client.getRover(uid)).nome).toBe('Orion')
  client.esquecerCache()
  const live = profile()
  live.headers.set('x-folgali-retrato-vigente', '1')
  send.mockResolvedValueOnce(live).mockResolvedValueOnce(failure(429))
  await client.getRover(uid)
  await expect(client.getRover(uid)).rejects.toMatchObject({ codigo: 'limite' })
})

class Reader extends HttpClient {
  read(path: string) { return this.ler(path, 'opcional') }
}

it('two people and a visitor reading the same path never receive each other’s answer, including on failure', async () => {
  const path = '/v1/rovers/' + uid + '/pagina'
  const credential = vi.fn<() => Promise<string | null>>().mockResolvedValue(null)
  const send = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) =>
    Response.json({ viewer: new Headers(init?.headers).get('authorization') }))
  const client = new Reader({ ...options, buscar: send, credencial: credential })
  credential.mockResolvedValueOnce('first').mockResolvedValueOnce('second')
  expect(await Promise.all([client.read(path), client.read(path), client.read(path)])).toEqual([
    { viewer: 'first' }, { viewer: 'second' }, { viewer: null },
  ])
  credential.mockResolvedValueOnce('second').mockResolvedValueOnce('first')
  send.mockResolvedValueOnce(failure(503))
  await expect(client.read(path)).rejects.toThrow()
  expect(await client.read(path)).toEqual({ viewer: 'first' })
  expect(await client.read(path)).toEqual({ viewer: null })
  expect(send).toHaveBeenCalledTimes(5)
})

it('never shares or serves stale community data, even for concurrent anonymous visitors', async () => {
  const send = vi.fn(async () => Response.json({ visible: true }))
  const client = new Reader({ ...options, buscar: send })
  for (const path of ['/v1/comunidades', '/v1/topicos/a/respostas', '/v1/objetos/a', '/v1/rovers/' + uid + '/comunidades?antes=1', '/v1/busca?q=a', '/v1/eventos']) {
    send.mockResolvedValueOnce(Response.json({ visible: true })).mockResolvedValueOnce(failure(404))
    const reads = await Promise.allSettled([client.read(path), client.read(path)])
    expect(reads.map(r => r.status)).toEqual(['fulfilled', 'rejected'])
    send.mockResolvedValueOnce(failure(429))
    await expect(client.read(path)).rejects.toThrow()
  }
})
