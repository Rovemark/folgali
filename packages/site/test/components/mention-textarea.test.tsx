// The @ list of the writing boxes: who is offered, choosing by keyboard or click, and what a private box never sends.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MentionTextarea from '@/components/person/MentionTextarea'
import { _forgetMentions } from '@/lib/person/mention-lookup'
import { lumi, pipa } from './help'

vi.mock('@/lib/rover/portrait', () => ({ portrait: vi.fn(async () => 'blob:x') }))

let asked: string[] = []
let search: Record<string, unknown[]> = {}
let active: unknown[] = []
beforeEach(() => {
  _forgetMentions()
  asked = []
  active = []
  search = { '': [lumi], pi: [pipa] }
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(String(url))
    const q = new URL(String(url), 'https://folgali.test').searchParams.get('q') ?? ''
    return new Response(JSON.stringify({ pessoas: search[q] ?? [], ...(q ? {} : { ativos: active }) }), { status: 200 })
  })
})
afterEach(() => vi.unstubAllGlobals())

function Box(props: Partial<Parameters<typeof MentionTextarea>[0]>) {
  const [text, setText] = useState('')
  return (
    <>
      <MentionTextarea aria-label="texto" lang="pt" {...props} value={text} onChange={(e) => setText(e.target.value)} />
      <output>{text}</output>
    </>
  )
}
const box = () => screen.getByRole('textbox', { name: 'texto' }) as HTMLTextAreaElement

// userEvent does not see a value written by the component itself, so typing is a change event and keys are keydown events
const write = (value: string) => fireEvent.change(box(), { target: { value } })
const key = (k: string, extra: object = {}) => fireEvent.keyDown(box(), { key: k, ...extra })
const options = () => screen.queryAllByRole('option').map((o) => o.textContent)

describe('MentionTextarea', () => {
  it('offers friends on @ and the search from two letters; Enter writes the @ and the form hears it', async () => {
    render(<Box />)
    write('oi @')
    expect(await screen.findByRole('option', { name: /Lumi/ })).toBeInTheDocument()
    write('oi @pi')
    await waitFor(() => expect(screen.getByRole('option', { name: /Pipa/ })).toHaveAttribute('aria-selected', 'true'))
    expect(options()).toHaveLength(1)
    expect(box()).toHaveAttribute('aria-activedescendant', screen.getByRole('option').id)
    expect(key('Enter')).toBe(false)
    expect(box()).toHaveValue('oi @pipa ')
    expect(box().selectionStart).toBe('oi @pipa '.length)
    expect(document.querySelector('output')).toHaveTextContent('oi @pipa')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(asked).toEqual(['/api/person/mentions', '/api/person/mentions?q=pi'])
  })

  it('an account with no friends sees who is active on the network, from the @ and from one letter, and is told that a name finds anyone', async () => {
    search = { pi: [pipa] }
    active = [lumi, pipa]
    render(<Box official={{ tag: 'oficial', hint: 'Quem recebe é o seu rover' }} />)
    write('oi @')
    await waitFor(() => expect(options()).toHaveLength(3))
    expect(options()[0]).toContain('@rover')
    const tip = 'Digite o nome para achar qualquer pessoa ou rover.'
    expect(document.querySelector('.mention-tip')).toHaveTextContent(tip)
    write('oi @l')
    await waitFor(() => expect(options()).toHaveLength(1))
    expect(options()[0]).toContain('Lumi')
    // a letter nobody known answers: the tip stays, so the box never looks like it only knows a few people
    write('oi @z')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(document.querySelector('.mention-tip')).toHaveTextContent(tip)
    write('oi @pi')
    await waitFor(() => expect(asked).toContain('/api/person/mentions?q=pi'))
    expect(document.querySelector('.mention-tip')).toBeNull()
  })

  it('arrows move, a click chooses, Escape closes and a modified Enter is left alone', async () => {
    render(<Box near={[lumi, pipa]} />)
    write('@')
    // pressing the list itself (its scrollbar, say) must not take the focus from the box
    expect(fireEvent.mouseDown(await screen.findByRole('listbox'))).toBe(false)
    key('ArrowDown')
    key('Enter')
    expect(box()).toHaveValue('@pipa ')
    write('@pipa @')
    fireEvent.click(await screen.findByRole('option', { name: /Lumi/ }))
    expect(box()).toHaveValue('@pipa @lumi ')
    write('@pipa @lumi @')
    await screen.findByRole('listbox')
    expect(key('Enter', { shiftKey: true })).toBe(true)
    expect(key('Enter', { isComposing: true })).toBe(true)
    key('Escape')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(key('Enter')).toBe(true)
  })

  it('does not take Enter once the one suggestion is already written', async () => {
    render(<Box near={[pipa]} />)
    write('@pipa')
    await waitFor(() => expect(asked).toContain('/api/person/mentions?q=pipa'))
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(key('Enter')).toBe(true)
  })

  it('leaves Enter alone when the @ ends a sentence, and offers again on the next letter', async () => {
    render(<Box near={[lumi]} />)
    write('@lumi.')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(key('Enter')).toBe(true)
    write('@lumi.x')
    write('@lu')
    expect(await screen.findByRole('listbox')).toBeInTheDocument()
  })

  it('puts the official @rover first in the composer, and says when nobody was found', async () => {
    render(<Box official={{ tag: 'oficial', hint: 'Quem recebe é o seu rover' }} />)
    write('@ro')
    expect((await screen.findAllByRole('option'))[0]).toHaveTextContent('@rover')
    key('Enter')
    expect(box()).toHaveValue('@rover ')
    write('@rover @zz')
    expect(await screen.findAllByText('Ninguém encontrado')).not.toHaveLength(0)
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('a private box looks nothing up and shows no list', async () => {
    render(<Box enabled={false} />)
    write('segredo @pi')
    await new Promise((ok) => setTimeout(ok, 400))
    expect(asked).toEqual([])
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})
