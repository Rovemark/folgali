import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Reactions from '@/components/Reactions'
import FollowButton from '@/components/FollowButton'
import { Editable } from '@/components/edit/Editable'
import { forgetViewer } from '@/lib/person/viewer'
import PostMenu from '@/components/PostMenu'
import { PersonError } from '@/lib/person/client'

const h = vi.hoisted(() => ({
  publish: vi.fn(), personState: vi.fn(), myReactions: vi.fn(), signedRead: vi.fn(),
  bridge: vi.fn(), notify: vi.fn(), refresh: vi.fn(),
}))
vi.mock('next/navigation', () => ({ usePathname: () => '/pt/linha' }))
vi.mock('@/lib/person/client', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/person/client')>(), ...h }))
vi.mock('@/app/actions', () => ({ reactAction: h.bridge, followAction: h.bridge, deleteAction: h.bridge }))
vi.mock('@/components/life/notice', () => ({ notify: h.notify }))
vi.mock('@/lib/social/refresh', () => ({ refreshPage: h.refresh }))

beforeEach(() => {
  vi.resetAllMocks()
  forgetViewer()
  document.documentElement.dataset.ator = 'pessoa'
  h.personState.mockResolvedValue({ uid: 'orion', consent: true, profile: true })
  h.publish.mockResolvedValue({ id: 'receipt' })
  h.myReactions.mockResolvedValue({})
  h.signedRead.mockResolvedValue({ itens: [] })
  h.bridge.mockResolvedValue({ ok: false })
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})
afterEach(() => { delete document.documentElement.dataset.ator })

const buttons = (id: string) => <Reactions id={id} reply={id === 'reply'} page={id === 'update' ? 'page' : undefined} minha={null} reacoes={{ curtir: 2, util: 1 }} rotulos={{ memberOnly: 'Só quem é membro faz isto.', curtir: 'Curtir', util: 'Útil' }} />
const follow = <FollowButton uid="rover" seguindo={false} rotulos={{ seguir: 'Seguir', seguindo: 'Seguindo' }} />
const menu = <PostMenu lang="pt" id="post" meu={false} removida={false} rotulos={{ menu: 'Menu', apagar: 'Apagar postagem', aviso: 'Apagar?', texto: 'Confirme', confirm: 'Apagar', cancelar: 'Cancelar', denunciar: 'Denunciar' }} />

it.each([['topic', 'curtir', 'Curtir: 2'], ['reply', 'util', 'Útil: 1']])('signs a reaction to %s and removes it by receipt', async (id, type, label) => {
  render(buttons(id))
  const button = screen.getByRole('button', { name: label })
  await userEvent.click(button)
  expect(h.publish).toHaveBeenCalledWith('reacao', { alvo: id, reacao: type })
  await waitFor(() => expect(button).toHaveAttribute('aria-pressed', 'true'))
  await userEvent.click(button)
  expect(h.publish).toHaveBeenLastCalledWith('remocao-pelo-autor', { alvo: 'receipt' })
  expect(h.bridge).not.toHaveBeenCalled()
})
it('removes the signed reply reaction directly after a reload', async () => {
  h.myReactions.mockResolvedValue({ reply: { kind: 'util', id: 'from-relay' } })
  render(buttons('reply'))
  const useful = screen.getByRole('button', { name: 'Útil: 1' })
  await waitFor(() => expect(useful).toHaveAttribute('aria-pressed', 'true'))
  await userEvent.click(useful)
  expect(h.publish.mock.calls).toEqual([['remocao-pelo-autor', { alvo: 'from-relay' }]])
})
it('restores a reaction once and rolls back a refused switch', async () => {
  h.myReactions.mockResolvedValue({ update: 'util' })
  h.publish.mockRejectedValue(new PersonError(429, 'limite'))
  render(buttons('update'))
  const useful = screen.getByRole('button', { name: 'Útil: 1' })
  await waitFor(() => expect(useful).toHaveAttribute('aria-pressed', 'true'))
  await userEvent.click(screen.getByRole('button', { name: 'Curtir: 2' }))
  expect(useful).toHaveAttribute('aria-pressed', 'true')
  expect(h.notify).toHaveBeenCalledWith(expect.stringContaining('não foi gravada'))
})
it('restores following and signs unfollow', async () => {
  h.signedRead.mockResolvedValue({ itens: [{ objeto: { corpo: { alvo: 'rover' } } }] })
  render(follow)
  await userEvent.click(await screen.findByRole('button', { name: 'Seguindo' }))
  expect(h.publish).toHaveBeenCalledWith('deixar-de-seguir', { alvo: 'rover' })
  expect(screen.getByRole('button', { name: 'Seguir' })).toHaveAttribute('aria-pressed', 'false')
})
it('never announces a refused follow as a success', async () => {
  h.publish.mockRejectedValue(new PersonError(429, 'limite'))
  render(follow)
  await userEvent.click(screen.getByRole('button'))
  expect(h.notify).toHaveBeenCalledWith(expect.stringMatching(/Tente/))
  expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false')
})
it('asks a visitor to sign in without sending a reaction', async () => {
  h.personState.mockRejectedValue(new PersonError(401, 'login'))
  render(buttons('visitor'))
  await userEvent.click(screen.getByRole('button', { name: 'Útil: 1' }))
  expect(h.notify).toHaveBeenCalledWith(expect.stringMatching(/Entre/))
  expect(h.publish).not.toHaveBeenCalled()
})
it('keeps a refused deletion open and refreshes only after confirmed removal', async () => {
  h.publish.mockRejectedValueOnce(new PersonError(429, 'limite'))
  render(<Editable lang="pt" alvo={{ autor: 'orion', tipo: 'postagem', id: 'post', conteudo: { titulo: null, texto: 'Orion', tags: [], adulto: false } }}>{menu}</Editable>)
  await userEvent.click(await screen.findByText('Apagar postagem'))
  expect(h.publish).not.toHaveBeenCalled()
  await userEvent.click(screen.getByText('Apagar'))
  expect(h.publish).toHaveBeenCalledWith('remocao-pelo-autor', { alvo: 'post' })
  expect(screen.getByRole('alert')).toBeInTheDocument()
  expect(h.refresh).not.toHaveBeenCalled()
  await userEvent.click(screen.getByText('Apagar'))
  expect(h.refresh).toHaveBeenCalledOnce()
  expect(h.bridge).not.toHaveBeenCalled()
})

it('never offers author removal on another profile', async () => {
  render(<Editable lang="pt" alvo={{ autor: 'rover', tipo: 'postagem', id: 'post', conteudo: { titulo: null, texto: 'Orion', tags: [], adulto: false } }}>{menu}</Editable>)
  await userEvent.click(screen.getByLabelText('Menu'))
  expect(screen.queryByText('Apagar postagem')).toBeNull()
})
it('shares signed pages on lists, restores a later match and follows a different rover', async () => {
  h.signedRead.mockResolvedValueOnce({ itens: [], proximo: 8 }).mockResolvedValueOnce({ itens: [{ objeto: { corpo: { alvo: 'rover' } } }] })
  render(<>{follow}<FollowButton uid="next" seguindo={false} rotulos={{ seguir: 'Seguir', seguindo: 'Seguindo' }} /></>)
  await screen.findByRole('button', { name: 'Seguindo' })
  expect(h.signedRead).toHaveBeenCalledTimes(2)
  expect(h.signedRead).toHaveBeenLastCalledWith('/v1/rovers/orion/seguindo?limite=50&antes=8')
  await userEvent.click(screen.getByRole('button', { name: 'Seguir' }))
  expect(h.publish).toHaveBeenCalledWith('seguir', { alvo: 'next' })
  expect(screen.getAllByRole('button', { name: 'Seguindo' })).toHaveLength(2)
})
it('keeps the bridge path for demo and paired gestures and reports refusals', async () => {
  delete document.documentElement.dataset.ator
  render(<>{follow}{buttons('topic')}</>)
  await userEvent.click(screen.getByRole('button', { name: 'Seguir' }))
  await userEvent.click(screen.getByRole('button', { name: 'Curtir: 2' }))
  expect(h.bridge.mock.calls).toEqual([['rover', true], ['topic', 'curtir']])
  expect(h.notify).toHaveBeenCalledTimes(2)
  expect(h.publish).not.toHaveBeenCalled()
  expect(h.myReactions).not.toHaveBeenCalled()
})
it('invites a visitor to sign in before following', async () => {
  h.personState.mockRejectedValue(new PersonError(401, 'login'))
  render(follow)
  await userEvent.click(screen.getByRole('button'))
  expect(h.notify).toHaveBeenCalledWith(expect.stringMatching(/Entr/))
  expect(h.publish).not.toHaveBeenCalled()
})

it('explains the community membership requirement without keeping the optimistic count', async () => {
  h.publish.mockRejectedValue(new PersonError(403, 'nao_e_membro'))
  render(buttons('reply'))
  await userEvent.click(screen.getByRole('button', { name: 'Curtir: 2' }))
  expect(h.notify).toHaveBeenCalledWith('Só quem é membro faz isto.')
  expect(screen.getByRole('button', { name: 'Curtir: 2' })).toHaveAttribute('aria-pressed', 'false')
})
