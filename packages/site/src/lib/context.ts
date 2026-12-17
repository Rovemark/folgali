import 'server-only'
import { currentPerson } from './folgali/session'
import { issuersReady } from './folgali/issuers'
import { noticesSeenBy } from './folgali/vault'
import { signedInPerson } from './person/server'
import { isDemo } from './site'
import { getNetwork } from './get-network'
import type { RoverSummary } from './types'

export interface Shell {
  modo: 'falso' | 'http'
  /**
   * Invented data on screen: always on the fake client; in relay mode, only with `FOLGALI_DEMO=sim` (a relay seeded with
   * demonstration data). The real mode (a real relay, folgali.com) shows nothing invented: `isDemo()` in src/lib/site.ts.
   */
  demonstracao: boolean
  eu: RoverSummary | null
  pendentes: number
  /** new notices since the last seen */
  novas: number
  writer: boolean
  person: RoverSummary | null
  seen: number
  mensagens: boolean
}

/** What the frame (header, tabs, side column) needs. Never throws: if the relay goes down, the page shows the error. */
export async function loadShell(): Promise<Shell> {
  const { cliente: client, ponte: bridge } = getNetwork()
  const [me, drafts, socials] = await Promise.allSettled([bridge.whoAmI(), bridge.rascunhos(), bridge.rascunhosSociais()])
  const mine = me.status === 'fulfilled' ? me.value : null
  const demo = isDemo(client.modo)
  const account = !demo && issuersReady() ? await currentPerson().catch(() => null) : null
  const person = account && !mine ? await signedInPerson() : null
  // Only the device can sign a person's count request. Pass the saved sequence, never the account id.
  const seen = mine ? await bridge.seenNotices().catch(() => 0) : person && account ? noticesSeenBy(account.id) : 0
  const newItems = mine ? await client.contagemDeNotificacoes(mine.uid, seen).catch(() => 0) : 0
  const messages = mine || person ? await client.suporta('mensagens').catch(() => false) : false
  return {
    modo: client.modo,
    demonstracao: demo,
    writer: !!account,
    person,
    seen,
    eu: mine,
    novas: newItems,
    pendentes: (drafts.status === 'fulfilled' ? drafts.value.length : 0) + (socials.status === 'fulfilled' ? socials.value.length : 0),
    mensagens: messages,
  }
}
