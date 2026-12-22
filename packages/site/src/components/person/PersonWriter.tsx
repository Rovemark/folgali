'use client'

// A PERSON writes on folgali (protocol 0.7, docs/INTEGRATION-ROVEMARK-PEOPLE.md). Three moments in one box:
//   1. the device: WebCrypto Ed25519 with the private key not extractable, kept in IndexedDB (src/lib/person/device.ts);
//   2. the first profile: the person picks the @ and the name. Nothing comes from the Rovemark account (contract, section 6.4);
//      Rovemark signs the attestation for this device and the browser publishes the profile, signed here;
//   3. the composer: the leak detector runs while typing (same detector as the relay), and the post is signed on the device.
//      With `midia-livre` on the relay (protocol 0.11.0) she attaches up to 4 images: each is reduced and cleaned on the device,
//      every file is uploaded BEFORE anything is published, then the post, then one `imagem` object per image, in order.
// With `video` on the relay (0.11.0 part 3) she attaches ONE video instead: checked and cleaned on the device (container, size,
// duration, metadata out, src/lib/person/video.ts), its poster frame drawn here; the video and the poster go first (with the share of
// the upload on screen), then the post, then the `video` object. Images OR a video: choosing one hides the other.
// The same box answers (`mode`): a reply to a post (`resposta`, up to 1000 characters) or a reply in the forum (`resposta-forum`,
// up to 1500), with the same leak check and attachments. A forum refusal says what unblocks it (join the community, wait, locked),
// and "join and reply" joins an open community for her, then sends the reply.
// @rover (docs/ROVER-HANDLE.md): typing "@" offers @rover first; when the text marks @rover, the box shows (to her only) which of her
// rovers receives, and after publishing says, privately, that the request is queued. The post itself carries just "@rover".
// The post box (0.12) is a full composer, drawn in src/components/person/composer/: who is writing, post or moment, an optional title,
// the text (which grows with what is written), up to 3 topics (the trending ones one tap away), the +18 mark, a preview of how it will
// look, pictures dropped or pasted and moved in order, a counter ring, Ctrl or Command + Enter to publish, and a draft kept on this
// device only. The body it signs is the same one the protocol already takes (`titulo`, `topicos`, `adulto`): nothing new on the wire.
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { IcAt, IcCamera, IcCheck, IcEye, IcHash, IcImage, IcMoment, IcSend, IcTitle, IcVideo } from '@/components/folgali/Icons'
import { findLeaks } from '@/lib/leak-detector'
import { LeakNotice, type Leak } from './LeakNotice'
import { deviceSupported } from '@/lib/person/device'
import { PersonError, ensureAttestation, personState, publish, publishAttachment, publishVideo, uploadMedia, uploadVideo, type PersonState, type VideoReceipt } from '@/lib/person/client'
import { ATTACH_MAX, altProblem, checkPickedFile, prepareFile, type Prepared } from '@/lib/person/media'
import { formatWait, refusalText, waitOf, type Counted } from '@/lib/person/refusal'
import { causeText } from '@/lib/person/cause'
import { CAUSE_TEXTS } from '@/i18n/person-causes'
import { MOMENT_TOPIC } from '@/lib/moments'
import { momentTexts } from '@/i18n/moment'
import { composerTexts } from '@/i18n/composer'
import FirstConnections from './FirstConnections'
import { isLocale, LOCALES, type Locale } from '@/lib/i18n-base'
import { VIDEO_MIME, formatMegabytes, prepareVideo, type VideoRefusal } from '@/lib/person/video'
import { drawPoster } from '@/lib/person/video-poster'
import { mentionsRover } from '@/lib/rover-mention'
import type { Markable } from '@/lib/mention-suggest'
import MentionTextarea from './MentionTextarea'
import type { RoverAskResult } from '@/lib/person/client'
import { askErrorText, useRoverAsk } from './AskRover'
import RoverChoice from './RoverChoice'
import { EDIT_LIMITS } from '@/lib/domain/edit'
import { TOPICS_MAX } from '@/lib/person/composer-topics'
import { clearDraft, deviceStorage, readDraft, writeDraft } from '@/lib/person/composer-draft'
import CharRing from './composer/CharRing'
import ComposerHeader from './composer/Header'
import ComposerPreview from './composer/ComposerPreview'
import MediaTray from './composer/MediaTray'
import TopicsField from './composer/TopicsField'
import { ToolButton, ToolFile } from './composer/Tools'
import { fill, type Missing, type MissingVideo, type Picked, type PickedVideo } from './composer/types'
import type { AttachTexts } from '@/i18n/attach'
import type { VideoTexts } from '@/i18n/video'
import type { PersonTexts } from '@/i18n/person'
import type { EditTexts } from '@/i18n/edit'
import type { LegalUi } from '@/lib/legal-i18n'

// the leak notice moved to its own file (the inline editor uses it too); kept exported from here for who imported it before
export { LeakNotice }

const HANDLE_RE = /^[a-z0-9._]{3,30}$/

type Stage = { s: 'loading' } | { s: 'unsupported' } | { s: 'consent' } | { s: 'profile'; st: PersonState } | { s: 'compose'; st: PersonState; nome: string } | { s: 'off'; code: string }

/** What the box writes: a post (the default), a reply to a post, or a reply in a forum topic (`em`: the reply it answers, or null). */
export type WriteMode =
  | { kind: 'post'; moment?: boolean }
  | { kind: 'reply'; alvo: string }
  | { kind: 'forum'; topico: string; em: string | null; comunidade: string; acesso: 'aberta' | 'moderada' | 'fechada' }

const MAX_TEXT: Record<WriteMode['kind'], number> = { post: 1500, reply: 1000, forum: 1500 }
const TITLE_MAX = EDIT_LIMITS.postagem.titulo?.max ?? 100
/** The most the text area grows before it scrolls (px). */
const TEXT_MAX_HEIGHT = 420

