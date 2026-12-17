import { NextRequest } from 'next/server'
import { afterEach, expect, it, vi } from 'vitest'
import { proxy } from '@/proxy'
import { PageBudget } from '@/lib/seo/page-budget'
import { CrawlBudget } from '@/lib/seo/crawl-budget'
import { navigationFetch } from '@/lib/social/http/navigation'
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

it('bounds crawling without queuing 50 interactive visitors behind one another', async () => {
  const budget = new CrawlBudget()
  for (let i = 0; i < 3; i++) expect(budget.waitSeconds('ExampleBot', 0)).toBe(0)
  expect(budget.waitSeconds('Crawler', 0)).toBe(3)
  expect(budget.waitSeconds('Spider', 2000)).toBe(1)
  const send = vi.fn(async () => new Response(null, { status: 200 }))
  vi.stubGlobal('fetch', send)
  const responses = await Promise.all(Array.from({ length: 50 }, async () => {
    expect(budget.waitSeconds('Mozilla/5.0 Chrome', 2000)).toBe(0)
    return navigationFetch(base, get)
  }))
  expect(responses.every((r) => r.status === 200)).toBe(true)
  expect(send).toHaveBeenCalledTimes(50)
  expect(budget.waitSeconds('Crawler', 3000)).toBe(0)
})

it('refuses the fourth crawler page before the relay without blocking a browser', async () => {
  const url = 'https://site.test/pt/linha'
  const crawl = () => proxy(new NextRequest(url, { headers: { 'user-agent': 'ExampleBot' } }))
  for (let i = 0; i < 3; i++) expect((await crawl()).status).toBe(200)
  const limited = await crawl()
  expect(limited.status).toBe(429)
  expect(limited.headers.get('retry-after')).toBe('3')
  expect((await proxy(new NextRequest(url))).status).toBe(200)
})

it('bounds retries for a short 429, never repeats writes or holds a long refusal', async () => {
  vi.useFakeTimers()
  const send = vi.fn(async () => limited(1))
  vi.stubGlobal('fetch', send)
  const pending = navigationFetch(base, get)
  await vi.advanceTimersByTimeAsync(999)
  expect(send).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1650)
  expect((await pending).status).toBe(429)
  expect(send).toHaveBeenCalledTimes(3)
  for (const method of ['POST', 'DELETE', 'PUT']) {
    expect((await navigationFetch(base, { ...get, method })).status).toBe(429)
  }
  send.mockResolvedValueOnce(limited(60))
  expect((await navigationFetch(base, get)).status).toBe(429)
  expect(send).toHaveBeenCalledTimes(7)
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

it('limits page reads by Cloudflare visitor before probing the relay, and keeps the crawler budget', async () => {
  vi.useFakeTimers()
  vi.stubEnv('FOLGALI_CLIENT', 'http')
  vi.stubEnv('FOLGALI_RELAY_URL', base)
  const send = vi.fn(async () => new Response(null))
  vi.stubGlobal('fetch', send)
  const visit = (path: string, visitor = 'visitor-one', method = 'GET') => proxy(new NextRequest('https://site.test' + path, {
    method, headers: { 'cf-connecting-ip': visitor, 'user-agent': 'Mozilla/5.0' },
  }))
  for (let i = 0; i < 120; i++) expect((await visit('/pt/linha')).status).toBe(200)
  const response = await visit('/pt/t/' + topic, 'visitor-one', 'HEAD')
  expect(response.status).toBe(429)
  expect(response.headers.get('retry-after')).toBe('1')
  expect(response.headers.get('cache-control')).toContain('no-store')
  expect(send).not.toHaveBeenCalled()
  for (const path of ['/_next/static/app.js', '/styles.css', '/marca/logo.png', '/robots.txt', '/saude', '/api/person/read', '/midia/image']) {
    expect((await visit(path)).status).not.toBe(429)
  }
  expect((await visit('/pt/linha', 'visitor-one', 'POST')).status).toBe(200)
  expect((await visit('/pt/linha', 'visitor-two')).status).toBe(200)
  vi.advanceTimersByTime(1000)
  for (let i = 0; i < 12; i++) expect((await visit('/pt/linha')).status).toBe(200)
  expect((await visit('/pt/linha')).status).toBe(429)
  for (let i = 0; i < 130; i++) expect((await proxy(new NextRequest('https://site.test/pt/linha'))).status).toBe(200)
  vi.advanceTimersByTime(60_000) // the crawler budget is shared by the whole process: let the earlier tests' slots pass
  const crawler = () => proxy(new NextRequest('https://site.test/pt/linha', { headers: { 'cf-connecting-ip': 'crawler', 'user-agent': 'ExampleBot' } }))
  const statuses = []
  for (let i = 0; i < 4; i++) statuses.push((await crawler()).status)
  expect(statuses).toEqual([200, 200, 200, 429])
})

it('evicts the oldest visitor at the memory bound', () => {
  const budget = new PageBudget()
  for (let i = 0; i < 120; i++) budget.waitSeconds('first', 0)
  expect(budget.waitSeconds('first', 0)).toBe(1)
  for (let i = 0; i < 10_000; i++) budget.waitSeconds(String(i), 0)
  expect(budget.waitSeconds('first', 0)).toBe(0)
})
