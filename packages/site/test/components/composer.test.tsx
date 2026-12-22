// The post box of a person (0.12): who is writing, post or moment, the optional title, up to 3 topics (typed or trending), the +18
// mark, the preview, the shortcut, the draft kept on the device, pictures moved in order, pasted and dropped. What is signed is the
// body the protocol already takes: nothing is added when it was not used.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  personState: vi.fn(),
  publish: vi.fn(),
  uploadMedia: vi.fn(),
  publishAttachment: vi.fn(),
  prepareFile: vi.fn(),
  calls: [] as string[],
}))
vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') }, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/pt' }))
vi.mock('@/lib/rover/portrait', () => ({ portrait: vi.fn(async () => 'blob:x') }))
vi.mock('@/lib/person/device', () => ({ deviceSupported: async () => true }))
vi.mock('@/lib/person/mention-lookup', () => ({ lookupMentions: async () => ({ pessoas: [], ativos: [] }) }))
vi.mock('@/lib/person/client', async (original) => ({
  ...(await original<typeof import('@/lib/person/client')>()),
  personState: h.personState,
  publish: h.publish,
  uploadMedia: h.uploadMedia,
  publishAttachment: h.publishAttachment,
  ensureAttestation: vi.fn(),
}))
vi.mock('@/lib/person/media', async (original) => ({ ...(await original<typeof import('@/lib/person/media')>()), prepareFile: h.prepareFile }))

import PersonWriter, { type AdultTexts, type WriteMode } from '@/components/person/PersonWriter'
import { attachTexts } from '@/i18n/attach'
import { composerTexts } from '@/i18n/composer'
import { editTexts } from '@/i18n/edit'
import { personTexts } from '@/i18n/person'
import { legalDict } from '@/lib/legal-i18n'
import { PersonError } from '@/lib/person/client'
import { draftKey } from '@/lib/person/composer-draft'

const UID = `rvr_${'P'.repeat(22)}`
const POST = `ob_${'P'.repeat(43)}`
const hex = (n: number) => String(n).repeat(64)
const at = attachTexts('pt')
const ct = composerTexts('pt')
const adult: AdultTexts = { marca: legalDict('pt').adulto.marca, marcar: legalDict('pt').adulto.marcar, soMaior: legalDict('pt').adulto.soMaior }

/** A file whose first bytes are a JPEG; the number in its name tells the stand-in of the canvas which picture it is. */
const jpeg = (name: string) => new File([Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3)], name, { type: 'image/jpeg' })
const n = (file: File) => Number(/\d+/.exec(file.name)?.[0] ?? 0)

// the test browser (jsdom) has no Blob.arrayBuffer: the same read through FileReader, so the real check of the first bytes runs
if (!Blob.prototype.arrayBuffer) {
  Blob.prototype.arrayBuffer = function (this: Blob) {
    return new Promise<ArrayBuffer>((ok, fail) => {
      const r = new FileReader()
      r.onload = () => ok(r.result as ArrayBuffer)
      r.onerror = () => fail(r.error)
      r.readAsArrayBuffer(this)
    })
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  h.calls.length = 0
  h.personState.mockResolvedValue({ uid: UID, handle: 'ana', adult: true, head: null, profile: true, name: 'Ana Quadros', consent: true })
  h.prepareFile.mockImplementation(async (file: File) => ({ bytes: Uint8Array.of(n(file)), hash: hex(n(file)), width: 1200, height: 800 }))
  h.uploadMedia.mockImplementation(async (p: { hash: string }) => { h.calls.push(`upload ${p.hash[0]}`) })
  h.publish.mockImplementation(async (type: string) => { h.calls.push(`publish ${type}`); return { id: POST } })
  h.publishAttachment.mockImplementation(async (p: { hash: string }, _target: string, order: number) => {
    h.calls.push(`attach ${p.hash[0]} ordem ${order}`)
    return { id: `ob_${'x'.repeat(43)}` }
  })
  let k = 0
  URL.createObjectURL = vi.fn(() => `blob:previa-${++k}`)
  URL.revokeObjectURL = vi.fn()
})

