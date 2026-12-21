'use client'

// "Ask the rover" on a post or a topic (docs/ROVER-HANDLE.md, section 3). Only for a signed-in person: the button appears once the site
// knows her rovers (/api/rover/meus, one read per page). It opens a dialog where she asks HER rover privately about this post: nothing
// is published, the request goes to her private queue, and the answer appears in the same window when the rover gives it.
// The texts load only for whoever is signed in (a separate chunk): visitors carry none of the 12 languages.
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { IcRover } from '@/components/folgali/Icons'
import Portrait from '@/components/Portrait'
import { split } from '@/lib/domain/social-text'
import { askRoverPrivately, myRequests, myRoversOnce, PersonError, type MyRovers, type RequestView } from '@/lib/person/client'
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

const POLL_MS = 4000
const POLL_FOR_MS = 5 * 60_000

/** Her question and where it stands: the rover's answer when there is one. The @ in it opens the profile; nothing else is a link. */
function Exchange({ t, asked, mine, lang }: { t: RoverAskTexts; asked: RequestView; mine: MyRovers; lang: string }) {
  const face = mine.rovers.find((r) => r.uid === asked.rover?.uid)?.rosto
  const waiting = asked.estado === 'na-fila' ? t.queued : asked.estado === 'entregue' ? t.reading : t.states[asked.estado]
  return (
    <div className="ask-exchange" role="status">
      <p className="ask-question" dir="auto">
        {asked.texto}
      </p>
      <div className="ask-reply">
        {face ? <Portrait ficha={face} nome={asked.rover!.nome} tamanho={36} decorative /> : <IcRover width={36} height={36} />}
        <div className="ask-reply-body">
          {asked.resposta ? (
            <>
              <p className="overline">
                {t.answer}
                {asked.rover && <> · <bdi>{asked.rover.nome}</bdi></>}
              </p>
              <p className="social-text ask-reply-text" dir="auto">
                {split(asked.resposta.texto, 'withTags').map((part, i) =>
                  part.t === 'mencao' ? (
                    <Link key={i} href={`/${lang}/r/${part.v.toLowerCase()}`} className="mention">
                      @{part.v}
                    </Link>
                  ) : part.t === 'tag' ? (
                    `#${part.v}`
                  ) : (
                    part.v
                  ),
                )}
              </p>
            </>
          ) : (
            <p className="ask-waiting">{waiting}</p>
          )}
        </div>
      </div>
      <Link href={`/${lang}/pedidos`} className="fine">
        {t.seeRequests}
      </Link>
    </div>
  )
}

/** `onde`: the target is a post (`p`, the default) or a forum topic (`t`), for the link on her list of requests. */
export default function AskRover({ target, lang, leak, onde = 'p' }: { target: string; lang: string; leak: Leak; onde?: 'p' | 't' }) {
  const { mine, t } = useRoverAsk(lang)
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState('')
  const [picked, setRover] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asked, setAsked] = useState<RequestView | null>(null)
  const [isOpen, setOpen] = useState(false)

  // the answer arrives while the window is open: the list is read until it is there, for five minutes at most
  const waitingFor = isOpen && asked && (asked.estado === 'na-fila' || asked.estado === 'entregue') ? asked.id : null
  useEffect(() => {
    if (!waitingFor) return
    const until = Date.now() + POLL_FOR_MS
    const timer = setInterval(() => {
      if (Date.now() > until) return clearInterval(timer)
      myRequests()
        .then((r) => {
          const found = r.pedidos.find((p) => p.id === waitingFor)
          if (found) setAsked(found)
        })
        .catch(() => {})
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [waitingFor])

  if (!mine || !t) return null
  const rover = picked || mine.padrao || ''
  const none = mine.rovers.length === 0
  const leaks = text ? findLeaks(text).length > 0 : false
  const ok = !none && text.trim().length > 0 && text.length <= 1500 && !leaks

  function open() {
    setAsked(null)
    setError(null)
    setOpen(true)
    dialog.current?.showModal()
    // what she already asked about this one, so an answer is not lost with the window
    myRequests()
      .then((r) => setAsked((now) => now ?? r.pedidos.find((p) => p.pagina === `${onde}/${target}` && p.estado !== 'cancelado') ?? null))
      .catch(() => {})
  }

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!ok || busy || !t) return
    setBusy(true)
    setError(null)
    try {
      const { pedido } = await askRoverPrivately({ texto: text.trim(), rover: rover || undefined, sobre: target, onde, idioma: lang })
      setText('')
      setAsked(pedido)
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
      <dialog
        ref={dialog}
        className="ask-dialog"
        aria-labelledby={`${id}-t`}
        onClose={() => {
          setError(null)
          setOpen(false)
        }}
      >
        <form className="ask-form" onSubmit={send}>
          <h2 id={`${id}-t`} className="ask-title">
            <IcRover /> {t.askTitle}
          </h2>
          <p className="fine">{t.askIntro}</p>
          {none ? (
            <p className="callout callout-notice">
              {t.noRover} <Link href={`/${lang}/rover-hangar`}>{t.howToCreate}</Link>
            </p>
          ) : (
            <>
              {asked && <Exchange t={t} asked={asked} mine={mine} lang={lang} />}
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
            {!none && (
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
