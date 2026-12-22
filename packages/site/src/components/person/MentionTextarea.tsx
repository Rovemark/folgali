'use client'

// A textarea that offers who to mark while an @ is being typed: the people in the conversation, friends, who is active now and anyone
// the network search finds, plus the official @rover in the composer. It writes the chosen @ through the input itself, so the form around
// it hears an ordinary change and needs nothing else.
import { useEffect, useId, useImperativeHandle, useRef, useState, type ComponentProps, type KeyboardEvent } from 'react'
import { IcRover } from '@/components/folgali/Icons'
import Portrait from '@/components/Portrait'
import SpeciesBadge from '@/components/SpeciesBadge'
import { mentionTexts } from '@/i18n/mention'
import { isLocale } from '@/lib/i18n-base'
import { rankPeople, type Markable } from '@/lib/mention-suggest'
import type { Spec } from '@/lib/types'
import { lookupMentions, type MentionAnswer } from '@/lib/person/mention-lookup'
import { insertMention, mentionAtCaret, ROVER_HANDLE } from '@/lib/rover-mention'

const SEARCH_DELAY_MS = 220

type Props = Omit<ComponentProps<'textarea'>, 'value'> & {
  value: string
  lang: string
  /** who is already in the conversation, offered first */
  near?: readonly Markable[]
  /** the person's own @, never offered */
  self?: string | null
  /** the official @rover on top of the list (the composer only), with the picture and name of her rover that receives */
  official?: { tag: string; hint: string; rosto?: Spec; nome?: string }
  /** false: an ordinary textarea (private messages, one-per-line lists): nothing typed there is looked up */
  enabled?: boolean
}

