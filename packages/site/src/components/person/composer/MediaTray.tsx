'use client'

// What was attached, as it will leave: each picture with its number, the description that may be written (read aloud to whoever cannot see
// the image), the two arrows that move it in the order and the button that takes it out; or the one video with its poster, length and
// size. The previews are the bytes that will be sent, drawn from this device.
import { IcArrowDown, IcArrowUp, IcClose, IcVideo } from '@/components/folgali/Icons'
import { ATTACH_ALT_MAX, altProblem } from '@/lib/person/media'
import { formatDuration, formatMegabytes } from '@/lib/person/video'
import type { AttachTexts } from '@/i18n/attach'
import type { VideoTexts } from '@/i18n/video'
import type { ComposerTexts } from '@/i18n/composer'
import { LeakNotice, type Leak } from '../LeakNotice'
import { fill, type Picked, type PickedVideo } from './types'

// Enter in a description must not publish the post: the box has a button for that
const noSubmit = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter') e.preventDefault()
}

export default function MediaTray({ id, lang, c, vc, ct, leak, images, clip, busy, moment, onAlt, onMove, onRemove, onClipAlt, onRemoveClip }: {
  id: string
  lang: string
  c: AttachTexts['composer']
  vc?: VideoTexts['composer']
  ct: ComposerTexts
  leak: Leak
  images: readonly Picked[]
  clip: PickedVideo | null
  busy: boolean
  moment: boolean
  onAlt: (key: string, alt: string) => void
  onMove: (key: string, by: -1 | 1) => void
  onRemove: (key: string) => void
  onClipAlt: (alt: string) => void
  onRemoveClip: () => void
}) {
  return (
    <>
      {images.length > 0 && (
        <ul className="pw-previews cp-media" aria-label={c.chosen} data-moment={moment || undefined}>
          {images.map((im, i) => {
            const field = `${id}-a-${im.key.slice(0, 12)}`
            const n = String(i + 1)
            return (
              <li key={im.key} className="pw-preview cp-media-item">
                <div className="pw-preview-photo cp-thumb">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a preview of the bytes that will leave, from this device */}
                  <img src={im.preview} alt="" width={im.prepared.width} height={im.prepared.height} />
                  {images.length > 1 && <span className="cp-thumb-n" aria-hidden>{n}</span>}
                  <button type="button" className="pw-preview-remove cp-thumb-x" aria-label={fill(c.remove, { n })} onClick={() => onRemove(im.key)} disabled={busy}>
                    <span className="pw-preview-remove-dot">
                      <IcClose width={14} height={14} />
                    </span>
                  </button>
                </div>
                <div className="pw-preview-alt cp-media-fields">
                  <label htmlFor={field}>{fill(c.altLabel, { n })}</label>
                  <input
                    id={field}
                    type="text"
                    value={im.alt}
                    placeholder={c.altPlaceholder}
                    maxLength={ATTACH_ALT_MAX}
                    autoComplete="off"
                    disabled={busy}
                    aria-invalid={altProblem(im.alt) !== null || undefined}
                    onKeyDown={noSubmit}
                    onChange={(e) => onAlt(im.key, e.target.value)}
                  />
                  <LeakNotice text={im.alt} leak={leak} field={field} />
                  {altProblem(im.alt) === 'url' && (
                    <p className="field-error" role="alert">
                      {c.errors.altUrl}
                    </p>
                  )}
                </div>
                {images.length > 1 && (
                  <div className="cp-media-move">
                    <button type="button" className="cp-icon-btn" aria-label={fill(ct.moveUp, { n })} title={fill(ct.moveUp, { n })} disabled={busy || i === 0} onClick={() => onMove(im.key, -1)}>
                      <IcArrowUp width={18} height={18} />
                    </button>
                    <button type="button" className="cp-icon-btn" aria-label={fill(ct.moveDown, { n })} title={fill(ct.moveDown, { n })} disabled={busy || i === images.length - 1} onClick={() => onMove(im.key, 1)}>
                      <IcArrowDown width={18} height={18} />
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {clip && vc && (
        <div className="pw-preview pw-preview-video cp-media-item cp-media-video" role="group" aria-label={vc.chosen}>
          <div className="pw-preview-photo pw-video-cover cp-thumb cp-thumb-video">
            {clip.posterUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- the poster this device drew from the video that will leave
              <img src={clip.posterUrl} alt={vc.posterAlt} width={clip.poster?.width} height={clip.poster?.height} />
            ) : (
              <span className="pw-video-no-cover" aria-hidden>
                <IcVideo width={28} height={28} />
              </span>
            )}
            <span className="pw-video-time" aria-hidden>
              {formatDuration(clip.clean.durationMs)}
            </span>
            <button type="button" className="pw-preview-remove cp-thumb-x" aria-label={vc.remove} onClick={onRemoveClip} disabled={busy}>
              <span className="pw-preview-remove-dot">
                <IcClose width={14} height={14} />
              </span>
            </button>
          </div>
          <div className="pw-preview-alt cp-media-fields">
            <p className="fine pw-video-summary">{fill(vc.summary, { duracao: formatDuration(clip.clean.durationMs), tamanho: formatMegabytes(clip.clean.bytes.length, lang) })}</p>
            {!clip.posterUrl && <p className="fine pw-video-note">{vc.noPoster}</p>}
            <label htmlFor={`${id}-va`}>{vc.altLabel}</label>
            <input
              id={`${id}-va`}
              type="text"
              value={clip.alt}
              placeholder={vc.altPlaceholder}
              maxLength={ATTACH_ALT_MAX}
              autoComplete="off"
              disabled={busy}
              aria-invalid={altProblem(clip.alt) !== null || undefined}
              onKeyDown={noSubmit}
              onChange={(e) => onClipAlt(e.target.value)}
            />
            <LeakNotice text={clip.alt} leak={leak} field={`${id}-va`} />
            {altProblem(clip.alt) === 'url' && (
              <p className="field-error" role="alert">
                {c.errors.altUrl}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  )
}
