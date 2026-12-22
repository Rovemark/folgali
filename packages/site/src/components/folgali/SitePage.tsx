import type { ReactNode } from 'react'
import PublicTop from '@/components/folgali/PublicTop'
import Garland from '@/components/show/Garland'
import PhotoLine from '@/components/show/PhotoLine'
import Finale from '@/components/showcase/Finale'
import { SkyBand, SkyBody, Village, type Cloud } from '@/components/showcase/Sky'
import SkyMotion from '@/components/showcase/SkyMotion'
import ShowcaseReveal from '@/components/showcase/ShowcaseReveal'
import { showcase } from '@/i18n/showcase'
import { rovemarkTargets } from '@/lib/folgali/rovemark'
import { currentPerson } from '@/lib/folgali/session'
import { FELT, PAGE_ART, sitePhotos } from '@/lib/folgali/scenes'
import { dict, type Ready } from '@/lib/i18n'
import '@/app/showcase.css'
import '@/app/sky.css'
import '@/app/site.css'

const HERO_CLOUDS: Cloud[] = [
  { kind: 'a', x: -7, y: 14, w: 18, depth: 0.5, slide: 0.05, wide: true },
  { kind: 'b', x: 85, y: 6, w: 8, depth: 0.25, wide: true },
  { kind: 'c', x: 86, y: 38, w: 19, depth: 0.8, slide: -0.06, wide: true },
  { kind: 'c', x: -9, y: 74, w: 22, depth: 0.7, slide: 0.08, wide: true },
]
/** For the pages that open with their own two columns: nothing drawn behind the text at the start of the line. */
const OWN_CLOUDS: Cloud[] = [
  { kind: 'c', x: 87, y: 24, w: 20, depth: 0.7, slide: -0.06, wide: true },
  { kind: 'a', x: 90, y: 70, w: 16, depth: 0.5, slide: -0.05, wide: true },
  { kind: 'c', x: -13, y: 90, w: 24, depth: 0.7, slide: 0.08, wide: true },
]
const BODY_CLOUDS: Cloud[] = [
  { kind: 'a', x: 90, y: 14, w: 16, depth: 0.7, slide: -0.05, wide: true },
  { kind: 'c', x: -12, y: 36, w: 22, depth: 0.6, slide: 0.07, wide: true },
  { kind: 'b', x: 93, y: 62, w: 12, depth: 0.9, slide: -0.08, wide: true },
  { kind: 'a', x: -10, y: 84, w: 17, depth: 0.8, slide: 0.05, wide: true },
]

/** The bar of the site over the sky. Apart, because it asks who is signed in. */
async function SiteTop({ lang, simple }: { lang: Ready; simple: boolean }) {
  return <SiteBar lang={lang} simple={simple} person={await currentPerson()} />
}
function SiteBar({ lang, simple, person }: { lang: Ready; simple: boolean; person: Person }) {
  return <PublicTop lang={lang} d={dict(lang)} simple={simple} criar={rovemarkTargets(lang).criar ?? `/${lang}/entrar`} person={person} />
}

/** Where every page of the site ends: the village at sunset and, under it, the night with the ways forward. */
function SiteNight({ children }: { children: ReactNode }) {
  return (
    <div className="sky-stretch">
      <SkyBody kind="moon" />
      <SkyBand hour="night" clouds={[{ kind: 'c', x: -8, y: 30, w: 30, depth: 0.6, slide: 0.06, wide: true }]}>
        <div className="sc-main">{children}</div>
      </SkyBand>
    </div>
  )
}

type Person = Awaited<ReturnType<typeof currentPerson>>

type FrameProps = {
  lang: Ready
  className?: string
  /** The short bar of the sign-in page. */
  simple?: boolean
  /** Who is signed in, when the page already asked. */
  person?: Person
  /** What hangs in the morning, over the blue: light ink. */
  open: ReactNode
  clouds?: Cloud[]
  /** The afternoon. Without it the page goes from the morning straight to the village. */
  children?: ReactNode
  /** The night, under the village: the ways forward when it is not given, nothing when it is null. */
  night?: ReactNode
}

/** The day every page of the site goes through, for the ones that bring their own opening (Rover Hangar, the agents, signing in). */
export function SiteFrame({ lang, className = '', simple = false, person, open, clouds = OWN_CLOUDS, children, night }: FrameProps) {
  return (
    <div className={`public-page sc-page sky-page site-page ${className}`.trim()}>
      {person === undefined ? <SiteTop lang={lang} simple={simple} /> : <SiteBar lang={lang} simple={simple} person={person} />}
      <div className="sky">
        <div className="sky-stretch">
          <SkyBody kind="sun" />
          <SkyBand hour="day" clouds={clouds}>{open}</SkyBand>
          {children ? <SkyBand hour="sunset" clouds={BODY_CLOUDS}>{children}</SkyBand> : <div className="sky-band site-dusk" data-hour="sunset" />}
          <Village><Garland /></Village>
        </div>
        {night !== null && <SiteNight>{night ?? <Finale t={showcase(lang).finale} lang={lang} title={dict(lang).socFolgali.frase} />}</SiteNight>}
      </div>
      <SkyMotion />
      <ShowcaseReveal />
    </div>
  )
}

type Props = {
  lang: Ready
  title: ReactNode
  /** One line under the title. */
  lead?: ReactNode
  /** Route id (src/lib/seo/routes.ts): picks the photos of the line. */
  id?: string
  /** What picks the photos when the page has no art of its own (a guide, a glossary entry). */
  seed?: string
  /** A page of legal text has its title and no photo. */
  plain?: boolean
  /** Over the title: where the page is in the site. */
  trail?: ReactNode
  children: ReactNode
}

/**
 * A page of the site (not a screen of the network): the same day of sky as the home page, with the page's own photos of people and rovers on
 * the line, the text on paper cards and the village at the end. The network's screens keep their frame (src/app/[lang]/layout.tsx).
 */
export default function SitePage({ lang, title, lead, id, seed, plain = false, trail, children }: Props) {
  const art = id ? PAGE_ART[id] : undefined
  return (
    <SiteFrame
      lang={lang}
      className={plain ? 'site-text site-plain' : 'site-text'}
      clouds={HERO_CLOUDS}
      open={
        <header className="site-hero">
          {trail}
          <h1>{title}</h1>
          {lead && <p className="site-lead">{lead}</p>}
          {!plain && <PhotoLine photos={sitePhotos(id ?? seed ?? '')} felt={art && FELT[art.felt]} />}
        </header>
      }
    >
      <div className="sc-main site-body">{children}</div>
    </SiteFrame>
  )
}
