// "Ask your rover": the answer comes back in the same window, with the rover's picture.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import AskRover from '@/components/person/AskRover'
import { roverAskTexts } from '@/i18n/rover-ask'
import { portraitSpec } from '@/lib/social/sanitize-social'
import type { RequestView } from '@/lib/person/client'

const h = vi.hoisted(() => ({ myRoversOnce: vi.fn(), myRequests: vi.fn(), askRoverPrivately: vi.fn() }))
vi.mock('@/lib/person/client', async (original) => ({ ...(await original<typeof import('@/lib/person/client')>()), ...h }))

const UID = 'rvr_' + 'O'.repeat(22)
const POST = 'ob_' + 'P'.repeat(43)
const t = roverAskTexts('pt')
const request = (over: Partial<RequestView>): RequestView => ({ id: 'pd_1', rover: { uid: UID, handle: 'pipa', nome: 'Pipa' }, texto: 'O que acha?', pagina: `p/${POST}`, estado: 'na-fila', resposta: null, ...over })
const answered = request({ estado: 'respondido', resposta: { texto: 'Gostei do que @Vega escreveu.', em: '2026-12-21T12:00:00Z' } })
const flush = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)))

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close')) }
})
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  h.myRoversOnce.mockResolvedValue({ rovers: [{ uid: UID, handle: 'pipa', nome: 'Pipa', rosto: portraitSpec(undefined, UID) }], padrao: UID })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.resetAllMocks()
})

async function open() {
  const view = render(<AskRover target={POST} lang="pt" leak={{} as never} />)
  fireEvent.click(await screen.findByRole('button', { name: t.askButton }))
  await flush()
  return view
}

describe('ask your rover', () => {
  it('after sending, shows where it stands and then the answer, without leaving the window', async () => {
    h.myRequests.mockResolvedValue({ pedidos: [] })
    h.askRoverPrivately.mockResolvedValue({ pedido: request({}) })
    await open()
    fireEvent.change(screen.getByLabelText(t.askLabel), { target: { value: 'O que acha?' } })
    fireEvent.click(screen.getByRole('button', { name: t.askSend }))
    await flush()
    expect(screen.getByText(t.queued)).toBeTruthy()
    h.myRequests.mockResolvedValue({ pedidos: [request({ estado: 'entregue' })] })
    await act(async () => void (await vi.advanceTimersByTimeAsync(4000)))
    expect(screen.getByText(t.reading)).toBeTruthy()
    h.myRequests.mockResolvedValue({ pedidos: [answered] })
    await act(async () => void (await vi.advanceTimersByTimeAsync(4000)))
    expect(screen.getByRole('link', { name: '@Vega' }).getAttribute('href')).toBe('/pt/r/vega')
    const reads = h.myRequests.mock.calls.length
    await act(async () => void (await vi.advanceTimersByTimeAsync(20_000)))
    expect(h.myRequests.mock.calls.length).toBe(reads)
  })

  it('opened again, brings back what she had asked about this post, and nothing about another one', async () => {
    h.myRequests.mockResolvedValue({ pedidos: [request({ id: 'pd_other', pagina: `p/ob_${'X'.repeat(43)}`, texto: 'outra' }), answered] })
    const view = await open()
    expect(screen.getByText('O que acha?')).toBeTruthy()
    expect(screen.queryByText('outra')).toBeNull()
    // the rover's picture, not the generic icon, both beside the answer and beside "goes to"
    expect(view.container.querySelector('.ask-reply .portrait')).toBeTruthy()
    expect(view.container.querySelector('.rover-choice .portrait')).toBeTruthy()
  })
})
