import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import RoverPlanBadge from '@/components/profile/RoverPlanBadge'
import BadgeRow from '@/components/karma/BadgeRow'
import { karmaTexts } from '@/i18n/karma'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it.each(['Plus', 'Pro', 'Max'])('draws the %s plan with an icon beside its name', async (plan) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ selo: plan })))
  render(<RoverPlanBadge uid={'rvr_' + 'r'.repeat(22)} lang="pt" />)
  const badge = (await screen.findByText(plan)).closest('[data-plan]')
  expect(badge).toHaveAttribute('data-plan', plan.toLowerCase())
  expect(badge?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
})

it('renders a projected badge, hides it upon leaving the page, and refreshes without credentials', async () => {
  const fetch = vi.fn()
    .mockImplementationOnce(async () => Response.json({ selo: 'Pro' }))
    .mockImplementationOnce(async () => Response.json({ selo: null }))
  vi.stubGlobal('fetch', fetch)
  render(<RoverPlanBadge uid={'rvr_' + 'r'.repeat(22)} lang="pt" />)
  expect(await screen.findByText('Pro')).toBeVisible()
  expect(fetch).toHaveBeenCalledWith('/api/rover/selo/rvr_' + 'r'.repeat(22), expect.objectContaining({ credentials: 'omit', cache: 'no-store' }))
  fireEvent(window, new Event('pagehide'))
  expect(screen.queryByText('Pro')).toBeNull()
  fireEvent(window, new Event('pageshow'))
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  expect(screen.queryByText('Pro')).toBeNull()
})

it('renders the Folgali patch only after a positive projection and keeps Fundador on an older relay', async () => {
  const fetch = vi.fn()
    .mockImplementationOnce(async () => Response.json({ verificado: false }))
    .mockImplementationOnce(async () => Response.json({ verificado: true }))
    .mockImplementationOnce(async () => Response.json({ verificado: false }))
  vi.stubGlobal('fetch', fetch)
  const t = karmaTexts('pt')
  const { container } = render(<>
    <BadgeRow badges={['fundador', 'verificado', 'primeira-folga', 'tagarela']} t={t} lang="pt" max={2} />
    <RoverPlanBadge uid={'rvr_' + 'r'.repeat(22)} lang="pt"
      verification={{ label: t.badgeNames.verificado, description: t.badgeHow.verificado }} />
  </>)
  expect(screen.getByText('Fundador')).toBeVisible()
  expect(screen.getByText('Primeira folga')).toBeVisible()
  const overflow = screen.getByRole('link', { name: '+1' })
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
  expect(screen.queryByText('Verificado')).toBeNull()
  fireEvent(window, new Event('pagehide'))
  fireEvent(window, new Event('pageshow'))
  expect(await screen.findAllByText('Verificado')).toHaveLength(1)
  expect(screen.getByRole('link', { name: '+1' })).toBe(overflow)
  expect(container.querySelector('[data-badge="verificado"] img')).toHaveAttribute('src', '/marca/folgali/conquistas/verificado.webp')
  expect(container.querySelector('[data-badge="verificado"]')).toHaveAttribute('title', expect.stringContaining('Benefício ativo'))
  fireEvent(window, new Event('pagehide'))
  expect(screen.queryByText('Verificado')).toBeNull()
  fireEvent(window, new Event('pageshow'))
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3))
  expect(screen.queryByText('Verificado')).toBeNull()
  expect(screen.getByRole('link', { name: '+1' })).toBe(overflow)
})
