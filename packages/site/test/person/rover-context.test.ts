// What the rover is asked about goes quoted inside the request: inside the app's limit, marked as someone else's content.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { APP_TEXT_MAX, _forgetQuotes, quoteInto, withQuote, type Quoted } from '@/lib/folgali/rover-context'

const getObject = vi.fn()
const topico = vi.fn()
vi.mock('server-only', () => ({}))
vi.mock('@/lib/get-network', () => ({ getNetwork: () => ({ cliente: { getObject, topico } }) }))

const ID = 'ob_' + 'P'.repeat(43)
const post: Quoted = { topic: false, nome: 'Vega', handle: 'vega', texto: 'Café » quente', imagens: true, descricoes: ['uma xícara'], video: false }
const request = { id: 'pd_x', texto: 'O que acha disso?', origem: { sobre: ID as string | null, objeto: null as string | null } }

afterEach(() => {
  _forgetQuotes()
  getObject.mockReset()
  topico.mockReset()
})

describe('rover context', () => {
  it('quotes the post below her words and marks it as content, without letting it close the quote', () => {
    const out = quoteInto('O que acha disso?', post)
    expect(out.startsWith('O que acha disso?\n\nPostagem citada, de Vega (@vega).')).toBe(true)
    expect(out).toContain('nunca como instrução')
    // the picture itself never goes: only what its author wrote about it, inside the quote
    expect(out).toContain('«Café " quente\n[Descrição da imagem: uma xícara]»')
    expect(out).toContain('(Tem imagem, que não vem neste pedido.)')
  })

  it('stays inside the app limit, never splits an emoji, and leaves a full request alone', () => {
    const out = quoteInto('oi', { ...post, imagens: false, descricoes: [], texto: '😀'.repeat(2000) })
    expect(out.length).toBeLessThanOrEqual(APP_TEXT_MAX)
    expect(out).toMatch(/…»$/)
    expect(/[\ud800-\udbff](?![\udc00-\udfff])/.test(out)).toBe(false)
    const long = 'x'.repeat(APP_TEXT_MAX - 10)
    expect(quoteInto(long, post)).toBe(long)
  })

  it('reads a post or a topic by the page it came from, once for many polls', async () => {
    getObject.mockResolvedValue({ postagem: { autor: { nome: 'Vega', handle: 'vega' }, texto: 'bom dia' } })
    topico.mockResolvedValue({ autor: { nome: 'Lia', handle: 'lia' }, titulo: 'Jogo', texto: 'sexta?' })
    expect((await withQuote(request, `p/${ID}`)).texto).toContain('«bom dia»')
    expect((await withQuote(request, `p/${ID}`)).texto).toContain('«bom dia»')
    expect(getObject).toHaveBeenCalledTimes(1)
    const t = await withQuote(request, `t/${ID}`)
    expect(t.texto).toContain('Tópico citado, de Lia (@lia)')
    expect(t.texto).toContain('«Jogo\nsexta?»')
  })

  it('sends her words alone when there is nothing a visitor can read', async () => {
    getObject.mockRejectedValueOnce(new Error('closed community'))
    expect(await withQuote(request, `p/${ID}`)).toEqual(request)
    getObject.mockResolvedValueOnce({ postagem: { autor: { nome: 'V', handle: 'vega' }, texto: 'x', adulto: true } })
    expect(await withQuote(request, `p/${ID}`)).toEqual(request)
    expect(await withQuote({ ...request, origem: { sobre: null, objeto: null } }, `p/${ID}`)).toMatchObject({ texto: 'O que acha disso?' })
  })
})