async function box(props: { media?: boolean; trending?: string[]; withAdult?: boolean; mode?: WriteMode } = {}) {
  const user = userEvent.setup({ delay: null })
  const { media = true, trending = [], withAdult = true, mode } = props
  const reply = mode && mode.kind !== 'post'
  const out = render(
    <PersonWriter t={personTexts('pt')} at={at} media={media} leak={legalDict('pt').vazamento} lang="pt" consentHref="/pt/entrar" adult={withAdult ? adult : undefined} trending={trending} mode={mode} rt={reply ? editTexts('pt').reply : undefined} />,
  )
  const text = (await screen.findByLabelText(reply ? editTexts('pt').reply.label : 'O que você quer contar?')) as HTMLTextAreaElement
  const form = out.container.querySelector('form') as HTMLFormElement
  const publishButton = () => screen.getByRole('button', { name: reply ? editTexts('pt').reply.send : /^Publica/ })
  return { user, text, form, publishButton }
}

describe('the post box: who writes and what it offers', () => {
  it('shows who is writing, the choice between a post and a moment, and the tools', async () => {
    await box()
    const form = document.querySelector('form')!
    expect(within(form).getByText('Ana Quadros')).toBeInTheDocument()
    expect(within(form).getByText('@ana')).toBeInTheDocument()
    // the name was already drawn: what a screen reader hears is the old sentence
    expect(within(form).getByText('Escrevendo como Ana Quadros (@ana)')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Postagem' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Criar Momento' })).not.toBeChecked()
    for (const name of ['Marcar alguém', 'Tópicos', 'Título', 'Pré-visualizar', 'Marcar como +18']) expect(screen.getByRole('button', { name })).toBeInTheDocument()
    expect(screen.getByText('Anexar imagem')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver Momentos' })).toHaveAttribute('href', '/pt/momentos')
  })
  it('the +18 mark is offered only when the page gives its texts', async () => {
    await box({ withAdult: false })
    expect(screen.queryByRole('button', { name: 'Marcar como +18' })).toBeNull()
  })
  it('no pictures on the relay: no moment, no attach, the rest stays', async () => {
    await box({ media: false })
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.queryByText('Anexar imagem')).toBeNull()
    expect(screen.getByRole('button', { name: 'Tópicos' })).toBeInTheDocument()
  })
  it('the publish button says it can be reached with the keyboard shortcut', async () => {
    const { publishButton } = await box()
    expect(publishButton()).toHaveAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter')
  })
})

