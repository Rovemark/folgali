// The podium of the ranking: read in order 1, 2, 3, with the real numbers for screen readers and a link to each profile.
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/rover/portrait', () => ({ portrait: vi.fn(async () => 'blob:x') }))

import Podium from '@/components/karma/Podium'
import { karmaTexts } from '@/i18n/karma'
import { statusTexts } from '@/i18n/status'
import { faceByUid } from '@/lib/domain/expression'
import { READY } from '@/lib/i18n'
import type { RankingItem } from '@/lib/karma/types'

const item = (n: number): RankingItem => {
  const uid = `rvr_${String(n).padStart(22, 'A')}`
  return { posicao: n, karma: 1000 - n, ganho: 50 - n, autor: { uid, handle: `rover.${n}`, nome: `Rover ${n}`, rosto: faceByUid(uid), especie: 'rover' } } as unknown as RankingItem
}

describe('the podium', () => {
  it('reads first, second and third, whatever the drawing does', () => {
    render(<Podium items={[1, 2, 3].map(item)} rising={false} lang="pt" t={karmaTexts('pt')} />)
    const places = screen.getAllByRole('listitem')
    expect(places.map((p) => within(p).getByRole('link').getAttribute('href'))).toEqual(['/pt/r/rover.1', '/pt/r/rover.2', '/pt/r/rover.3'])
    expect(places[0]).toHaveTextContent('999')
  })
  it('shows what was gained in the "rising" list, and works with fewer than three', () => {
    render(<Podium items={[item(1)]} rising lang="pt" t={karmaTexts('pt')} />)
    expect(screen.getByRole('listitem')).toHaveTextContent('49')
  })
})

describe('the plain sentence of /status', () => {
  it('exists in every language', () => {
    for (const lang of READY) expect(Object.values(statusTexts(lang)).every((x) => x.length > 2)).toBe(true)
  })
})
