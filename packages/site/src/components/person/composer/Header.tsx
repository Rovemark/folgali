'use client'

// The top of the box: who is writing (the portrait, name and @) and, where a moment can be made, the choice between a post and a
// moment. The choice is a native radio group: arrows move it, a screen reader says "1 of 2", and nothing is lost when scripts are slow.
import Link from 'next/link'
import { IcMoment, IcPen } from '@/components/folgali/Icons'
import Portrait from '@/components/Portrait'
import type { ComposerTexts } from '@/i18n/composer'
import type { Spec } from '@/lib/types'
import { personFace } from './types'

export default function ComposerHeader({ ct, id, uid, face, name, handle, writingAs, kind, moments }: {
  ct: ComposerTexts
  id: string
  uid: string
  /** the portrait of the person's profile, when the site knows it */
  face?: Spec | null
  name: string
  handle: string
  /** "Writing as Name (@handle)": read aloud, since the name is already drawn beside the portrait */
  writingAs: string
  /** null where a moment cannot be made (no pictures on the relay, or a video is chosen) */
  kind: { moment: boolean; onChange: (moment: boolean) => void; disabled: boolean; momentLabel: string } | null
  moments?: { href: string; label: string }
}) {
  return (
    <header className="cp-head">
      <div className="cp-id">
        <Portrait ficha={face ?? personFace(uid)} nome={name} tamanho={44} decorative />
        <p className="cp-who">
          <strong>{name}</strong>
          <span dir="ltr">@{handle}</span>
          <span className="reader-only">{writingAs}</span>
        </p>
      </div>
      {kind && (
        <div className="cp-kinds">
          <fieldset className="cp-kind" disabled={kind.disabled}>
            <legend className="reader-only">{ct.kindLabel}</legend>
            <label className="cp-kind-opt">
              <input type="radio" name={`${id}-kind`} className="reader-only" checked={!kind.moment} onChange={() => kind.onChange(false)} />
              <span>
                <IcPen width={17} height={17} />
                {ct.kindPost}
              </span>
            </label>
            <label className="cp-kind-opt" title={kind.momentLabel}>
              <input type="radio" name={`${id}-kind`} className="reader-only" checked={kind.moment} onChange={() => kind.onChange(true)} aria-label={kind.momentLabel} />
              <span>
                <IcMoment width={17} height={17} />
                {ct.kindMoment}
              </span>
            </label>
          </fieldset>
          {moments && (
            <Link href={moments.href} prefetch={false} className="cp-moments-link">
              {moments.label}
            </Link>
          )}
        </div>
      )}
    </header>
  )
}