describe('title, topics and the +18 mark', () => {
  it('a post with nothing extra is signed as it always was', async () => {
    const { user, text, publishButton } = await box()
    await user.type(text, 'Só o texto')
    await user.click(publishButton())
    await waitFor(() => expect(h.publish).toHaveBeenCalledTimes(1))
    expect(h.publish).toHaveBeenCalledWith('postagem', { texto: 'Só o texto', topicos: [] })
  })
  it('the title tool opens a field; Enter in it goes to the text and does not publish; the title is signed', async () => {
    const { user, text, publishButton } = await box()
    expect(screen.queryByLabelText('Título (opcional)')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Título' }))
    const title = screen.getByLabelText('Título (opcional)') as HTMLInputElement
    await waitFor(() => expect(title).toHaveFocus())
    expect(title).toHaveAttribute('maxlength', '100')
    await user.type(title, '  Uma  ideia   boa {Enter}')
    expect(h.publish).not.toHaveBeenCalled()
    expect(text).toHaveFocus()
    await user.type(text, 'Texto do post')
    await user.click(publishButton())
    await waitFor(() => expect(h.publish).toHaveBeenCalledTimes(1))
    expect(h.publish).toHaveBeenCalledWith('postagem', { texto: 'Texto do post', topicos: [], titulo: 'Uma ideia boa' })
  })
  it('a title with a secret stops the post, like the text does', async () => {
    const { user, text, publishButton } = await box()
    await user.click(screen.getByRole('button', { name: 'Título' }))
    await user.type(screen.getByLabelText('Título (opcional)'), 'minha chave ghp_abcdefghijklmnopqrstuvwxyz0123456789AB')
    await user.type(text, 'Texto')
    expect(publishButton()).toBeDisabled()
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0)
  })
  it('topics: typed (Enter, comma, #), normalized, at most 3, removable, and signed in the order chosen', async () => {
    const { user, text, publishButton } = await box()
    await user.click(screen.getByRole('button', { name: 'Tópicos' }))
    const input = screen.getByLabelText('Tópicos', { selector: 'input' })
    await waitFor(() => expect(input).toHaveFocus())
    await user.type(input, 'Ação{Enter}')
    expect(screen.getByText('acao')).toBeInTheDocument()
    await user.type(input, '#Design, ia ')
    expect(screen.getByText('design')).toBeInTheDocument()
    expect(screen.getByText('ia')).toBeInTheDocument()
    // three are chosen: the field to type one more is gone and the limit is shown
    expect(screen.queryByLabelText('Tópicos', { selector: 'input' })).toBeNull()
    expect(screen.getByText('3/3')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tirar o tópico design' }))
    expect(screen.queryByText('design')).toBeNull()
    expect(screen.getByText('2/3')).toBeInTheDocument()
    await user.type(text, 'Com tópicos')
    await user.click(publishButton())
    await waitFor(() => expect(h.publish).toHaveBeenCalledTimes(1))
    expect(h.publish).toHaveBeenCalledWith('postagem', { texto: 'Com tópicos', topicos: ['acao', 'ia'] })
  })
  it('a word that cannot be a topic is said, not thrown away in silence', async () => {
    const { user } = await box()
    await user.click(screen.getByRole('button', { name: 'Tópicos' }))
    await user.type(screen.getByLabelText('Tópicos', { selector: 'input' }), '!!{Enter}')
    expect(await screen.findByText(ct.topicBad)).toBeInTheDocument()
  })
  it('the trending topics are one tap away, and the ones already chosen are not offered again', async () => {
    const { user, text, publishButton } = await box({ trending: ['design', 'ia', 'rovers', 'momento'.slice(0, 1)] })
    await user.click(screen.getByRole('button', { name: 'Tópicos' }))
    const group = screen.getByRole('group', { name: 'Em alta' })
    expect(within(group).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Adicionar o tópico design', 'Adicionar o tópico ia', 'Adicionar o tópico rovers'])
    await user.click(within(group).getByRole('button', { name: 'Adicionar o tópico ia' }))
    expect(within(screen.getByRole('group', { name: 'Em alta' })).queryByRole('button', { name: 'Adicionar o tópico ia' })).toBeNull()
    await user.type(text, 'Em alta')
    await user.click(publishButton())
    await waitFor(() => expect(h.publish).toHaveBeenCalledTimes(1))
    expect(h.publish).toHaveBeenCalledWith('postagem', { texto: 'Em alta', topicos: ['ia'] })
  })
  it('the +18 mark is on only when it is turned on, says what it means, and is signed', async () => {
    const { user, text, publishButton } = await box()
    const mark = screen.getByRole('button', { name: 'Marcar como +18' })
    expect(mark).toHaveAttribute('aria-pressed', 'false')
    await user.click(mark)
    expect(mark).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(adult.soMaior)).toBeInTheDocument()
    await user.type(text, 'Conteúdo para adultos')
    await user.click(publishButton())
    await waitFor(() => expect(h.publish).toHaveBeenCalledTimes(1))
    expect(h.publish).toHaveBeenCalledWith('postagem', { texto: 'Conteúdo para adultos', topicos: [], adulto: true })
    // the box is clean for the next one: the mark does not stay on
    await waitFor(() => expect(screen.getByRole('button', { name: 'Marcar como +18' })).toHaveAttribute('aria-pressed', 'false'))
  })
  it('a moment signs only its topic and its text, with no title, topics or mark', async () => {
    const { user, text, publishButton } = await box()
    await user.click(screen.getByRole('button', { name: 'Título' }))
    await user.type(screen.getByLabelText('Título (opcional)'), 'Título que não vai')
    await user.click(screen.getByRole('button', { name: 'Marcar como +18' }))
    await user.click(screen.getByRole('radio', { name: 'Criar Momento' }))
    // the tools that a moment does not have are gone
    for (const name of ['Título', 'Tópicos', 'Marcar como +18']) expect(screen.queryByRole('button', { name })).toBeNull()
    await user.type(text, 'Nascer do sol')
    await user.upload(document.querySelector('input[type=file]') as HTMLInputElement, jpeg('1.jpg'))
    await waitFor(() => expect(publishButton()).toBeEnabled())
    await user.click(publishButton())
    await waitFor(() => expect(h.publishAttachment).toHaveBeenCalledTimes(1))
    expect(h.publish).toHaveBeenCalledWith('postagem', { texto: 'Nascer do sol', topicos: ['momento'] })
  })
  it('a reply is just text and pictures: no title, topics, +18, preview or choice of kind', async () => {
    await box({ mode: { kind: 'reply', alvo: POST } })
    for (const name of ['Título', 'Tópicos', 'Marcar como +18', 'Pré-visualizar']) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(screen.getByRole('button', { name: 'Marcar alguém' })).toBeInTheDocument()
  })
})

describe('writing: shortcut, preview, the @ tool', () => {
  it('Ctrl+Enter publishes from the text', async () => {
    const { user, text } = await box()
    await user.type(text, 'Por atalho')
    await user.keyboard('{Control>}{Enter}{/Control}')
    await waitFor(() => expect(h.publish).toHaveBeenCalledTimes(1))
    expect(h.publish).toHaveBeenCalledWith('postagem', { texto: 'Por atalho', topicos: [] })
  })
  it('Ctrl+Enter with an empty text does nothing', async () => {
    const { user, text } = await box()
    await user.click(text)
    await user.keyboard('{Control>}{Enter}{/Control}')
    expect(h.publish).not.toHaveBeenCalled()
  })
  it('the @ tool writes an @ at the cursor, after a space when it would stick to a word', async () => {
    const { user, text } = await box()
    await user.type(text, 'Oi')
    await user.click(screen.getByRole('button', { name: 'Marcar alguém' }))
    expect(text.value).toBe('Oi @')
    await user.clear(text)
    await user.click(screen.getByRole('button', { name: 'Marcar alguém' }))
    expect(text.value).toBe('@')
  })
  it('who is writing appears with the photo of the profile, in the box and in the preview; without one, with the account photo', async () => {
    const hash = 'ab'.repeat(32)
    h.personState.mockResolvedValue({ uid: UID, handle: 'ana', adult: true, head: null, profile: true, name: 'Ana Quadros', consent: true, face: { corpo: 'pessoa', cor: '#86b6ff', acessorios: [], imagem: { hash, formato: 'jpeg' } } })
    const { user, text } = await box()
    expect(document.querySelector('.cp-head img')).toHaveAttribute('src', `/midia/${hash}.jpg`)
    await user.type(text, 'oi')
    await user.click(screen.getByRole('button', { name: 'Pré-visualizar' }))
    expect(document.querySelector('.cp-pv-head img')).toHaveAttribute('src', `/midia/${hash}.jpg`)
  })
  it('a profile with no photo of its own keeps the photo of the Rovemark account', async () => {
    await box()
    expect(document.querySelector('.cp-head img')).toHaveAttribute('src', `/api/rovemark/retrato/${UID}`)
  })
  it('the preview shows the post as it will look: name, title, mentions and tags in color, topics, +18; nothing is sent', async () => {
    const { user, text } = await box()
    await user.click(screen.getByRole('button', { name: 'Título' }))
    await user.type(screen.getByLabelText('Título (opcional)'), 'Meu título')
    await user.type(text, 'Oi @nina vamos falar de #rovers em https://exemplo.com/abc')
    await user.click(screen.getByRole('button', { name: 'Tópicos' }))
    await user.type(screen.getByLabelText('Tópicos', { selector: 'input' }), 'ia{Enter}')
    await user.click(screen.getByRole('button', { name: 'Marcar como +18' }))
    await user.click(screen.getByRole('button', { name: 'Pré-visualizar' }))
    const preview = screen.getByRole('region', { name: 'Assim vai aparecer' })
    expect(within(preview).getByText('Ana Quadros')).toBeInTheDocument()
    expect(within(preview).getByText('Meu título')).toBeInTheDocument()
    expect(within(preview).getByText('@nina')).toHaveClass('mention')
    expect(within(preview).getByText('#rovers')).toHaveClass('hashtag')
    expect(within(preview).getByText(/exemplo\.com/)).toHaveClass('link-exit')
    expect(within(preview).getByText('#ia')).toHaveClass('label-tag')
    expect(within(preview).getByText('+18')).toBeInTheDocument()
    expect(text.closest('[hidden]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Pré-visualizar' })).toHaveAttribute('aria-pressed', 'true')
    expect(h.publish).not.toHaveBeenCalled()
    // back to writing: the text is where it was left
    await user.click(screen.getByRole('button', { name: 'Pré-visualizar' }))
    expect(screen.queryByRole('region', { name: 'Assim vai aparecer' })).toBeNull()
    expect(text.closest('[hidden]')).toBeNull()
    expect(text.value).toContain('vamos falar')
  })
  it('the counter says how much is left near the end of the limit', async () => {
    const { text } = await box()
    expect(screen.queryByText('1500')).toBeNull()
    fireEvent.change(text, { target: { value: 'x'.repeat(1450) } })
    expect(screen.getByText('50')).toBeInTheDocument()
    expect(text).toHaveAttribute('maxlength', '1500')
  })
})

