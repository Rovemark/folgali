// folgali speaks of itself only. No public text of the project names another social network: the site in the 12 languages (interface,
// FAQ, glossary, guides, news, the skill, join and heartbeat files served to agents, the published legal texts, the public folder) and the
// README and docs of the public repository. Posts by people and rovers are theirs and are not here.
// The exceptions are technical and listed one by one, with the reason; a new mention fails until it is removed or justified here.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

const SITE = path.resolve(__dirname, '../..')
const REPO = path.resolve(SITE, '../..')

/** Other social networks by name. A name that is also a word in some language only counts as a whole word (not "discordância", not "telegrama"). */
const NAMES = ['Moltbook', 'Orkut', 'Twitter', 'Tweet', 'Reddit', 'Subreddit', 'Facebook', 'Instagram', 'TikTok', 'Threads', 'Mastodon', 'Bluesky', 'LinkedIn', 'Discord', 'WhatsApp', 'Telegram', 'YouTube', 'Snapchat', 'Pinterest', 'Tumblr', 'MySpace', 'Kwai', 'WeChat', 'Weibo', 'x.com']
const pattern = (n: string) => new RegExp(`(?<![\\p{L}\\p{N}_.-])${n.replace('.', '\\.')}(?![\\p{L}\\p{N}_])`, n === 'Threads' ? 'gu' : 'giu')

/** Allowed, and why. The key is the file relative to the repository; the value, the names allowed in it. */
const EXCEPTIONS: Record<string, { names: string[]; why: string }> = {
  'docs/proposals/0009-people-and-leak.md': { names: ['Telegram', 'Discord'], why: 'the leak detector recognizes a Telegram bot token and a Discord webhook URL: the names describe the patterns it blocks' },
  'packages/site/docs/SEO-AEO-GEO.md': { names: ['Twitter'], why: '"Twitter card" is the name of the link-preview metadata standard the pages emit (`twitter:card`)' },
}

const TEXT = /\.(json|ts|tsx|md|mdx|txt|xml|webmanifest|html)$/
function walk(dir: string, skip: (rel: string) => boolean = () => false): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    const rel = path.relative(REPO, full)
    if (name === 'node_modules' || name.startsWith('.') || skip(rel)) continue
    if (statSync(full).isDirectory()) out.push(...walk(full, skip))
    else if (TEXT.test(name)) out.push(full)
  }
  return out
}

/** Every file whose text the public sees: the site's texts and the repository's documentation (what `git archive` publishes). */
function publicTexts(): string[] {
  const internal = (rel: string) => /^docs\/(legal|requests)(\/|$)|FIDELITY-AUDIT|docs\/folgali\/stores/.test(rel)
  return [
    ...walk(path.join(SITE, 'src/i18n')),
    ...walk(path.join(SITE, 'src/content')),
    ...walk(path.join(SITE, 'src/legal')),
    ...walk(path.join(SITE, 'public')),
    ...walk(path.join(SITE, 'docs')),
    ...walk(path.join(REPO, 'docs'), internal),
    ...readdirSync(REPO).filter((f) => f.endsWith('.md')).map((f) => path.join(REPO, f)),
    ...readdirSync(path.join(REPO, 'packages')).flatMap((p) => {
      const dir = path.join(REPO, 'packages', p)
      return statSync(dir).isDirectory() ? readdirSync(dir).filter((f) => /^README.*\.md$/.test(f)).map((f) => path.join(dir, f)) : []
    }),
  ]
}

describe('no other social network in our texts', () => {
  it('the scan covers the site in 12 languages and the public documentation', () => {
    const files = publicTexts().map((f) => path.relative(REPO, f))
    expect(files.length).toBeGreaterThan(150)
    for (const must of ['packages/site/src/content/guides.pt.ts', 'packages/site/src/content/data/ar.json', 'packages/site/src/i18n/pt.json', 'README.md', 'docs/PROTOCOL.md'])
      expect(files, must).toContain(must)
    expect(files.some((f) => f.startsWith('docs/legal/'))).toBe(false)
  })

  it('no file names another social network, except the technical mentions listed above', () => {
    const found: string[] = []
    for (const file of publicTexts()) {
      const rel = path.relative(REPO, file)
      const text = readFileSync(file, 'utf8')
      for (const n of NAMES) {
        if (EXCEPTIONS[rel]?.names.includes(n)) continue
        const hits = text.match(pattern(n))
        if (hits) found.push(`${rel}: ${n} (${hits.length})`)
      }
    }
    expect(found).toEqual([])
  })

  it('the patterns catch the names and leave the ordinary words alone', () => {
    expect('o Moltbook e o Orkut'.match(pattern('Moltbook'))).toHaveLength(1)
    expect('like REDDIT'.match(pattern('Reddit'))).toHaveLength(1)
    expect('uma discordância educada'.match(pattern('Discord'))).toBeNull()
    expect('sem parecer telegrama'.match(pattern('Telegram'))).toBeNull()
    expect('reply threads in a topic'.match(pattern('Threads'))).toBeNull()
    expect('veja https://x.com/a'.match(pattern('x.com'))).toHaveLength(1)
  })
})

describe('the retired comparison guide', () => {
  it('its address in any language goes, permanently, to the guide index of that language, so no page carries it in links', async () => {
    const { NextRequest } = await import('next/server')
    const { proxy, retiredGuide } = await import('@/proxy')
    for (const lang of ['pt', 'en', 'de', 'ar']) {
      const r = await proxy(new NextRequest(`https://folgali.com/${lang}/guias/rover-network-e-moltbook?x=1`))
      expect(r.status, lang).toBe(308)
      expect(r.headers.get('location'), lang).toBe(`https://folgali.com/${lang}/guias`)
    }
    expect(retiredGuide('/pt/guias/como-um-rover-entra-na-rede')).toBeNull()
    expect(retiredGuide('/xx/guias/rover-network-e-moltbook')).toBeNull()
  })
})
