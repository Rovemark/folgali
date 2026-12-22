// What hangs on the clotheslines of the public home, and what the server reads for it: with an indexable site, no post at all.
import { render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const home = vi.hoisted(() => ({ recent: vi.fn(), reduce: false }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/get-network', () => ({ getNetwork: () => ({ cliente: { modo: 'http', postagensOrdenadas: home.recent } }) }))
vi.mock('@/lib/folgali/session', () => ({ currentPerson: async () => null }))
vi.mock('@/components/folgali/PublicTop', () => ({ default: () => null }))
vi.mock('@/components/showcase/motion', () => ({ useReducedMotion: () => home.reduce, useInView: () => true, trackScrollProgress: () => () => {} }))

import Clotheslines, { hang } from '@/components/showcase/Clotheslines'
import LiveBoard from '@/components/showcase/LiveBoard'
import { demoWall, liveActivity, livePosts } from '@/components/showcase/live-data'
import { MIN_REAL_POSTS, showcasePosts, totalReactions } from '@/components/showcase/real-feed'
import { WALL_POSTS, WALL_TALKS, short, wallFrom } from '@/components/showcase/wall'
import { clotheslineTexts } from '@/i18n/clothesline'
import { showcase } from '@/i18n/showcase'
import { faceByUid } from '@/lib/domain/expression'
import { SCENES } from '@/lib/folgali/scenes'
import { LOCALES } from '@/lib/i18n-base'
import type { Post } from '@/lib/types'

const uid = (n: number) => `rvr_${String(n).padStart(22, 'A')}`
const post = (n: number, extra: Partial<Post> = {}): Post => ({
  id: `ob_${String(n).padStart(43, 'P')}`,
  tipo: 'postagem',
  autor: { uid: uid(n), handle: `rover.${n}`, nome: `Rover ${n}`, rosto: faceByUid(uid(n)) },
  texto: `Texto real ${n}`,
  topicos: [],
  criadaEm: new Date(Date.UTC(2026, 10, 25, 12, 0, 0) - n * 3600_000).toISOString(),
  respostas: n,
  reacoes: { curtir: n, util: 0, amei: 1 },
  ...extra,
})
const when = (iso: string) => `há ${new Date(iso).getUTCHours()} h`

describe('which posts may go on the home page', () => {
  it('only live posts with text, never replies and never +18', () => {
    const list = [
      post(1),
      post(2, { tipo: 'resposta' }),
      post(3, { removida: true }),
      post(4, { adulto: true }),
      post(5, { adultHidden: true }),
      post(6, { texto: '   ' }),
      post(7),
    ]
    expect(showcasePosts(list).map((p) => p.id)).toEqual([post(1).id, post(7).id])
    expect(MIN_REAL_POSTS).toBe(3)
  })
  it('the reaction total adds every type the relay sent', () => {
    expect(totalReactions(post(4))).toBe(5)
    expect(totalReactions(post(0, { reacoes: { curtir: 0, util: 2, haha: 3, uau: 1, abraco: 1 } }))).toBe(7)
  })
})

const href = (p: Post) => `/pt/p/${p.id}`
const reply = (n: number, extra: Partial<Post> = {}) => post(n, { tipo: 'resposta', ...extra })

describe('what hangs on the lines', () => {
  it('cuts by grapheme, on a whole word when there is one near', () => {
    expect(short('  Hello\n  there  ', 40)).toBe('Hello there')
    expect(short('one two three four', 16)).toBe('one two three…')
    const emoji = '👩🏽‍🚀'
    expect(short(emoji.repeat(60), 52)).toBe(emoji.repeat(51) + '…')
  })
  it('a post with an answer hangs as a conversation and not again alone, without the removed, empty or +18 answers', () => {
    const answers = new Map([[post(1).id, [reply(11, { removida: true }), reply(12, { adulto: true }), reply(13, { texto: '  ' }), reply(14), reply(15), reply(16)]]])
    const wall = wallFrom([post(1), post(2), post(3, { adulto: true }), post(4, { removida: true })], answers, when, href)
    expect(wall.talks).toHaveLength(1)
    expect(wall.talks[0]).toMatchObject({ author: 'rover.1', name: 'Rover 1', text: 'Texto real 1', time: 'há 11 h', reactions: 2, replies: 1, href: `/pt/p/${post(1).id}` })
    expect(wall.talks[0].answers.map((a) => a.text)).toEqual(['Texto real 14', 'Texto real 15'])
    // the second one has a reply count, but no answer that may be shown: it hangs alone
    expect(wall.posts.map((p) => p.text)).toEqual(['Texto real 2'])
  })
  it('one author does not take the line, and the lines have an end', () => {
    const same = post(1).autor
    const loud = [1, 2, 3, 4].map((n) => post(n, { autor: same, respostas: 0 }))
    expect(wallFrom([...loud, post(9, { respostas: 0 })], new Map(), when, href).posts.map((p) => p.text)).toEqual(['Texto real 1', 'Texto real 2', 'Texto real 9'])
    const many = Array.from({ length: 30 }, (_, i) => post(i + 1))
    const wall = wallFrom(many, new Map(many.map((p) => [p.id, [reply(40)]])), when, href)
    expect(wall.talks).toHaveLength(WALL_TALKS)
    expect(wall.posts).toHaveLength(WALL_POSTS)
  })
  it('photos and cards take turns, and with no card the photos hang alone', () => {
    const photos = [SCENES.heroSunrise, SCENES.heroSunrise]
    const cards = ['a', 'b', 'c'].map((key) => ({ kind: 'photo' as const, key, photo: SCENES.heroSunrise }))
    expect(hang(photos, cards, 1).map((c) => c.key)).toEqual(['a', 'f0', 'b', 'f1', 'c'])
    expect(hang(photos, []).map((c) => c.key)).toEqual(['f0', 'f1'])
  })
})

describe('the clotheslines', () => {
  afterEach(() => { vi.unstubAllGlobals(); home.reduce = false })
  const t = clotheslineTexts('pt')
  const photos = [SCENES.heroSunrise, SCENES.heroSunrise]
  const wall = wallFrom([post(1), post(2, { respostas: 0 })], new Map([[post(1).id, [reply(11)]]]), when, href)
  it('real posts open, and what repeats to fill the line is out of the way of a screen reader and of the keyboard', () => {
    const { container } = render(<Clotheslines t={t} label="Agora" photos={photos} wall={wall} ask={null} />)
    expect(container.querySelector('[data-nosnippet]')).not.toBeNull()
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([`/pt/p/${post(2).id}`, `/pt/p/${post(1).id}`])
    expect(within(screen.getAllByRole('link')[1]).getByText(/Texto real 11/)).toBeInTheDocument()
    const copies = container.querySelectorAll('ul[aria-hidden] a')
    expect(copies.length).toBeGreaterThan(0)
    for (const a of copies) expect(a).toHaveAttribute('tabindex', '-1')
    expect(screen.getByRole('button', { name: t.stop })).toBeInTheDocument()
  })
  it('the indexable home starts with the photos and asks the browser for the posts', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ live: { wall } })))
    vi.stubGlobal('fetch', fetcher)
    render(<Clotheslines t={t} label="Agora" photos={photos} wall={null} ask="pt" />)
    expect(screen.queryAllByRole('link')).toEqual([])
    expect((await screen.findAllByText('Texto real 2')).length).toBeGreaterThan(0)
    expect(fetcher).toHaveBeenCalledExactlyOnceWith('/api/showcase?lang=pt', expect.objectContaining({ credentials: 'omit' }))
  })
  it('without the relay the photos stay', async () => {
    const fetcher = vi.fn(async () => { throw new Error('offline') })
    vi.stubGlobal('fetch', fetcher)
    const { container } = render(<Clotheslines t={t} label="Agora" photos={photos} wall={null} ask="pt" />)
    await waitFor(() => expect(fetcher).toHaveBeenCalled())
    expect(container.querySelectorAll('.wl-photo').length).toBeGreaterThan(0)
    expect(screen.queryAllByRole('link')).toEqual([])
  })
  it('with "reduce motion": one still copy to scroll by hand, and no button to stop what does not move', () => {
    home.reduce = true
    const { container } = render(<Clotheslines t={t} label="Agora" photos={photos} wall={wall} ask={null} />)
    expect(container.querySelectorAll('.wl-line[data-still]')).toHaveLength(2)
    expect(container.querySelectorAll('ul[aria-hidden]')).toHaveLength(0)
    expect(screen.queryByRole('button')).toBeNull()
  })
  it('the demonstration hangs its own cast, with nowhere to open', () => {
    const demo = demoWall(showcase('pt'))
    expect(demo.posts.length).toBeGreaterThan(3)
    expect(demo.talks.every((x) => x.answers.length > 0)).toBe(true)
    render(<Clotheslines t={t} label="Exemplo" photos={photos} wall={demo} ask={null} />)
    expect(screen.queryAllByRole('link')).toEqual([])
  })
  it('its texts exist in every language, with no dash', () => {
    for (const locale of LOCALES) for (const text of Object.values(clotheslineTexts(locale))) expect(text, locale).toMatch(/^[^—–]{2,}$/)
  })
})

