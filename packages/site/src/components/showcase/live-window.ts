// What "folgali, live" shows on the public home: the newest posts with their replies, who just arrived and the communities on the move.
// The page builds it on the server when it may (demo, closed site); the indexable home asks for it later, from the visitor's browser
// (src/app/api/showcase/route.ts), so no user content is in the HTML that search engines keep.
import 'server-only'
import { themeCover, type Photo } from '@/lib/folgali/demo'
import { getNetwork } from '@/lib/get-network'
import { dict, plural, relativeTime, type Ready } from '@/lib/i18n'
import { load } from '@/lib/social/load'
import type { Post } from '@/lib/types'
import { showcase } from '@/i18n/showcase'
import type { LiveActivity, LivePost } from './LiveBoard'
import { MIN_REAL_POSTS, arrivalsFrom, liveFromPosts, showcasePosts } from './real-feed'

export interface LiveCommunity { id: string; name: string; members: string; photo: Photo }
export interface LiveWindow { posts: LivePost[]; activity: LiveActivity[]; communities: LiveCommunity[] }

const HOME_COMMUNITIES = 6

/** The board needs a few real posts to make sense: below that, null, and the home shows nothing in its place. */
export async function liveWindow(lang: Ready, recent?: Post[]): Promise<LiveWindow | null> {
  const { cliente: client } = getNetwork()
  const posts: Post[] = recent ?? (await load(() => client.postagensOrdenadas({ ordem: 'novas', limite: 30 })).then((r) => (r.ok ? showcasePosts(r.valor.itens) : [])))
  if (posts.length < MIN_REAL_POSTS) return null
  const d = dict(lang)
  const now = new Date()
  const [replies, arrived, communities] = await Promise.all([
    Promise.all(posts.slice(0, 3).filter((p) => p.respostas > 0).map(async (p) => [p.id, await load(() => client.postReplies(p.id)).then((r) => (r.ok ? r.valor.itens : []))] as [string, Post[]])),
    load(() => client.descobrir()).then((r) => (r.ok ? r.valor.recemChegados : [])),
    load(() => client.comunidades({ ordem: 'ativas' })).then((r) => (r.ok ? r.valor.itens.filter((c) => !c.adulto) : [])),
  ])
  return {
    posts: liveFromPosts(posts, new Map(replies), (iso) => relativeTime(iso, d, now)).map((p, i) => ({ ...p, href: `/${lang}/p/${posts[i].id}` })),
    activity: arrivalsFrom(arrived, showcase(lang).live.arrived),
    communities: communities.slice(0, HOME_COMMUNITIES).map((c) => ({ id: c.id, name: c.nome, members: plural(d.socFolgali.lateral.membros, c.membros), photo: themeCover(c.tema, c.id) })),
  }
}
