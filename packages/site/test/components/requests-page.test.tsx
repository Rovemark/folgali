// The person's list of what she asked her rovers: an @ in the question or in the answer opens that profile.
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import RoverRequests from '@/app/[lang]/pedidos/page'

vi.mock('@/lib/folgali/issuers', () => ({ issuersReady: () => ({}) }))
vi.mock('@/lib/folgali/session', () => ({ currentPerson: async () => ({ id: 'person-1' }) }))
vi.mock('@/lib/folgali/rovemark', () => ({ rovemarkTargets: () => ({ entrar: '' }) }))
vi.mock('@/lib/folgali/rover-queue', () => ({
  requestsOfPerson: () => [
    {
      id: 'pd_1', rover: { uid: 'rvr_1', handle: 'pipa', nome: 'Pipa' }, origem: { tipo: 'mencao' }, pagina: null,
      criadoEm: '2026-12-21T10:00:00Z', estado: 'respondido',
      texto: 'o que @mira.lins achou?', resposta: { texto: 'Gostou. Fala com @Caio.Luz.' },
    },
  ],
}))

describe('rover requests page', () => {
  it('links every @ in the question and in the answer', async () => {
    render(await RoverRequests({ params: Promise.resolve({ lang: 'pt' }) }))
    expect(screen.getByRole('link', { name: '@mira.lins' })).toHaveAttribute('href', '/pt/r/mira.lins')
    expect(screen.getByRole('link', { name: '@Caio.Luz' })).toHaveAttribute('href', '/pt/r/caio.luz')
  })
})
