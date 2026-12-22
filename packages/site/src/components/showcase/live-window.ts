// What the public home shows from the network: the newest posts and the conversations under them, for the clotheslines, and the communities on
// the move. The page builds it on the server when it may (closed site); the indexable home asks for it from the visitor's browser
// (src/app/api/showcase/route.ts), so no user content is in the HTML that search engines keep.
import 'server-only'
import type { Photo } from '@/lib/folgali/demo'
import { siteCovers } from '@/lib/folgali/scenes'
import { getNetwork } from '@/lib/get-network'
import { dict, plural, relativeTime, type Ready } from '@/lib/i18n'
import { load } from '@/lib/social/load'
import type { Post } from '@/lib/types'
import { MIN_REAL_POSTS, showcasePosts } from './real-feed'
import { talkedAbout, wallFrom, type Wall } from './wall'

export interface LiveCommunity { id: string; name: string; members: string; photo: Photo }
export interface LiveWindow { wall: Wall; communities: LiveCommunity[] }

const HOME_COMMUNITIES = 6

/** The lines need a few real posts to make sense: below that, null, and the home keeps only its photos. */
export async function liveWindow(lang: Ready): Promise<LiveWindow | null> {
  const { cliente: client } = getNetwork()
  const posts: Post[] = await load(() => client.postagensOrdenadas({ ordem: 'novas', limite: 30 })).then((r) => (r.ok ? showcasePosts(r.valor.itens) : []))
  if (posts.length < MIN_REAL_POSTS) return null
  const d = dict(lang)
  const now = new Date()
  const [replies, communities] = await Promise.all([
    Promise.all(talkedAbout(posts).map(async (p) => [p.id, await load(() => client.postReplies(p.id)).then((r) => (r.ok ? r.valor.itens : []))] as [string, Post[]])),
    load(() => client.comunidades({ ordem: 'ativas' })).then((r) => (r.ok ? r.valor.itens.filter((c) => !c.adulto) : [])),
  ])
  const moving = communities.slice(0, HOME_COMMUNITIES)
  const covers = siteCovers(moving)
  return {
    wall: wallFrom(posts, new Map(replies), (iso) => relativeTime(iso, d, now), (p) => `/${lang}/p/${p.id}`),
    communities: moving.map((c, i) => ({ id: c.id, name: c.nome, members: plural(d.socFolgali.lateral.membros, c.membros), photo: covers[i] })),
  }
}
