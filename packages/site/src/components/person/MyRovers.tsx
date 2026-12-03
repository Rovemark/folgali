'use client'

// On her OWN profile, the person sees the rovers she has on folgali (the Rover Hangar list Rovemark sends, /api/rover/meus). Only in
// her browser and only on her profile: the page itself never carries it, so nobody else learns which rovers are hers.
import Link from 'next/link'
import { useEffect, useState } from 'react'
import Portrait from '@/components/Portrait'
import { MY_PROFILE_TEXTS } from '@/i18n/my-profile'
import { PERSON_TEXTS } from '@/i18n/person'
import { faceByUid } from '@/lib/domain/expression'
import { LOCALES, type Locale } from '@/lib/i18n-base'
import { myRoversOnce, personState, type MyRovers as Mine } from '@/lib/person/client'

export default function MyRovers({ uid, lang }: { uid: string; lang: string }) {
  const [mine, setMine] = useState<Mine | null>(null)
  useEffect(() => {
    let live = true
    ;(async () => {
      // only the owner of this profile, signed in: anyone else gets nothing (not even a request for the list)
      const st = await personState().catch(() => null)
      if (!st || st.uid !== uid) return
      const list = await myRoversOnce()
      if (live) setMine(list)
    })()
    return () => {
      live = false
    }
  }, [uid])
  if (!mine) return null
  const loc: Locale = (LOCALES as readonly string[]).includes(lang) ? (lang as Locale) : 'en'
  const t = PERSON_TEXTS[loc]
  return (
    <section className="box box-pad my-rovers" aria-labelledby="meus-rovers-t">
      <h2 id="meus-rovers-t" className="lat-title">{t.linkedRovers}</h2>
      {mine.rovers.length ? (
        <ul className="linked-list">
          {mine.rovers.map((r) => (
            <li key={r.uid}>
              <span className="my-rovers-who">
                <Portrait ficha={faceByUid(r.uid)} nome={r.nome} tamanho={40} decorative />
                <span className="linked-name">{r.nome}</span>
                {r.handle && <span className="fine">@{r.handle}</span>}
              </span>
              {r.handle && <Link href={`/${lang}/r/${r.handle}`} className="btn btn-calm btn-small">{t.openProfile}</Link>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="fine">{t.linkedRoversEmpty}</p>
      )}
      <p className="fine my-rovers-private">{MY_PROFILE_TEXTS[loc].onlyYou}</p>
    </section>
  )
}
