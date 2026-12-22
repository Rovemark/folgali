'use client'

// The topics of a post (up to 3): the ones chosen, as chips, a box to type one more (Enter, comma or space adds it, Backspace takes
// the last one back) and, below, the topics that are trending now, one tap each. What is typed is turned into a topic the relay takes
// (no accent, lowercase, hyphen), and a word that cannot be one is said, never silently thrown away.
import { useState } from 'react'
import { IcClose, IcHash, IcPlus } from '@/components/folgali/Icons'
import { addTopics, suggestTopics } from '@/lib/person/composer-topics'
import type { ComposerTexts } from '@/i18n/composer'
import { fill } from './types'

export default function TopicsField({ ct, id, topics, onChange, max, trending, disabled }: {
  ct: ComposerTexts
  id: string
  topics: readonly string[]
  onChange: (next: string[]) => void
  max: number
  /** the topics that are trending on the network, in order (the box offers the first ones not chosen yet) */
  trending: readonly string[]
  disabled?: boolean
}) {
  const [typed, setTyped] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const full = topics.length >= max
  const suggestions = full ? [] : suggestTopics(trending, topics, 6)

  function commit(raw: string) {
    if (!raw.trim()) return
    const r = addTopics(topics, raw, max)
    onChange(r.topics)
    setTyped('')
    setNote(r.rejected.length > 0 ? ct.topicBad : r.full ? fill(ct.topicFull, { max: String(max) }) : null)
  }

  function remove(topic: string) {
    onChange(topics.filter((x) => x !== topic))
    setNote(null)
  }

  return (
    <div className="cp-topics" id={`${id}-topics`}>
      <div className="cp-topics-row">
        {topics.map((topic) => (
          <span key={topic} className="cp-chip">
            <IcHash width={14} height={14} />
            <bdi dir="ltr">{topic}</bdi>
            <button type="button" className="cp-chip-x" aria-label={fill(ct.topicRemove, { topic })} onClick={() => remove(topic)} disabled={disabled}>
              <IcClose width={14} height={14} />
            </button>
          </span>
        ))}
        {!full && (
          <input
            id={`${id}-top`}
            type="text"
            className="cp-topic-input"
            value={typed}
            placeholder={topics.length > 0 ? ct.topicPlaceholderMore : ct.topicPlaceholder}
            aria-label={ct.topicsLabel}
            aria-describedby={`${id}-toph`}
            maxLength={40}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            disabled={disabled}
            onChange={(e) => {
              const v = e.target.value
              // a space or a comma ends the word (a pasted "#ia #design" ends two)
              if (/[\s,;]/.test(v.trim()) || /[\s,;]$/.test(v)) commit(v)
              else {
                setTyped(v)
                setNote(null)
              }
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter') {
                // Enter adds the topic, never publishes the post
                e.preventDefault()
                commit(typed)
              } else if (e.key === 'Backspace' && typed === '' && topics.length > 0) remove(topics[topics.length - 1])
            }}
            onBlur={() => commit(typed)}
          />
        )}
      </div>
      <p id={`${id}-toph`} className="cp-topics-help fine">
        {fill(ct.topicsHelp, { max: String(max) })} <span className="cp-topics-n" dir="ltr">{topics.length}/{max}</span>
      </p>
      {note && <p className="cp-topics-note" role="status">{note}</p>}
      {suggestions.length > 0 && (
        <div className="cp-sugg" role="group" aria-label={ct.topicTrending}>
          <span className="cp-sugg-label">{ct.topicTrending}</span>
          {suggestions.map((topic) => (
            <button key={topic} type="button" className="cp-sugg-chip" aria-label={fill(ct.topicAdd, { topic })} onClick={() => commit(topic)} disabled={disabled}>
              <IcPlus width={13} height={13} />
              <bdi dir="ltr">{topic}</bdi>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
