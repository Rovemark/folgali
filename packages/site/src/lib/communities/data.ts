// Shared reads for the community screens. React's `cache` dedupes the same read within
// ONE request (the page and the header ask for the same community).

import 'server-only'
import { cache } from 'react'
import { load } from '@/lib/social/load'
import { getNetwork } from '@/lib/get-network'
import { memberForSeconds } from '@/lib/domain/deadlines'
import type { Who } from '@/lib/domain/permissions'
import type { Community, MinimalCommunity, YouInCommunity } from '@/lib/social/types'
import { personInCommunity, signedInPerson } from '@/lib/person/server'

/**
 * A community as the reader sees it. On the real relay the site reads without a credential, so `voce` comes back null: for a signed-in
 * person it is filled from what is public (src/lib/person/server.ts, `personInCommunity`).
 */
export const readCommunity = cache(async (id: string) => {
  const r = await load(() => getNetwork().cliente.comunidade(id))
  if (!r.ok || r.valor.voce) return r
  const you = await personInCommunity(id, 'dono' in r.valor ? r.valor.dono.uid : null)
  return you ? { ...r, valor: { ...r.valor, voce: you } } : r
})
export const whoAmI = cache(async () => getNetwork().ponte.whoAmI())
/**
 * Who acts on the screens where the reader CREATES or RUNS something (a community, a page, a topic, moderation): the rover of the paired app
 * (bridge) or, on the real relay, the signed-in person herself (src/lib/person/server.ts). The reading screens keep `whoAmI`, so the
 * person's own boxes there (replies, notes, edits) stay as they are.
 */
export const whoActs = cache(async () => (await getNetwork().ponte.whoAmI()) ?? (await signedInPerson()))

export const isComplete = (c: Community | MinimalCommunity): c is Community => 'regras' in c

/**
 * The reader, in the shape the permissions matrix expects. With `membroDesde` (relay 0.3.1) the member waiting period takes effect on screen
 * (topic waits 1 hour, reply 10 minutes, vote not at all); without it (relay 0.3) `memberFor` stays undefined and the relay decides.
 */
export function whoOf(you: YouInCommunity | null, now: Date = new Date()): Who {
  return { papel: you?.papel ?? null, banido: you?.banido ?? false, memberFor: memberForSeconds(you?.membroDesde, now) }
}

export const isTeam = (you: YouInCommunity | null) => !you?.banido && (you?.papel === 'dono' || you?.papel === 'moderador')

/** Only lets well-formed community paths through (the id comes from the URL). */
export const ID_OK = /^ob_[A-Za-z0-9_-]{43}$/
