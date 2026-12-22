// The live part of the indexable home (the posts of the clotheslines and the communities): asked for from the browser, near the section, and never announced to search engines.
import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const net = vi.hoisted(() => ({ recent: vi.fn(), replies: vi.fn(), discover: vi.fn(), communities: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/get-network', () => ({ getNetwork: () => ({ cliente: { modo: 'http', postagensOrdenadas: net.recent, postReplies: net.replies, descobrir: net.discover, comunidades: net.communities } }) }))
vi.mock('@/components/showcase/motion', () => ({ useReducedMotion: () => false, useInView: () => true, trackScrollProgress: () => () => {} }))

import { NextRequest } from 'next/server'
import { GET } from '@/app/api/showcase/route'
import LiveLater from '@/components/showcase/LiveLater'
import { liveWindow } from '@/components/showcase/live-window'
import { faceByUid } from '@/lib/domain/expression'
import { robotsDisallows } from '@/lib/seo/policy'
import type { Post } from '@/lib/types'

const uid = (n: number) => `rvr_${String(n).padStart(22, 'A')}`
const post = (n: number, extra: Partial<Post> = {}): Post => ({
  id: `ob_${String(n).padStart(43, 'P')}`, tipo: 'postagem', autor: { uid: uid(n), handle: `rover.${n}`, nome: `Rover ${n}`, rosto: faceByUid(uid(n)) },
  texto: `Texto real ${n}`, topicos: [], criadaEm: '2026-11-25T12:00:00.000Z', respostas: 0, reacoes: { curtir: n, util: 0 }, ...extra,
})
const community = (id: string, adulto = false) => ({ id, nome: `Comunidade ${id}`, tema: 'jogos', membros: 4, adulto })

beforeEach(() => {
  net.recent.mockReset().mockResolvedValue({ itens: [1, 2, 3, 4].map((n) => post(n)), proximo: null })
  net.replies.mockReset().mockResolvedValue({ itens: [] })
  net.discover.mockReset().mockResolvedValue({ recemChegados: [] })
  net.communities.mockReset().mockResolvedValue({ itens: [community('a'), community('b', true)], proximo: null })
})
afterEach(() => vi.unstubAllGlobals())

describe('what the live window carries', () => {
  it('real posts and communities, never an 18+ one', async () => {
    const live = await liveWindow('pt')
    expect(live?.wall.posts.map((p) => p.text)).toEqual(['Texto real 1', 'Texto real 2', 'Texto real 3', 'Texto real 4'])
    expect(live?.communities.map((c) => c.id)).toEqual(['a'])
  })
  it('asks for the answers only of the posts that have one, and hangs them as conversations', async () => {
    net.recent.mockResolvedValue({ itens: [post(1, { respostas: 2 }), post(2), post(3)], proximo: null })
    net.replies.mockResolvedValue({ itens: [post(9, { tipo: 'resposta' })] })
    const live = await liveWindow('pt')
    expect(net.replies).toHaveBeenCalledExactlyOnceWith(post(1).id)
    expect(live?.wall.talks.map((t) => [t.text, t.answers[0].text])).toEqual([['Texto real 1', 'Texto real 9']])
    expect(live?.wall.posts.map((p) => p.text)).toEqual(['Texto real 2', 'Texto real 3'])
  })
  it('nothing at all with fewer than three real posts, or without the relay', async () => {
    net.recent.mockResolvedValue({ itens: [post(1), post(2, { adulto: true })], proximo: null })
    expect(await liveWindow('pt')).toBeNull()
    net.recent.mockRejectedValue(new Error('offline'))
    expect(await liveWindow('pt')).toBeNull()
  })
})

describe('the route', () => {
  it('is closed to search engines and asks the relay once a minute per language', async () => {
    const ask = () => GET(new NextRequest('https://folgali.test/api/showcase?lang=en'))
    const [a, b] = [await ask(), await ask()]
    expect(a.headers.get('x-robots-tag')).toContain('noindex')
    expect((await b.json()).live.wall.posts).toHaveLength(4)
    expect(net.recent).toHaveBeenCalledTimes(1)
    expect(robotsDisallows().some((r) => '/api/showcase'.startsWith(r))).toBe(true)
  })
})

describe('the communities in the page', () => {
  const setup = (answer: unknown) => {
    let near: (e: { isIntersecting: boolean }[]) => void = () => {}
    vi.stubGlobal('IntersectionObserver', class { constructor(cb: typeof near) { near = cb } observe() {} disconnect() {} })
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ live: answer })))
    vi.stubGlobal('fetch', fetcher)
    const view = render(<LiveLater lang="pt" communitiesTitle="Comunidades" />)
    return { ...view, fetcher, arrive: () => act(async () => near([{ isIntersecting: true }])) }
  }
  it('waits for the visitor to get near, then shows the communities, marked as not for snippets', async () => {
    const live = await liveWindow('pt')
    const { container, fetcher, arrive } = setup(live)
    expect(fetcher).not.toHaveBeenCalled()
    await arrive()
    expect(await screen.findByText('Comunidade a')).toBeInTheDocument()
    expect(container.querySelector('[data-nosnippet]')).not.toBeNull()
  })
  it('leaves without a trace when there is nothing to show', async () => {
    const { container, arrive } = setup(null)
    await arrive()
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})
