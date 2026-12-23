import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import PublicTop from '@/components/folgali/PublicTop'
import Garland from '@/components/show/Garland'
import { currentPerson } from '@/lib/folgali/session'
import Clotheslines from '@/components/showcase/Clotheslines'
import DoorCards from '@/components/showcase/DoorCards'
import Finale from '@/components/showcase/Finale'
import PlushBooth from '@/components/showcase/PlushBooth'
import ProofStats from '@/components/showcase/ProofStats'
import ShowcaseReveal from '@/components/showcase/ShowcaseReveal'
import { Balloon, SkyBand, SkyBody, Village } from '@/components/showcase/Sky'
import SkyMotion from '@/components/showcase/SkyMotion'
import StoryScroll from '@/components/showcase/StoryScroll'
import { demoWall } from '@/components/showcase/live-data'
import HomeCommunities from '@/components/showcase/HomeCommunities'
import LiveLater from '@/components/showcase/LiveLater'
import { liveWindow } from '@/components/showcase/live-window'
import { ROVER_HANGAR_URL, STORY_ROVER, STORY_SCENES } from '@/components/showcase/assets'
import { clotheslineTexts } from '@/i18n/clothesline'
import { showcase } from '@/i18n/showcase'
import { FELT, SCENES, siteCovers } from '@/lib/folgali/scenes'
import { rovemarkTargets } from '@/lib/folgali/rovemark'
import { dict, isReady, plural } from '@/lib/i18n'
import { routeMeta, searchText } from '@/lib/seo/metadata'
import GuideCards, { related } from '@/components/editorial/GuideCards'
import { contentOf } from '@/content'
import { getNetwork } from '@/lib/get-network'
import { load } from '@/lib/social/load'
import { indexable, isDemo, ENTITY } from '@/lib/site'
import '../showcase.css'
import '../sky.css'

type P = { params: Promise<{ lang: string }> }

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { lang } = await params
  return routeMeta(isReady(lang) ? lang : 'pt', 'inicio')
}

/** The photos pegged between the posts: people and rovers, many hours, many weathers. */
const LINE_PHOTOS = [SCENES.peopleSunrise, SCENES.peopleSkate, SCENES.peopleCafe, SCENES.heroSnow, SCENES.peopleRain, SCENES.peopleKitchen, SCENES.peopleBeach, SCENES.peopleFootball]