describe('reading mode and the details that make the box pleasant', () => {
  const file = () => document.querySelector('input[type=file]') as HTMLInputElement
  const preview = () => screen.queryByRole('region', { name: 'Assim vai aparecer' })

  it('the preview is a reading mode: topics, pictures and limits are put away, and come back as they were', async () => {
    const { user, text } = await box()
    await user.type(text, 'Algo para ler')
    await user.click(screen.getByRole('button', { name: 'Tópicos' }))
    await user.type(screen.getByLabelText('Tópicos', { selector: 'input' }), 'ia{Enter}')
    await user.upload(file(), jpeg('1.jpg'))
    const tray = await screen.findByRole('list', { name: 'Imagens escolhidas' })
    const put = [screen.getByLabelText('Tópicos', { selector: 'input' }), tray, screen.getByText(ct.limits)]
    for (const el of put) expect(el.closest('[hidden]')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Pré-visualizar' }))
    expect(preview()).not.toBeNull()
    for (const el of put) expect(el.closest('[hidden]')).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'Pré-visualizar' }))
    expect(preview()).toBeNull()
    for (const el of put) expect(el.closest('[hidden]')).toBeNull()
  })

  it('a tool that edits leaves the preview and puts the cursor in its field', async () => {
    const { user, text } = await box()
    await user.type(text, 'Algo')
    await user.click(screen.getByRole('button', { name: 'Pré-visualizar' }))
    expect(preview()).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'Título' }))
    expect(preview()).toBeNull()
    await waitFor(() => expect(screen.getByLabelText('Título (opcional)')).toHaveFocus())
    // with the title already open, leaving the preview keeps it open: the tool does not close it behind the person's back
    await user.click(screen.getByRole('button', { name: 'Pré-visualizar' }))
    await user.click(screen.getByRole('button', { name: 'Título' }))
    expect(preview()).toBeNull()
    await waitFor(() => expect(screen.getByLabelText('Título (opcional)')).toHaveFocus())
    // the same for the topics
    await user.click(screen.getByRole('button', { name: 'Pré-visualizar' }))
    await user.click(screen.getByRole('button', { name: 'Tópicos' }))
    expect(preview()).toBeNull()
    await waitFor(() => expect(screen.getByLabelText('Tópicos', { selector: 'input' })).toHaveFocus())
  })

  it('a title is one line: a line break that is pasted into it becomes a space', async () => {
    const { user } = await box()
    await user.click(screen.getByRole('button', { name: 'Título' }))
    const title = screen.getByLabelText('Título (opcional)') as HTMLTextAreaElement
    await waitFor(() => expect(title).toHaveFocus())
    await user.paste('Primeira linha\nsegunda linha')
    expect(title.value).toBe('Primeira linha segunda linha')
  })

  it('the topics box asks for the first topic in full and for one more in a short line, and follows the direction of the page', async () => {
    const { user } = await box()
    await user.click(screen.getByRole('button', { name: 'Tópicos' }))
    const input = screen.getByLabelText('Tópicos', { selector: 'input' })
    expect(input).toHaveAttribute('placeholder', ct.topicPlaceholder)
    // no direction of its own: in Arabic the placeholder starts at the right, beside the chips, like the rest of the card
    expect(input.hasAttribute('dir')).toBe(false)
    await user.type(input, 'ia{Enter}')
    expect(screen.getByLabelText('Tópicos', { selector: 'input' })).toHaveAttribute('placeholder', ct.topicPlaceholderMore)
    await user.click(screen.getByRole('button', { name: 'Tirar o tópico ia' }))
    expect(screen.getByLabelText('Tópicos', { selector: 'input' })).toHaveAttribute('placeholder', ct.topicPlaceholder)
  })

  it('in a moment the text box asks for a caption, and in a post for what the person wants to tell', async () => {
    const { user, text } = await box()
    expect(text).toHaveAttribute('placeholder', 'O que você quer contar?')
    await user.click(screen.getByRole('radio', { name: 'Criar Momento' }))
    expect(text).toHaveAttribute('placeholder', ct.momentPlaceholder)
    await user.click(screen.getByRole('radio', { name: 'Postagem' }))
    expect(text).toHaveAttribute('placeholder', 'O que você quer contar?')
  })

  it('"draft saved" sits beside the limits once something is kept, and goes away with them in the preview', async () => {
    const { user, text } = await box()
    expect(screen.queryByText(ct.draftSaved)).toBeNull()
    await user.type(text, 'Algo')
    const saved = await screen.findByText(ct.draftSaved, {}, { timeout: 3000 })
    const foot = saved.closest('.cp-foot')
    expect(foot).not.toBeNull()
    expect(foot!.querySelector('summary')).toHaveTextContent(ct.limits)
    expect(saved.closest('[hidden]')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Pré-visualizar' }))
    expect(saved.closest('[hidden]')).not.toBeNull()
  })

  describe('the text areas take the height of what is written', () => {
    // the test browser has no layout: what the browser would measure is told here
    let tall = 0
    beforeEach(() => {
      tall = 0
      Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', { configurable: true, get: () => tall })
    })
    afterEach(() => {
      delete (HTMLTextAreaElement.prototype as { scrollHeight?: number }).scrollHeight
      vi.unstubAllGlobals()
    })

    it('the text grows up to 420px and then scrolls; the title has no limit, so a long one is read whole', async () => {
      const { user, text } = await box()
      await user.click(screen.getByRole('button', { name: 'Título' }))
      const title = screen.getByLabelText('Título (opcional)') as HTMLTextAreaElement
      tall = 200
      fireEvent.change(text, { target: { value: 'um texto' } })
      expect(text.style.height).toBe('200px')
      tall = 900
      fireEvent.change(text, { target: { value: 'um texto bem maior' } })
      expect(text.style.height).toBe('420px')
      fireEvent.change(title, { target: { value: 'um título' } })
      expect(title.style.height).toBe('900px')
    })

    it('a new width (the phone turned) measures the text again; a new height, the one made here, does not start it over', async () => {
      const watchers: Array<(entries: unknown[]) => void> = []
      vi.stubGlobal('ResizeObserver', class {
        constructor(cb: (entries: unknown[]) => void) { watchers.push(cb) }
        observe() {}
        unobserve() {}
        disconnect() {}
      })
      const { text } = await box()
      tall = 100
      fireEvent.change(text, { target: { value: 'a' } })
      expect(text.style.height).toBe('100px')
      const resized = (width: number) => act(() => watchers[watchers.length - 1]([{ target: text, contentRect: { width } }]))
      tall = 160
      resized(320)
      expect(text.style.height).toBe('160px')
      tall = 240
      resized(320)
      expect(text.style.height).toBe('160px')
      resized(180)
      expect(text.style.height).toBe('240px')
    })
  })
})

