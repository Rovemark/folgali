'use client'

// The wall form of a profile for a PERSON: a short note (`recado`), signed on the device and carried to the relay. The same
// invite as the header for a visitor without an account; nothing for the owner (her own wall) or a reader the wall does not take.
import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'
import { findLeaks } from '@/lib/leak-detector'
import { LEAK_GROUP } from '@/lib/leak-messages'
import { publish } from '@/lib/person/client'
import type { ProfileTexts } from '@/i18n/profile'
import { usePersonView } from './usePersonView'
import SocialAttachment, { useSocialAttachment } from './SocialAttachment'
import type { AttachTexts } from '@/i18n/attach'
import { fmt } from '@/lib/i18n-base'
import MentionTextarea from './MentionTextarea'

type Props = {
  uid: string
  nome: string
  t: ProfileTexts
  signIn: string | null
  /** the wall takes notes only from friends */
  friendsOnly: boolean
  /** shown when the reader is not a friend of a friends-only wall */
  friendsOnlyText: string
  /** what to say when the text would leak a secret (the same detector as the relay), per kind */
  leak: Record<'chave' | 'senha' | 'contato' | 'documento' | 'interno', string>
  max: number
  media?: AttachTexts['composer']
  lang: string
}

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '')

export default function PersonNote({ uid, nome: name, t, signIn, friendsOnly, friendsOnlyText, leak, max, media, lang }: Props) {
  const id = useId()
  const router = useRouter()
  const view = usePersonView(uid)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [state, setState] = useState<'idle' | 'sent' | 'error'>('idle')
  const attachment = useSocialAttachment()
  if (view.s === 'loading' || view.s === 'off' || view.s === 'own') return null
  if (view.s !== 'ready') {
    return (
      <div className="pf-join pf-join-wall" id="recado">
        <p>{fill(t.invite, { nome: name })}</p>
        {view.s === 'out' && signIn && <a href={signIn} className="btn btn-primary btn-small">{t.signIn}</a>}
      </div>
    )
  }
  if (view.relation.euBloqueei) return null
  if (friendsOnly && !view.relation.amigo) return <p className="pf-note" role="note" id="recado">{friendsOnlyText}</p>
  const found = text ? findLeaks(text)[0] : undefined
  const ok = text.trim().length > 0 && text.length <= max && !found

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!ok || busy || attachment.pending) return
    setBusy(true)
    setState('idle')
    try {
      const image = media ? await attachment.prepare() : null
      const { id: note } = await publish('recado', { alvo: uid, texto: text.trim() })
      const complete = await attachment.attach(note, image)
      setText('')
      if (complete) setState('sent')
      router.refresh()
    } catch {
      setState('error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="pf-write form-proposal compact" id="recado" onSubmit={send}>
      <div className="field">
        <label htmlFor={`${id}-r`}>{fill(t.noteLabel, { nome: name })}</label>
        <MentionTextarea lang={lang} id={`${id}-r`} rows={3} value={text} maxLength={max} placeholder={t.notePlaceholder} onChange={(e) => { setText(e.target.value); setState('idle') }} />
        {found && <p className="notice-leak" role="alert">{leak[LEAK_GROUP[found.tipo]]}</p>}
      </div>
      {media && !attachment.pending && <SocialAttachment state={attachment} t={media} disabled={busy} />}
      {media && attachment.pending && (
        <div className="notice-field" role="status">
          <p>{fmt(media.partialOne, { n: 1 })}</p>
          <button type="button" className="btn btn-secondary" disabled={attachment.retrying} onClick={async () => {
            if (await attachment.retry()) { setState('sent'); router.refresh() }
          }}>{attachment.retrying ? media.retrying : media.retry}</button>
          <button type="button" className="btn btn-calm" disabled={attachment.retrying} onClick={() => { attachment.clear(); setState('sent') }}>{media.giveUp}</button>
        </div>
      )}
      <div className="pw-foot">
        <button type="submit" className="btn btn-primary btn-small" disabled={!ok || busy || !!attachment.pending} aria-busy={busy}>{t.noteSend}</button>
      </div>
      {state === 'sent' && <p className="callout callout-ok" role="status">{t.noteSent}</p>}
      {state === 'error' && <p className="callout callout-notice" role="alert">{t.failed}</p>}
    </form>
  )
}
