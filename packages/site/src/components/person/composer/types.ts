// What the composer holds while a person writes: the pictures and the video that were chosen, and what did not get attached after the post
// was out. Plain data; the screens and the sending code share these shapes.
import { PERSON_BODY } from '@/lib/rover/person'
import type { Spec } from '@/lib/types'
import type { Prepared } from '@/lib/person/media'
import type { CleanVideo } from '@/lib/person/video'
import type { VideoReceipt } from '@/lib/person/client'

/** One image the person chose: the file as it will leave, its preview and the description that may be written. */
export type Picked = { key: string; prepared: Prepared; preview: string; alt: string }
/** An image that did not get attached after the post was out: its position in the post (0 to 3) and why. */
export type Missing = { index: number; picked: Picked; reason: string }
/** One video the person chose: the cleaned file, its poster (or null when this browser could not draw it) and its description. */
export type PickedVideo = { clean: CleanVideo; poster: Prepared | null; posterUrl: string | null; alt: string }
/** The video that did not get attached after the post was out: what to send again and why it failed. */
export type MissingVideo = { post: string; receipt: VideoReceipt; poster: string | null; picked: PickedVideo; reason: string }

/** `{name}` placeholders of the texts. */
export const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '')

/** The background of the avatar of a person who has no portrait yet: a mid blue of the theme, so the silhouette shows on light and on dark. */
const PERSON_TINT = 'color-mix(in oklab, var(--acao) 70%, var(--superficie))'

/** The face of a person whose profile did not say one: the photo of the Rovemark account, or the drawn avatar. */
export const personFace = (uid: string): Spec => ({ corpo: PERSON_BODY, cor: PERSON_TINT, acessorios: [], retratoConta: uid })