describe('the draft stays on this device', () => {
  const key = draftKey(UID)
  it('what is typed is kept, and goes away when the post is out', async () => {
    const { user, text, publishButton } = await box()
    await user.click(screen.getByRole('button', { name: 'Tópicos' }))
    await user.type(screen.getByLabelText('Tópicos', { selector: 'input' }), 'ia{Enter}')
    await user.type(text, 'Ainda escrevendo')
    await waitFor(() => expect(localStorage.getItem(key)).not.toBeNull(), { timeout: 3000 })
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ titulo: '', texto: 'Ainda escrevendo', topicos: ['ia'], adulto: false })
    await user.click(publishButton())
    await waitFor(() => expect(h.publish).toHaveBeenCalledTimes(1))
    expect(localStorage.getItem(key)).toBeNull()
  })
  it('opens with the draft back, says so, and "discard" empties it', async () => {
    localStorage.setItem(key, JSON.stringify({ titulo: 'Rascunho de título', texto: 'Texto salvo', topicos: ['ia'], adulto: true }))
    const { user, text } = await box()
    expect(text.value).toBe('Texto salvo')
    expect(screen.getByLabelText('Título (opcional)')).toHaveValue('Rascunho de título')
    expect(screen.getByText('ia')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Marcar como +18' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(ct.draftBack)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: ct.draftDiscard }))
    expect(text.value).toBe('')
    expect(screen.queryByLabelText('Título (opcional)')).toBeNull()
    expect(localStorage.getItem(key)).toBeNull()
    expect(screen.queryByText(ct.draftBack)).toBeNull()
  })
  it('a draft of someone else on this browser is not theirs', async () => {
    localStorage.setItem(draftKey(`rvr_${'Z'.repeat(22)}`), JSON.stringify({ titulo: '', texto: 'De outra pessoa', topicos: [], adulto: false }))
    const { text } = await box()
    expect(text.value).toBe('')
  })
  it('a reply has no draft', async () => {
    localStorage.setItem(key, JSON.stringify({ titulo: '', texto: 'Rascunho de post', topicos: [], adulto: false }))
    const { text } = await box({ mode: { kind: 'reply', alvo: POST } })
    expect(text.value).toBe('')
  })
})

