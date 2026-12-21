// Whom the signed-in person can mark while writing (the @ list of the composer): without `q`, their friends; with `q`, the
// accounts the network search finds. Read only and never cached; a private friends list simply comes empty.
import type { NextRequest } from 'next/server'
import { NOT_READY, SIGNED_OUT, answer, refuse, slowDown } from '@/lib/folgali/api'
import { issuersReady, knownUid, personFromRovemark, type Failure } from '@/lib/folgali/issuers'
import { accessFromRequest } from '@/lib/folgali/session'
import { WriteBudget } from '@/lib/folgali/write-budget'
import { getNetwork } from '@/lib/get-network'
import type { Markable } from '@/lib/mention-suggest'

export const dynamic = 'force-dynamic'

const QUERY = /^[\p{L}\p{N}._]{2,30}$/u
const FORM: Failure = { status: 400, code: 'corpo', message: 'O pedido não tem a forma esperada.' }
const UNREACHABLE: Failure = { status: 502, code: 'rede', message: 'Não deu para buscar agora.' }

// the list is asked while a person types: one limit per person, apart from the writing budget
const shared = globalThis as unknown as { __folgaliMentionLookups?: WriteBudget }
const lookups = (shared.__folgaliMentionLookups ??= new WriteBudget())

const slim = ({ uid, handle, nome, rosto, especie }: Markable): Markable => ({ uid, handle, nome, rosto, especie })

export async function GET(req: NextRequest) {
  const ready = issuersReady()
  if (!ready) return refuse(NOT_READY)
  const who = await accessFromRequest(req)
  if (!who) return refuse(SIGNED_OUT)
  const q = req.nextUrl.searchParams.get('q') ?? ''
  if (q && !QUERY.test(q)) return refuse(FORM)
  const wait = lookups.take(who.pessoa, Date.now())
  if (wait) return refuse(slowDown(wait))
  const client = getNetwork().cliente
  if (q) {
    try {
      return answer({ pessoas: (await client.buscarTipo(q, 'rovers')).itens.map(slim) })
    } catch {
      return refuse(UNREACHABLE)
    }
  }
  try {
    const uid = knownUid(who.pessoa) ?? (await personFromRovemark(ready.login, who.pessoa, who.at)).uid
    return answer({ pessoas: (await client.amigos(uid)).itens.map((f) => slim(f.rover)) })
  } catch {
    return answer({ pessoas: [] })
  }
}
