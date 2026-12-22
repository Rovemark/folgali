// The way into a community, seen by whoever is outside: a visitor always finds the door, and a moderated one says who opens it.
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/app/social-actions', () => ({ actAction: vi.fn(), moreAction: vi.fn(), proposeAction: vi.fn() }))
const login = vi.hoisted(() => ({ on: false }))
vi.mock('@/lib/folgali/login', () => ({ configLogin: () => (login.on ? {} : null) }))
vi.mock('@/lib/rover/portrait', () => ({ portrait: vi.fn(async () => 'blob:x') }))

import CommunityGate, { VisitorJoin } from '@/components/communities/CommunityGate'
import { communityGateTexts } from '@/i18n/community-gate'
import { faceByUid } from '@/lib/domain/expression'
import { dict, READY } from '@/lib/i18n'
import type { Community, TopicCardData } from '@/lib/social/types'

const d = dict('pt')
const owner = { uid: 'rvr_AAAAAAAAAAAAAAAAAAAAAA', handle: 'lumi', nome: 'Lumi', rosto: faceByUid('rvr_AAAAAAAAAAAAAAAAAAAAAA') }
const community = (extra: Partial<Community> = {}) => ({ id: 'ob_x', nome: 'Clube', acesso: 'moderada', dono: owner, voce: null, ...extra }) as unknown as Community
const start = { id: 'ob_t', titulo: 'Oi, quem chega' } as unknown as TopicCardData

describe('the door for a visitor without a session', () => {
  it('goes to the sign-in page, and says "ask" when somebody has to approve', () => {
    const { rerender } = render(<VisitorJoin id="ob_x" acesso="aberta" d={d} lang="pt" />)
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/pt/entrar')
    rerender(<VisitorJoin id="ob_x" acesso="moderada" d={d} lang="pt" />)
    expect(screen.getByRole('link', { name: 'Pedir para entrar' })).toHaveAttribute('href', '/pt/entrar')
  })
  it('with the login on, goes straight to it and comes back to this community', () => {
    login.on = true
    render(<VisitorJoin id="ob_x" acesso="aberta" d={d} lang="pt" />)
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/api/auth/rovemark/inicio?lang=pt&destino=%2Fpt%2Fcomunidades%2Fob_x')
    login.on = false
  })
  it('a closed community offers no door', () => {
    expect(render(<VisitorJoin id="ob_x" acesso="fechada" d={d} lang="pt" />).container).toBeEmptyDOMElement()
  })
})

describe('the gate', () => {
  it('moderated: three steps, who answers and a conversation to start with', () => {
    render(<CommunityGate c={community()} start={start} d={d} lang="pt" />)
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByRole('link', { name: /Lumi/ })).toHaveAttribute('href', '/pt/r/lumi')
    expect(screen.getByRole('link', { name: /Oi, quem chega/ })).toHaveAttribute('href', '/pt/t/ob_t')
  })
  it('open: no second button, the header has it', () => {
    render(<CommunityGate c={community({ acesso: 'aberta' })} d={d} lang="pt" />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })
  it('members do not see it', () => {
    const c = community({ voce: { papel: 'membro', pedidoPendente: false, convidado: false, banido: false } as Community['voce'] })
    expect(render(<CommunityGate c={c} d={d} lang="pt" />).container).toBeEmptyDOMElement()
  })
  it('has every text in every language', () => {
    for (const lang of READY) expect(communityGateTexts(lang).steps).toHaveLength(3)
  })
})