describe('pictures: move, paste, drop', () => {
  const file = () => document.querySelector('input[type=file]') as HTMLInputElement
  const previews = () => within(screen.getByRole('list', { name: 'Imagens escolhidas' })).getAllByRole('listitem')

  it('the arrows change the order the pictures are attached in', async () => {
    const { user, text, publishButton } = await box()
    await user.upload(file(), ['foto1.jpg', 'foto2.jpg', 'foto3.jpg'].map(jpeg))
    await waitFor(() => expect(previews()).toHaveLength(3))
    // the first cannot go up, the last cannot go down
    expect(screen.getByRole('button', { name: 'Subir a imagem 1' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Descer a imagem 3' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Descer a imagem 1' }))
    expect(previews().map((li) => li.querySelector('img')!.getAttribute('src'))).toEqual(['blob:previa-2', 'blob:previa-1', 'blob:previa-3'])
    await user.type(text, 'Em outra ordem')
    await user.click(publishButton())
    await waitFor(() => expect(h.publishAttachment).toHaveBeenCalledTimes(3))
    expect(h.calls.filter((c) => c.startsWith('attach'))).toEqual(['attach 2 ordem 0', 'attach 1 ordem 1', 'attach 3 ordem 2'])
  })
  it('one picture has nothing to move', async () => {
    const { user } = await box()
    await user.upload(file(), jpeg('foto1.jpg'))
    await waitFor(() => expect(previews()).toHaveLength(1))
    expect(screen.queryByRole('button', { name: /^Subir a imagem/ })).toBeNull()
  })
  it('Enter in a description does not publish the post', async () => {
    const { user, text } = await box()
    await user.upload(file(), jpeg('foto1.jpg'))
    await waitFor(() => expect(previews()).toHaveLength(1))
    await user.type(text, 'Olha')
    await user.type(screen.getByLabelText('Descrição da imagem 1 (opcional)'), 'Um gato{Enter}')
    expect(h.publish).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Descrição da imagem 1 (opcional)')).toHaveValue('Um gato')
  })
  it('a picture pasted from the clipboard is attached; a paste that has text stays text', async () => {
    const { text } = await box()
    fireEvent.paste(text, { clipboardData: { files: [jpeg('colada1.jpg')], types: ['Files'], getData: () => '' } })
    await waitFor(() => expect(previews()).toHaveLength(1))
    fireEvent.paste(text, { clipboardData: { files: [jpeg('colada2.jpg')], types: ['Files', 'text/plain'], getData: () => 'texto copiado' } })
    await new Promise((r) => setTimeout(r, 30))
    expect(previews()).toHaveLength(1)
  })
  it('a file dragged over the box says "drop to attach", and dropped it is attached', async () => {
    const { form } = await box()
    fireEvent.dragOver(form, { dataTransfer: { types: ['Files'], files: [] } })
    expect(await screen.findByText(ct.drop)).toBeInTheDocument()
    fireEvent.drop(form, { dataTransfer: { types: ['Files'], files: [jpeg('solta1.jpg'), jpeg('solta2.jpg')] } })
    await waitFor(() => expect(previews()).toHaveLength(2))
    expect(screen.queryByText(ct.drop)).toBeNull()
  })
  it('something dragged that is not a file leaves the page alone', async () => {
    const { form } = await box()
    fireEvent.dragOver(form, { dataTransfer: { types: ['text/plain'], files: [] } })
    expect(screen.queryByText(ct.drop)).toBeNull()
  })
  it('with the limit reached a dropped file is not attached, and the page is not taken to the file', async () => {
    const { form, user } = await box()
    await user.upload(file(), ['f1.jpg', 'f2.jpg', 'f3.jpg', 'f4.jpg'].map(jpeg))
    await waitFor(() => expect(previews()).toHaveLength(4))
    const dropped = fireEvent.drop(form, { dataTransfer: { types: ['Files'], files: [jpeg('f5.jpg')] } })
    // fireEvent returns false when the default was prevented: the browser does not open the file in place of the page
    expect(dropped).toBe(false)
    await new Promise((r) => setTimeout(r, 30))
    expect(previews()).toHaveLength(4)
  })
})

