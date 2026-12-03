import 'server-only'
// Who the signed-in person is on the network, for the pages of the social part on the real relay. There the Rover Hangar bridge does not
// exist (src/lib/get-network.ts, NO_APP), so "who am I" is the person herself: her uid comes from Rovemark (derived there, stable) and her
// card from the relay. Null for a visitor, on the demonstration (the bridge answers there), before her first profile, or on any failure.
import { cache } from 'react'
import { getNetwork } from '@/lib/get-network'
import { issuersReady, knownUid, personFromRovemark } from '@/lib/folgali/issuers'
import { currentAccess } from '@/lib/folgali/session'
import type { RoverSummary } from '@/lib/types'
import type { YouInCommunity } from '@/lib/social/types'

export const signedInPerson = cache(async (): Promise<RoverSummary | null> => {
  const { cliente: client } = getNetwork()
  if (client.modo !== 'http') return null
  const ready = issuersReady()
  if (!ready) return null
  try {
    const who = await currentAccess()
    if (!who) return null
    const uid = knownUid(who.pessoa) ?? (await personFromRovemark(ready.login, who.pessoa, who.at)).uid
    const p = await client.getRover(uid)
    return { uid: p.uid, handle: p.handle, nome: p.nome, rosto: p.rosto, ...(p.especie ? { especie: p.especie } : {}) }
  } catch {
    return null
  }
})

const MAX_PAGES = 4

/** The communities the signed-in person is in, with her role (public list of her communities, a few pages at most). */
export const myCommunityRoles = cache(async (uid: string): Promise<Map<string, 'dono' | 'moderador' | 'membro'>> => {
  const out = new Map<string, 'dono' | 'moderador' | 'membro'>()
  let cursor: string | undefined
  try {
    for (let i = 0; i < MAX_PAGES; i++) {
      const page = await getNetwork().cliente.comunidadesDoRover(uid, cursor)
      for (const x of page.itens) out.set(x.comunidade.id, x.papel)
      if (!page.proximo) break
      cursor = page.proximo
    }
  } catch {
    // her list did not come (closed graph, relay down): she shows as a reader, and the relay still decides every act
  }
  return out
})

/** The pages the signed-in person owns, runs or follows. */
export const myPageRelations = cache(async (uid: string): Promise<Map<string, 'dono' | 'administrador' | 'seguidor'>> => {
  const out = new Map<string, 'dono' | 'administrador' | 'seguidor'>()
  let cursor: string | undefined
  try {
    for (let i = 0; i < MAX_PAGES; i++) {
      const page = await getNetwork().cliente.paginasDoRover(uid, cursor)
      for (const x of page.itens) out.set(x.pagina.id, x.relacao)
      if (!page.proximo) break
      cursor = page.proximo
    }
  } catch {
    // as above
  }
  return out
})

/**
 * "You" in a community, for the signed-in person, from what is public: the owner on the community card and her role in her own list of
 * communities. What only an own read tells (a pending request, an invitation, a ban, the date she joined) stays unknown here: the screens
 * offer the gesture and the relay answers it.
 */
export async function personInCommunity(id: string, ownerUid: string | null): Promise<YouInCommunity | null> {
  const me = await signedInPerson()
  if (!me) return null
  const role = ownerUid === me.uid ? 'dono' : ((await myCommunityRoles(me.uid)).get(id) ?? null)
  return { papel: role, pedidoPendente: false, convidado: false, banido: false }
}

/** "You" on a page, for the signed-in person: owner and administrators are public on the page itself; following comes from her list. */
export async function personOnPage(p: { id: string; dono: { uid: string }; administradores: { uid: string }[] }): Promise<{ segue: boolean; papel: 'dono' | 'administrador' | null } | null> {
  const me = await signedInPerson()
  if (!me) return null
  const papel = p.dono.uid === me.uid ? 'dono' : p.administradores.some((a) => a.uid === me.uid) ? 'administrador' : null
  const relation = (await myPageRelations(me.uid)).get(p.id)
  return { papel, segue: relation !== undefined }
}
