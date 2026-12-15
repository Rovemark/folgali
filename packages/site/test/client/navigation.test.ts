import { NextRequest } from 'next/server'
import { afterEach, expect, it, vi } from 'vitest'
import { proxy } from '@/proxy'
import { navigationFetch, ReadBudget } from '@/lib/social/http/navigation'
import { readRetrySeconds } from '@/lib/social/http/errors'
import { HttpClient } from '@/lib/http-client'

vi.mock('server-only', () => ({}))

const base = 'https://relay.test'
const topic = 'ob_' + 'a'.repeat(43)
const get = { method: 'GET', headers: { accept: 'application/json' } }
const limited = (seconds: number) => new Response(null, { status: 429, headers: { 'Retry-After': String(seconds) } })

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('skips speculative visibility checks, but checks a real navigation even with RSC headers', async () => {
  vi.stubEnv('FOLGALI_CLIENT', 'http')
  vi.stubEnv('FOLGALI_RELAY_URL', base)
  const send = vi.fn(async () => new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', send)
  const url = 'https://site.test/pt/t/' + topic
  for (const [name, value] of [['next-router-prefetch', '1'], ['purpose', 'prefetch'], ['sec-purpose', 'prefetch']]) {
    const response = await proxy(new NextRequest(url, { headers: { rsc: '1', [name]: value } }))
    expect(response.status).toBe(204)
    expect(response.headers.get('cache-control')).toContain('no-store')
  }
  expect(send).not.toHaveBeenCalled()
  expect((await proxy(new NextRequest(url, { headers: { rsc: '1' } }))).status).toBe(404)
  expect(send).toHaveBeenCalledTimes(1)
})

it('paces 50 consecutive page loads within the default relay burst, keeping room for visibility probes', () => {
  const budget = new ReadBudget()
  let now = 0, last = 0, tokens = 40
  const spend = (at: number) => {
    tokens = Math.min(40, tokens + (at - last) * 8 / 1000) - 1
    last = at
    expect(tokens).toBeGreaterThanOrEqual(0)
  }
  for (let page = 0; page < 50; page++) {
    spend(now)
    const waits = Array.from({ length: 10 }, () => budget.reserve(now))
    expect(waits).not.toContain(null)
    for (const wait of waits) spend(now + Number(wait))
    now = last + 250
  }
})

it('bounds the backlog, then recovers without retaining rejected work', () => {
  const budget = new ReadBudget()
  const delays = Array.from({ length: 100 }, () => budget.reserve(0))
  expect(delays.filter((d) => d === 0)).toHaveLength(24)
  expect(delays.filter((d) => d === null)).toHaveLength(56)
  expect(budget.reserve(8000)).toBe(0)
})

it('waits once for a short 429, never repeats writes or holds a long refusal', async () => {
  vi.useFakeTimers()
  const send = vi.fn(async () => limited(1))
  vi.stubGlobal('fetch', send)
  const pending = navigationFetch(base, get)
  await vi.advanceTimersByTimeAsync(999)
  expect(send).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(202)
  expect((await pending).status).toBe(429)
  expect(send).toHaveBeenCalledTimes(2)
  for (const method of ['POST', 'DELETE', 'PUT']) {
    expect((await navigationFetch(base, { ...get, method })).status).toBe(429)
  }
  send.mockResolvedValueOnce(limited(60))
  expect((await navigationFetch(base, get)).status).toBe(429)
  expect(send).toHaveBeenCalledTimes(6)
})

it('preserves the wait for the screen and never caches a failed read', async () => {
  const send = vi.fn(async () => limited(7))
  const client = new HttpClient({ base, buscar: send, cacheMs: 10000 })
  await expect(client.getRover('pipa')).rejects.toMatchObject({ codigo: 'limite', retryAfterS: 7 })
  await expect(client.getRover('pipa')).rejects.toMatchObject({ retryAfterS: 7 })
  expect(send).toHaveBeenCalledTimes(2)
  const missing = new Response(null, { status: 429 })
  expect(readRetrySeconds(missing, { erro: { retryAfterS: 5 } })).toBe(5)
  expect(readRetrySeconds(missing, {})).toBe(3)
  expect(readRetrySeconds(new Response(), {})).toBeUndefined()
})
