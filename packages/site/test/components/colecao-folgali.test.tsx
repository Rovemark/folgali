import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import ColecaoRover from '@/components/profile/ColecaoRover'

const uid = 'rvr_' + 'R'.repeat(22)
const fundo = { id: 'qa-fundo', nome: 'Fundo de teste', tipo: 'fundo', raridade: 'raro', equipada: true, numeroSerie: 12,
  visual: { imagem: '/colecao/qa-fundo.png', animacao: '/colecao/qa-fundo.webm' } }
const outroFundo = { id: 'qa-fundo-estatico', nome: 'Fundo estático', tipo: 'fundo', raridade: 'comum', equipada: false,
  visual: { imagem: '/colecao/qa-fundo-estatico.png' } }

function movimento(reduzido: boolean, suportaVideo: boolean) {
  const listeners = new Set<EventListener>()
  const media = {
    matches: reduzido,
    addEventListener: vi.fn((_tipo: string, fn: EventListener) => { listeners.add(fn) }),
    removeEventListener: vi.fn((_tipo: string, fn: EventListener) => { listeners.delete(fn) }),
  }
  vi.stubGlobal('matchMedia', vi.fn(() => media))
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue(suportaVideo ? 'probably' : '')
  return () => {
    media.matches = true
    for (const listener of listeners) listener(new Event('change'))
  }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('o visitante vê o quadro estático e a animação só inicia com escolha explícita', async () => {
  const reduzir = movimento(false, true)
  const fetch = vi.fn(async () => Response.json({ pecas: [fundo, outroFundo] }))
  vi.stubGlobal('fetch', fetch)
  const { container } = render(<ColecaoRover uid={uid} lang="pt" />)
  expect(await screen.findByText(fundo.nome)).toBeVisible()
  expect(screen.getByText('Rara · Equipada')).toBeVisible()
  expect(screen.getByText('Nº de série 12')).toBeVisible()
  expect(screen.getByText(outroFundo.nome)).toBeVisible()
  expect(container.querySelector('img')?.getAttribute('src')).toBe(fundo.visual.imagem)
  expect(container.querySelector('video')).toBeNull()
  expect(fetch).toHaveBeenCalledWith(`/api/rover/colecao/${uid}`, expect.objectContaining({ cache: 'no-store', credentials: 'omit' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Animar fundo' }))
  expect(container.querySelector('video')?.getAttribute('poster')).toBe(fundo.visual.imagem)
  fireEvent.click(screen.getByRole('button', { name: 'Pausar fundo' }))
  expect(container.querySelector('video')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Animar fundo' }))
  act(reduzir)
  expect(container.querySelector('video')).toBeNull()
  expect(screen.queryByRole('button')).toBeNull()
  expect(screen.getByText(fundo.nome)).toBeVisible()
})

test.each([[true, true], [false, false]])('o fundo continua estático com movimento reduzido %s e suporte WebM %s', async (reduzido, suportaVideo) => {
  movimento(reduzido, suportaVideo)
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ pecas: [fundo] })))
  const { container } = render(<ColecaoRover uid={uid} lang="pt" />)
  expect(await screen.findByText(fundo.nome)).toBeVisible()
  expect(screen.queryByRole('button')).toBeNull()
  expect(container.querySelector('video')).toBeNull()
})

test('ao voltar à página, o destaque volta a depender do servidor', async () => {
  movimento(false, false)
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ pecas: [fundo] }))
    .mockResolvedValueOnce(Response.json({ pecas: [] }))
  vi.stubGlobal('fetch', fetch)
  render(<ColecaoRover uid={uid} lang="pt" />)
  expect(await screen.findByText(fundo.nome)).toBeVisible()
  fireEvent(window, new Event('pagehide'))
  expect(screen.queryByText(fundo.nome)).toBeNull()
  fireEvent(window, new Event('pageshow'))
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  expect(screen.queryByText(fundo.nome)).toBeNull()
})

test('a prévia é opt-in do visitante e desliga o vídeo ao ativar movimento reduzido', async () => {
  const reduzir = movimento(false, true)
  const fetch = vi.fn(async () => Response.json({ pecas: [fundo], visual: [{ id:fundo.id, posicao:'fundo' }] }))
  vi.stubGlobal('fetch', fetch)
  const { container } = render(<ColecaoRover uid={uid} lang="pt" ficha={{ corpo:'gota',cor:'#ced5ea' }} />)
  const abrir = await screen.findByRole('button',{ name:'Ver visual equipado' })
  expect(fetch).toHaveBeenCalledWith(`/api/rover/colecao/${uid}?v=2`, expect.objectContaining({ credentials:'omit' }))
  expect(container.querySelector('[data-visual-equipado]')).toBeNull()
  fireEvent.click(abrir)
  const palco = container.querySelector('[data-visual-equipado]')!
  expect(palco.querySelector('img')?.getAttribute('src')).toBe(fundo.visual.imagem)
  expect(palco.querySelector('video')).toBeNull()
  fireEvent.click(screen.getAllByRole('button',{name:'Animar fundo'})[0])
  expect(palco.querySelector('video')?.getAttribute('src')).toBe(fundo.visual.animacao)
  act(reduzir)
  expect(palco.querySelector('video')).toBeNull()
  expect(screen.queryByRole('button',{name:'Animar fundo'})).toBeNull()
  const link = screen.getByRole('link',{name:fundo.nome})
  expect(document.getElementById(link.getAttribute('href')!.slice(1))).toHaveTextContent(fundo.nome)
  fireEvent(window, new Event('pagehide'))
  expect(container.querySelector('[data-visual-equipado]')).toBeNull()
})
