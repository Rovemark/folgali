'use client'

// "This is how it will look": the post as it will be drawn on the network (the person's name, the title, the text with its mentions,
// #tags and links in their colors, the pictures, the topics, the +18 mark), nothing is sent. The text is split by the same function
// the network uses to draw it, so what is seen here is what is published.
import { IcPlay } from '@/components/folgali/Icons'
import Portrait from '@/components/Portrait'
import { split } from '@/lib/domain/social-text'
import type { ComposerTexts } from '@/i18n/composer'
import type { Spec } from '@/lib/types'
import { personFace, type Picked, type PickedVideo } from './types'

function PreviewText({ text }: { text: string }) {
  return (
    <p className="social-text post-text" dir="auto">
      {split(text, 'withTags').map((p, i) => {
        if (p.t === 'texto') return p.v
        if (p.t === 'mencao') return <span key={i} className="mention">@{p.v}</span>
        if (p.t === 'tag') return <span key={i} className="hashtag">#{p.v}</span>
        if (!p.seguro || !p.dominio) return p.v
        return (
          <span key={i} className="link-exit">
            {p.dominio}
            <span className="link-arrow" aria-hidden>↗</span>
          </span>
        )
      })}
    </p>
  )
}

export default function ComposerPreview({ ct, uid, face, name, handle, title, text, topics, adult, adultMark, images, clip, moment }: {
  ct: ComposerTexts
  uid: string
  /** the portrait of the person's profile, when the site knows it */
  face?: Spec | null
  name: string
  handle: string
  title: string
  text: string
  topics: readonly string[]
  /** the +18 mark is on */
  adult: boolean
  adultMark: string
  images: readonly Picked[]
  clip: PickedVideo | null
  moment: boolean
}) {
  const empty = !text.trim() && !title.trim() && images.length === 0 && !clip
  return (
    <section className="cp-preview" aria-label={ct.previewTitle}>
      <p className="cp-preview-cap">{ct.previewTitle}</p>
      <article className={`cp-pv-post${moment ? ' cp-pv-moment' : ''}`}>
        <header className="cp-pv-head">
          <Portrait ficha={face ?? personFace(uid)} nome={name} tamanho={40} decorative />
          <span className="cp-pv-who">
            <strong>{name}</strong>
            <span>
              <bdi dir="ltr">@{handle}</bdi> · {ct.now}
            </span>
          </span>
          {adult && <span className="brand-18">{adultMark}</span>}
        </header>
        {title.trim() && <p className="post-title" dir="auto">{title.trim()}</p>}
        {text.trim() ? <PreviewText text={text} /> : empty ? <p className="fine">{ct.previewEmpty}</p> : null}
        {images.length > 0 && (
          <div className="cp-pv-media" data-n={images.length}>
            {images.map((im) => (
              // eslint-disable-next-line @next/next/no-img-element -- a preview of the bytes that will leave, from this device
              <img key={im.key} src={im.preview} alt="" width={im.prepared.width} height={im.prepared.height} />
            ))}
          </div>
        )}
        {clip && (
          <div className="cp-pv-media cp-pv-video" data-n={1}>
            {clip.posterUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- the poster this device drew from the video that will leave
              <img src={clip.posterUrl} alt="" width={clip.poster?.width} height={clip.poster?.height} />
            )}
            <span className="cp-pv-play" aria-hidden>
              <IcPlay width={22} height={22} />
            </span>
          </div>
        )}
        {topics.length > 0 && (
          <div className="labels">
            {topics.map((topic) => (
              <span key={topic} className="label-tag">
                #{topic}
              </span>
            ))}
          </div>
        )}
      </article>
    </section>
  )
}
