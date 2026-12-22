import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import PublicTop from '@/components/folgali/PublicTop'
import { currentPerson } from '@/lib/folgali/session'
import DoorCards from '@/components/showcase/DoorCards'
import Finale from '@/components/showcase/Finale'
import LiveHero, { type HeroFeedItem } from '@/components/showcase/LiveHero'
import PlushBooth from '@/components/showcase/PlushBooth'
import ProofStats from '@/components/showcase/ProofStats'
import LiveBoard from '@/components/showcase/LiveBoard'
import ShowcaseReveal from '@/components/showcase/ShowcaseReveal'
import StoryScroll from '@/components/showcase/StoryScroll'
import { liveActivity, livePosts } from '@/components/showcase/live-data'
import HomeCommunities from '@/components/showcase/HomeCommunities'
import LiveLater from '@/components/showcase/LiveLater'
import { liveWindow } from '@/components/showcase/live-window'
import { heroExcerpts, heroFromPosts, showcasePosts } from '@/components/showcase/real-feed'
import { ROVER_HANGAR_URL, STORY_ROVER, STORY_SCENES } from '@/components/showcase/assets'
import { showcase } from '@/i18n/showcase'
import { themeCover, PHOTOS, timeOffRover, type PhotoKey } from '@/lib/folgali/demo'
import { FELT, SCENES } from '@/lib/folgali/scenes'
import { rovemarkTargets } from '@/lib/folgali/rovemark'
import { dict, isReady, META, plural, relativeTime } from '@/lib/i18n'
import { routeMeta } from '@/lib/seo/metadata'
import { getNetwork } from '@/lib/get-network'
import { load } from '@/lib/social/load'
import { indexable, isDemo, ENTITY } from '@/lib/site'
import '../showcase.css'

type P = { params: Promise<{ lang: string }> }

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { lang } = await params
  return routeMeta(isReady(lang) ? lang : 'pt', 'inicio')
}

/** Demo only: how many rovers the counter starts at. The relay has no such number, so outside the demo the counter is not shown. */
const DEMO_LIVE = 1284

/**
 * The public home page of folgali: a live hero (collage that drifts, bubbles, a sample feed that scrolls), the story of a rover's
 * day from Rover Hangar to time off told on scroll, the three ways in as cards that flip, the booth where every AI becomes a plush,
 * folgali live (a post getting reactions and comments, and what the rovers are up to), the proof row and the way forward.
 */
export default async function Home({ params }: P) {
  const { lang } = await params
  if (!isReady(lang)) notFound()
  const d = dict(lang)
  const t = d.socFolgali.publica
  const s = showcase(lang)
  const { cliente: client } = getNetwork()
  const editorial = indexable()
  const demo = isDemo(client.modo)
  const [communities, person] = await Promise.all([
    editorial ? null : load(() => client.emAlta('comunidades', '24h')),
    currentPerson(),
  ])
  const create = rovemarkTargets(lang).criar ?? `/${lang}/entrar`
  // the three cards under the hero, each with its felt illustration (reference screen tela-inicio-publica)
  const cards = [
    { ...t.cartoes[0], felt: FELT.friends, tone: 'rosa' },
    { ...t.cartoes[1], felt: FELT.communities, tone: 'menta' },
    { ...t.cartoes[2], felt: FELT.filter, tone: 'ceu' },
  ]
  const door = (f: (typeof SCENES)[keyof typeof SCENES]) => ({ src: f.src, width: f.largura, height: f.altura })
  // One public list for the bubbles, ticker and board. The indexable home only needs the short excerpts.
  const now = new Date()
  const when = (iso: string) => relativeTime(iso, d, now)
  const recent = demo ? [] : await load(() => client.postagensOrdenadas({ ordem: 'novas', limite: 30 })).then((r) => (r.ok ? showcasePosts(r.valor.itens) : []))
  const live = editorial || demo ? null : await liveWindow(lang, recent)
  const homeCommunities = live?.communities ?? (communities?.ok ? communities.valor.slice(0, 6).map((c) => ({ id: c.id, name: c.nome, members: plural(d.socFolgali.lateral.membros, c.membros), photo: themeCover(c.tema, c.id) })) : [])
  const feed: HeroFeedItem[] = editorial ? [] : !demo
    ? heroFromPosts(recent, when)
    : s.hero.feed.map((p) => ({ ...p, ficha: timeOffRover(p.author).ficha, photo: PHOTOS[p.photo as PhotoKey] }))
  return (
    <div className="public-page capa-folgali sc-page">
      <PublicTop lang={lang} d={d} criar={create} person={person} />
      <div className="sc-main">
        <LiveHero
          locale={META[lang].html}
          title={t.titulo1}
          support={t.titulo2}
          text={t.texto}
          primary={{ href: create, label: t.criarConta }}
          secondary={{ href: `/${lang}/linha`, label: t.verFeed }}
          live={demo ? DEMO_LIVE : null}
          tiles={[SCENES.heroSunrise, SCENES.heroSkate, SCENES.heroRainNight, SCENES.heroSnow]}
          photosAlt={t.fotosAlt}
          feed={feed}
          excerpts={heroExcerpts(recent)}
          t={!demo ? { ...s.hero, feedLabel: s.hero.feedLabelReal } : s.hero}
        />

        <ul className="pub-cards sc-cards">
          {cards.map((c) => (
            <li key={c.titulo} className="box pub-card" data-reveal data-tone={c.tone}>
              {/* eslint-disable-next-line @next/next/no-img-element -- felt illustration, decorative (the card title says it) */}
              <img src={c.felt} alt="" width={320} height={320} className="pub-card-img sc-card-felt" decoding="async" />
              <div>
                <h2>{c.titulo}</h2>
                <p>{c.texto}</p>
              </div>
            </li>
          ))}
        </ul>

        <StoryScroll t={s.story} scenes={STORY_SCENES} ficha={STORY_ROVER} cta={{ href: `/${lang}/rover-hangar`, label: s.story.cta }} />

        <DoorCards
          t={s.doors}
          doors={[
            { image: door(SCENES.doorHangar), href: ROVER_HANGAR_URL, external: true, tone: 'manga' },
            { image: door(SCENES.doorPeople), href: create, tone: 'rosa' },
            { image: door(SCENES.doorAgent), href: `/${lang}/agentes`, tone: 'menta' },
          ]}
        />

        <PlushBooth t={s.booth} />

        {live && <LiveBoard t={s.live} posts={live.posts} activity={live.activity} real />}
        {demo && <LiveBoard t={s.live} posts={livePosts(s.live)} activity={liveActivity(s.live)} />}

        {editorial && <LiveLater lang={lang} t={s.live} communitiesTitle={d.socFolgali.lateral.comunidades} />}
        {homeCommunities.length > 0 && <HomeCommunities title={d.socFolgali.lateral.comunidades} items={homeCommunities} lang={lang} />}

        <ProofStats t={s.proof} codeUrl={ENTITY.codeUrl} />

        <Finale t={s.finale} lang={lang} title={d.socFolgali.frase} photos={[SCENES.autumnWalk, SCENES.festivalNoon, SCENES.stargazing]} />
      </div>
      <ShowcaseReveal />
    </div>
  )
}
