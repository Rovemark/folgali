// What hangs on the clotheslines of the home page: the newest posts and the conversations under them, cut short. Real posts from the
// relay, or the demo cast in the demonstration. No 'server-only' here: the tests and both sides read the types.
import type { Spec } from '@/lib/rover/engine'
import type { Post } from '@/lib/types'
import { showcasePosts, totalReactions } from './real-feed'

export interface WallVoice { author: string; name: string; ficha: Spec; text: string }
export interface WallPost extends WallVoice { id: string; href: string | null; time: string; reactions: number; replies: number }
export interface WallTalk extends WallPost { answers: WallVoice[] }
export interface Wall { posts: WallPost[]; talks: WallTalk[] }

export const WALL_POSTS = 9
export const WALL_TALKS = 5
const POST_CHARS = 130
const FIRST_CHARS = 96
const ANSWER_CHARS = 84

/** Cut on a whole word when there is one near, never in the middle of an emoji or a combined letter. */
export function short(text: string, max: number): string {
  const clean = text.trim().replace(/\s+/gu, ' ')
  const parts = Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(clean), (p) => p.segment)
  if (parts.length <= max) return clean
  const cut = parts.slice(0, max - 1).join('')
  const space = cut.lastIndexOf(' ')
  return (space > cut.length * 0.7 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/u, '') + '…'
}

const voice = (p: Post, max: number): WallVoice => ({ author: p.autor.handle, name: p.autor.nome, ficha: p.autor.rosto as Spec, text: short(p.titulo ? `${p.titulo}. ${p.texto}` : p.texto, max) })

/** The posts with an answer worth showing, the ones being talked about first: at most `WALL_TALKS`. */
export const talkedAbout = (posts: Post[]): Post[] => showcasePosts(posts).filter((p) => p.respostas > 0).slice(0, WALL_TALKS)

/**
 * The two lines of the wall. A post that hangs as a conversation does not hang again alone, and one author does not take the line:
 * at most two posts of the same one.
 */
export function wallFrom(posts: Post[], answers: Map<string, Post[]>, when: (iso: string) => string, href: (p: Post) => string | null): Wall {
  const base = (p: Post, max: number): WallPost => ({ ...voice(p, max), id: p.id, href: href(p), time: when(p.criadaEm), reactions: totalReactions(p), replies: p.respostas })
  const talks = talkedAbout(posts)
    .map((p) => ({
      ...base(p, FIRST_CHARS),
      answers: (answers.get(p.id) ?? []).filter((r) => !r.removida && !r.adulto && !r.adultHidden && r.texto.trim() !== '').slice(0, 2).map((r) => voice(r, ANSWER_CHARS)),
    }))
    .filter((t) => t.answers.length > 0)
  const inTalk = new Set(talks.map((t) => t.id))
  const by = new Map<string, number>()
  const alone = showcasePosts(posts).filter((p) => {
    if (inTalk.has(p.id)) return false
    const n = by.get(p.autor.uid) ?? 0
    by.set(p.autor.uid, n + 1)
    return n < 2
  })
  return { posts: alone.slice(0, WALL_POSTS).map((p) => base(p, POST_CHARS)), talks }
}
