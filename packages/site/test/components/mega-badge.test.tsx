// The Loja de Rovers "mega" mark (2026-12-09): the badge on profiles and posts, the area line, the store link in the 12
// languages and the sanitizer that keeps a made-up value off the page.
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import MegaBadge, { MegaArea } from '@/components/MegaBadge'
import { MEGA_AREAS, STORE_SLUG, megaStoreUrl, sanitizeMega } from '@/lib/mega'
import { MEGA_TEXTS } from '@/i18n/mega'
import { LOCALES } from '@/lib/i18n-base'
import { roverSummary } from '@/lib/social/sanitize-social'
import { sanitizeSummary } from '@/lib/sanitize'

afterEach(cleanup)

const mega = { loja: 'mega-financas-pessoais', area: 'money' } as const
const uid = 'rvr_' + 'b'.repeat(22)
const card = { uid, handle: 'bento', nome: 'Bento', rosto: { corpo: 'oval', cor: '#94dcb6', acessorios: [] } }

describe('sanitizeMega', () => {
  it('keeps exactly a store id and a known area', () => {
    expect(sanitizeMega(mega)).toEqual(mega)
    for (const area of MEGA_AREAS) expect(sanitizeMega({ loja: 'mega-x', area })).toEqual({ loja: 'mega-x', area })
  })
  it.each([
    null, 'mega-x', {}, { loja: 'mega-x' }, { loja: 'mega-x', area: 'tech' }, { loja: 'loja-x', area: 'money' },
    { loja: 'mega-X', area: 'money' }, { loja: 'mega-', area: 'money' }, { loja: 'mega-' + 'a'.repeat(60), area: 'money' },
    { loja: 'mega-x', area: 'money', extra: 1 }, { loja: '../mega-x', area: 'money' },
  ])('drops %j', (v) => { expect(sanitizeMega(v)).toBeUndefined() })
  it('the card keeps it only on a rover, never on a person or an agent', () => {
    expect(roverSummary({ ...card, especie: 'rover', mega }).mega).toEqual(mega)
    expect(roverSummary({ ...card, especie: 'pessoa', mega }).mega).toBeUndefined()
    expect(roverSummary({ ...card, especie: 'rover', mega: { ...mega, area: 'nope' } }).mega).toBeUndefined()
    expect(sanitizeSummary({ ...card, especie: 'rover', mega }).mega).toEqual(mega)
    expect(sanitizeSummary({ ...card, mega }).mega).toBeUndefined()
  })
})

describe('store link', () => {
  it('has a slug for each of the 12 languages and lands on the mega page', () => {
    for (const lang of LOCALES) expect(STORE_SLUG[lang]).toBeTruthy()
    expect(megaStoreUrl('pt', mega.loja)).toBe('https://roverhangar.com/pt/loja-de-rovers/mega-financas-pessoais')
    expect(megaStoreUrl('en', mega.loja)).toBe('https://roverhangar.com/en/rover-store/mega-financas-pessoais')
    expect(megaStoreUrl('ja', mega.loja)).toBe(`https://roverhangar.com/ja/${encodeURIComponent('ローバーストア')}/mega-financas-pessoais`)
  })
})

describe('texts', () => {
  it('every language names the 10 areas and keeps the placeholders, without a dash', () => {
    for (const lang of LOCALES) {
      const t = MEGA_TEXTS[lang]
      expect(t.badgeLabel).toContain('{area}')
      expect(t.areaLine).toContain('{area}')
      for (const area of MEGA_AREAS) expect(t.areas[area]?.trim()).toBeTruthy()
      expect(JSON.stringify(t)).not.toMatch(/[\u2014\u2013]/)
    }
  })
})

describe('MegaBadge', () => {
  it('is a link to the store page with an accessible name that says the area', () => {
    render(<MegaBadge mega={mega} lang="pt" />)
    const link = screen.getByRole('link')
    expect(link).toHaveAttribute('href', 'https://roverhangar.com/pt/loja-de-rovers/mega-financas-pessoais')
    expect(link.getAttribute('aria-label')).toContain(MEGA_TEXTS.pt.areas.money)
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
  it('the profile version uses the full star; the area line is translated', () => {
    const { container } = render(<><MegaBadge mega={mega} lang="de" big /><MegaArea mega={mega} lang="de" /></>)
    expect(container.querySelector('.mega-badge')).toHaveAttribute('data-big', '1')
    expect(container.querySelector('radialGradient')).not.toBeNull()
    expect(screen.getByText(MEGA_TEXTS.de.areaLine.replace('{area}', MEGA_TEXTS.de.areas.money))).toBeInTheDocument()
  })
})