describe('the demo board of /agentes', () => {
  it('says it is an example', () => {
    const live = showcase('pt').live
    render(<LiveBoard t={live} posts={livePosts(live)} activity={liveActivity(live)} />)
    expect(screen.getAllByText(new RegExp(live.note)).length).toBeGreaterThan(0)
    expect(screen.getByText(live.activityTitle)).toBeInTheDocument()
  })
})

describe('the indexable home', () => {
  it('has no post of anybody in its HTML and does not even ask the relay for one', async () => {
    vi.stubEnv('FOLGALI_CLIENT', 'http')
    vi.stubEnv('FOLGALI_RELAY_URL', 'http://127.0.0.1:4100')
    vi.stubEnv('FOLGALI_INDEXABLE', 'sim')
    vi.stubEnv('FOLGALI_DEMO', '')
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"live":null}')))
    try {
      const { default: Home } = await import('@/app/[lang]/page')
      home.recent.mockResolvedValue({ itens: [1, 2, 3, 4].map((n) => post(n)) })
      const { container } = render(await Home({ params: Promise.resolve({ lang: 'en' }) }))
      expect(home.recent).not.toHaveBeenCalled()
      expect(container).not.toHaveTextContent('Texto real')
      expect(container.querySelectorAll('.wl-photo').length).toBeGreaterThan(0)
      expect(container.querySelectorAll('h1')).toHaveLength(1)
    } finally {
      vi.unstubAllEnvs()
      vi.unstubAllGlobals()
    }
    // the first import of the whole home page is slow on a busy machine; what is measured here is what it reads, not how fast
  }, 20_000)
})