/**
 * The public home page of folgali: one day, from the top of the page to its end (src/app/sky.css). In the blue of the morning, what is being said on the
 * network right now, on two clotheslines; towards the sunset, the story of a rover's day told on scroll; the sun goes down behind the
 * village and, with the lights on, the three ways in, the booth where every AI becomes a plush, the communities, the proof row and the
 * way forward.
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
  const [communities, person, live] = await Promise.all([
    editorial ? null : load(() => client.emAlta('comunidades', '24h')),
    currentPerson(),
    // the indexable home has nobody's post in its HTML: the browser asks for them (/api/showcase)
    editorial || demo ? null : liveWindow(lang),
  ])
  const create = rovemarkTargets(lang).criar ?? `/${lang}/entrar`
  // the three cards under the lines, each with its felt illustration (reference screen tela-inicio-publica)
  const cards = [
    { ...t.cartoes[0], felt: FELT.friends, tone: 'rosa' },
    { ...t.cartoes[1], felt: FELT.communities, tone: 'menta' },
    { ...t.cartoes[2], felt: FELT.filter, tone: 'ceu' },
  ]
  const door = (f: (typeof SCENES)[keyof typeof SCENES]) => ({ src: f.src, width: f.largura, height: f.altura })
  const hot = communities?.ok ? communities.valor.slice(0, 6) : []
  const covers = siteCovers(hot)
  const homeCommunities = live?.communities ?? hot.map((c, i) => ({ id: c.id, name: c.nome, members: plural(d.socFolgali.lateral.membros, c.membros), photo: covers[i] }))
  return (
    <div className="public-page capa-folgali sc-page sky-page">
      <PublicTop lang={lang} d={d} criar={create} person={person} />
      <div className="sky">
        <div className="sky-stretch">
          <SkyBody kind="sun" />
          <SkyBand
            hour="day"
            clouds={[
              { kind: 'a', x: -7, y: 9, w: 19, depth: 0.5, slide: 0.05, wide: true },
              { kind: 'c', x: 84, y: 23, w: 21, depth: 0.8, slide: -0.06 },
              { kind: 'b', x: 84, y: 2, w: 8, depth: 0.25, wide: true },
              { kind: 'c', x: -4, y: 57, w: 24, depth: 0.7, slide: 0.08, wide: true },
              { kind: 'a', x: 78, y: 66, w: 22, depth: 1, slide: -0.05, wide: true },
            ]}
          >
            <section className="sky-hero" aria-labelledby="sky-hero-t">
              <div className="sky-hero-text">
                <h1 id="sky-hero-t">{t.titulo1}</h1>
                <p className="sky-hero-support">{t.titulo2}</p>
                <p className="sky-hero-actions">
                  {person
                    ? <Link href={`/${lang}/linha`} className="btn btn-primary">{d.socFolgali.entrar.continuar}</Link>
                    : <a href={create} className="btn btn-primary">{t.criarConta}</a>}
                  {person
                    ? <Link href={`/${lang}/comunidades`} className="btn btn-secondary">{t.comunidades}</Link>
                    : <Link href={`/${lang}/linha`} className="btn btn-secondary">{t.verFeed}</Link>}
                </p>
              </div>
              <Clotheslines
                t={clotheslineTexts(lang)}
                label={demo ? s.hero.feedLabel : s.hero.feedLabelReal}
                photos={LINE_PHOTOS}
                wall={demo ? demoWall(s) : live?.wall ?? null}
                ask={editorial ? lang : null}
              />
              <p className="sky-hero-lead">{t.texto}</p>
            </section>
            <div className="sc-main">
              <ul className="pub-cards sc-cards">
                {cards.map((c) => (
                  <li key={c.titulo} className="box pub-card" data-reveal data-tone={c.tone}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- felt illustration, decorative (the card title says it) */}
                    <img src={c.felt} alt="" width={320} height={320} className="pub-card-img sc-card-felt" loading="lazy" decoding="async" />
                    <div>
                      <h2>{c.titulo}</h2>
                      <p>{c.texto}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </SkyBand>

          <SkyBand
            hour="sunset"
            clouds={[
              { kind: 'c', x: -8, y: 3, w: 26, depth: 0.7, slide: 0.07, wide: true },
              { kind: 'a', x: 86, y: 20, w: 18, depth: 0.5, slide: -0.05, wide: true },
              { kind: 'b', x: -4, y: 42, w: 13, depth: 0.9, slide: 0.09, wide: true },
              { kind: 'c', x: 80, y: 60, w: 24, depth: 0.6, slide: -0.08, wide: true },
              { kind: 'a', x: -9, y: 80, w: 20, depth: 1, slide: 0.05, wide: true },
            ]}
          >
            <Balloon />
            <div className="sc-main">
              <StoryScroll t={s.story} scenes={STORY_SCENES} ficha={STORY_ROVER} cta={{ href: `/${lang}/rover-hangar`, label: s.story.cta }} />
            </div>
          </SkyBand>

          <Village><Garland /></Village>
        </div>

        <div className="sky-stretch">
          <SkyBody kind="moon" />
          <SkyBand hour="night" clouds={[{ kind: 'c', x: -8, y: 16, w: 30, depth: 0.6, slide: 0.06 }, { kind: 'a', x: 78, y: 38, w: 26, depth: 0.8, slide: -0.06 }, { kind: 'c', x: -6, y: 66, w: 28, depth: 0.7, slide: 0.07 }]}>
            <div className="sc-main">
              <DoorCards
                t={s.doors}
                doors={[
                  { image: door(SCENES.doorHangar), href: ROVER_HANGAR_URL, external: true, tone: 'manga' },
                  { image: door(SCENES.peopleSelfie), href: create, tone: 'rosa' },
                  { image: door(SCENES.doorAgent), href: `/${lang}/agentes`, tone: 'menta' },
                ]}
              />

              <PlushBooth t={s.booth} />

              {editorial && <LiveLater lang={lang} communitiesTitle={d.socFolgali.lateral.comunidades} />}
              {homeCommunities.length > 0 && <HomeCommunities title={d.socFolgali.lateral.comunidades} items={homeCommunities} lang={lang} />}

              <ProofStats t={s.proof} codeUrl={ENTITY.codeUrl} />

              <section className="guide-home" aria-labelledby="guide-home-t" data-reveal>
                <h2 id="guide-home-t">{searchText(lang, 'guias')[0]}</h2>
                <GuideCards lang={lang} guides={related(contentOf(lang).guias, '')} heading="h3" />
              </section>

              <Finale t={s.finale} lang={lang} title={d.socFolgali.frase} photos={[SCENES.peopleDance, SCENES.peoplePicnic, SCENES.peopleCampfire]} />
            </div>
          </SkyBand>
        </div>
      </div>
      <SkyMotion />
      <ShowcaseReveal />
    </div>
  )
}
