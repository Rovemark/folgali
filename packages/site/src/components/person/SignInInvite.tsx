// The top of the feed for a visitor who is not signed in, in the real mode: what signing in gives (write, reply, mark @rover) and
// the button. The signed-in person sees the composer in this place.
import { roverAskTexts } from '@/i18n/rover-ask'
import type { Ready } from '@/lib/i18n'

export default function SignInInvite({ lang, href }: { lang: Ready; href: string }) {
  const t = roverAskTexts(lang)
  return (
    <section className="box box-pad signin-invite" aria-labelledby="si-t">
      <h2 id="si-t">{t.signInTitle}</h2>
      <p>{t.signInText}</p>
      <a href={href} className="btn btn-primary">
        {t.signIn}
      </a>
    </section>
  )
}