describe('a reply in a forum topic: what the refusal says and what it offers', () => {
  const COMMUNITY = `ob_${'C'.repeat(43)}`
  const TOPIC = `ob_${'T'.repeat(43)}`
  const rt = editTexts('pt').reply
  const forum = (access: 'aberta' | 'moderada' | 'fechada' = 'aberta'): WriteMode => ({ kind: 'forum', topico: TOPIC, em: null, comunidade: COMMUNITY, acesso: access })
  const REPLY = 'Eu levo uma de cabeça e uma pequena no bolso.'
  /** The relay refuses the first reply with `code`; the join (when asked) answers `joined`; everything after that goes through. */
  function refuseFirst(code: string, extra: Record<string, unknown> = {}, joined: unknown = 'membro') {
    let refused = false
    h.publish.mockImplementation(async (type: string) => {
      h.calls.push(`publish ${type}`)
      if (type === 'comunidade-adesao') return { resultado: joined }
      if (!refused) {
        refused = true
        throw new PersonError(403, code, extra)
      }
      return { id: POST }
    })
  }
  /** Writes the reply and sends it. */
  async function reply(access: 'aberta' | 'moderada' | 'fechada' = 'aberta') {
    const out = await box({ mode: forum(access) })
    await out.user.type(out.text, REPLY)
    await out.user.click(out.publishButton())
    return out
  }

  it('is text and pictures up to 1500 characters, and signs the reply to the topic as it always did', async () => {
    const { user, text, publishButton } = await box({ mode: forum() })
    expect(text.maxLength).toBe(1500)
    for (const name of ['Título', 'Tópicos', 'Marcar como +18', 'Pré-visualizar']) expect(screen.queryByRole('button', { name })).toBeNull()
    await user.type(text, REPLY)
    await user.click(publishButton())
    await waitFor(() => expect(h.publish).toHaveBeenCalledTimes(1))
    expect(h.publish).toHaveBeenCalledWith('resposta-forum', { topico: TOPIC, em: null, cita: null, texto: REPLY })
    expect(await screen.findByText(rt.sent)).toBeInTheDocument()
    expect(text.value).toBe('')
  })
  it('not in the community yet: the refusal says so and offers "join and reply"; what was written stays', async () => {
    refuseFirst('nao_e_membro')
    const { text } = await reply()
    expect(await screen.findByText(rt.joinNeeded)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: rt.join })).toBeInTheDocument()
    expect(text.value).toBe(REPLY)
  })
  it('"join and reply" joins the community and then sends the very same reply', async () => {
    refuseFirst('nao_e_membro')
    const { user, text } = await reply()
    await user.click(await screen.findByRole('button', { name: rt.join }))
    expect(await screen.findByText(rt.sent)).toBeInTheDocument()
    expect(h.calls).toEqual(['publish resposta-forum', 'publish comunidade-adesao', 'publish resposta-forum'])
    expect(h.publish).toHaveBeenNthCalledWith(2, 'comunidade-adesao', { comunidade: COMMUNITY, acao: 'entrar' })
    expect(h.publish).toHaveBeenNthCalledWith(3, 'resposta-forum', { topico: TOPIC, em: null, cita: null, texto: REPLY })
    expect(text.value).toBe('')
    expect(screen.queryByRole('button', { name: rt.join })).toBeNull()
  })
  it('a community that moderates entry: the request goes, the reply does not, and the screen says it waits for the moderation', async () => {
    refuseFirst('nao_e_membro', {}, 'pendente')
    const { user, text } = await reply('moderada')
    await user.click(await screen.findByRole('button', { name: rt.join }))
    expect(await screen.findByText(rt.joinPending)).toBeInTheDocument()
    expect(h.calls).toEqual(['publish resposta-forum', 'publish comunidade-adesao'])
    expect(text.value).toBe(REPLY)
  })
  it('a community that only takes invitations offers no way in', async () => {
    refuseFirst('nao_e_membro')
    await reply('fechada')
    expect(await screen.findByText(rt.joinClosed)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: rt.join })).toBeNull()
  })
  it('just joined: the refusal says when it unblocks and offers no join', async () => {
    refuseFirst('em_carencia', { retryAfterS: 600 })
    const { text } = await reply()
    expect(await screen.findByText(`${rt.wait} Libera em 10 minutos.`)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: rt.join })).toBeNull()
    expect(text.value).toBe(REPLY)
  })
  it('banned: its own sentence, and no button', async () => {
    refuseFirst('banido')
    await reply()
    expect(await screen.findByText(rt.banned)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: rt.join })).toBeNull()
  })
  it('locked topic: its own sentence, and no button', async () => {
    refuseFirst('trancado')
    await reply()
    expect(await screen.findByText(rt.locked)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: rt.join })).toBeNull()
  })
})
