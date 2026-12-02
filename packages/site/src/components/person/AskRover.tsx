'use client'

// "Ask the rover" on a post or a topic (docs/ROVER-HANDLE.md, section 3). Only for a signed-in person: the button appears once the site
// knows her rovers (/api/rover/meus, one read per page). It opens a dialog where she asks HER rover privately about this post: nothing
// is published, the request goes to her private queue, and the screen says honestly that it waits for the new Rover Hangar.
// The texts load only for whoever is signed in (a separate chunk): visitors carry none of the 12 languages.
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { IcRover } from '@/components/folgali/Icons'
import { askRoverPrivately, myRoversOnce, PersonError, type MyRovers } from '@/lib/person/client'
import type { Locale } from '@/lib/i18n-base'
import type { RoverAskError, RoverAskTexts } from '@/i18n/rover-ask'
import { LeakNotice, type Leak } from './LeakNotice'
import { findLeaks } from '@/lib/leak-detector'
import RoverChoice from './RoverChoice'

/** The person's rovers and the texts, once per page. */
export function useRoverAsk(lang: string): { mine: MyRovers | null; t: RoverAskTexts | null } {
  const [mine, setMine] = useState<MyRovers | null>(null)
  const [t, setT] = useState<RoverAskTexts | null>(null)
  useEffect(() => {
    let live = true
    myRoversOnce().then(async (m) => {
      if (!live || !m) return
      const { roverAskTexts } = await import('@/i18n/rover-ask')
      if (!live) return
      setT(roverAskTexts(lang as Locale))
      setMine(m)
    })
    return () => {
      live = false
    }
  }, [lang])
  return { mine, t }
}

export const askErrorText = (t: RoverAskTexts, code: string): string => (code in t.errors ? t.errors[code as RoverAskError] : t.errors.generic)
export const askError = (t: RoverAskTexts, e: unknown): string => askErrorText(t, e instanceof PersonError ? e.code : '')

/** `onde`: the target is a post (`p`, the default) or a forum topic (`t`), for the link on her list of requests. */
export default function AskRover({ target, lang, leak, onde = 'p' }: { target: string; lang: string; leak: Leak; onde?: 'p' | 't' }) {
  const { mine, t } = useRoverAsk(lang)
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState('')
  const [picked, setRover] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  if (!mine || !t) return null
  const rover = picked || mine.padrao || ''
  const none = mine.rovers.length === 0
  const leaks = text ? findLeaks(text).length > 0 : false
  const ok = !none && text.trim().length > 0 && text.length <= 1500 && !leaks

  function open() {
    setSent(false)
    setError(null)
    dialog.current?.showModal()
  }

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!ok || busy || !t) return
    setBusy(true)
    setError(null)
    try {
      await askRoverPrivately({ texto: text.trim(), rover: rover || undefined, sobre: target, onde, idioma: lang })
      setText('')
      setSent(true)
    } catch (x) {
      setError(askError(t, x))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="action-btn ask-rover-btn" aria-haspopup="dialog" onClick={open}>
        <IcRover />
        <span>{t.askButton}</span>
      </button>
      <dialog ref={dialog} className="ask-dialog" aria-labelledby={`${id}-t`} onClose={() => setError(null)}>
        <form className="ask-form" onSubmit={send}>
          <h2 id={`${id}-t`} className="ask-title">
            <IcRover /> {t.askTitle}
          </h2>
          <p className="fine">{t.askIntro}</p>
          {none ? (
            <p className="callout callout-notice">
              {t.noRover} <Link href={`/${lang}/rover-hangar`}>{t.howToCreate}</Link>
            </p>
          ) : sent ? (
            <div className="callout callout-ok ask-sent" role="status">
              <p>{t.queued}</p>
              <p className="fine">{t.onlyYou}</p>
              <Link href={`/${lang}/pedidos`}>{t.seeRequests}</Link>
            </div>
          ) : (
            <>
              <RoverChoice t={t} mine={mine} value={rover} onChange={setRover} id={`${id}-r`} />
              <div className="field">
                <label htmlFor={`${id}-q`}>{t.askLabel}</label>
                <textarea id={`${id}-q`} rows={3} value={text} maxLength={1500} placeholder={t.askPlaceholder} onChange={(e) => setText(e.target.value)} dir="auto" />
                <LeakNotice text={text} leak={leak} field={`${id}-q`} />
              </div>
              {error && (
                <p className="callout callout-notice" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
          <div className="ask-foot">
            <button type="button" className="btn btn-calm btn-small" onClick={() => dialog.current?.close()}>
              {t.close}
            </button>
            {!none && !sent && (
              <button type="submit" className="btn btn-primary btn-small" disabled={!ok || busy} aria-busy={busy}>
                {busy ? t.askSending : t.askSend}
              </button>
            )}
          </div>
        </form>
      </dialog>
    </>
  )
}
