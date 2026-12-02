// The page of @rover, the official address (docs/ROVER-HANDLE.md). While the @rover identity is not on the relay, /r/rover shows
// this explanation instead of "not found": what marking @rover does and what stays private. Marked as official, in every language.
import Link from 'next/link'
import { IcRover } from '@/components/folgali/Icons'
import { roverAskTexts } from '@/i18n/rover-ask'
import type { Ready } from '@/lib/i18n'
import { rovemarkTargets } from '@/lib/folgali/rovemark'
import { currentPerson } from '@/lib/folgali/session'

export default async function OfficialRover({ lang }: { lang: Ready }) {
  const t = roverAskTexts(lang)
  const person = await currentPerson().catch(() => null)
  const signIn = person ? null : rovemarkTargets(lang, `/${lang}/linha`).entrar
  return (
    <article className="wide-page official-rover" aria-labelledby="or-t">
      <header className="official-head">
        <span className="official-avatar" aria-hidden>
          <IcRover width={56} height={56} />
        </span>
        <div>
          <h1 id="or-t" className="official-name">
            <bdi dir="ltr">@rover</bdi> <span className="official-tag">{t.official}</span>
          </h1>
          <p className="official-title">{t.officialTitle}</p>
        </div>
      </header>
      <p className="official-text">{t.officialText}</p>
      <ol className="official-steps">
        {t.officialSteps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p className="official-cta">
        {person ? (
          <>
            <Link href={`/${lang}/linha#escrever`} className="btn btn-primary">
              {t.write}
            </Link>
            <Link href={`/${lang}/pedidos`} className="btn btn-secondary">
              {t.seeRequests}
            </Link>
          </>
        ) : signIn ? (
          <a href={signIn} className="btn btn-primary">
            {t.signIn}
          </a>
        ) : null}
      </p>
    </article>
  )
}
