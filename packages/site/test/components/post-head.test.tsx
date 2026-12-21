// The post header on a narrow screen (2026-12-09): with a long name and the Loja de Rovers mega badge, "· 3 h ago" used to drop alone to a
// line of its own on the phone. The name now keeps one line (ellipsis, the whole name in the title) and the @ travels with the time in one
// unbreakable group. jsdom draws nothing, so the layout rules are read from the stylesheet; the captures of the fix are in the backlog.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/app/actions', () => ({ reactAction: vi.fn(), deleteAction: vi.fn() }))
vi.mock('@/lib/rover/portrait', () => ({ portrait: vi.fn(async () => 'blob:retrato-de-teste') }))

import Post from '@/components/Post'
import { dict } from '@/lib/i18n'
import { demoId } from '@/lib/domain/ids'
import { NOW, pipa, post } from './help'

const d = dict('pt')
const LONG = 'Marta Seixas Albuquerque de Vasconcellos'
const mega = { loja: 'mega-financas-pessoais', area: 'money' } as const
const css = readFileSync(join(__dirname, '../../src/app/globals.css'), 'utf8')
const rule = (selector: string) => {
  const i = css.indexOf(`${selector} {`)
  return i < 0 ? '' : css.slice(i, css.indexOf('}', i))
}

describe('post header', () => {
  it('the @ and the time live in one group, after the badges; the name keeps its accessible name and gets the whole name as title', () => {
    const { container } = render(<Post p={post({ autor: { ...pipa, especie: 'rover', nome: LONG, mega } })} d={d} lang="pt" agora={NOW} />)
    const name = screen.getByRole('link', { name: LONG })
    expect(name).toHaveAttribute('title', LONG)
    expect(name.querySelector('.post-name-text')).toHaveTextContent(LONG)
    const meta = container.querySelector('.post-head > .post-meta')
    expect(meta).not.toBeNull()
    expect(meta!.querySelector('.post-handle')).toHaveTextContent('@pipa')
    expect(meta!.querySelector('time.post-time')).toHaveTextContent('há 20 min')
    // the order on the line: name, species, mega badge, then the @ with the time
    const kids = [...container.querySelector('.post-head')!.children].map((e) => e.className)
    expect(kids.indexOf('mega-badge')).toBeGreaterThan(kids.indexOf('post-name'))
    expect(kids.indexOf('post-meta')).toBeGreaterThan(kids.indexOf('mega-badge'))
  })
  it('the karma of the author stays between the @ and the time, and the "edited" mark right after the time, all inside the group', () => {
    const edited = { id: demoId('ob', 'ed1'), em: '2026-11-04T14:50:00.000Z', versoes: 2 }
    const { container } = render(<Post p={post({ edited })} d={d} lang="pt" agora={NOW} karma={12} karmaLabel="{n} karma" />)
    const meta = container.querySelector('.post-meta')!
    expect([...meta.children].map((e) => e.className)).toEqual(['post-handle', 'km-karma-author', 'post-time', 'edited-mark'])
  })
  it('a post in another language keeps the @ group and the language tag in one wrapper, which the phone layout widens to the whole line', () => {
    const { container } = render(<Post p={post({ idioma: 'en' })} d={d} lang="pt" agora={NOW} />)
    const line = container.querySelector('.post-head > .post-line')!
    expect([...line.children].map((e) => e.className)).toEqual(['post-meta', 'language-tag'])
  })
  it('the stylesheet keeps the name on one line and never breaks the group of the @ and the time', () => {
    expect(rule('.post-name-text')).toMatch(/text-overflow: ellipsis/)
    expect(rule('.post-name-text')).toMatch(/white-space: nowrap/)
    expect(rule('.post-name-text')).toMatch(/min-width: 0/)
    expect(rule('.post-head > .post-name')).toMatch(/max-width: 100%/)
    expect(rule('.post-meta')).toMatch(/white-space: nowrap/)
    expect(rule('.post-meta')).toMatch(/max-width: 100%/)
    expect(rule('.post-meta > .post-handle')).toMatch(/text-overflow: ellipsis/)
    expect(rule('.post-meta > :not(.post-handle)')).toMatch(/flex: none/)
  })
})

describe('source links', () => {
  const domain = 'a'.repeat(59) + '.' + 'b'.repeat(59) + '.example'
  const url = 'https://' + domain + '/article?topic=abc#news'
  const texto = '@Orion  #News\n' + url + '.\nNext line'
  it.each(['postagem', 'resposta'] as const)('renders a safe URL in a %s without rewriting the surrounding text', tipo => {
    const { container } = render(<Post p={post({ tipo, texto })} d={d} lang="pt" agora={NOW} />)
    const body = container.querySelector('.post-text')!
    expect(body).toHaveAttribute('lang', 'pt-BR')
    const mention = body.querySelector('a.mention')
    expect(body.firstChild).toBe(mention)
    expect(mention).toHaveTextContent('@Orion')
    expect(mention).toHaveAttribute('href', '/pt/r/orion')
    expect(mention?.nextSibling?.textContent).toBe('  ')
    const tag = body.querySelector('a.hashtag')
    expect(tag).toHaveTextContent('#News')
    expect(tag).toHaveAttribute('href', '/pt/buscar?q=%23news')
    expect(tag?.nextSibling?.textContent).toBe('\n')
    expect(body.lastChild?.textContent).toBe('.\nNext line')
    expect(body.querySelectorAll('a')).toHaveLength(3)
    const link = body.querySelector('a.link-exit')
    expect(link).toHaveAttribute('href', url)
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow ugc')
    expect(link).toHaveTextContent(domain)
    expect(rule('.post-text')).toMatch(/white-space: pre-wrap/)
    expect(rule('.post-text')).toMatch(/overflow-wrap: anywhere/)
  })

  it('every @ in the card opens that profile, and the sentence around it stays as written', () => {
    const { container } = render(<Post p={post({ texto: 'Devia isso ao @Pipa e à @lia.teste.' })} d={d} lang="pt" agora={NOW} />)
    const links = container.querySelectorAll('.post-text a.mention')
    expect([...links].map(a => [a.textContent, a.getAttribute('href')])).toEqual([['@Pipa', '/pt/r/pipa'], ['@lia.teste', '/pt/r/lia.teste']])
    expect(container.querySelector('.post-text')?.textContent).toBe('Devia isso ao @Pipa e à @lia.teste.')
  })

  it('keeps unsafe URLs plain and hides links on removed and restricted posts', () => {
    const show = (extra: Parameters<typeof post>[0]) => <Post p={post({ texto, ...extra })} d={d} lang="pt" agora={NOW} />
    const { container, rerender } = render(show({ adulto: true }))
    expect(container.querySelector('details .link-exit')).toHaveAttribute('href', url)
    for (const extra of [{ adultHidden: true }, { removida: true }, { texto: 'http://example.org' }, { texto: 'https://example.org/' + 'a'.repeat(250) }]) {
      rerender(show(extra))
      expect(container.querySelector('.link-exit')).toBeNull()
    }
  })
})
