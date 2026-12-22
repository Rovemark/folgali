import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { personTexts } from '@/i18n/person'
import { attachTexts } from '@/i18n/attach'
import { legalDict } from '@/lib/legal-i18n'
import PersonWriter from '@/components/person/PersonWriter'
import { socialReadOwner, WELCOME_PATH } from '@/lib/person/reads'

const h = vi.hoisted(() => ({ publish: vi.fn(), personState: vi.fn(), signedRead: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/lib/person/device', () => ({ deviceSupported: async () => true }))
vi.mock('@/lib/person/client', async original => ({
  ...await original<typeof import('@/lib/person/client')>(), ...h, ensureAttestation: vi.fn(),
}))
const t = personTexts('pt')
const uid = 'rvr_' + 'A'.repeat(22)
const other = 'rvr_' + 'B'.repeat(22)
const community = 'ob_' + 'Q'.repeat(43)

function start() {
  render(<PersonWriter t={t} at={attachTexts('pt')} leak={legalDict('pt').vazamento} lang="pt" consentHref="/pt/entrar" />)
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  h.personState.mockResolvedValue({ uid, profile: true, consent: true, adult: true, name: 'Orion', handle: 'orion' })
  h.signedRead.mockResolvedValue({
    perfis: [{ uid: other, handle: 'orion', nome: 'Orion', especie: 'pessoa' }],
    comunidades: [{ id: community, nome: 'Music', acesso: 'aberta', criadaEm: 1733000000 }],
  })
})

async function create() {
  h.personState.mockResolvedValueOnce({ uid, profile: false, consent: true, adult: true })
  start()
  fireEvent.change(await screen.findByLabelText(t.handleLabel), { target: { value: 'orion' } })
  fireEvent.change(screen.getByLabelText(t.nameLabel), { target: { value: 'Orion' } })
  fireEvent.click(screen.getByRole('button', { name: t.create }))
  await screen.findByText('Music')
}

it('offers signed choices after creating a profile and allows skipping without a follow or join', async () => {
  await create()
  expect(socialReadOwner(WELCOME_PATH)).toBeTruthy()
  expect(socialReadOwner(WELCOME_PATH + '?uid=other')).toBeNull()
  expect(h.signedRead).toHaveBeenCalledWith(WELCOME_PATH)
  fireEvent.click(screen.getByText('Pular'))
  expect(screen.queryByText('Music')).toBeNull()
  expect(h.publish).toHaveBeenCalledTimes(1)
})

it('sends each choice separately and waits for confirmation', async () => {
  await create()
  fireEvent.click(screen.getByRole('button', { name: 'Seguir' }))
  expect(await screen.findByText('Seguindo')).toBeDisabled()
  expect(h.publish).toHaveBeenCalledWith('seguir', { alvo: other })
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
  expect(await screen.findByText('Participando')).toBeDisabled()
  expect(h.publish).toHaveBeenCalledWith('comunidade-adesao', { comunidade: community, acao: 'entrar' })
})

it('keeps a single way to close the panel: skip before choosing, done after', async () => {
  await create()
  expect(screen.getAllByRole('button', { name: /^(Pular|Concluir)$/ })).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Seguir' }))
  await screen.findByText('Seguindo')
  expect(screen.queryByRole('button', { name: 'Pular' })).toBeNull()
  expect(screen.getAllByRole('button', { name: 'Concluir' })).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Concluir' }))
  expect(screen.queryByText('Music')).toBeNull()
})

it('does not load suggestions again for an existing profile', async () => {
  start()
  await screen.findByLabelText('O que você quer contar?')
  expect(h.signedRead).not.toHaveBeenCalled()
})
