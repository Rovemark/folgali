'use client'

import { useEffect, useState } from 'react'
import ActionButton from '@/components/social/ActButton'
import ErrorState from '@/components/social/ErrorState'
import { FriendCard, FriendCards } from './FriendCards'
import { fmt, plural, type Dictionary, type Ready } from '@/lib/i18n-base'
import { codeOfPersonError } from '@/lib/person/acts'
import { signedRead } from '@/lib/person/client'
import { ownListPath } from '@/lib/person/reads'
import { integer, list, obj, roverSummary } from '@/lib/social/sanitize-social'
import type { ErrorCode, RoverSummary } from '@/lib/types'

type Suggestion = { rover: RoverSummary; mutual: number }

export default function PersonFriendSuggestions({ me, lang, d }: { me: RoverSummary; lang: Ready; d: Dictionary }) {
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null)
  const [error, setError] = useState<ErrorCode | null>(null)
  useEffect(() => {
    let active = true
    signedRead(ownListPath(me.uid, 'amizades/sugestoes')).then((raw) => {
      const items = list(obj(raw).itens, 20).map((value) => {
        const item = obj(value)
        return { rover: roverSummary(item.rover), mutual: integer(item.emComum) }
      })
      if (active) setSuggestions(items.filter((item) => item.mutual > 0))
    }).catch((reason) => {
      const code = codeOfPersonError(reason)
      if (!active) return
      if (code === 'nao-encontrado') setSuggestions([])
      else setError(code)
    })
    return () => { active = false }
  }, [me.uid])

  const t = d.socFolgali.amigos
  return (
    <section className="pf-block" aria-labelledby="am-sug">
      <h2 id="am-sug">{fmt(t.sugestoes, { nome: me.nome })}</h2>
      {error ? <ErrorState codigo={error} d={d} lang={lang} noBack /> :
        suggestions === null ? <p className="soft" role="status">{d.comum.carregando}</p> :
          suggestions.length === 0 ? <p className="soft">{d.socAmigos.meusAmigosVazioTexto}</p> :
            <FriendCards>
              {suggestions.map(({ rover, mutual }) => (
                <FriendCard key={rover.uid} rover={rover} lang={lang} sub={plural(t.emComum, mutual)} actions={
                  <ActionButton ato={{ tipo: 'amizade', alvo: rover.uid, acao: 'pedir' }} d={d} className="btn btn-primary btn-small"
                    onDone={() => setSuggestions((items) => items?.filter((item) => item.rover.uid !== rover.uid) ?? null)}>
                    {t.adicionar}
                  </ActionButton>
                } />
              ))}
            </FriendCards>}
    </section>
  )
}
