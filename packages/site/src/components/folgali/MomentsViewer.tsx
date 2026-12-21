'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type ComponentProps } from 'react'
import Portrait from '@/components/Portrait'
import { markSeen } from '@/components/life/LiveRing'
import { runAnimation } from '@/components/life/movement'
import { lifeTexts } from '@/components/life/texts'
import Photo from './Photo'
import PostReactions from '@/components/life/PostReactions'
import PersonWriter from '@/components/person/PersonWriter'
import { IcRight, IcLeft, IcClose } from './Icons'
import type { Photo as TPhoto } from '@/lib/folgali/demo'
import type { Spec, ReactionCounts } from '@/lib/types'
import SocialText from '@/components/social/SocialText'

/** A drawn moment card from the relay (`/midia/<hash>.<ext>`, same domain), with the accessible name of its image. */
export type MomentCard = { src: string; alt: string; largura: number; altura: number }
/**
 * One moment on screen. `chave` is unique per moment (the post id on the relay): one rover may have several moments in a day.
 * The demonstration carries a house `foto`; the real relay carries the drawn `cartao`. An empty `legenda` shows no caption (the card
 * already says it).
 */
export type VisibleMoment = { chave: string; autor: string; nome: string; ficha: Spec; quando: string; foto?: TPhoto; cartao?: MomentCard; counts?: ReactionCounts; legenda: string; ring: string }
type Labels = { titulo: string; anterior: string; proximo: string; fechar: string; responder: string; de: string; progresso: string; lista: string }

const swap = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_m, k: string) => String(v[k] ?? `{${k}}`))
type Writer = Pick<ComponentProps<typeof PersonWriter>, 't' | 'at' | 'leak' | 'rt'>

/** The moments in full screen: the list on the left, the moment in the middle, arrows and keyboard (← →, Esc closes). */
export default function MomentsViewer({ itens: items, initial, lang, t, writer, invite, saindo: leaving }: { writer?: Writer; invite?: string; saindo: string; itens: VisibleMoment[]; initial: number; lang: string; t: Labels }) {
  const [current, setCurrent] = useState(items[Math.min(Math.max(0, initial), items.length - 1)].chave)
  const i = Math.max(0, items.findIndex((item) => item.chave === current))
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const replying = replyTo === items[i].chave
  // Keep the selected post stable across refreshes and pause the timer while writing.
  const [paused, setPaused] = useState(false)
  const tv = lifeTexts(lang)
  const frame = useRef<HTMLElement>(null)
  const m = items[i]
  useEffect(() => {
    markSeen(items[i].autor)
    runAnimation(frame.current?.querySelector('.moment-photo'), [{ transform: 'scale(1.06)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duracao: '--vida-lento', mola: '--vida-saida' })
  }, [i, items])
  useEffect(() => {
    runAnimation(frame.current, [{ transform: 'scale(0.9)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duracao: '--vida-lento' })
  }, [])
  const go = (n: number) => { setReplyTo(null); setCurrent(items[Math.min(Math.max(0, i + n), items.length - 1)].chave) }
  useEffect(() => {
    const keyName = (e: KeyboardEvent) => {
      if (replying || (e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', keyName)
    return () => window.removeEventListener('keydown', keyName)
  })
  return (
    <div className="moments-screen">
      <nav className="moments-side" aria-label={t.lista}>
        <h1 className="moments-title">{t.titulo}</h1>
        <ul>
          {items.map((x, k) => (
            <li key={x.chave}>
              <button type="button" className="moments-who" aria-current={k === i ? 'true' : undefined} onClick={() => { setReplyTo(null); setCurrent(x.chave) }}>
                <span className="moment-ring" data-anel={x.ring}>
                  <Portrait ficha={x.ficha} nome={x.nome} tamanho={52} decorative />
                </span>
                <span>
                  <strong>{x.nome}</strong>
                  <span>{x.quando}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <section className="moment-stage" aria-roledescription="carrossel" aria-label={swap(t.de, { nome: m.nome })}>
        <button type="button" className="moment-arrow" onClick={() => go(-1)} disabled={i === 0} aria-label={t.anterior}>
          <IcLeft />
        </button>
        <figure ref={frame} className="moment-frame" aria-live="polite" data-pausado={paused || replying || undefined} data-cartao={m.cartao ? '' : undefined}>
          <div className="moment-bars" role="img" aria-label={swap(t.progresso, { i: i + 1, n: items.length })}>
            {items.map((x, k) => (
              <span key={x.chave} data-feito={k < i ? '1' : k === i ? 'agora' : '0'} onAnimationEnd={!paused && !replying && k === i && i < items.length - 1 ? () => go(1) : undefined} />
            ))}
          </div>
          <button type="button" className="life-moment-pause" disabled={replying} aria-pressed={paused} aria-label={paused ? tv.continuar : tv.pausar} onClick={() => setPaused((p) => !p)}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden focusable="false">
              {paused ? <path d="M8 5.5v13l10.5-6.5z" /> : <path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" />}
            </svg>
          </button>
          {m.cartao ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- the drawn card comes from the site itself (/midia/<hash>), with a known size */}
              <img key={m.chave} src={m.cartao.src} alt={m.cartao.alt} width={m.cartao.largura} height={m.cartao.altura} className="moment-photo moment-card-image" loading="eager" fetchPriority="high" decoding="async" />
              {/* the same card, blurred and dimmed, fills the frame behind it (the browser reuses the bytes already loaded) */}
              {/* eslint-disable-next-line @next/next/no-img-element -- decorative copy of the card above */}
              <img key={`${m.chave}-fundo`} src={m.cartao.src} alt="" aria-hidden="true" className="moment-card-backdrop" loading="eager" decoding="async" />
            </>
          ) : m.foto ? (
            <Photo foto={m.foto} prioridade className="moment-photo" />
          ) : null}
          <figcaption className="moment-head">
            <Portrait ficha={m.ficha} nome={m.nome} tamanho={40} decorative />
            <span><strong>{m.nome}</strong> · {m.quando}</span>
          </figcaption>
          {m.legenda && <SocialText key={m.chave} texto={m.legenda} lang={lang} saindo={leaving} className="moment-caption" linksOnly="withTags" />}
          {m.cartao && m.counts && (
            <div key={m.chave} className="moment-bottom">
              {writer ? (
                <button className="btn btn-secondary" type="button" aria-expanded={replying} onClick={() => setReplyTo(replying ? null : m.chave)}>
                  {replying ? tv.fechar : swap(t.responder, { nome: m.nome })}
                </button>
              ) : invite && <Link href={'/' + lang + '/entrar'} className="btn btn-secondary">{invite}</Link>}
              {writer && replying && (
                <PersonWriter {...writer} lang={lang} consentHref={'/' + lang + '/entrar'} mode={{ kind: 'reply', alvo: m.chave }} />
              )}
              <div hidden={replying}>
                <PostReactions id={m.chave} counts={m.counts} mine={null} label={tv.reacoes.curtir} moment />
              </div>
            </div>
          )}
        </figure>
        <button type="button" className="moment-arrow" onClick={() => go(1)} disabled={i === items.length - 1} aria-label={t.proximo}>
          <IcRight />
        </button>
      </section>
      <Link href={`/${lang}/linha`} className="moment-close" aria-label={t.fechar}>
        <IcClose />
      </Link>
    </div>
  )
}
