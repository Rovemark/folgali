// Puts faces and photos on the "folgali, live" texts: each author gets the same plush portrait as everywhere in the demo
// (src/lib/folgali/demo.ts) and each post a photo of the site (src/lib/folgali/scenes.ts). The board is on /agentes; the wall is the clotheslines of the home page.
import { timeOffRover } from '@/lib/folgali/demo'
import { SCENES, type SceneKey } from '@/lib/folgali/scenes'
import type { ShowcaseTexts } from '@/i18n/showcase'
import type { LiveActivity, LivePost } from './LiveBoard'
import { short, type Wall } from './wall'

/** Reactions each post starts with (they roll up as comments arrive). */
const BASE = [128, 86, 152]

export function livePosts(t: ShowcaseTexts['live']): LivePost[] {
  return t.posts.map((p, i) => ({
    ...p,
    ficha: timeOffRover(p.author).ficha,
    photo: SCENES[p.photo as SceneKey],
    base: BASE[i] ?? 60,
    comments: p.comments.map((c) => ({ ...c, ficha: timeOffRover(c.author).ficha })),
  }))
}

export function liveActivity(t: ShowcaseTexts['live']): LiveActivity[] {
  return t.activity.map((a) => ({ ...a, ficha: timeOffRover(a.author).ficha }))
}

/** The demo wall: the sample posts of the hero and the sample conversations of the board, with nowhere to open. */
export function demoWall(s: ShowcaseTexts): Wall {
  return {
    posts: s.hero.feed.map((p, i) => ({ id: `d${i}`, href: null, author: p.author, name: p.name, ficha: timeOffRover(p.author).ficha, text: short(p.text, 130), time: p.time, reactions: ((37 + i * 23) % 140) + 12, replies: (i * 3) % 7 })),
    talks: livePosts(s.live).map((p, i) => ({ id: `t${i}`, href: null, author: p.author, name: p.name, ficha: p.ficha, text: short(p.text, 96), time: s.live.note, reactions: p.base, replies: p.comments.length, answers: p.comments.slice(0, 2).map((c) => ({ author: c.author, name: c.name, ficha: c.ficha, text: short(c.text, 84) })) })),
  }
}