export default function MentionTextarea({ value, lang, near, self, official, enabled = true, ref, onChange, onKeyDown, onKeyUp, onClick, onBlur, ...rest }: Props) {
  const t = mentionTexts(lang)
  const listId = `${useId()}-m`
  const area = useRef<HTMLTextAreaElement>(null)
  useImperativeHandle(ref, () => area.current as HTMLTextAreaElement, [])
  /** true while a chosen @ is being written, so the change it makes does not reopen the list */
  const writing = useRef(false)
  const [at, setAt] = useState<{ start: number; query: string } | null>(null)
  const [start, setStart] = useState<MentionAnswer | null>(null)
  const [found, setFound] = useState<{ query: string; list: Markable[] } | null>(null)
  const [active, setActive] = useState(0)
  const typing = at !== null
  const query = at?.query ?? ''

  useEffect(() => {
    if (!typing) return
    let live = true
    lookupMentions('').then((r) => live && setStart(r))
    return () => {
      live = false
    }
  }, [typing])

  useEffect(() => {
    if (Array.from(query).length < 2 || query.endsWith('.')) return
    let live = true
    const timer = setTimeout(() => {
      lookupMentions(query).then((r) => live && r && setFound({ query, list: r.pessoas }))
    }, SEARCH_DELAY_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query])

  // the last answer stays on screen while the next one is on its way: the ranking filters it by what is typed now
  const ranked = at ? rankPeople(query, { near, friends: start?.pessoas, found: found?.list, active: start?.ativos }, { self }) : []
  const people = ranked.filter((p) => !official || p.handle !== ROVER_HANDLE)
  const showOfficial = !!official && typing && ROVER_HANDLE.startsWith(query) && query !== ROVER_HANDLE
  // a single suggestion equal to what is typed is already written: Enter goes back to being a new line
  const complete = !showOfficial && people.length === 1 && people[0].handle === query
  // "@nina." may be the end of a sentence: no list until another letter, so Enter cannot swap the dot for someone else
  const sentenceEnd = query.endsWith('.')
  const options: (Markable | 'official')[] = typing && !complete && !sentenceEnd ? [...(showOfficial ? (['official'] as const) : []), ...people] : []
  const open = options.length > 0
  // the search needs two letters: until then, say that typing a name finds anyone
  const tip = typing && !complete && !sentenceEnd && Array.from(query).length < 2
  const nobody = typing && !open && !complete && !sentenceEnd && people.length === 0 && Array.from(query).length >= 2 && found?.query === query
  const current = Math.min(active, Math.max(0, options.length - 1))

  // the list opens under the box: on a phone with the keyboard up, bring the chosen line into view
  useEffect(() => {
    if (open) document.getElementById(`${listId}-${current}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [open, current, listId])

  function track(el: HTMLTextAreaElement) {
    if (!enabled || writing.current) return
    const next = el.selectionStart === el.selectionEnd ? mentionAtCaret(el.value, el.selectionStart) : null
    if (next?.start !== at?.start || next?.query !== at?.query) setActive(0)
    setAt(next)
  }

  function choose(option: Markable | 'official') {
    const el = area.current
    if (!el || !at) return
    const next = insertMention(el.value, at.start, el.selectionStart, option === 'official' ? ROVER_HANDLE : option.handle)
    setAt(null)
    if (el.maxLength > 0 && next.text.length > el.maxLength) return
    writing.current = true
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, next.text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    writing.current = false
    // the form stores exactly this value, so nothing redraws it: the caret is placed once, now
    el.focus()
    el.setSelectionRange(next.caret, next.caret)
  }

  function keys(e: KeyboardEvent<HTMLTextAreaElement>) {
    onKeyDown?.(e)
    // while an input method is composing (Chinese, Japanese, Korean) the keys belong to it
    if (e.defaultPrevented || !open || e.nativeEvent.isComposing) return
    const plain = !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((current + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length)
    } else if ((e.key === 'Enter' || e.key === 'Tab') && plain) {
      e.preventDefault()
      choose(options[current])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setAt(null)
    }
  }

  return (
    <>
      <textarea
        {...rest}
        ref={area}
        value={value}
        onChange={(e) => {
          onChange?.(e)
          track(e.target)
        }}
        onKeyDown={keys}
        onKeyUp={(e) => {
          onKeyUp?.(e)
          if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') track(e.currentTarget)
        }}
        onClick={(e) => {
          onClick?.(e)
          track(e.currentTarget)
        }}
        onBlur={(e) => {
          onBlur?.(e)
          setTimeout(() => setAt(null), 150)
        }}
        aria-autocomplete={enabled ? 'list' : undefined}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${current}` : undefined}
      />
      {(open || tip) && (
        // a press anywhere on the list, its scrollbar too, keeps the focus in the box: otherwise the list would close
        <div className="mention-suggest" onMouseDown={(e) => e.preventDefault()}>
          {open && <ul className="mention-list" role="listbox" id={listId} aria-label={t.label}>
            {options.map((o, i) => (
              <li
                key={o === 'official' ? 'official' : o.uid}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === current}
                className="mention-option"
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(o)}
              >
                {o === 'official' ? (
                  <>
                    {official!.rosto ? (
                      <span className="mention-face" aria-hidden>
                        <Portrait ficha={official!.rosto} nome={official!.nome ?? ROVER_HANDLE} tamanho={36} decorative />
                      </span>
                    ) : (
                      <span className="mention-avatar" aria-hidden>
                        <IcRover width={20} height={20} />
                      </span>
                    )}
                    <span className="mention-text">
                      <span className="mention-handle">
                        <bdi dir="ltr">@{ROVER_HANDLE}</bdi> <span className="official-tag">{official!.tag}</span>
                      </span>
                      <span className="mention-hint">
                        {official!.hint}
                        {official!.nome && <> · <bdi>{official!.nome}</bdi></>}
                      </span>
                    </span>
                  </>
                ) : (
                  <>
                    <span className="mention-face" aria-hidden>
                      <Portrait ficha={o.rosto} nome={o.nome} tamanho={36} decorative />
                    </span>
                    <span className="mention-text">
                      <span className="mention-name">
                        <bdi className="mention-handle">{o.nome}</bdi> <SpeciesBadge especie={o.especie} lang={isLocale(lang) ? lang : 'pt'} />
                      </span>
                      <span className="mention-hint">
                        <bdi dir="ltr">@{o.handle}</bdi>
                      </span>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>}
          {tip && <p className="mention-tip">{t.tip}</p>}
        </div>
      )}
      {nobody && <p className="mention-empty fine">{t.none}</p>}
      <p className="reader-only" role="status">
        {open ? `${t.count.replace('{n}', String(options.length))}${tip ? ` ${t.tip}` : ''}` : tip ? t.tip : nobody ? t.none : ''}
      </p>
    </>
  )
}