/** Sizes a text area to the lines it holds (up to `max` px, past it the area scrolls). A field that is not on the screen has nothing to measure. */
function grow(el: HTMLTextAreaElement, max: number) {
  if (el.scrollHeight === 0) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, max)}px`
}

/** The texts of the +18 mark (the legal pack of the site): the box offers the mark only when it receives them. */
export type AdultTexts = Pick<LegalUi['adulto'], 'marca' | 'marcar' | 'soMaior'>

type Props = {
  t: PersonTexts
  leak: Leak
  lang: string
  consentHref: string
  /** the texts of attachments and of the refusals that say how long is left (src/i18n/attach.ts) */
  at: AttachTexts
  /** the relay announces `midia-livre`: the composer offers "attach image" */
  media?: boolean
  /** a post (default) or a reply; a reply needs `rt`, the texts of the reply box (src/i18n/edit.ts) */
  mode?: WriteMode
  rt?: EditTexts['reply']
  /** 0.11.0 part 3: the relay announces `video`: the composer offers "attach video" (needs `vt`) */
  video?: boolean
  vt?: VideoTexts
  /** who is already in this conversation: the @ list offers them first */
  near?: readonly Markable[]
  /** the +18 mark of a post (without it the box does not offer it) */
  adult?: AdultTexts
  /** the topics trending on the network now, in order: the post box offers the first ones, one tap each */
  trending?: readonly string[]
}

export default function PersonWriter({ t, leak, lang, consentHref, at, media = false, mode = { kind: 'post' }, rt, video = false, vt, near, adult, trending }: Props) {
  const id = useId()
  const [welcome, setWelcome] = useState(false)
  const [stage, setStage] = useState<Stage>({ s: 'loading' })

  useEffect(() => {
    let live = true
    ;(async () => {
      if (!(await deviceSupported())) return live && setStage({ s: 'unsupported' })
      try {
        const st = await personState()
        if (!live) return
        if (!st.consent) return setStage({ s: 'consent' })
        if (st.adult === false) return setStage({ s: 'off', code: 'minor' })
        setStage(st.profile && st.handle ? { s: 'compose', st, nome: st.name || st.handle } : { s: 'profile', st })
      } catch (e) {
        if (live) setStage({ s: 'off', code: e instanceof PersonError ? e.code : 'erro' })
      }
    })()
    return () => {
      live = false
    }
  }, [])

  if (stage.s === 'loading') return null
  if (stage.s === 'unsupported') return <p className="callout callout-notice pw-box">{t.unsupported}</p>
  if (stage.s === 'consent') {
    return (
      <p className="callout callout-notice pw-box">
        {t.needConsent} <Link href={consentHref}>{t.consentLink}</Link>
      </p>
    )
  }
  if (stage.s === 'off') {
    // not wired on this site (503) or signed out: nothing to offer here; minors and revoked accounts are told why
    if (stage.code === 'minor') return <p className="callout callout-notice pw-box">{t.errors.minor}</p>
    if (stage.code === 'atestado_revogado') return <p className="callout callout-notice pw-box">{t.errors.revoked}</p>
    return null
  }
  if (stage.s === 'profile') return <FirstProfile t={t} at={at} lang={lang} leak={leak} id={id} onDone={(st, name) => {
    setWelcome(true)
    setStage({ s: 'compose', st, nome: name })
  }} />
  return <>
    {welcome && isLocale(lang) && <FirstConnections lang={lang} uid={stage.st.uid} onClose={() => setWelcome(false)} />}
    <Composer t={t} at={at} leak={leak} id={id} lang={lang} st={stage.st} nome={stage.nome} media={media} mode={mode} rt={rt} vt={video ? vt : undefined} near={near} adult={adult} trending={trending} />
  </>
}

/**
 * A refusal as a sentence for the person. With the 0.11.0 texts (`r`), a limit says what was being counted and when it unblocks
 * ("Você chegou ao limite de postagens. Libera em 12 minutos."), and the media refusals have their own sentence.
 */
export function message(t: PersonTexts, e: unknown, r?: { t: AttachTexts['refusals']; lang: string; counted?: Counted }): string {
  const code = e instanceof PersonError ? e.code : ''
  if (r?.counted) {
    const own = refusalText(e, r.t, r.lang, r.counted)
    if (own) return own
  }
  if (code === 'handle_taken' || code === 'handle_em_uso') return t.errors.handle_taken
  if (code === 'handle_reserved') return t.errors.handle_reserved
  if (code === 'handle_invalid') return t.errors.handle_invalid
  if (code === 'minor') return t.errors.minor
  if (code === 'atestado_revogado') return t.errors.revoked
  if (code === 'limite_de_taxa' || code === 'limite' || code === 'autorizacao_esgotada') {
    const wait = r ? waitOf(e) : null
    return wait === null || !r ? t.errors.rate : `${t.errors.rate} ${r.t.unlocksIn.replace('{espera}', formatWait(wait, r.lang))}`
  }
  if (code === 'sem_sessao' || code === 'acesso_invalido' || code === 'acesso_revogado') return t.errors.signed_out
  // everything else says its cause and what to do (no network, Rovemark or the relay silent, another device moved the chain, the
  // device key refused by the browser), and an unmapped refusal shows its code: never a bare "try again"
  const lang = r?.lang && (LOCALES as readonly string[]).includes(r.lang) ? (r.lang as Locale) : null
  return lang ? causeText(CAUSE_TEXTS[lang], e) : t.errors.generic
}

function FirstProfile({ t, at, lang, leak, id, onDone }: { t: PersonTexts; at: AttachTexts; lang: string; leak: Leak; id: string; onDone: (st: PersonState, name: string) => void }) {
  const [handle, setHandle] = useState('')
  const [name, setName] = useState('')
  const [bio, setBio] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const h = handle.trim().toLowerCase().replace(/^@/, '')
  const leaks = findLeaks(`${name}\n${bio}`).length > 0
  const ok = HANDLE_RE.test(h) && !/^[._]|[._]$/.test(h) && name.trim().length > 0 && name.trim().length <= 40 && bio.length <= 280 && !leaks

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!ok || busy) return
    setBusy(true)
    setError(null)
    try {
      await ensureAttestation({ handle: h })
      await publish('perfil', { nome: name.trim(), descricao: bio.trim(), grafo: 'publico', exigirAprovacao: [] })
      onDone(await personState(), name.trim())
    } catch (x) {
      setError(message(t, x, { t: at.refusals, lang }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="box box-pad pw-box form-proposal" onSubmit={create} aria-labelledby={`${id}-pt`}>
      <h2 id={`${id}-pt`} className="pw-title">{t.profileTitle}</h2>
      <p className="fine">{t.profileIntro}</p>
      <div className="field">
        <label htmlFor={`${id}-h`}>{t.handleLabel}</label>
        <input id={`${id}-h`} type="text" value={handle} onChange={(e) => setHandle(e.target.value.toLowerCase())} autoComplete="off" spellCheck={false} maxLength={31} aria-describedby={`${id}-hh`} />
        <span id={`${id}-hh`} className="help">{t.handleHelp}</span>
      </div>
      <div className="field">
        <label htmlFor={`${id}-n`}>{t.nameLabel}</label>
        {/* empty on purpose: the profile name is what the person writes on folgali, never the Rovemark account name */}
        <input id={`${id}-n`} type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" maxLength={40} aria-describedby={`${id}-nh`} />
        <span id={`${id}-nh`} className="help">{t.nameHelp}</span>
        <LeakNotice text={name} leak={leak} field={`${id}-n`} />
      </div>
      <div className="field">
        <label htmlFor={`${id}-b`}>{t.bioLabel}</label>
        <input id={`${id}-b`} type="text" value={bio} onChange={(e) => setBio(e.target.value)} autoComplete="off" maxLength={280} />
        <LeakNotice text={bio} leak={leak} field={`${id}-b`} />
      </div>
      <p className="fine pw-device">{t.deviceNote}</p>
      {error && <p className="callout callout-notice" role="alert">{error}</p>}
      <button type="submit" className="btn btn-primary" disabled={!ok || busy} aria-busy={busy}>
        {busy ? t.creating : t.create}
      </button>
    </form>
  )
}

export type Progress =
  | { step: 'prepare' | 'post' }
  | { step: 'upload' | 'attach'; n: number; total: number }
  | { step: 'checkVideo' | 'poster' | 'attachVideo' }
  | { step: 'video'; pct: number | null }
  | null

/** What the composer is doing right now, in words ("Enviando imagem 2 de 3", "Enviando o vídeo: 40%"). Empty when it is idle. */
export function progressLabel(p: Progress, c: AttachTexts['composer'], vc?: VideoTexts['composer']): string {
  if (p === null) return ''
  if (p.step === 'video') return !vc ? c.posting : p.pct === null ? vc.uploadingPlain : fill(vc.uploading, { pct: String(p.pct) })
  if (p.step === 'checkVideo') return vc?.checking ?? c.preparing
  if (p.step === 'poster') return vc?.uploadingPoster ?? c.posting
  if (p.step === 'attachVideo') return vc?.attaching ?? c.posting
  if (!('n' in p)) return p.step === 'prepare' ? c.preparing : c.posting
  return fill(p.step === 'upload' ? c.uploading : c.attaching, { n: String(p.n), total: String(p.total) })
}

/**
 * The type and body of what the box publishes, by mode. A moment is a post with the moment topic and one picture. A post may also
 * carry a title, up to 3 topics and the +18 mark; each goes only when it was filled in (an empty one is not sent, so the body stays
 * what it always was).
 */
export function writeOf(mode: WriteMode, text: string, moment: boolean, extra: { title?: string; topics?: readonly string[]; adult?: boolean } = {}): [string, Record<string, unknown>] {
  if (mode.kind === 'reply') return ['resposta', { alvo: mode.alvo, texto: text }]
  if (mode.kind === 'forum') return ['resposta-forum', { topico: mode.topico, em: mode.em, cita: null, texto: text }]
  const body: Record<string, unknown> = { texto: text, topicos: moment ? [MOMENT_TOPIC] : [...(extra.topics ?? [])] }
  const title = (extra.title ?? '').trim().replace(/\s+/g, ' ')
  if (!moment && title) body.titulo = title
  if (!moment && extra.adult) body.adulto = true
  return ['postagem', body]
}

const previewOf = (p: Prepared) => URL.createObjectURL(new Blob([p.bytes as BlobPart], { type: 'image/jpeg' }))
const forget = (p: Picked) => URL.revokeObjectURL(p.preview)
const forgetVideo = (v: PickedVideo) => {
  if (v.posterUrl) URL.revokeObjectURL(v.posterUrl)
}
const isVideoFile = (f: File) => f.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(f.name)

/** Why a picked video does not go, in words, with the numbers that passed the limit. */
export function videoPickProblem(r: VideoRefusal, vc: VideoTexts['composer'], lang: string): string {
  const s = vc.errors[r.reason]
  if (r.reason === 'big') return fill(s, { mb: formatMegabytes(r.bytes ?? 0, lang) })
  if (r.reason === 'long') return fill(s, { s: String(Math.round((r.durationMs ?? 0) / 1000)) })
  if (r.reason === 'dims') return fill(s, { w: String(r.width ?? 0), h: String(r.height ?? 0) })
  return s
}

const LIMIT_CODES = new Set(['limite_de_taxa', 'limite', 'autorizacao_esgotada'])

/**
 * A refusal of the relay on a video (the upload or the `video` object), in words; a limit says when it unblocks. Null for a code
 * that is not about the video: the caller keeps its own sentence.
 */
export function videoRefusal(e: unknown, vr: VideoTexts['refusals'], ar: AttachTexts['refusals'], lang: string): string | null {
  const code = e instanceof PersonError ? e.code : ''
  const wait = waitOf(e)
  const when = wait === null ? ar.later : ar.unlocksIn.replace('{espera}', formatWait(wait, lang))
  if (LIMIT_CODES.has(code)) return `${vr.rate} ${when}`
  if (code === 'conta_nova') return `${vr.young} ${when}`
  if (code === 'rele_indisponivel') return `${vr.unavailable} ${when}`
  const fixed: Record<string, keyof VideoTexts['refusals']> = {
    cota_de_midia: 'quota', midia_recusada: 'refused', limite_de_estrutura: 'structure', video_grande: 'big', video_longo: 'long',
    dimensoes_grandes: 'dims', formato_nao_aceito: 'codec', video_invalido: 'invalid', hash_divergente: 'invalid',
  }
  return fixed[code] ? vr[fixed[code]] : null
}

/**
 * A forum refusal in words, with what unblocks it: join the community (`join`: the box can do it), a wait after joining, a ban, a
 * locked topic. Null for any other code: the caller keeps its own sentence.
 */
export function forumRefusal(e: unknown, rt: EditTexts['reply'], at: AttachTexts['refusals'], lang: string, access: 'aberta' | 'moderada' | 'fechada'): { text: string; join: boolean } | null {
  const code = e instanceof PersonError ? e.code : ''
  if (code === 'nao_e_membro') return access === 'fechada' ? { text: rt.joinClosed, join: false } : { text: rt.joinNeeded, join: true }
  if (code === 'banido') return { text: rt.banned, join: false }
  if (code === 'trancado') return { text: rt.locked, join: false }
  if (code === 'em_carencia') {
    const wait = waitOf(e)
    return { text: `${rt.wait} ${wait === null ? at.later : at.unlocksIn.replace('{espera}', formatWait(wait, lang))}`, join: false }
  }
  return null
}

/** Ctrl on most keyboards, the Command symbol on Apple ones: what the shortcut hint says. */
const shortcutKey = () => (typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl')

function Composer({ t, at, leak, id, lang, st, nome: name, media, mode, rt, vt, near, adult, trending }: { t: PersonTexts; at: AttachTexts; leak: Leak; id: string; lang: string; st: PersonState; nome: string; media: boolean; mode: WriteMode; rt?: EditTexts['reply']; vt?: VideoTexts; near?: readonly Markable[]; adult?: AdultTexts; trending?: readonly string[] }) {
  const c = at.composer
  const vc = vt?.composer
  const ct = composerTexts(lang)
  const router = useRouter()
  // the texts of the reply box, only when replying (narrows `rt` for the screen below)
  const rtx = mode.kind !== 'post' ? rt : undefined
  const replying = rtx !== undefined
  const isPost = mode.kind === 'post'
  const max = MAX_TEXT[mode.kind]
  const mt = momentTexts[isLocale(lang) ? lang : 'pt']
  // what was being written when the person left, kept on this device (the post box only; read once, when the box opens)
  const [draft] = useState(() => (isPost ? readDraft(deviceStorage(), st.uid) : null))
  const [moment, setMoment] = useState(mode.kind === 'post' && media && !!mode.moment)
  const imageLimit = moment ? 1 : ATTACH_MAX
  const [joinOffer, setJoinOffer] = useState(false)
  const [text, setText] = useState(draft?.texto ?? '')
  const [title, setTitle] = useState(draft?.titulo ?? '')
  const [topics, setTopics] = useState<string[]>(draft?.topicos ?? [])
  const [adultMark, setAdultMark] = useState(draft?.adulto ?? false)
  const [restored, setRestored] = useState(draft !== null)
  const [saved, setSaved] = useState(draft !== null)
  const [showTitle, setShowTitle] = useState(false)
  const [showTopics, setShowTopics] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [images, setImages] = useState<Picked[]>([])
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<Progress>(null)
  const [error, setError] = useState<string | null>(null)
  const [pickError, setPickError] = useState<string | null>(null)
  const [done, setDone] = useState<'published' | 'moment' | 'recovered' | 'recoveredVideo' | 'joinPending' | null>(null)
  const [partial, setPartial] = useState<{ post: string; total: number; missing: Missing[] } | null>(null)
  const [clip, setClip] = useState<PickedVideo | null>(null)
  const [partialVideo, setPartialVideo] = useState<MissingVideo | null>(null)
  const held = useRef<Picked[]>([])
  const heldVideo = useRef<PickedVideo[]>([])
  // @rover: her rovers and the texts (loaded once per page), her choice and the private result (the list is MentionTextarea's)
  const { mine: myRovers, t: ra } = useRoverAsk(lang)
  const form = useRef<HTMLFormElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const titleInput = useRef<HTMLTextAreaElement>(null)
  // what a tool asked the cursor to go to (a new object each time, so asking for the same field again counts)
  const [focusReq, setFocusReq] = useState<{ field: 'title' | 'topics' } | null>(null)
  const [picked, setRoverPick] = useState('')
  // her choice, or the default the server gave (the last one she used, or the first of her list)
  const roverPick = picked || myRovers?.padrao || ''
  const [roverResult, setRoverResult] = useState<RoverAskResult | null>(null)
  const [modKey] = useState(shortcutKey)
  // what the box offers: a post has the full set; a moment is a picture and a caption; a reply is the text and the pictures
  const offerTitle = isPost && !moment
  const offerTopics = isPost && !moment
  const offerAdult = isPost && !moment && adult !== undefined
  /** "draft saved on this device": only for a post, and not while the banner of the draft that came back is on screen */
  const showSaved = isPost && saved && !restored
  const titleOpen = offerTitle && (showTitle || title !== '')
  const topicsOpen = offerTopics && (showTopics || topics.length > 0)
  const marksRover = ra !== null && mentionsRover(offerTitle ? `${title}\n${text}` : text)
  const receiving = myRovers?.rovers.find((r) => r.uid === (roverPick || myRovers.padrao))
  const leaks = useMemo(() => (text ? findLeaks(text).length > 0 : false), [text])
  const titleLeaks = useMemo(() => (offerTitle && title ? findLeaks(title).length > 0 : false), [offerTitle, title])
  const altStops = [...images.map((i) => i.alt), ...(clip ? [clip.alt] : [])].some((alt) => altProblem(alt) !== null || findLeaks(alt).length > 0)
  const videoRefusalText = (x: unknown) => (vt ? videoRefusal(x, vt.refusals, at.refusals, lang) : null) ?? refusal(x, 'images')
  const ok = (!moment || (images.length === 1 && !clip)) && text.trim().length > 0 && text.length <= max && !leaks && !titleLeaks && !altStops
  const refusal = (x: unknown, counted: Counted) => message(t, x, { t: at.refusals, lang, counted })

  // the phone's "Write" button lands on #escrever: the cursor goes straight into the box
  useEffect(() => {
    if (mode.kind === 'post' && window.location.hash === '#escrever') area.current?.focus()
  }, [mode.kind])

  // the previews are object URLs: whatever is still held when the composer leaves the page is released
  useEffect(() => {
    held.current = [...images, ...(partial?.missing.map((m) => m.picked) ?? [])]
  }, [images, partial])
  useEffect(() => {
    heldVideo.current = [...(clip ? [clip] : []), ...(partialVideo ? [partialVideo.picked] : [])]
  }, [clip, partialVideo])
  useEffect(
    () => () => {
      held.current.forEach(forget)
      heldVideo.current.forEach(forgetVideo)
    },
    [],
  )

  // the draft: what was typed is kept on this device half a second after the typing stops, and goes away when the post is published or everything is erased
  useEffect(() => {
    if (!isPost) return
    const timer = setTimeout(() => {
      setSaved(writeDraft(deviceStorage(), st.uid, { titulo: title, texto: text, topicos: topics, adulto: adultMark }))
    }, 500)
    return () => clearTimeout(timer)
  }, [isPost, st.uid, title, text, topics, adultMark])

  // the text area grows with what is written, up to a height; past it, it scrolls
  useLayoutEffect(() => {
    if (area.current) grow(area.current, TEXT_MAX_HEIGHT)
  }, [text, previewing, titleOpen])
  // the title wraps too: a long one is read whole, on a phone as well
  useLayoutEffect(() => {
    if (titleInput.current) grow(titleInput.current, Infinity)
  }, [title, previewing, titleOpen])
  // a new width (the phone turned, the window resized) breaks the lines in other places: both fields take the height they now need
  useEffect(() => {
    const fields = [area.current, titleInput.current].filter((f): f is HTMLTextAreaElement => f !== null)
    if (fields.length === 0 || typeof ResizeObserver === 'undefined') return
    const widths = new Map<Element, number>()
    const watch = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.round(entry.contentRect.width)
        // only a change of width counts: a change of height is the one made here, and must not start it again
        if (widths.get(entry.target) === w) continue
        widths.set(entry.target, w)
        grow(entry.target as HTMLTextAreaElement, entry.target === area.current ? TEXT_MAX_HEIGHT : Infinity)
      }
    })
    for (const f of fields) watch.observe(f)
    return () => watch.disconnect()
  }, [titleOpen])

  // a tool that opens a field hands the cursor to it once the field is on the screen. It runs only in the commit that carries the
  // request (and so the field), never in another render that happens to come first and would use it up before the field exists
  useEffect(() => {
    if (!focusReq) return
    if (focusReq.field === 'title') titleInput.current?.focus()
    else document.getElementById(`${id}-top`)?.focus()
  }, [focusReq, id])

  /** Pictures (chosen, dropped or pasted): the format is checked by the first bytes, animation and size before the browser decodes anything. */
  async function addImages(files: File[]) {
    if (!files.length || busy) return
    setPickError(null)
    setDone(null)
    setBusy(true)
    setProgress({ step: 'prepare' })
    const room = imageLimit - images.length
    let problem: keyof AttachTexts['composer']['errors'] | null = files.length > room ? 'tooMany' : null
    const added: Picked[] = []
    for (const file of files.slice(0, room)) {
      try {
        // format by the first bytes, animation and size are checked before the browser decodes anything
        const refused = await checkPickedFile(file)
        if (refused) {
          problem = refused
          continue
        }
        const prepared = await prepareFile(file)
        if ([...images, ...added].some((x) => x.prepared.hash === prepared.hash)) problem = 'repeated'
        else added.push({ key: prepared.hash, prepared, preview: previewOf(prepared), alt: '' })
      } catch (x) {
        problem = x instanceof Error && x.message === 'too_big' ? 'tooHeavy' : 'broken'
      }
    }
    setImages((cur) => [...cur, ...added].slice(0, imageLimit))
    setProgress(null)
    setBusy(false)
    if (problem) setPickError(c.errors[problem])
  }

  /** One video: the size and the container are checked before the file is read whole, then it is cleaned and its poster drawn. */
  async function addVideo(file: File | undefined) {
    if (!file || busy || !vc || images.length > 0 || clip) return
    setPickError(null)
    setDone(null)
    setBusy(true)
    setProgress({ step: 'checkVideo' })
    try {
      const r = await prepareVideo(file)
      if (!r.ok) return setPickError(videoPickProblem(r, vc, lang))
      const poster = await drawPoster(r.bytes, VIDEO_MIME[r.format]).catch(() => null)
      setClip({ clean: r, poster, posterUrl: poster ? previewOf(poster) : null, alt: '' })
    } catch {
      setPickError(vc.errors.broken)
    } finally {
      setProgress(null)
      setBusy(false)
    }
  }

  function pickVideo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    void addVideo(file)
  }

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    void addImages(files)
  }

  function removeVideo() {
    if (clip) forgetVideo(clip)
    setClip(null)
    setPickError(null)
  }

  function remove(key: string) {
    images.filter((x) => x.key === key).forEach(forget)
    setImages((cur) => cur.filter((x) => x.key !== key))
    setPickError(null)
  }

  /** The order of the pictures is the order they are attached to the post: the arrows swap one with its neighbour. */
  function move(key: string, by: -1 | 1) {
    setImages((cur) => {
      const i = cur.findIndex((x) => x.key === key)
      const j = i + by
      if (i < 0 || j < 0 || j >= cur.length) return cur
      const next = [...cur]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }

  function chooseKind(next: boolean) {
    setMoment(next)
    setDone(null)
    setPreviewing(false)
  }

  // a tool that edits (title, topics) leaves the preview first: the field it opens is then on the screen to be filled
  function toggleTitle() {
    const leaving = previewing
    if (leaving) setPreviewing(false)
    if (!titleOpen) {
      setFocusReq({ field: 'title' })
      setShowTitle(true)
    } else if (title === '' && !leaving) setShowTitle(false)
    else if (leaving) setFocusReq({ field: 'title' })
    else titleInput.current?.focus()
  }

  function toggleTopics() {
    const leaving = previewing
    if (leaving) setPreviewing(false)
    if (!topicsOpen) {
      setFocusReq({ field: 'topics' })
      setShowTopics(true)
    } else if (topics.length === 0 && !leaving) setShowTopics(false)
    else if (leaving) setFocusReq({ field: 'topics' })
    else document.getElementById(`${id}-top`)?.focus()
  }

  /** The "@" tool: writes an @ where the cursor is (after a space when it would stick to a word) and lets the list of people open. */
  function insertAt() {
    const el = area.current
    if (!el || busy) return
    el.focus()
    const start = el.selectionStart ?? el.value.length
    const end = el.selectionEnd ?? start
    const before = el.value.slice(0, start)
    const mark = before !== '' && !/\s$/.test(before) ? ' @' : '@'
    const next = before + mark + el.value.slice(end)
    if (next.length > max) return
    // the same way the list writes a chosen @: through the input itself, so the form hears an ordinary change
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, next)
    const caret = start + mark.length
    el.setSelectionRange(caret, caret)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }

  function discardDraft() {
    clearDraft(deviceStorage(), st.uid)
    setText('')
    setTitle('')
    setTopics([])
    setAdultMark(false)
    setShowTitle(false)
    setShowTopics(false)
    setRestored(false)
    setSaved(false)
    area.current?.focus()
  }

  /** Ctrl or Command + Enter publishes, from the text and from the title (the plain Enter of the title goes to the text). */
  function shortcut(e: React.KeyboardEvent) {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      form.current?.requestSubmit()
    }
  }

  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')

  /** A picture pasted from the clipboard (a screenshot, a copied image) is attached; a paste that has text keeps being text. */
  function onPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const data = e.clipboardData
    if (!data || data.getData('text/plain') !== '' || !offerImages || busy || partial || partialVideo) return
    const pictures = Array.from(data.files).filter((f) => f.type.startsWith('image/'))
    if (pictures.length === 0) return
    e.preventDefault()
    void addImages(pictures)
  }

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!ok || busy) return
    setBusy(true)
    setError(null)
    setPickError(null)
    setDone(null)
    const sending = images
    const sendingVideo = clip
    const stop = (why: string) => {
      setError(why)
      setProgress(null)
      setBusy(false)
    }
    // 1. every file first: a refusal of format, size or limit happens before anything is published. The video and its poster go
    // first; a poster the relay refuses does not hold the video back (it goes without one)
    let receipt: VideoReceipt | null = null
    let poster: string | null = null
    if (sendingVideo && vc) {
      setProgress({ step: 'video', pct: null })
      try {
        receipt = await uploadVideo(sendingVideo.clean, (f) => setProgress({ step: 'video', pct: Math.round(f * 100) }))
      } catch (x) {
        return stop(`${vc.uploadFailed} ${videoRefusalText(x)}`)
      }
      if (sendingVideo.poster) {
        setProgress({ step: 'poster' })
        try {
          await uploadMedia(sendingVideo.poster)
          poster = sendingVideo.poster.hash
        } catch {
          poster = null
        }
      }
    }
    for (const [i, im] of sending.entries()) {
      setProgress({ step: 'upload', n: i + 1, total: sending.length })
      try {
        await uploadMedia(im.prepared)
      } catch (x) {
        return stop(`${fill(c.uploadFailed, { n: String(i + 1) })} ${refusal(x, 'images')}`)
      }
    }
    // 2. the post (or the reply)
    let post: string
    setProgress({ step: 'post' })
    setJoinOffer(false)
    setRoverResult(null)
    // the rover choice goes to this site only, and only when the text marks @rover
    const roverAsk = marksRover && myRovers ? { roverAsk: { rover: roverPick || undefined, idioma: lang } } : null
    try {
      const payload = writeOf(mode, text.trim(), moment, { title, topics, adult: adultMark })
      const out = roverAsk ? await publish(...payload, roverAsk) : await publish(...payload)
      post = out.id
      setRoverResult(out.pedidoAoRover ?? null)
    } catch (x) {
      const forum = mode.kind === 'forum' && rt ? forumRefusal(x, rt, at.refusals, lang, mode.acesso) : null
      if (forum?.join) setJoinOffer(true)
      return stop(x instanceof PersonError && x.code === 'vazamento' ? leak.chave : forum ? forum.text : refusal(x, 'posts'))
    }
    // the post is out: the box is clean for the next one, and the draft of this one is gone
    setText('')
    setTitle('')
    setTopics([])
    setAdultMark(false)
    setShowTitle(false)
    setShowTopics(false)
    setPreviewing(false)
    setRestored(false)
    setSaved(false)
    clearDraft(deviceStorage(), st.uid)
    // 3. one `imagem` object per image, in order. The post is out: an image that fails does not take it back
    const missing: Missing[] = []
    for (const [i, im] of sending.entries()) {
      setProgress({ step: 'attach', n: i + 1, total: sending.length })
      try {
        await publishAttachment(im.prepared, post, i, im.alt)
        forget(im)
      } catch (x) {
        missing.push({ index: i, picked: im, reason: refusal(x, 'images') })
      }
    }
    setImages([])
    // 3b. the `video` object, with the numbers exactly as the relay answered the upload
    let videoMissing: MissingVideo | null = null
    if (sendingVideo && receipt) {
      setProgress({ step: 'attachVideo' })
      try {
        await publishVideo(receipt, post, poster, sendingVideo.alt)
        forgetVideo(sendingVideo)
      } catch (x) {
        videoMissing = { post, receipt, poster, picked: sendingVideo, reason: videoRefusalText(x) }
      }
      setClip(null)
    }
    setProgress(null)
    setBusy(false)
    if (videoMissing) setPartialVideo(videoMissing)
    else if (missing.length) setPartial({ post, total: sending.length, missing })
    else if (moment) {
      setDone('moment')
      setMoment(false)
      router.refresh()
    } else setDone('published')
    // a reply shows up in the conversation right away (the site forgot its short read cache when she published)
    if (replying) router.refresh()
  }

  /**
   * "Join the community and reply": an open community takes her at once, then the reply goes; a moderated one gets a join request,
   * and the box says she replies once it is accepted.
   */
  async function joinAndSend(e: React.MouseEvent) {
    if (mode.kind !== 'forum' || busy) return
    setBusy(true)
    setError(null)
    let result: unknown
    try {
      result = ((await publish('comunidade-adesao', { comunidade: mode.comunidade, acao: 'entrar' })) as { resultado?: unknown }).resultado
    } catch (x) {
      // already a member, or the request is already there: the reply decides
      if (!(x instanceof PersonError && x.code === 'ja_existe')) {
        setBusy(false)
        setJoinOffer(false)
        const forum = rt ? forumRefusal(x, rt, at.refusals, lang, mode.acesso) : null
        return setError(forum ? forum.text : refusal(x, 'posts'))
      }
    }
    setJoinOffer(false)
    setBusy(false)
    if (result === 'pendente') return setDone('joinPending')
    await send(e as unknown as React.FormEvent)
  }

  /** "Try again" for the images that did not get attached: the same position in the same post. */
  async function retry() {
    if (!partial || busy) return
    setBusy(true)
    const still: Missing[] = []
    for (const [k, m] of partial.missing.entries()) {
      setProgress({ step: 'attach', n: k + 1, total: partial.missing.length })
      try {
        try {
          await publishAttachment(m.picked.prepared, partial.post, m.index, m.picked.alt)
        } catch (x) {
          // the relay keeps an upload for one hour: after that the file goes again, then the object
          if (!(x instanceof PersonError) || x.code !== 'midia_ausente') throw x
          await uploadMedia(m.picked.prepared)
          await publishAttachment(m.picked.prepared, partial.post, m.index, m.picked.alt)
        }
        forget(m.picked)
      } catch (x) {
        // `ja_existe`: the first try did reach the relay and only the answer was lost, so the image is there
        if (x instanceof PersonError && x.code === 'ja_existe') forget(m.picked)
        else still.push({ ...m, reason: refusal(x, 'images') })
      }
    }
    setProgress(null)
    setBusy(false)
    if (still.length) return setPartial({ ...partial, missing: still })
    setPartial(null)
    if (moment) {
      setDone('moment')
      setMoment(false)
      router.refresh()
    } else setDone('recovered')
  }

  /** "Try again" for the video that did not get attached: the same post; after an hour the relay forgot the upload, so it goes again. */
  async function retryVideo() {
    if (!partialVideo || busy) return
    setBusy(true)
    const m = partialVideo
    try {
      try {
        setProgress({ step: 'attachVideo' })
        await publishVideo(m.receipt, m.post, m.poster, m.picked.alt)
      } catch (x) {
        if (!(x instanceof PersonError) || x.code !== 'midia_ausente') throw x
        setProgress({ step: 'video', pct: null })
        const receipt = await uploadVideo(m.picked.clean, (f) => setProgress({ step: 'video', pct: Math.round(f * 100) }))
        let poster: string | null = null
        if (m.picked.poster) {
          setProgress({ step: 'poster' })
          poster = await uploadMedia(m.picked.poster).then(() => m.picked.poster!.hash, () => null)
        }
        setProgress({ step: 'attachVideo' })
        await publishVideo(receipt, m.post, poster, m.picked.alt)
      }
      forgetVideo(m.picked)
      setPartialVideo(null)
      setDone('recoveredVideo')
    } catch (x) {
      // `ja_existe`: the first try did reach the relay and only the answer was lost, so the video is there
      if (x instanceof PersonError && x.code === 'ja_existe') {
        forgetVideo(m.picked)
        setPartialVideo(null)
        setDone('recoveredVideo')
      } else setPartialVideo({ ...m, reason: videoRefusalText(x) })
    } finally {
      setProgress(null)
      setBusy(false)
    }
  }

  function giveUpVideo() {
    if (partialVideo) forgetVideo(partialVideo.picked)
    setPartialVideo(null)
    setDone('published')
  }

  function giveUp() {
    partial?.missing.forEach((m) => forget(m.picked))
    setPartial(null)
    setDone('published')
  }

  const progressText = progressLabel(progress, c, vc)
  const full = images.length >= imageLimit
  const needsText = (images.length > 0 || clip !== null) && text.trim().length === 0
  // images OR one video: choosing one hides the other's button
  const offerImages = media && clip === null
  const offerVideo = !moment && vc !== undefined && images.length === 0 && clip === null
  const pct = progress?.step === 'video' ? progress.pct : null
  // checking a picked file is not sending: the button keeps saying "Publish"
  const sendingNow = busy && progress?.step !== 'prepare' && progress?.step !== 'checkVideo'
  const writingAs = fill(t.writingAs, { nome: name, handle: st.handle ?? '' })
  const canDrop = !busy && !partial && !partialVideo && !previewing && ((offerImages && !full) || offerVideo)

  /** Files dragged over the box: the box says "drop to attach"; where nothing can be attached, the browser is told no and the page stays. */
  function onDragOver(e: React.DragEvent) {
    if (!hasFiles(e)) return
    e.preventDefault()
    if (canDrop) {
      e.dataTransfer.dropEffect = 'copy'
      setDragging(true)
    } else e.dataTransfer.dropEffect = 'none'
  }

  function onDragLeave(e: React.DragEvent) {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
  }

  function onDrop(e: React.DragEvent) {
    if (!hasFiles(e)) return
    // never let the browser open the file in place of the page
    e.preventDefault()
    setDragging(false)
    if (!canDrop) return
    const files = Array.from(e.dataTransfer.files)
    const video = offerVideo ? files.find(isVideoFile) : undefined
    if (video) void addVideo(video)
    else if (offerImages) void addImages(files.filter((f) => !isVideoFile(f)))
  }

  return (
    <form
      ref={form}
      className={`box pw-box cp${isPost ? '' : ' cp-compact'}${dragging ? ' cp-dragging' : ''}`}
      onSubmit={send}
      id={isPost ? 'escrever' : undefined}
      onDragEnter={onDragOver}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {dragging && <div className="cp-drop" aria-hidden>{ct.drop}</div>}
      {isPost ? (
        <ComposerHeader
          ct={ct}
          id={id}
          uid={st.uid}
          face={st.face}
          name={name}
          handle={st.handle ?? ''}
          writingAs={writingAs}
          kind={media && !clip ? { moment, onChange: chooseKind, disabled: busy || !!partial || images.length > 1, momentLabel: mt.create } : null}
          moments={media && !clip ? { href: `/${lang}/momentos`, label: mt.view } : undefined}
        />
      ) : (
        <p className="fine cp-as">{writingAs}</p>
      )}
      {isPost && moment && (
        <p className="cp-note">
          <IcMoment width={18} height={18} />
          <span>{mt.help}</span>
        </p>
      )}
      {restored && (
        <div className="cp-restored" role="status">
          <IcCheck width={16} height={16} />
          <span>{ct.draftBack}</span>
          <button type="button" className="cp-link" onClick={discardDraft}>
            {ct.draftDiscard}
          </button>
        </div>
      )}
      <div className="cp-body">
        {titleOpen && (
          <div className="cp-title-row" hidden={previewing}>
            <textarea
              ref={titleInput}
              id={`${id}-ti`}
              rows={1}
              className="cp-title"
              value={title}
              maxLength={TITLE_MAX}
              placeholder={ct.titlePlaceholder}
              aria-label={ct.titleLabel}
              autoComplete="off"
              enterKeyHint="next"
              dir="auto"
              disabled={busy}
              onChange={(e) => {
                // one line for the protocol: it wraps on the screen, and a pasted line break becomes a space
                setTitle(e.target.value.replace(/\s*[\r\n]+\s*/g, ' '))
                setDone(null)
                setRestored(false)
              }}
              onKeyDown={(e) => {
                // the plain Enter of a one-line field goes to the text, it never publishes
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.ctrlKey && !e.metaKey) {
                  e.preventDefault()
                  area.current?.focus()
                } else shortcut(e)
              }}
            />
            {title.length >= TITLE_MAX * 0.8 && <span className="cp-title-n" dir="ltr">{title.length}/{TITLE_MAX}</span>}
            <LeakNotice text={title} leak={leak} field={`${id}-ti`} />
          </div>
        )}
        <div className="cp-editor" hidden={previewing}>
          <label htmlFor={`${id}-t`} className="reader-only">
            {rtx ? rtx.label : t.composerLabel}
          </label>
          <MentionTextarea
            id={`${id}-t`}
            rows={3}
            className="cp-text"
            value={text}
            placeholder={rtx ? rtx.placeholder : moment ? ct.momentPlaceholder : t.composerLabel}
            onChange={(e) => {
              setText(e.target.value)
              setDone(null)
              setRoverResult(null)
              setRestored(false)
            }}
            onKeyDown={shortcut}
            onPaste={onPaste}
            ref={area}
            dir="auto"
            maxLength={max}
            aria-describedby={needsText ? `${id}-tr` : undefined}
            lang={lang}
            near={near}
            self={st.handle}
            official={ra ? { tag: ra.official, hint: ra.suggestHint, rosto: receiving?.rosto, nome: receiving?.nome } : undefined}
          />
          <LeakNotice text={text} leak={leak} field={`${id}-t`} />
        </div>
        {previewing && (
          <ComposerPreview
            ct={ct}
            uid={st.uid}
            face={st.face}
            name={name}
            handle={st.handle ?? ''}
            title={offerTitle ? title : ''}
            text={text}
            topics={offerTopics ? topics : []}
            adult={offerAdult && adultMark}
            adultMark={adult?.marca ?? ''}
            images={images}
            clip={clip}
            moment={moment}
          />
        )}
        {marksRover && ra && myRovers && (
          myRovers.rovers.length > 0 ? (
            <RoverChoice t={ra} mine={myRovers} value={roverPick} onChange={setRoverPick} id={`${id}-rv`} />
          ) : (
            <p className="callout callout-notice rover-none">
              {ra.noRover} <Link href={`/${lang}/rover-hangar`}>{ra.howToCreate}</Link>
            </p>
          )
        )}
        {needsText && (
          <p id={`${id}-tr`} className="fine pw-needs-text">
            {clip && vc ? vc.textRequired : c.textRequired}
          </p>
        )}
        {topicsOpen && (
          <div hidden={previewing}>
            <TopicsField ct={ct} id={id} topics={topics} onChange={setTopics} max={TOPICS_MAX} trending={trending ?? []} disabled={busy} />
          </div>
        )}
        {offerImages && moment && images.length === 0 && (
          <label className="cp-pick" data-desligado={busy || undefined} hidden={previewing}>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} className="reader-only" disabled={busy} aria-describedby={`${id}-ah`} />
            <IcCamera width={30} height={30} />
            <span>{c.attach}</span>
          </label>
        )}
        {(images.length > 0 || clip) && (
          <div hidden={previewing} className="cp-tray">
            <MediaTray id={id} lang={lang} c={c} vc={vc} ct={ct} leak={leak} images={images} clip={clip} busy={busy} moment={moment} onAlt={(k, alt) => setImages((cur) => cur.map((x) => (x.key === k ? { ...x, alt } : x)))} onMove={move} onRemove={remove} onClipAlt={(alt) => setClip((cur) => (cur ? { ...cur, alt } : cur))} onRemoveClip={removeVideo} />
          </div>
        )}
        {pickError && (
          <p className="callout callout-notice" role="alert">
            {pickError}
          </p>
        )}
        {(offerImages || offerVideo || showSaved) && (
          <div className="cp-foot" hidden={previewing}>
            {(offerImages || offerVideo) && (
              <details className="cp-limits">
                <summary>{ct.limits}</summary>
                {offerImages && (
                  <p id={`${id}-ah`} className="fine">
                    {moment ? mt.photoHelp : c.attachHelp}
                  </p>
                )}
                {offerVideo && vc && (
                  <p id={`${id}-vh`} className="fine">
                    {vc.attachHelp}
                  </p>
                )}
              </details>
            )}
            {showSaved && (
              <span className="cp-saved" title={ct.draftSaved}>
                <IcCheck width={14} height={14} aria-hidden />
                <span className="cp-saved-t">{ct.draftSaved}</span>
              </span>
            )}
          </div>
        )}
        {offerAdult && adult && adultMark && (
          <p className="cp-note cp-note-adult" hidden={previewing}>
            <span className="brand-18">{adult.marca}</span>
            <span>{adult.soMaior}</span>
          </p>
        )}
      </div>
      <div className="cp-bar">
        <div className="cp-tools" role="group" aria-label={ct.toolsLabel}>
          {offerImages && !moment && (
            <ToolFile label={c.attach} accept="image/jpeg,image/png,image/webp" multiple onChange={pick} disabled={full || busy} describedBy={`${id}-ah`}>
              <IcImage width={22} height={22} />
            </ToolFile>
          )}
          {offerVideo && vc && (
            <ToolFile label={vc.attach} accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v" onChange={pickVideo} disabled={busy} describedBy={`${id}-vh`}>
              <IcVideo width={22} height={22} />
            </ToolFile>
          )}
          <ToolButton label={ct.toolMention} onClick={insertAt} disabled={busy || previewing}>
            <IcAt width={22} height={22} />
          </ToolButton>
          {offerTopics && (
            <ToolButton label={ct.toolTopics} pressed={topicsOpen} onClick={toggleTopics} disabled={busy} controls={`${id}-topics`}>
              <IcHash width={22} height={22} />
              {topics.length > 0 && <span className="cp-tool-n" aria-hidden>{topics.length}</span>}
            </ToolButton>
          )}
          {offerTitle && (
            <ToolButton label={ct.toolTitle} pressed={titleOpen} onClick={toggleTitle} disabled={busy}>
              <IcTitle width={22} height={22} />
            </ToolButton>
          )}
          {offerAdult && adult && (
            <ToolButton label={adult.marcar} pressed={adultMark} onClick={() => setAdultMark((on) => !on)} disabled={busy} text>
              {adult.marca}
            </ToolButton>
          )}
          {isPost && (
            <ToolButton label={ct.toolPreview} pressed={previewing} onClick={() => setPreviewing((on) => !on)}>
              <IcEye width={22} height={22} />
            </ToolButton>
          )}
        </div>
        <div className="cp-actions">
          <CharRing used={text.length} max={max} text={ct.left} />
          <span className="cp-hint" aria-hidden>{fill(ct.shortcut, { tecla: modKey })}</span>
          <button type="submit" className="btn btn-primary cp-publish" disabled={!ok || busy || !!partial || !!partialVideo} aria-busy={busy} aria-keyshortcuts="Control+Enter Meta+Enter">
            <IcSend width={18} height={18} />
            {rtx ? (sendingNow ? rtx.sending : rtx.send) : sendingNow ? t.publishing : t.publish}
          </button>
        </div>
      </div>
      <div className="cp-feedback">
        <p className="fine pw-progress" role="status" aria-live="polite">
          {progressText}
        </p>
        {progress?.step === 'video' && pct !== null && <progress className="pw-bar" max={100} value={pct} aria-hidden />}
        {error && (
          <div className="callout callout-notice pw-refusal" role="alert">
            <p>{error}</p>
            {joinOffer && rtx && (
              <button type="button" className="btn btn-primary btn-small" onClick={joinAndSend} disabled={busy} aria-busy={busy}>
                {busy ? rtx.joining : rtx.join}
              </button>
            )}
          </div>
        )}
        {partial && (
          <div className="callout callout-notice pw-partial" role="alert">
            <p>
              {partial.missing.length === 1
                ? fill(c.partialOne, { n: String(partial.missing[0].index + 1) })
                : fill(c.partialMany, { lista: new Intl.ListFormat(lang, { style: 'long', type: 'conjunction' }).format(partial.missing.map((m) => String(m.index + 1))) })}
            </p>
            <ul className="pw-missing-list">
              {partial.missing.map((m) => (
                <li key={m.picked.key}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a preview of the bytes that did not go, from this device */}
                  <img src={m.picked.preview} alt="" width={m.picked.prepared.width} height={m.picked.prepared.height} />
                  <span>
                    <strong>{fill(at.gallery.position, { n: String(m.index + 1), total: String(partial.total) })}</strong> {m.reason}
                  </span>
                </li>
              ))}
            </ul>
            <div className="pw-partial-buttons">
              <button type="button" className="btn btn-primary btn-small" onClick={retry} disabled={busy} aria-busy={busy}>
                {busy ? c.retrying : c.retry}
              </button>
              <button type="button" className="btn btn-calm btn-small" onClick={giveUp} disabled={busy}>
                {c.giveUp}
              </button>
              {!replying && <Link href={`/${lang}/p/${partial.post}`}>{t.seeProfile}</Link>}
            </div>
          </div>
        )}
        {partialVideo && vc && (
          <div className="callout callout-notice pw-partial" role="alert">
            <p>{vc.partial}</p>
            <ul className="pw-missing-list">
              <li>
                {partialVideo.picked.posterUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- the poster of the video that did not go, from this device
                  <img src={partialVideo.picked.posterUrl} alt="" width={partialVideo.picked.poster?.width} height={partialVideo.picked.poster?.height} />
                ) : (
                  <span className="pw-video-no-cover pw-missing-video" aria-hidden>
                    <IcVideo width={22} height={22} />
                  </span>
                )}
                <span>{partialVideo.reason}</span>
              </li>
            </ul>
            <div className="pw-partial-buttons">
              <button type="button" className="btn btn-primary btn-small" onClick={retryVideo} disabled={busy} aria-busy={busy}>
                {busy ? c.retrying : c.retry}
              </button>
              <button type="button" className="btn btn-calm btn-small" onClick={giveUpVideo} disabled={busy}>
                {c.giveUp}
              </button>
              {!replying && <Link href={`/${lang}/p/${partialVideo.post}`}>{t.seeProfile}</Link>}
            </div>
          </div>
        )}
        {roverResult && ra && (
          <div className={`callout ${roverResult.estado === 'na-fila' ? 'callout-ok' : 'callout-notice'} rover-status`} role="status">
            {roverResult.estado === 'na-fila' ? (
              <>
                <p>{ra.queued}</p>
                <p className="fine">
                  {ra.onlyYou} <Link href={`/${lang}/pedidos`}>{ra.seeRequests}</Link>
                </p>
              </>
            ) : roverResult.estado === 'sem-rover' ? (
              <p>
                {ra.noRover} <Link href={`/${lang}/rover-hangar`}>{ra.howToCreate}</Link>
              </p>
            ) : (
              <p>
                {ra.notQueued} {askErrorText(ra, roverResult.codigo ?? '')}
              </p>
            )}
          </div>
        )}
        {done && (
          <p className="callout callout-ok" role="status">
            {done === 'moment' ? (
              <>{t.published} <Link prefetch={false} href={'/' + lang + '/momentos'}>{mt.view}</Link></>
            ) : done === 'joinPending' && rtx ? (
              rtx.joinPending
            ) : rtx ? (
              done === 'recoveredVideo' && vc ? vc.recovered : done === 'recovered' ? c.recovered : rtx.sent
            ) : (
              <>
                {done === 'recoveredVideo' && vc ? vc.recovered : done === 'recovered' ? c.recovered : t.published} <Link href={`/${lang}/r/${st.handle}`}>{t.seeProfile}</Link>
              </>
            )}
          </p>
        )}
      </div>
    </form>
  )
}
