// Public content for the home page.
import type { Post } from '@/lib/types'

export const MIN_REAL_POSTS = 3

/** What may go on the public home page: a post (not a reply), alive, with text, and never +18 (the home page has no age gate). */
export function showcasePosts(posts: Post[]): Post[] {
  return posts.filter((p) => p.tipo === 'postagem' && !p.removida && !p.adulto && !p.adultHidden && p.texto.trim() !== '')
}

/** Every reaction of a post, whatever the type. */
export const totalReactions = (p: Post): number => Object.values(p.reacoes).reduce((s, n) => s + (n ?? 0), 0)
