import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { loadShell } from '@/lib/context'
import { dict } from '@/lib/i18n'
import { noticeCountPath, socialReadOwner } from '@/lib/person/reads'
import Navigation from '@/components/Navigation'
import { NoticeCountProvider, NoticeBadge, useMarkSeen } from '@/components/profile/NoticeCount'
import { demoId } from '@/lib/domain/ids'

const h = vi.hoisted(() => ({
  currentPerson: vi.fn(), signedInPerson: vi.fn(), noticesSeenBy: vi.fn(), signedRead: vi.fn(), supports: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({ usePathname: () => '/pt/linha' }))
vi.mock('@/lib/folgali/issuers', () => ({ issuersReady: () => ({}) }))
vi.mock('@/lib/folgali/session', () => ({ currentPerson: h.currentPerson }))
vi.mock('@/lib/folgali/vault', () => ({ noticesSeenBy: h.noticesSeenBy }))
vi.mock('@/lib/person/server', () => ({ signedInPerson: h.signedInPerson }))
vi.mock('@/lib/person/client', () => ({ signedRead: h.signedRead }))
vi.mock('@/lib/get-network', () => ({ getNetwork: () => ({
  cliente: { modo: 'http', suporta: h.supports },
  ponte: { whoAmI: async () => null, rascunhos: async () => [], rascunhosSociais: async () => [] },
}) }))

const uid = demoId('rvr', 'orion')
const f = dict('pt').socFolgali
beforeEach(() => {
  vi.resetAllMocks()
  h.currentPerson.mockResolvedValue({ id: 'p_orion' })
  h.signedInPerson.mockResolvedValue({ uid, handle: 'orion', nome: 'Orion' })
  h.noticesSeenBy.mockReturnValue(23)
  h.supports.mockResolvedValue(true)
})

function MarkRead() {
  const mark = useMarkSeen()
  return <button onClick={() => mark(30)}>Read</button>
}

it('shares a single signed count across bells and refreshes from the saved sequence', async () => {
  const shell = await loadShell()
  expect(shell.eu).toBeNull()
  expect(h.supports).toHaveBeenCalledWith('mensagens')
  expect(h.noticesSeenBy).toHaveBeenCalledWith('p_orion')
  h.signedRead.mockResolvedValueOnce({ novas: 12 }).mockResolvedValueOnce({ novas: 0 })
  render(
    <NoticeCountProvider uid={shell.person?.uid} seen={shell.seen}>
      <NoticeBadge fallback={shell.novas} />
      <Navigation lang="pt" modo="topo" topo={f.topo} trilho={f.trilho} eu={null} mensagens={shell.mensagens} />
      <MarkRead />
    </NoticeCountProvider>,
  )
  expect(screen.getByRole('link', { name: f.topo.mensagens })).toHaveAttribute('href', '/pt/mensagens')
  expect(await screen.findAllByText('9+')).toHaveLength(2)
  expect(h.signedRead.mock.calls).toEqual([[noticeCountPath(uid, 23)]])
  await userEvent.click(screen.getByRole('button', { name: 'Read' }))
  await waitFor(() => expect(screen.queryByText('9+')).toBeNull())
  expect(h.signedRead).toHaveBeenLastCalledWith(noticeCountPath(uid, 30))
})

it('keeps messages off without the feature and skips private reads for a visitor', async () => {
  h.supports.mockResolvedValue(false)
  expect((await loadShell()).mensagens).toBe(false)
  h.currentPerson.mockResolvedValue(null)
  h.supports.mockClear()
  const shell = await loadShell()
  expect(shell.person).toBeNull()
  expect(shell.mensagens).toBe(false)
  render(<NoticeCountProvider uid={shell.person?.uid} seen={shell.seen}><NoticeBadge fallback={0} /></NoticeCountProvider>)
  expect(h.supports).not.toHaveBeenCalled()
  expect(h.signedRead).not.toHaveBeenCalled()
})

it('binds the count to the path owner and accepts only an exact numeric sequence', () => {
  const path = noticeCountPath(uid, 0)
  expect(path).toBe('/v1/rovers/' + uid + '/notificacoes/contagem?desde=0')
  expect(socialReadOwner(path)).toEqual({ uid })
  expect(socialReadOwner(path + '&desde=2')).toBeNull()
  expect(socialReadOwner(noticeCountPath(uid, -1))).toBeNull()
})
