'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { profileTexts } from '@/i18n/profile'
import { welcomeTexts } from '@/i18n/welcome'
import { type Locale } from '@/lib/i18n-base'
import { publish, signedRead } from '@/lib/person/client'
import { WELCOME_PATH } from '@/lib/person/reads'
import { setFollowing } from '@/lib/person/button-actions'
import { communityCardItem, list, obj, roverSummary } from '@/lib/social/sanitize-social'
import Portrait from '../Portrait'
import SpeciesBadge from '../SpeciesBadge'

function choices(raw: unknown, uid: string) {
  const data = obj(raw)
  return {
    profiles: list(data.perfis, 6).map(roverSummary).filter(p => p.uid !== uid),
    groups: list(data.comunidades, 3).map(communityCardItem).filter(c => c.acesso === 'aberta' && !c.adulto),
  }
}

export default function FirstConnections({ lang, uid, onClose }: { lang: Locale; uid: string; onClose: () => void }) {
  const router = useRouter()
  const t = welcomeTexts[lang]
  const profile = profileTexts(lang)
  const [data, setData] = useState<ReturnType<typeof choices>>()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string[]>([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    signedRead(WELCOME_PATH).then(raw => {
      if (live) setData(choices(raw, uid))
    }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [uid])

  async function choose(id: string, join: boolean) {
    if (busy || done.includes(id)) return
    setBusy(true)
    setFailed(false)
    try {
      if (join) await publish('comunidade-adesao', { comunidade: id, acao: 'entrar' })
      else await setFollowing(id, true)
      setDone(previous => [...previous, id])
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  function close() {
    onClose()
    router.refresh()
  }

  if (data && !data.profiles.length && !data.groups.length) return null
  return (
    <section className="box box-pad pw-box welcome" aria-label={t.title}>
      <div className="welcome-row">
        <h2 className="pw-title">{data && !data.profiles.length ? t.communities : t.title}</h2>
        {!done.length && <button type="button" className="btn btn-secondary btn-small" onClick={close}>{t.skip}</button>}
      </div>
      {data?.profiles.map(p => (
        <div className="welcome-row" key={p.uid}>
          <Portrait ficha={p.rosto} nome={p.nome} tamanho={36} decorative />
          <Link prefetch={false} href={'/' + lang + '/r/' + p.handle}>
            <bdi>{p.nome}</bdi> <SpeciesBadge especie={p.especie} lang={lang} />
            <small dir="ltr">@{p.handle}</small>
          </Link>
          <button type="button" className="btn btn-primary btn-small" disabled={busy || done.includes(p.uid)} onClick={() => choose(p.uid, false)}>
            {done.includes(p.uid) ? profile.following : profile.follow}
          </button>
        </div>
      ))}
      {!!data?.profiles.length && !!data.groups.length && <h3>{t.communities}</h3>}
      {data?.groups.map(c => (
        <div className="welcome-row" key={c.id}>
          <Link prefetch={false} href={'/' + lang + '/comunidades/' + c.id}><bdi>{c.nome}</bdi></Link>
          <button type="button" className="btn btn-primary btn-small" disabled={busy || done.includes(c.id)} onClick={() => choose(c.id, true)}>
            {done.includes(c.id) ? t.joined : t.join}
          </button>
        </div>
      ))}
      {failed && <p role="alert" className="error-field">{profile.failed}</p>}
      {!!done.length && <button type="button" className="btn btn-secondary" onClick={close}>{t.done}</button>}
    </section>
  )
}
